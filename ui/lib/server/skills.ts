import 'server-only';
import {randomBytes} from 'node:crypto';
import {chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';
import {
	effectiveOverride,
	INSTALL_LIMITS,
	isEnabled,
	isSkillName,
	isTrue,
	parseFrontmatter,
	parseRemovedId,
	parseGithubUrl,
	REQUIRED_SKILLS,
	RESERVED_NAMES,
	safeRelPath,
	skillDirs,
	skillFiles,
	skillRisks,
	toSkillName,
	withOverride,
	type RemovedSkill,
	type SkillCandidate,
	type SkillInfo,
	type SkillPreview,
	type SkillScope,
	type SkillSource,
	type SkillsListing,
	type TreeEntry,
} from '@/lib/shared/skills';
import {isInside, repoRoot} from './root';

/**
 * Settings → Skills. Installed skills go to the creator's personal folder (~/.claude/skills, or $CLAUDE_CONFIG_DIR/skills):
 * Claude Code reads it in every project, `claude -p` from «Правка словами» included, and nothing lands in the repository's
 * git tree. The repository's own skills (.claude/skills) are listed too but never deleted from here. On/off is
 * `skillOverrides` in <repo>/.claude/settings.local.json, the file Claude Code's own /skills menu writes.
 */

export const claudeHome = (): string => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
export const personalDir = (): string => join(claudeHome(), 'skills');
const projectDir = (): string => join(repoRoot(), '.claude', 'skills');
const localSettingsFile = (): string => join(repoRoot(), '.claude', 'settings.local.json');
const projectSettingsFile = (): string => join(repoRoot(), '.claude', 'settings.json');
const userSettingsFile = (): string => join(claudeHome(), 'settings.json');
/** MG-Studio's own working folders, next to (not inside) the skills folder, so Claude Code never reads them as skills. */
const studioDir = (): string => join(claudeHome(), 'mg-studio');

export const SOURCE_FILE = '.mg-source.json';

function readJson(file: string): Record<string, unknown> | null {
	try {
		const v = JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')) as unknown;
		return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

const isDir = (p: string): boolean => {
	try {
		return lstatSync(p).isDirectory();
	} catch {
		return false;
	}
};

function readSource(dir: string): SkillSource | null {
	const s = readJson(join(dir, SOURCE_FILE));
	return s && typeof s.url === 'string' && typeof s.sha === 'string' ? (s as unknown as SkillSource) : null;
}

/** Skill folders in one place: a folder with a SKILL.md, not hidden, not one Claude Code keeps for itself. */
function scan(root: string): {name: string; dir: string; text: string}[] {
	let names: string[];
	try {
		names = readdirSync(root);
	} catch {
		return [];
	}
	return names
		.filter((n) => !n.startsWith('.') && !RESERVED_NAMES.has(n))
		.map((n) => ({name: n, dir: join(root, n)}))
		.filter(({dir}) => existsSync(join(dir, 'SKILL.md')))
		.map(({name, dir}) => {
			let text = '';
			try {
				text = readFileSync(join(dir, 'SKILL.md'), 'utf8');
			} catch {
				// unreadable: listed with an empty description
			}
			return {name, dir, text};
		})
		.sort((a, b) => a.name.localeCompare(b.name));
}

export function listSkills(): SkillsListing {
	const layers = {local: readJson(localSettingsFile()), project: readJson(projectSettingsFile()), user: readJson(userSettingsFile())};
	const personal = scan(personalDir());
	const personalNames = new Set(personal.map((s) => s.name));
	const info = (s: {name: string; dir: string; text: string}, scope: SkillScope): SkillInfo => {
		const {data} = parseFrontmatter(s.text);
		const o = effectiveOverride(s.name, layers);
		return {
			name: s.name,
			scope,
			description: data.description ?? '',
			manualOnly: isTrue(data['disable-model-invocation']),
			allowedTools: data['allowed-tools']?.trim() || null,
			override: o.value,
			overrideFrom: o.from,
			enabled: isEnabled(o.value),
			shadowed: scope === 'project' && personalNames.has(s.name),
			required: scope === 'project' && REQUIRED_SKILLS.has(s.name),
			source: scope === 'personal' ? readSource(s.dir) : null,
			removable: scope === 'personal',
		};
	};
	return {
		skills: [...scan(projectDir()).map((s) => info(s, 'project')), ...personal.map((s) => info(s, 'personal'))],
		removed: listRemoved(),
		personalDir: personalDir(),
		projectDir: projectDir(),
		settingsFile: localSettingsFile(),
	};
}

/** Switches a skill on or off for this project (Claude Code here and «Правка словами»). */
export function setSkillEnabled(name: string, enabled: boolean): void {
	if (!isSkillName(name)) throw new Error(`неверное имя скилла: ${name}`);
	if (!enabled && REQUIRED_SKILLS.has(name)) throw new Error(`/${name} нужен «Правке словами», его нельзя выключить отсюда`);
	const file = localSettingsFile();
	if (existsSync(file) && !readJson(file)) throw new Error('.claude/settings.local.json не читается как JSON: поправьте его вручную');
	const local = readJson(file) ?? {};
	const next = withOverride(local, name, enabled, {project: readJson(projectSettingsFile()), user: readJson(userSettingsFile())});
	mkdirSync(dirname(file), {recursive: true});
	const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
	writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
	renameSync(tmp, file);
}

const removedDir = (): string => join(studioDir(), 'removed-skills');

/** Skills removed from the panel, newest first. */
export function listRemoved(): RemovedSkill[] {
	let names: string[];
	try {
		names = readdirSync(removedDir());
	} catch {
		return [];
	}
	const out: RemovedSkill[] = [];
	for (const id of names) {
		const parsed = parseRemovedId(id);
		const dir = join(removedDir(), id);
		if (!parsed || !existsSync(join(dir, 'SKILL.md'))) continue;
		let text = '';
		try {
			text = readFileSync(join(dir, 'SKILL.md'), 'utf8');
		} catch {
			// listed with an empty description
		}
		out.push({id, name: parsed.name, removedAt: parsed.removedAt, description: parseFrontmatter(text).data.description ?? '', source: readSource(dir)});
	}
	return out.sort((a, b) => b.removedAt.localeCompare(a.removedAt));
}

/** Puts a removed skill back into ~/.claude/skills under its own name, unless that name is taken again. */
export function restoreSkill(id: string): {name: string} {
	const parsed = parseRemovedId(id);
	if (!parsed) throw new Error('неверная запись удалённого скилла');
	const from = join(removedDir(), id);
	if (!isInside(removedDir(), from) || !existsSync(join(from, 'SKILL.md'))) throw new Error('этого удалённого скилла уже нет');
	const taken = takenReason(parsed.name);
	if (taken) throw new Error(`${taken}: удалите или переименуйте его, потом восстановите`);
	mkdirSync(personalDir(), {recursive: true});
	renameSync(from, join(personalDir(), parsed.name));
	return {name: parsed.name};
}

/** Moves a personal skill out of ~/.claude/skills into ~/.claude/mg-studio/removed-skills, where «Восстановить» finds it. */
export function removeSkill(name: string, now = new Date()): {movedTo: string} {
	if (!isSkillName(name)) throw new Error(`неверное имя скилла: ${name}`);
	const dir = join(personalDir(), name);
	if (!isInside(personalDir(), dir) || !existsSync(join(dir, 'SKILL.md'))) throw new Error(`личного скилла «${name}» нет`);
	const stamp = now.toISOString().replace(/[:.]/g, '-');
	const target = join(removedDir(), `${name}-${stamp}`);
	mkdirSync(dirname(target), {recursive: true});
	renameSync(dir, target);
	return {movedTo: target};
}

// ---------------------------------------------------------------- GitHub

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const API = 'https://api.github.com';
const enc = (path: string) => path.split('/').map(encodeURIComponent).join('/');

async function gh<T>(f: Fetch, path: string): Promise<T | null> {
	const res = await f(`${API}${path}`, {headers: {Accept: 'application/vnd.github+json', 'User-Agent': 'mg-studio', 'X-GitHub-Api-Version': '2022-11-28'}, signal: AbortSignal.timeout(15_000)});
	if (res.status === 404 || res.status === 422) return null;
	if (res.status === 403 || res.status === 429) throw new Error('GitHub временно ограничил запросы без входа (60 в час): попробуйте через несколько минут');
	if (!res.ok) throw new Error(`GitHub ответил ${res.status}`);
	return (await res.json()) as T;
}

async function raw(f: Fetch, owner: string, repo: string, sha: string, path: string, limit: number): Promise<Buffer> {
	const res = await f(`https://raw.githubusercontent.com/${enc(owner)}/${enc(repo)}/${sha}/${enc(path)}`, {headers: {'User-Agent': 'mg-studio'}, signal: AbortSignal.timeout(30_000)});
	if (!res.ok) throw new Error(`не скачался ${path} (GitHub ответил ${res.status})`);
	const buf = Buffer.from(await res.arrayBuffer());
	if (buf.length > limit) throw new Error(`${path} больше ${Math.round(limit / 1024 / 1024)} МБ`);
	return buf;
}

type GhTree = {sha: string; tree: TreeEntry[]; truncated: boolean};

/** The repository tree under `path` at `sha`, walked folder by folder so a big repository is not cut off. */
async function treeAt(f: Fetch, owner: string, repo: string, sha: string, path: string): Promise<TreeEntry[] | null> {
	let treeSha = sha;
	for (const seg of path ? path.split('/') : []) {
		const level = await gh<GhTree>(f, `/repos/${enc(owner)}/${enc(repo)}/git/trees/${treeSha}`);
		const next = level?.tree.find((e) => e.path === seg && e.type === 'tree') as (TreeEntry & {sha?: string}) | undefined;
		if (!next?.sha) return null;
		treeSha = next.sha;
	}
	const full = await gh<GhTree>(f, `/repos/${enc(owner)}/${enc(repo)}/git/trees/${treeSha}?recursive=1`);
	if (!full) return null;
	if (full.truncated) throw new Error('в этой папке слишком много файлов: дайте ссылку прямо на папку скилла');
	return full.tree.map((e) => ({...e, path: path ? `${path}/${e.path}` : e.path}));
}

/** Branch/tag/commit and the path after it, for links where the ref itself may contain "/". */
async function resolveRef(f: Fetch, owner: string, repo: string, rest: string[]): Promise<{ref: string; sha: string; path: string}> {
	const base = `/repos/${enc(owner)}/${enc(repo)}`;
	if (rest.length === 0) {
		const info = await gh<{default_branch?: string}>(f, base);
		if (!info?.default_branch) throw new Error(`репозиторий ${owner}/${repo} не найден или закрыт`);
		const c = await gh<{sha: string}>(f, `${base}/commits/${enc(info.default_branch)}`);
		if (!c) throw new Error(`не нашлась ветка ${info.default_branch}`);
		return {ref: info.default_branch, sha: c.sha, path: ''};
	}
	// Longest first: with a tag "release" and a branch "release/v2", /tree/release/v2/x means the branch (as on GitHub).
	for (let i = Math.min(rest.length, 6); i >= 1; i--) {
		const ref = rest.slice(0, i).join('/');
		const c = await gh<{sha: string}>(f, `${base}/commits/${enc(ref)}`);
		if (c?.sha) return {ref, sha: c.sha, path: rest.slice(i).join('/')};
	}
	throw new Error(`в ${owner}/${repo} нет ветки или коммита из ссылки`);
}

function nameFor(fmName: string | undefined, dir: string, repo: string): string | null {
	return toSkillName(fmName ?? '') ?? toSkillName(dir.split('/').pop() || repo);
}

function takenReason(name: string): string | null {
	if (existsSync(join(personalDir(), name))) return `скилл /${name} уже установлен`;
	if (existsSync(join(projectDir(), name))) return `/${name} уже есть в этом проекте: личный скилл с тем же именем заменил бы его`;
	return null;
}

const SKILL_MD_PREVIEW = 12_000;

/** Reads a GitHub link and returns the skills found there, without writing anything. */
export async function previewGithub(url: string, f: Fetch = fetch): Promise<SkillPreview> {
	const ref = parseGithubUrl(url);
	if (!ref) throw new Error('нужна ссылка на GitHub: github.com/владелец/репозиторий или ссылка на папку со SKILL.md');
	const {owner, repo} = ref;
	const resolved = await resolveRef(f, owner, repo, ref.rest);
	let path = resolved.path;
	if (ref.kind === 'blob') {
		if (!/(^|\/)SKILL\.md$/.test(path)) throw new Error('ссылка ведёт на файл: дайте ссылку на SKILL.md или на папку с ним');
		path = path.replace(/\/?SKILL\.md$/, '');
	}
	const tree = await treeAt(f, owner, repo, resolved.sha, path);
	if (!tree) throw new Error('такой папки в репозитории нет');
	const dirs = skillDirs(tree, path);
	if (dirs.length === 0) throw new Error('здесь нет ни одного SKILL.md: скилл это папка с файлом SKILL.md');
	const shown = dirs.slice(0, INSTALL_LIMITS.candidates);
	const candidates = await Promise.all(
		shown.map(async (dir): Promise<SkillCandidate> => {
			const {files, skipped} = skillFiles(tree, dir);
			const bytes = files.reduce((n, e) => n + (e.size ?? 0), 0);
			const text = (await raw(f, owner, repo, resolved.sha, dir ? `${dir}/SKILL.md` : 'SKILL.md', INSTALL_LIMITS.fileBytes)).toString('utf8');
			const {data, body} = parseFrontmatter(text);
			const name = nameFor(data.name, dir, repo);
			let blocked: string | null = null;
			if (!name) blocked = 'у скилла нет имени, которое можно использовать как команду';
			else if (files.length > INSTALL_LIMITS.files) blocked = `в нём больше ${INSTALL_LIMITS.files} файлов`;
			else if (bytes > INSTALL_LIMITS.bytes) blocked = `он больше ${INSTALL_LIMITS.bytes / 1024 / 1024} МБ`;
			else blocked = takenReason(name);
			return {
				dir,
				name,
				description: data.description ?? '',
				allowedTools: data['allowed-tools']?.trim() || null,
				manualOnly: isTrue(data['disable-model-invocation']),
				files: files.length,
				bytes,
				risks: skillRisks(data, body, files, skipped),
				blocked,
				skillMd: text.length > SKILL_MD_PREVIEW ? `${text.slice(0, SKILL_MD_PREVIEW)}\n…` : text,
			};
		}),
	);
	const canonical = `https://github.com/${owner}/${repo}/tree/${resolved.sha}${path ? `/${path}` : ''}`;
	return {owner, repo, ref: resolved.ref, sha: resolved.sha, url: canonical, candidates, more: dirs.length - shown.length};
}

const g = globalThis as typeof globalThis & {__mgSkillInstall?: boolean};

/** The deepest folder that holds every given folder: the batch reads the repository tree once, from there. */
export function commonDir(dirs: string[]): string {
	if (dirs.some((d) => d === '')) return '';
	const parts = dirs.map((d) => d.split('/'));
	const out: string[] = [];
	for (let i = 0; i < parts[0].length; i++) {
		if (parts.every((p) => p.length > i && p[i] === parts[0][i])) out.push(parts[0][i]);
		else break;
	}
	return out.join('/');
}

export const MAX_BATCH = 30;

export type InstallResult = {installed: string[]; failed: {dir: string; error: string}[]};

/**
 * Installs skill folders exactly as the preview showed them: the same commit (sha), the same folders. The tree is read
 * once for the whole batch (GitHub allows 60 requests an hour without sign-in). Each skill is downloaded into a staging
 * folder and moved into ~/.claude/skills in one rename, so a failed download leaves nothing half-installed where Claude
 * Code would find it; one failed skill does not stop the others.
 */
export async function installSkills(input: {owner: string; repo: string; sha: string; dirs: string[]}, f: Fetch = fetch, now = new Date()): Promise<InstallResult> {
	const {owner, repo, sha} = input;
	const dirs = [...new Set(input.dirs)];
	if (!parseGithubUrl(`${owner}/${repo}`)) throw new Error('неверный репозиторий');
	if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('неверный коммит: начните с «Найти» ещё раз');
	if (dirs.length === 0) throw new Error('не выбран ни один скилл');
	if (dirs.length > MAX_BATCH) throw new Error(`за раз можно поставить не больше ${MAX_BATCH} скиллов`);
	if (dirs.some((d) => d !== '' && !safeRelPath(d))) throw new Error('неверная папка скилла');
	if (g.__mgSkillInstall) throw new Error('уже идёт установка: дождитесь её');
	g.__mgSkillInstall = true;
	const staging = join(studioDir(), `staging-${randomBytes(6).toString('hex')}`);
	const result: InstallResult = {installed: [], failed: []};
	try {
		const tree = await treeAt(f, owner, repo, sha, commonDir(dirs));
		if (!tree) throw new Error('такой папки в репозитории нет');
		for (const dir of dirs) {
			try {
				result.installed.push(await installOne(f, {owner, repo, sha, dir}, tree, staging, now));
			} catch (e) {
				result.failed.push({dir, error: (e as Error).message});
			}
		}
		return result;
	} finally {
		g.__mgSkillInstall = false;
		rmSync(staging, {recursive: true, force: true});
	}
}

/** One skill of a batch: a single skill folder, as installSkills would install it. */
export async function installSkill(input: {owner: string; repo: string; sha: string; dir: string}, f: Fetch = fetch, now = new Date()): Promise<{name: string}> {
	const r = await installSkills({owner: input.owner, repo: input.repo, sha: input.sha, dirs: [input.dir]}, f, now);
	if (r.failed.length) throw new Error(r.failed[0].error);
	return {name: r.installed[0]};
}

async function installOne(f: Fetch, src: {owner: string; repo: string; sha: string; dir: string}, tree: TreeEntry[], staging: string, now: Date): Promise<string> {
	const {owner, repo, sha, dir} = src;
	if (!skillDirs(tree, dir).includes(dir)) throw new Error('в этой папке нет SKILL.md');
	const {files} = skillFiles(tree, dir);
	if (!files.some((e) => e.path === 'SKILL.md')) throw new Error('в этой папке нет SKILL.md');
	const bytes = files.reduce((n, e) => n + (e.size ?? 0), 0);
	if (files.length > INSTALL_LIMITS.files || bytes > INSTALL_LIMITS.bytes) throw new Error('скилл слишком большой');
	const at = (p: string) => (dir ? `${dir}/${p}` : p);
	const skillMd = (await raw(f, owner, repo, sha, at('SKILL.md'), INSTALL_LIMITS.fileBytes)).toString('utf8');
	const name = nameFor(parseFrontmatter(skillMd).data.name, dir, repo);
	if (!name) throw new Error('у скилла нет имени, которое можно использовать как команду');
	const taken = takenReason(name);
	if (taken) throw new Error(taken);
	// Each skill of a batch gets its own staging folder, removed whatever happens: files left by a failed skill can never
	// end up inside another skill that has the same name.
	const box = join(staging, randomBytes(6).toString('hex'));
	const out = join(box, name);
	try {
		let total = 0;
		for (const file of files) {
			const target = join(out, ...file.path.split('/'));
			if (!isInside(out, target)) throw new Error(`странный путь в репозитории: ${file.path}`);
			const data = file.path === 'SKILL.md' ? Buffer.from(skillMd, 'utf8') : await raw(f, owner, repo, sha, at(file.path), INSTALL_LIMITS.fileBytes);
			total += data.length;
			if (total > INSTALL_LIMITS.bytes) throw new Error('скилл слишком большой');
			mkdirSync(dirname(target), {recursive: true});
			writeFileSync(target, data);
			// Scripts the skill runs directly keep their executable bit (100755 in git); Windows ignores it.
			if (file.mode === '100755') chmodSync(target, 0o755);
		}
		const source: SkillSource = {url: `https://github.com/${owner}/${repo}/tree/${sha}${dir ? `/${dir}` : ''}`, owner, repo, sha, dir, installedAt: now.toISOString()};
		writeFileSync(join(out, SOURCE_FILE), `${JSON.stringify(source, null, 2)}\n`, 'utf8');
		mkdirSync(personalDir(), {recursive: true});
		const final = join(personalDir(), name);
		if (existsSync(final)) throw new Error(`скилл /${name} уже установлен`);
		renameSync(out, final);
		return name;
	} finally {
		rmSync(box, {recursive: true, force: true});
	}
}
