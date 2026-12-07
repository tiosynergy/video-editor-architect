import 'server-only';
import {spawn, type ChildProcess} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import type {JobStatus, JobView} from '@/lib/shared/types';
import {LOGIN_HINT, needsLogin} from '@/lib/shared/claude-auth';
import {claudeLines, claudeResult, spawnClaude} from './claude';
import type {CheckedCommand} from './commands';
import {repoRoot} from './root';

const MAX_LOG_LINES = 2000;
const MAX_JOBS_KEPT = 50;

/** prompt: a word edit for the local Claude Code (lib/server/claude.ts) instead of a reel.ts command. */
/** A skill run (lib/server/skill-adapters.ts) also gives its own claude arguments, folder and result file. */
type ClaudeRun = {claudeArgs: string[]; cwd: string; resultFile: string};
type Job = JobView & {log: string[]; child: ChildProcess | null; heavy: boolean; prompt: string | null; after: string | null; run: ClaudeRun | null};
type Listener = (event: {type: 'line'; line: string} | {type: 'status'; job: JobView}) => void;

type Store = {jobs: Job[]; listeners: Map<string, Set<Listener>>};

/** Jobs live in memory; this file keeps their record so a restart can say which ones it cut off. */
export function jobsFile(): string {
	return join(repoRoot(), 'projects', '_logs', 'mg-studio-jobs.json');
}

const SAVED_LOG_LINES = 200;
export const INTERRUPTED_LINE = 'Прервано: сервер MG-Studio остановили или перезапустили, пока задача шла. Запусти её снова.';

/** Reads the saved jobs; the ones that were queued or running when the server stopped become "interrupted". */
function restore(): Job[] {
	let saved: unknown;
	try {
		saved = JSON.parse(readFileSync(jobsFile(), 'utf8'));
	} catch {
		return [];
	}
	const list = Array.isArray((saved as {jobs?: unknown})?.jobs) ? ((saved as {jobs: unknown[]}).jobs as (JobView & {log?: unknown})[]) : [];
	const now = new Date().toISOString();
	return list
		.filter((j) => j && typeof j.id === 'string' && typeof j.command === 'string' && Array.isArray(j.args))
		.map((j) => {
			const log = Array.isArray(j.log) ? j.log.map(String) : [];
			const cut = j.status === 'queued' || j.status === 'running';
			if (cut) log.push(INTERRUPTED_LINE);
			return {
				id: j.id,
				command: j.command,
				args: j.args.map(String),
				label: String(j.label ?? j.command),
				slug: typeof j.slug === 'string' ? j.slug : null,
				status: cut ? 'interrupted' : j.status,
				exitCode: typeof j.exitCode === 'number' ? j.exitCode : null,
				createdAt: String(j.createdAt ?? now),
				startedAt: typeof j.startedAt === 'string' ? j.startedAt : null,
				endedAt: cut ? now : typeof j.endedAt === 'string' ? j.endedAt : null,
				stage: typeof j.stage === 'string' ? j.stage : null,
				logTail: [],
				log,
				child: null,
				heavy: false,
				prompt: null,
				after: typeof j.after === 'string' ? j.after : null,
				run: null,
			} satisfies Job;
		});
}

function save(): void {
	try {
		const file = jobsFile();
		mkdirSync(dirname(file), {recursive: true});
		const jobs = getStore().jobs.map((j) => ({...view(j), logTail: undefined, log: j.log.slice(-SAVED_LOG_LINES)}));
		writeFileSync(`${file}.tmp`, JSON.stringify({jobs}, null, 1));
		renameSync(`${file}.tmp`, file);
	} catch {
		// The record is a convenience: never let it break a job.
	}
}

// One store per server process (survives hot reload in dev). Created on first use, from the saved record.
const g = globalThis as unknown as {__mgStudioJobs?: Store};
function getStore(): Store {
	if (!g.__mgStudioJobs) {
		g.__mgStudioJobs = {jobs: restore(), listeners: new Map()};
		if (g.__mgStudioJobs.jobs.length > 0) save();
	}
	return g.__mgStudioJobs;
}

const view = (j: Job): JobView => ({
	id: j.id,
	command: j.command,
	args: j.args,
	label: j.label,
	slug: j.slug,
	status: j.status,
	exitCode: j.exitCode,
	createdAt: j.createdAt,
	startedAt: j.startedAt,
	endedAt: j.endedAt,
	stage: j.stage,
	logTail: j.log.slice(-12),
	after: j.after,
});

function emit(job: Job, event: Parameters<Listener>[0]): void {
	const store = getStore();
	for (const l of store.listeners.get(job.id) ?? []) l(event);
	for (const l of store.listeners.get('*') ?? []) l(event);
}

function setStatus(job: Job, status: JobStatus, exitCode: number | null = job.exitCode): void {
	job.status = status;
	job.exitCode = exitCode;
	if (status === 'running') job.startedAt = new Date().toISOString();
	if (status === 'done' || status === 'failed' || status === 'cancelled') job.endedAt = new Date().toISOString();
	save();
	emit(job, {type: 'status', job: view(job)});
}

/** Lines the CLI prints when a stage starts ("▶ transcripción") become the job's visible stage. */
const STAGE_LINE = /^\s*▶\s*(.+)$/;

function pushLine(job: Job, line: string): void {
	const clean = line.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');
	if (clean.trim() === '') return;
	job.log.push(clean);
	if (job.log.length > MAX_LOG_LINES) job.log.splice(0, job.log.length - MAX_LOG_LINES);
	const m = STAGE_LINE.exec(clean);
	if (m) {
		job.stage = m[1].trim();
		emit(job, {type: 'status', job: view(job)});
	}
	emit(job, {type: 'line', line: clean});
}

function tsxCli(root: string): string {
	return join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
}

function start(job: Job): void {
	const root = repoRoot();
	const cli = tsxCli(root);
	if (job.prompt === null && !existsSync(cli)) {
		pushLine(job, `Не найден tsx в ${cli}. Следующий шаг: запусти npm install в корне репозитория.`);
		setStatus(job, 'failed', 1);
		pump();
		return;
	}
	setStatus(job, 'running');
	const child =
		job.prompt !== null
			? job.run
				? spawnClaude(job.run.cwd, job.prompt, job.run.claudeArgs)
				: spawnClaude(root, job.prompt)
			: spawn(process.execPath, [cli, join('tools', 'reel.ts'), job.command, ...job.args], {
					cwd: root,
					env: {...process.env, FORCE_COLOR: '0', NO_COLOR: '1'},
					windowsHide: true,
				});
	job.child = child;
	// Claude Code prints one JSON event per line (stream-json): turn them into readable lines.
	let answer: string | null = null;
	const outLine = (line: string) => {
		if (job.prompt === null) return pushLine(job, line);
		answer = claudeResult(line) ?? answer;
		claudeLines(line).forEach((l) => pushLine(job, l));
	};
	// "Not logged in" on stderr: say where to sign in (once), since the CLI's own advice (/login) does not apply here.
	let hinted = false;
	const errLine = (line: string) => {
		pushLine(job, line);
		if (job.prompt !== null && !hinted && needsLogin(line)) {
			hinted = true;
			pushLine(job, LOGIN_HINT);
		}
	};
	let carry = {out: '', err: ''};
	const onData = (key: 'out' | 'err') => (chunk: Buffer) => {
		const text = carry[key] + chunk.toString('utf8');
		const parts = text.split('\n');
		carry = {...carry, [key]: parts.pop() ?? ''};
		for (const p of parts) (key === 'out' ? outLine : errLine)(p);
	};
	child.stdout?.on('data', onData('out'));
	child.stderr?.on('data', onData('err'));
	child.on('error', (err) => {
		pushLine(job, job.prompt !== null ? `Не удалось запустить Claude Code (${err.message}). Следующий шаг: установи Claude Code и проверь, что команда claude работает в терминале.` : `Не удалось запустить: ${err.message}`);
	});
	child.on('close', (code) => {
		if (carry.out) outLine(carry.out);
		if (carry.err) errLine(carry.err);
		job.child = null;
		// A skill that answered but did not write its result file: its answer is the result.
		if (job.run && code === 0 && answer?.trim() && !existsSync(job.run.resultFile)) {
			try {
				writeFileSync(job.run.resultFile, answer, 'utf8');
				pushLine(job, 'Результат взят из ответа Claude (файла result.md не было).');
			} catch {
				// the run shows as failed: no result
			}
		}
		if (job.status !== 'cancelled') setStatus(job, code === 0 ? 'done' : 'failed', code ?? 1);
		pump();
	});
}

/** Why a job that waits for another one (after) will never start, or null while it can still start. */
function brokenChain(job: Job, store: Store): string | null {
	if (!job.after) return null;
	const parent = store.jobs.find((j) => j.id === job.after);
	if (!parent) return 'задача, которую она ждала, пропала из очереди';
	if (parent.status === 'failed') return `«${parent.label}» завершилась с ошибкой (код ${parent.exitCode ?? '?'})`;
	if (parent.status === 'cancelled') return `«${parent.label}» отменили`;
	if (parent.status === 'interrupted') return `«${parent.label}» прервалась`;
	return null;
}

/** Starts the next queued job. Heavy jobs (GPU, Chrome) never run in parallel with another heavy job. */
function pump(): void {
	const store = getStore();
	// A job that waits for another one runs only after it ends well; otherwise it is cancelled, with the reason in its log.
	for (const job of store.jobs.filter((j) => j.status === 'queued')) {
		const broken = brokenChain(job, store);
		if (!broken) continue;
		pushLine(job, `Не запущено: ${broken}. Эта задача запускается только после неё.`);
		setStatus(job, 'cancelled');
	}
	const running = store.jobs.filter((j) => j.status === 'running');
	for (const job of store.jobs.filter((j) => j.status === 'queued')) {
		if (job.after && store.jobs.find((j) => j.id === job.after)?.status !== 'done') continue;
		if (job.heavy && running.some((r) => r.heavy)) continue;
		if (job.slug && running.some((r) => r.slug === job.slug)) continue;
		start(job);
		running.push(job);
	}
}

/**
 * Keeps at most MAX_JOBS_KEPT jobs, dropping the oldest finished ones. A finished job that a waiting job depends on
 * (after) stays: without it pump() would take the chain as broken and cancel a job whose predecessor ended well.
 */
export function trimHistory(store: {jobs: {id: string; status: JobView['status']; after: string | null}[]}, keep = MAX_JOBS_KEPT): void {
	const awaited = new Set(store.jobs.filter((j) => j.status === 'queued' && j.after).map((j) => j.after));
	while (store.jobs.length > keep) {
		const i = store.jobs.findIndex((j) => j.status !== 'running' && j.status !== 'queued' && !awaited.has(j.id));
		if (i < 0) break;
		store.jobs.splice(i, 1);
	}
}

const sameWork = (j: Job, cmd: CheckedCommand & {prompt?: string}, after: string | null) =>
	j.after === after &&
	j.command === cmd.command && j.prompt === (cmd.prompt ?? null) && j.args.length === cmd.args.length && j.args.every((a, i) => a === cmd.args[i]);

/**
 * Queues a command. The same command with the same arguments already queued or running is not started twice.
 * `after`: the id of a job this one waits for; it starts only if that job ends with code 0, otherwise it is cancelled.
 */
export function enqueue(cmd: CheckedCommand & {prompt?: string} & Partial<ClaudeRun>, opts: {after?: string} = {}): JobView {
	const store = getStore();
	const after = opts.after ?? null;
	if (after !== null && !store.jobs.some((j) => j.id === after)) throw new Error('задача, после которой нужно запустить эту, не найдена: обновите страницу');
	const twin = store.jobs.find((j) => (j.status === 'queued' || j.status === 'running') && sameWork(j, cmd, after));
	if (twin) return {...view(twin), duplicate: true};
	const job: Job = {
		id: randomUUID(),
		command: cmd.command,
		args: cmd.args,
		label: cmd.label,
		slug: cmd.slug,
		status: 'queued',
		exitCode: null,
		createdAt: new Date().toISOString(),
		startedAt: null,
		endedAt: null,
		stage: null,
		logTail: [],
		log: [],
		child: null,
		heavy: cmd.heavy,
		prompt: cmd.prompt ?? null,
		after,
		run: cmd.prompt && cmd.claudeArgs && cmd.cwd && cmd.resultFile ? {claudeArgs: cmd.claudeArgs, cwd: cmd.cwd, resultFile: cmd.resultFile} : null,
	};
	store.jobs.push(job);
	trimHistory(store);
	save();
	emit(job, {type: 'status', job: view(job)});
	pump();
	return view(job);
}

export function listJobs(): JobView[] {
	return getStore().jobs.map(view).reverse();
}

export function getJob(id: string): (JobView & {log: string[]}) | null {
	const j = getStore().jobs.find((x) => x.id === id);
	return j ? {...view(j), log: [...j.log]} : null;
}

export function cancelJob(id: string): boolean {
	const j = getStore().jobs.find((x) => x.id === id);
	if (!j) return false;
	if (j.status === 'queued') {
		setStatus(j, 'cancelled');
		// The jobs waiting for it are cancelled too (and the next free job may start).
		pump();
		return true;
	}
	if (j.status === 'running' && j.child) {
		setStatus(j, 'cancelled');
		j.child.kill();
		return true;
	}
	return false;
}

export function subscribe(id: string | '*', listener: Listener): () => void {
	const store = getStore();
	const set = store.listeners.get(id) ?? new Set<Listener>();
	set.add(listener);
	store.listeners.set(id, set);
	return () => {
		set.delete(listener);
		if (set.size === 0) store.listeners.delete(id);
	};
}

/** Runs a command and waits for its output (for quick reads like `validate --json`), outside the queue. */
export function runAndCollect(command: string, args: string[], timeoutMs = 60_000): Promise<{code: number; stdout: string; stderr: string}> {
	return runScript(join('tools', 'reel.ts'), [command, ...args], timeoutMs);
}

/** Runs a TypeScript file of the repository with the root tsx (cwd = repository root) and collects its output. */
export function runScript(script: string, args: string[], timeoutMs = 60_000): Promise<{code: number; stdout: string; stderr: string}> {
	const root = repoRoot();
	return new Promise((resolve) => {
		const child = spawn(process.execPath, [tsxCli(root), script, ...args], {
			cwd: root,
			env: {...process.env, FORCE_COLOR: '0', NO_COLOR: '1'},
			windowsHide: true,
		});
		let stdout = '';
		let stderr = '';
		const timer = setTimeout(() => child.kill(), timeoutMs);
		child.stdout.on('data', (c: Buffer) => (stdout += c.toString('utf8')));
		child.stderr.on('data', (c: Buffer) => (stderr += c.toString('utf8')));
		child.on('error', (e) => {
			clearTimeout(timer);
			resolve({code: 1, stdout, stderr: stderr + e.message});
		});
		child.on('close', (code) => {
			clearTimeout(timer);
			resolve({code: code ?? 1, stdout, stderr});
		});
	});
}
