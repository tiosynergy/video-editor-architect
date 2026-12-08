import 'server-only';
import {createHash, randomBytes} from 'node:crypto';
import {existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {
	adapterArgs,
	adapterPrompt,
	inputFile,
	parseAdapter,
	PRESETS,
	RESULT_FILE,
	RUN_ID,
	stageOpen,
	type AdapterInput,
	type AdapterListing,
	type AdapterStatus,
	type ReelSkills,
	type SkillAdapter,
	type SkillRun,
	type SkillRunStatus,
} from '@/lib/shared/skill-adapter';
import {isSkillName, REQUIRED_SKILLS} from '@/lib/shared/skills';
import {parseProposedText} from '@/lib/shared/text';
import {approvedTextOf} from './approved-text';
import type {CheckedCommand} from './commands';
import {getJob} from './jobs';
import {isInside, isValidSlug, projectDir, repoRoot} from './root';
import {claudeHome, personalDir} from './skills';

/**
 * Skill adapters (lib/shared/skill-adapter.ts) live next to the creator's skills, per computer:
 * ~/.claude/mg-studio/adapters/<skill>.json. A run of a skill in a reel gets its own folder
 * projects/<slug>/skills/runs/<id>/ with only the inputs the adapter names; `claude -p` runs there, so
 * acceptEdits lets it write nowhere else. «Применить» copies the result to projects/<slug>/skills/<skill>.md.
 */

export const adaptersDir = (): string => join(claudeHome(), 'mg-studio', 'adapters');
const adapterFile = (skill: string): string => join(adaptersDir(), `${skill}.json`);

export const pythonCmd = (win = process.platform === 'win32'): string => process.env.MG_PYTHON || (win ? 'python' : 'python3');

function readJson(file: string): unknown {
	try {
		return JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));
	} catch {
		return null;
	}
}

function writeJson(file: string, value: unknown): void {
	mkdirSync(join(file, '..'), {recursive: true});
	const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
	writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
	renameSync(tmp, file);
}

/** The folder of an installed skill: personal first (it wins in Claude Code), then the repository's. */
export function skillDir(skill: string): string | null {
	if (!isSkillName(skill)) return null;
	for (const root of [personalDir(), join(repoRoot(), '.claude', 'skills')]) {
		const dir = join(root, skill);
		if (isInside(root, dir) && existsSync(join(dir, 'SKILL.md'))) return dir;
	}
	return null;
}

const SKILL_HASH_LIMIT = 5000;

/**
 * Fingerprint of a skill folder (names and contents of its files, MG-Studio's own .mg-source.json left out).
 * Throws when the folder (with what its links lead to) is too big to watch: such a skill cannot be connected.
 */
export function skillHash(dir: string): string {
	const h = createHash('sha256');
	let entries = 0;
	// Every depth counts (an approved script may import a deep helper). A link counts by its target and by what is
	// behind it: a linked file by its contents, a linked folder walked like any other (code imported through it can
	// change). `chain` holds the real paths above, so a link back up is a cycle and is not walked again.
	const walk = (d: string, prefix: string, chain: Set<string>) => {
		for (const name of readdirSync(d).sort()) {
			if (name === '.mg-source.json' || name === '__pycache__') continue;
			if (++entries > SKILL_HASH_LIMIT) throw new Error(`в папке скилла больше ${SKILL_HASH_LIMIT} файлов (вместе со ссылками): MG-Studio не может за ними уследить`);
			const full = join(d, name);
			const st = lstatSync(full);
			if (st.isSymbolicLink()) {
				h.update(`${prefix}${name}\0link\0`);
				let target: ReturnType<typeof statSync> | null = null;
				try {
					h.update(readlinkSync(full));
					target = statSync(full);
				} catch {
					h.update('\0broken');
				}
				if (target?.isFile()) h.update('\0').update(readFileSync(full));
				else if (target?.isDirectory()) {
					const real = realpathSync(full);
					if (chain.has(real)) h.update('\0cycle');
					else walk(full, `${prefix}${name}/`, new Set([...chain, real]));
				}
				h.update('\0');
			} else if (st.isDirectory()) walk(full, `${prefix}${name}/`, new Set([...chain, realpathSync(full)]));
			// Every file counts, whatever its size (the installer allows up to 5 MiB): a changed script must ask again.
			else h.update(`${prefix}${name}\0`).update(readFileSync(full)).update('\0');
		}
	};
	walk(dir, '', new Set([realpathSync(dir)]));
	return h.digest('hex').slice(0, 16);
}

/** Python scripts at the top of a skill folder, real files only (a link may point anywhere): what an adapter may allow. */
export function skillScripts(dir: string): string[] {
	try {
		return readdirSync(dir).filter((n) => /\.py$/.test(n) && lstatSync(join(dir, n)).isFile()).sort();
	} catch {
		return [];
	}
}

function loadAdapter(skill: string): SkillAdapter | null {
	const raw = readJson(adapterFile(skill));
	if (!raw) return null;
	try {
		return parseAdapter(raw);
	} catch {
		return null;
	}
}

function statusOf(a: SkillAdapter): AdapterStatus {
	const dir = skillDir(a.skill);
	if (!dir) return 'missing';
	let now: string | null = null;
	try {
		now = skillHash(dir);
	} catch {
		// too big to fingerprint: it cannot run until it is checked again
	}
	return a.skillHash && a.skillHash === now ? 'connected' : 'changed';
}

function allAdapters(): SkillAdapter[] {
	let names: string[];
	try {
		names = readdirSync(adaptersDir());
	} catch {
		return [];
	}
	return names
		.map((n) => /^([a-z0-9][a-z0-9-]{0,63})\.json$/.exec(n)?.[1])
		.filter((n): n is string => !!n)
		.map(loadAdapter)
		.filter((a): a is SkillAdapter => a !== null)
		.sort((a, b) => a.title.localeCompare(b.title, 'ru'));
}

const titleOf = (skill: string): string => loadAdapter(skill)?.title ?? `/${skill}`;

/** Where each skill's result was applied: every reel's skills/applied.json. */
function appliedIndex(): Map<string, {slug: string; at: string}[]> {
	const out = new Map<string, {slug: string; at: string}[]>();
	let slugs: string[];
	try {
		slugs = readdirSync(join(repoRoot(), 'projects'));
	} catch {
		return out;
	}
	for (const slug of slugs) {
		if (!isValidSlug(slug)) continue;
		const applied = readApplied(slug);
		for (const [skill, a] of Object.entries(applied)) out.set(skill, [...(out.get(skill) ?? []), {slug, at: a.at}]);
	}
	return out;
}

export function listAdapters(): AdapterListing {
	const index = appliedIndex();
	const adapters = allAdapters();
	const connected = new Set(adapters.map((a) => a.skill));
	return {
		adapters: adapters.map((a) => ({...a, status: statusOf(a), appliedIn: (index.get(a.skill) ?? []).sort((x, y) => y.at.localeCompare(x.at))})),
		presets: PRESETS.filter((p) => !connected.has(p.skill) && skillDir(p.skill) !== null),
		python: pythonCmd(),
		dir: adaptersDir(),
	};
}

/** «Подключить»: the creator approved this adapter for the skill as it is now. */
export function saveAdapter(raw: unknown, now = new Date()): SkillAdapter {
	const a = parseAdapter(raw);
	if (REQUIRED_SKILLS.has(a.skill)) throw new Error(`/${a.skill} уже встроен в MG-Studio («Правка словами»)`);
	const dir = skillDir(a.skill);
	if (!dir) throw new Error(`скилл /${a.skill} не установлен: сначала поставьте его выше, из GitHub`);
	const present = new Set(skillScripts(dir));
	const missing = a.scripts.filter((s) => !present.has(s));
	if (missing.length) throw new Error(`в папке скилла нет: ${missing.join(', ')}`);
	const preset = PRESETS.find((p) => p.skill === a.skill);
	const same = !!preset && JSON.stringify({...preset}) === JSON.stringify({skill: a.skill, title: a.title, summary: a.summary, stage: a.stage, inputs: a.inputs, output: a.output, scripts: a.scripts, command: a.command});
	const saved: SkillAdapter = {...a, skillHash: skillHash(dir), approvedAt: now.toISOString(), fromPreset: same};
	writeJson(adapterFile(a.skill), saved);
	return saved;
}

/** «Отключить от MG-Studio»: the adapter file goes; the skill itself and the reels' results stay. */
export function removeAdapter(skill: string): void {
	if (!isSkillName(skill)) throw new Error(`неверное имя скилла: ${skill}`);
	const file = adapterFile(skill);
	if (existsSync(file)) rmSync(file);
}

// ---------------------------------------------------------------- a reel's runs

const skillsRoot = (slug: string) => join(projectDir(slug), 'skills');
const runsRoot = (slug: string) => join(skillsRoot(slug), 'runs');
type RunMeta = {id: string; skill: string; title: string; at: string; jobId: string | null; request: string; status?: 'applied' | 'rejected'; appliedAt?: string};
type Applied = Record<string, {runId: string; at: string; title: string}>;

function readApplied(slug: string): Applied {
	const raw = readJson(join(skillsRoot(slug), 'applied.json'));
	return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Applied) : {};
}

function readText(file: string): string | null {
	try {
		return readFileSync(file, 'utf8');
	} catch {
		return null;
	}
}

/** Text of the approved reel, its headline and the creator's profile (without the corpus/keys parts). */
function inputText(slug: string, input: AdapterInput, request: string, checkpoint: string | null): string {
	const dir = projectDir(slug);
	if (input === 'texto') {
		const t = approvedTextOf(dir);
		if (t?.trim()) return t;
		// Approved without changes: edit.ts writes no approved-text.txt, and the proposal is the approved text
		// (an approved-text.txt older than the proposal belongs to an earlier run and does not count).
		const approved = checkpoint !== null && checkpoint !== 'texto';
		const proposed = approved ? readText(join(dir, 'proposed-text.md')) : null;
		const script = proposed ? parseProposedText(proposed).script : '';
		if (!script.trim()) throw new Error('текст рилса ещё не утверждён: скиллу нечего читать');
		return script;
	}
	if (input === 'titular') {
		const versions = (() => {
			try {
				return readdirSync(dir).map((n) => /^edit-v(\d+)\.json$/.exec(n)?.[1]).filter(Boolean).map(Number).sort((a, b) => b - a);
			} catch {
				return [];
			}
		})();
		// The latest edit decides, also when it has no headline; the director's draft only before any edit.
		const latest = versions.map((v) => readJson(join(dir, `edit-v${v}.json`))).find((e) => e && typeof e === 'object');
		const source = (latest ?? readJson(join(dir, 'direction.json'))) as {titular?: {texto?: unknown} | null} | null;
		const t = source?.titular?.texto;
		return typeof t === 'string' && t.trim() ? t.replace(/\n/g, ' ') : '(заголовка нет)';
	}
	if (input === 'creador') {
		const c = (readJson(join(repoRoot(), 'creator.json')) ?? {}) as Record<string, unknown>;
		const pick = ['nombre', 'handle', 'plataforma', 'idioma', 'idioma_voz'];
		return JSON.stringify(Object.fromEntries(pick.filter((k) => k in c).map((k) => [k, c[k]])), null, 2);
	}
	if (input === 'peticion') return request.trim() || '(пожеланий нет)';
	const other = input.slice('resultado:'.length);
	const t = readText(join(skillsRoot(slug), `${other}.md`));
	if (!t?.trim()) throw new Error(`сначала примените результат «${titleOf(other)}»: этот скилл работает с ним`);
	return t;
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'z').toLowerCase();

/** Prepares a run folder and the job that runs the skill there. */
export function prepareRun(slug: string, skill: string, request: string, checkpoint: string | null, now = new Date()): {command: CheckedCommand & {prompt: string; claudeArgs: string[]; cwd: string; resultFile: string}; run: RunMeta} {
	if (!isValidSlug(slug)) throw new Error(`неверный slug: ${slug}`);
	const a = loadAdapter(skill);
	if (!a) throw new Error(`скилл /${skill} не подключён к MG-Studio: подключите его в «Настройки → Skills»`);
	if (a.stage === 'claude-code') throw new Error(`«${a.title}» работает только в Claude Code: скопируйте команду`);
	const status = statusOf(a);
	if (status === 'missing') throw new Error(`скилл /${skill} удалён с компьютера`);
	if (status === 'changed') throw new Error(`скилл /${skill} изменился после подключения: проверьте его в «Настройки → Skills»`);
	if (!stageOpen(a.stage, checkpoint)) throw new Error(`«${a.title}» работает с этапа «${a.stage}»`);
	const clean = request.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
	if (clean.length > 500) throw new Error('пожелание длиннее 500 символов');
	if (reelSkills(slug, checkpoint).runs.some((r) => r.skill === skill && r.status === 'running')) throw new Error(`«${a.title}» уже работает для этого рилса`);
	const inputs = a.inputs.map((i) => [i, inputText(slug, i, clean, checkpoint)] as const);
	// Every run gets a folder of its own, created exclusively: a retry in the same second never reuses an old one.
	mkdirSync(runsRoot(slug), {recursive: true});
	let id = '';
	let runDir = '';
	for (let n = 1; !runDir; n++) {
		if (n > 99) throw new Error('слишком много запусков за одну секунду: подождите и запустите ещё раз');
		const candidate = `${skill}-${stamp(now)}${n > 1 ? `-${n}` : ''}`;
		try {
			mkdirSync(join(runsRoot(slug), candidate));
			[id, runDir] = [candidate, join(runsRoot(slug), candidate)];
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
		}
	}
	for (const [i, text] of inputs) writeFileSync(join(runDir, inputFile(i)), text, 'utf8');
	const dir = skillDir(skill)!;
	const python = pythonCmd();
	const run: RunMeta = {id, skill, title: a.title, at: now.toISOString(), jobId: null, request: clean};
	writeJson(join(runDir, 'run.json'), run);
	return {
		run,
		command: {
			command: 'claude-skill',
			args: [slug, skill],
			heavy: false,
			label: a.title,
			slug,
			prompt: adapterPrompt(a, dir, python, titleOf),
			claudeArgs: adapterArgs(a, dir, python),
			cwd: runDir,
			resultFile: join(runDir, RESULT_FILE),
		},
	};
}

export function attachJob(slug: string, runId: string, jobId: string): void {
	const file = join(runDir(slug, runId), 'run.json');
	const meta = readJson(file) as RunMeta | null;
	if (meta) writeJson(file, {...meta, jobId});
}

function runDir(slug: string, runId: string): string {
	if (!RUN_ID.test(runId)) throw new Error('неверный запуск');
	const dir = join(runsRoot(slug), runId);
	if (!isInside(runsRoot(slug), dir)) throw new Error('неверный запуск');
	return dir;
}

function runOf(slug: string, id: string, applied?: Applied): SkillRun | null {
	let meta: RunMeta | null;
	try {
		meta = readJson(join(runDir(slug, id), 'run.json')) as RunMeta | null;
	} catch {
		return null;
	}
	if (!meta) return null;
	const result = readText(join(runDir(slug, id), RESULT_FILE));
	const job = meta.jobId ? getJob(meta.jobId) : null;
	const jobState = job?.status;
	let status: SkillRunStatus;
	if (meta.status === 'applied' && applied?.[meta.skill]?.runId !== id) status = 'replaced';
	else if (meta.status) status = meta.status;
	else if (jobState === 'queued' || jobState === 'running') status = 'running';
	// A job that failed, was cancelled or cut off may have left a half-done result: it is not offered.
	else if (jobState === 'failed' || jobState === 'cancelled' || jobState === 'interrupted') status = 'failed';
	else if (result?.trim()) status = 'ready';
	else status = 'failed';
	return {id, skill: meta.skill, title: meta.title, at: meta.at, jobId: meta.jobId, status, result: result?.trim() ? result : null, request: meta.request, appliedAt: meta.appliedAt ?? null};
}

export function reelSkills(slug: string, checkpoint: string | null): ReelSkills {
	const applied = readApplied(slug);
	let ids: string[] = [];
	try {
		ids = readdirSync(runsRoot(slug)).filter((n) => RUN_ID.test(n));
	} catch {
		// no runs yet
	}
	const runs = ids
		.map((id) => runOf(slug, id, applied))
		.filter((r): r is SkillRun => r !== null)
		.sort((a, b) => b.at.localeCompare(a.at))
		.slice(0, 30);
	return {
		available: allAdapters().map((a) => ({...a, status: statusOf(a), open: stageOpen(a.stage, checkpoint)})),
		runs,
		applied: Object.entries(applied).map(([skill, x]) => ({skill, title: x.title, runId: x.runId, at: x.at, file: `projects/${slug}/skills/${skill}.md`, text: readText(join(skillsRoot(slug), `${skill}.md`)) ?? ''})),
	};
}

/** «Применить»: the result becomes the reel's (projects/<slug>/skills/<skill>.md); the previous one is kept in its run. */
export function applyRun(slug: string, runId: string, now = new Date()): void {
	const run = runOf(slug, runId);
	if (!run) throw new Error('запуск не найден');
	if (run.status === 'running') throw new Error('скилл ещё работает');
	if (run.status !== 'ready' && run.status !== 'replaced') throw new Error('этот запуск не закончился успешно: его результат применить нельзя');
	if (!run.result) throw new Error('у этого запуска нет результата');
	writeFileSync(join(skillsRoot(slug), `${run.skill}.md`), run.result, 'utf8');
	const applied = readApplied(slug);
	applied[run.skill] = {runId, at: now.toISOString(), title: run.title};
	writeJson(join(skillsRoot(slug), 'applied.json'), applied);
	const file = join(runDir(slug, runId), 'run.json');
	writeJson(file, {...(readJson(file) as RunMeta), status: 'applied', appliedAt: now.toISOString()});
}

/** «Отклонить»: nothing of the reel changes; the run stays in the history as rejected. */
export function rejectRun(slug: string, runId: string): void {
	const run = runOf(slug, runId);
	if (!run) throw new Error('запуск не найден');
	if (run.status === 'running') throw new Error('скилл ещё работает');
	const file = join(runDir(slug, runId), 'run.json');
	writeJson(file, {...(readJson(file) as RunMeta), status: 'rejected'});
}
