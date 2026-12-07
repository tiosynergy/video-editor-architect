/**
 * Claude Code skills as the Settings page sees them. Pure functions only (no fs, no network): the server module
 * and the tests share them.
 *
 * Where Claude Code looks (https://code.claude.com/docs/en/skills): personal skills in ~/.claude/skills/<name>/SKILL.md
 * (every project on this computer), project skills in <repo>/.claude/skills/<name>/SKILL.md. On a name clash the
 * personal one wins. `skillOverrides` in a settings file hides a skill without touching its SKILL.md:
 * "on" (default), "name-only", "user-invocable-only", "off".
 */

export type SkillScope = 'project' | 'personal';
export type OverrideValue = 'on' | 'name-only' | 'user-invocable-only' | 'off';
export const OVERRIDE_VALUES: readonly OverrideValue[] = ['on', 'name-only', 'user-invocable-only', 'off'];

/** Where a skill installed from MG-Studio came from (`.mg-source.json` next to its SKILL.md). */
export type SkillSource = {url: string; owner: string; repo: string; sha: string; dir: string; installedAt: string};

export type SkillInfo = {
	/** The folder name: what `/name` and `skillOverrides` use. */
	name: string;
	scope: SkillScope;
	description: string;
	/** `disable-model-invocation: true`: Claude never picks it up by itself, only `/name` runs it. */
	manualOnly: boolean;
	allowedTools: string | null;
	/** The effective `skillOverrides` value (local settings, then project, then user). */
	override: OverrideValue;
	/** Which settings file set that value, when it is not the default. */
	overrideFrom: 'local' | 'project' | 'user' | null;
	enabled: boolean;
	/** A project skill with the same name as a personal one: Claude Code uses the personal one. */
	shadowed: boolean;
	/** MG-Studio itself relies on it («Правка словами» runs /adjust). */
	required: boolean;
	source: SkillSource | null;
	removable: boolean;
};

/** A personal skill removed from the panel: its folder waits in ~/.claude/mg-studio/removed-skills/<name>-<time>. */
export type RemovedSkill = {id: string; name: string; removedAt: string; description: string; source: SkillSource | null};

export type SkillsListing = {skills: SkillInfo[]; removed: RemovedSkill[]; personalDir: string; projectDir: string; settingsFile: string};

/** `<name>-<ISO time with : and . as ->`, the folder name removeSkill() gives; null for anything else. */
export function parseRemovedId(id: string): {name: string; removedAt: string} | null {
	const m = /^([a-z0-9][a-z0-9-]{0,63})-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/.exec(id);
	if (!m || !isSkillName(m[1])) return null;
	return {name: m[1], removedAt: `${m[2]}T${m[3]}:${m[4]}:${m[5]}.${m[6]}Z`};
}

/** Skills «Правка словами» runs: turning them off would break the studio. */
export const REQUIRED_SKILLS = new Set(['adjust']);

/** Folder names Claude Code uses itself inside ~/.claude/skills. */
export const RESERVED_NAMES = new Set(['synced']);

export const SKILL_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

export const isSkillName = (name: string): boolean => SKILL_NAME.test(name) && !RESERVED_NAMES.has(name);

/** A folder or frontmatter name turned into a skill name, or null when nothing usable is left. */
export function toSkillName(raw: string): string | null {
	const name = raw
		.trim()
		.toLowerCase()
		.replace(/[\s_.]+/g, '-')
		.replace(/[^a-z0-9-]/g, '')
		.replace(/-+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 64);
	return isSkillName(name) ? name : null;
}

// ---------------------------------------------------------------- frontmatter

export type Frontmatter = Record<string, string>;

const unquote = (v: string): string => {
	const t = v.trim();
	if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
		const inner = t.slice(1, -1);
		return t.startsWith('"') ? inner.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\') : inner.replace(/''/g, "'");
	}
	return t;
};

/**
 * The YAML frontmatter of a SKILL.md, top-level keys only. Enough for what the page shows (name, description,
 * allowed-tools, disable-model-invocation, hooks): plain, quoted and block (`|`, `>`) scalars; nested values are kept
 * as raw text. Frontmatter counts only when `---` is the very first line, as in Claude Code.
 */
export function parseFrontmatter(text: string): {data: Frontmatter; body: string} {
	const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
	if (!src.startsWith('---\n')) return {data: {}, body: src};
	const end = src.indexOf('\n---', 4);
	if (end < 0) return {data: {}, body: src};
	const after = src.indexOf('\n', end + 4);
	const body = after < 0 ? '' : src.slice(after + 1);
	const lines = src.slice(4, end).split('\n');
	const data: Frontmatter = {};
	for (let i = 0; i < lines.length; i++) {
		const m = /^([A-Za-z0-9_-]+):(.*)$/.exec(lines[i]);
		if (!m) continue;
		const key = m[1];
		const rest = m[2].trim();
		const more: string[] = [];
		while (i + 1 < lines.length && (lines[i + 1].startsWith(' ') || lines[i + 1].startsWith('\t') || lines[i + 1] === '')) more.push(lines[++i]);
		while (more.length && more[more.length - 1].trim() === '') more.pop();
		if (/^[|>][-+]?$/.test(rest)) {
			const indent = Math.min(...more.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
			const block = more.map((l) => l.slice(Number.isFinite(indent) ? indent : 0));
			data[key] = rest.startsWith('|') ? block.join('\n').trim() : block.map((l) => l.trim()).join(' ').replace(/\s+/g, ' ').trim();
		} else if (rest === '') {
			data[key] = more.join('\n').trim();
		} else {
			data[key] = unquote([rest, ...more.map((l) => l.trim())].join(' '));
		}
	}
	return {data, body};
}

export const isTrue = (v: string | undefined): boolean => /^(true|yes|on)$/i.test((v ?? '').trim());

// ---------------------------------------------------------------- skillOverrides

export type OverrideLayers = {local?: unknown; project?: unknown; user?: unknown};

const overrideOf = (settings: unknown, name: string): OverrideValue | null => {
	if (!settings || typeof settings !== 'object') return null;
	const o = (settings as {skillOverrides?: unknown}).skillOverrides;
	if (!o || typeof o !== 'object') return null;
	const v = (o as Record<string, unknown>)[name];
	return typeof v === 'string' && (OVERRIDE_VALUES as readonly string[]).includes(v) ? (v as OverrideValue) : null;
};

/** The value Claude Code applies: local settings beat project settings, which beat user settings. */
export function effectiveOverride(name: string, layers: OverrideLayers): {value: OverrideValue; from: 'local' | 'project' | 'user' | null} {
	for (const from of ['local', 'project', 'user'] as const) {
		const v = overrideOf(layers[from], name);
		if (v) return {value: v, from};
	}
	return {value: 'on', from: null};
}

/** "off" and "user-invocable-only" hide the skill from Claude; "name-only" still lists it. */
export const isEnabled = (v: OverrideValue): boolean => v === 'on' || v === 'name-only';

/**
 * The local settings object after switching one skill on or off. Off writes "off". On removes the local entry, unless
 * project or user settings would still hide it: then it writes "on", which wins over them.
 */
export function withOverride(local: Record<string, unknown>, name: string, enabled: boolean, lower: OverrideLayers): Record<string, unknown> {
	const next: Record<string, unknown> = {...local};
	const raw = next.skillOverrides;
	const overrides: Record<string, unknown> = raw && typeof raw === 'object' && !Array.isArray(raw) ? {...(raw as Record<string, unknown>)} : {};
	if (!enabled) overrides[name] = 'off';
	else {
		delete overrides[name];
		if (!isEnabled(effectiveOverride(name, {project: lower.project, user: lower.user}).value)) overrides[name] = 'on';
	}
	if (Object.keys(overrides).length) next.skillOverrides = overrides;
	else delete next.skillOverrides;
	return next;
}

// ---------------------------------------------------------------- GitHub

export type GithubRef = {owner: string; repo: string; /** Branch, tag or commit and path, still joined: refs may hold "/". */ rest: string[]; kind: 'root' | 'tree' | 'blob'};

const GH_PART = /^[A-Za-z0-9_.-]{1,100}$/;

/**
 * A link to a GitHub repository, a folder in it, or its SKILL.md:
 * github.com/o/r · github.com/o/r/tree/<ref>/<path> · github.com/o/r/blob/<ref>/<path>/SKILL.md · o/r.
 */
export function parseGithubUrl(input: string): GithubRef | null {
	let text = input.trim();
	if (!text || text.length > 500) return null;
	if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(text)) text = `https://github.com/${text}`;
	if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
	let u: URL;
	try {
		u = new URL(text);
	} catch {
		return null;
	}
	if (!/^(www\.)?github\.com$/i.test(u.hostname) || u.username || u.password || u.port) return null;
	const parts = u.pathname.split('/').filter(Boolean).map((p) => {
		try {
			return decodeURIComponent(p);
		} catch {
			return '\u0000';
		}
	});
	if (parts.length < 2) return null;
	const [owner, repoRaw, kind, ...rest] = parts;
	const repo = repoRaw.replace(/\.git$/i, '');
	if (!GH_PART.test(owner) || !GH_PART.test(repo) || repo === '.' || repo === '..') return null;
	if (!kind) return {owner, repo, rest: [], kind: 'root'};
	if ((kind !== 'tree' && kind !== 'blob') || rest.length === 0) return null;
	if (rest.some((p) => !p || p === '.' || p === '..' || /[\u0000-\u001f\\]/.test(p))) return null;
	return {owner, repo, rest, kind};
}

/** A path inside the repository that is safe to write under the skill folder on Windows and elsewhere. */
export function safeRelPath(path: string): boolean {
	if (!path || path.length > 300 || path.startsWith('/')) return false;
	return path.split('/').every(
		(seg) =>
			seg.length > 0 &&
			seg !== '.' &&
			seg !== '..' &&
			!/[\u0000-\u001f<>:"\\|?*]/.test(seg) &&
			!/[. ]$/.test(seg) &&
			!/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(seg),
	);
}

export type TreeEntry = {path: string; type: string; mode?: string; size?: number};

/** Folders under `base` that hold a real SKILL.md (a symlink is never copied), without skills nested inside another found skill. */
export function skillDirs(tree: TreeEntry[], base: string): string[] {
	const prefix = base ? `${base}/` : '';
	const dirs = tree
		.filter((e) => e.type === 'blob' && e.mode !== '120000' && (e.path === `${prefix}SKILL.md` || (e.path.startsWith(prefix) && e.path.endsWith('/SKILL.md'))))
		.map((e) => e.path.slice(0, -'SKILL.md'.length).replace(/\/$/, ''))
		.sort((a, b) => a.length - b.length || a.localeCompare(b));
	const kept: string[] = [];
	for (const d of dirs) if (!kept.some((k) => k === '' || d.startsWith(`${k}/`))) kept.push(d);
	return kept;
}

export const INSTALL_LIMITS = {files: 200, bytes: 10 * 1024 * 1024, fileBytes: 5 * 1024 * 1024, candidates: 30};

/** Files of one skill folder: what will be written, and what was left out (links, submodules). */
export function skillFiles(tree: TreeEntry[], dir: string): {files: TreeEntry[]; skipped: string[]} {
	const prefix = dir ? `${dir}/` : '';
	const files: TreeEntry[] = [];
	const skipped: string[] = [];
	for (const e of tree) {
		if (!e.path.startsWith(prefix)) continue;
		const rel = e.path.slice(prefix.length);
		if (e.type === 'tree') continue;
		if (e.type !== 'blob' || e.mode === '120000' || !safeRelPath(rel) || rel === '.mg-source.json') skipped.push(rel);
		else files.push({...e, path: rel});
	}
	return {files, skipped};
}

/** What deserves a second look before installing: the reasons are shown to the creator as they are. */
export type SkillRisk = {kind: 'tools' | 'scripts' | 'shell' | 'hooks' | 'skipped' | 'shadow'; text: string};

const SCRIPT_EXT = /\.(sh|bash|zsh|ps1|psm1|bat|cmd|py|js|mjs|cjs|ts|rb|pl|exe|dll|so|dylib|jar|vbs)$/i;

export function skillRisks(fm: Frontmatter, body: string, files: TreeEntry[], skipped: string[]): SkillRisk[] {
	const risks: SkillRisk[] = [];
	const tools = (fm['allowed-tools'] ?? '').trim();
	if (tools) risks.push({kind: 'tools', text: `Разрешает себе без вопросов: ${tools}`});
	const scripts = files.filter((f) => SCRIPT_EXT.test(f.path)).map((f) => f.path);
	if (scripts.length) risks.push({kind: 'scripts', text: `Содержит программы: ${scripts.slice(0, 6).join(', ')}${scripts.length > 6 ? ` и ещё ${scripts.length - 6}` : ''}`});
	if (/!`[^`]+`/.test(body) || /^```!/m.test(body)) risks.push({kind: 'shell', text: 'Запускает команды в момент загрузки скилла, без подтверждения'});
	if (fm.hooks) risks.push({kind: 'hooks', text: 'Добавляет свои хуки'});
	if (skipped.length) risks.push({kind: 'skipped', text: `Не будут скопированы (ссылки или странные имена): ${skipped.slice(0, 4).join(', ')}`});
	return risks;
}

/** One skill found by the preview: everything the creator sees before saying «Установить». */
export type SkillCandidate = {
	dir: string;
	name: string | null;
	description: string;
	allowedTools: string | null;
	manualOnly: boolean;
	files: number;
	bytes: number;
	risks: SkillRisk[];
	/** Why it cannot be installed as is (bad name, taken, too big), or null. */
	blocked: string | null;
	/** SKILL.md as text, cut to a readable length. */
	skillMd: string;
};

export type SkillPreview = {owner: string; repo: string; ref: string; sha: string; url: string; candidates: SkillCandidate[]; more: number};
