import 'server-only';
import {spawn, type ChildProcess} from 'node:child_process';
import type {CheckedCommand} from './commands';
import {MAX_REQUEST} from '@/lib/shared/limits';
import {isValidSlug} from './root';
import {LOGIN_HINT, needsLogin} from '@/lib/shared/claude-auth';
import {killTree, PROBE_TIMEOUT_MS} from './claude-auth';

/**
 * Word edits («опусти стикер ниже») go to the creator's own Claude Code, headless (`claude -p`), with the
 * repository's /adjust skill. The request text goes on stdin, never on the command line: the arguments below are
 * constants, so running through a shell (needed for claude.cmd on Windows) cannot be injected.
 * Tools are limited to file edits and the CLI steps /adjust needs; anything else is denied (no prompts in -p).
 */
export const CLAUDE_TOOLS = [
	'Read',
	'Edit',
	'Write',
	'Glob',
	'Grep',
	'Skill',
	'Bash(npx tsx tools/adjust.ts:*)',
	'Bash(npx tsx tools/render.ts:*)',
	'Bash(npx tsx tools/qa.ts:*)',
	'Bash(npx tsx tools/sfx/pick.ts:*)',
	// Before the first version a word edit changes director-notes.json and runs the director again.
	'Bash(npx tsx tools/director.ts:*)',
	'Bash(ls:*)',
];

export const CLAUDE_ARGS = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--allowedTools', ...CLAUDE_TOOLS];

const bin = () => process.env.CLAUDE_BIN || 'claude';

export {MAX_REQUEST};

/** Cleans the creator's request: no control characters, no runs of spaces. Its length is checked by claudeJob. */
export function cleanRequest(text: string): string {
	return text
		.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ')
		.replace(/[ \t]+/g, ' ')
		.trim();
}

export function adjustPrompt(slug: string, version: number, request: string): string {
	return [
		`Выполни скилл /adjust (.claude/skills/adjust/SKILL.md) для проекта projects/${slug}, последняя версия v${version}.`,
		`Правка автора: «${request}»`,
		'Ты работаешь без собеседника, из интерфейса MG-Studio: не задавай вопросов. Если правку можно понять по-разному, выбери самое вероятное прочтение и назови его.',
		'Не делай git-коммитов и не трогай версии, которые уже есть. Отрендери новую версию (render и qa), как написано в скилле.',
		'В конце коротко по-русски: что изменил (с числами) и номер новой версии.',
	].join('\n');
}

/** Before edit-v1.json exists there is nothing to version: the edit goes to the director's notes, and the director runs again. */
export function directionPrompt(slug: string, request: string): string {
	return [
		`Проект projects/${slug} ещё на этапе режиссуры: версии edit-vN.json нет. Правку внеси в projects/${slug}/director-notes.json`,
		'(форма: tools/lib/director/plan.ts → NotasEsquema; titular, tarjetas_forzadas, stickers_forzados, inserts, quitar по тексту), остальные ключи файла не трогай.',
		`Правка автора: «${request}»`,
		`Потом запусти npx tsx tools/director.ts ${slug} и проверь, что он закончился без ошибок.`,
		'Ты работаешь без собеседника, из интерфейса MG-Studio: не задавай вопросов. Если правку можно понять по-разному, выбери самое вероятное прочтение и назови его.',
		'Не делай git-коммитов, не правь direction.json руками и не трогай другие проекты.',
		'В конце коротко по-русски: что изменил в заметках режиссёра.',
	].join('\n');
}

/** A word edit of version `version`, or of the director's work when `version` is null (no edit-v1.json yet). */
export function claudeJob(slug: string, version: number | null, request: string): CheckedCommand & {prompt: string} {
	if (!isValidSlug(slug)) throw new Error(`неверный slug: ${slug}`);
	if (version !== null && (!Number.isInteger(version) || version < 1)) throw new Error('нет версии, которую можно править');
	const text = cleanRequest(request);
	if (text.length < 3) throw new Error('опиши правку словами');
	// A longer request is refused, never cut: a cut one would lose the end of a new text and the change would be gone.
	if (text.length > MAX_REQUEST) throw new Error(`правка длиннее ${MAX_REQUEST} символов (${text.length}): разделите её на части`);
	if (version === null) return {command: 'claude-adjust', args: [slug, 'direccion'], heavy: true, label: 'Правка словами', slug, prompt: directionPrompt(slug, text)};
	return {command: 'claude-adjust', args: [slug, `v${version}`], heavy: true, label: 'Правка словами', slug, prompt: adjustPrompt(slug, version, text)};
}

/** Windows runs claude.cmd through cmd.exe, which splits on spaces: quote the (constant) arguments there. */
export const shellArgs = (args: readonly string[], win = process.platform === 'win32'): string[] => (win ? args.map((a) => (/[\s()*&|<>^]/.test(a) ? `"${a}"` : a)) : [...args]);

export function spawnClaude(cwd: string, prompt: string, args: readonly string[] = CLAUDE_ARGS): ChildProcess {
	const child = spawn(bin(), shellArgs(args), {cwd, env: {...process.env, FORCE_COLOR: '0', NO_COLOR: '1', PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8'}, windowsHide: true, shell: process.platform === 'win32'});
	child.stdin?.end(prompt, 'utf8');
	return child;
}

type Block = {type?: string; text?: string; name?: string; input?: Record<string, unknown>};
/** The final answer of a stream-json run (the `result` event), or null for any other line. */
export function claudeResult(raw: string): string | null {
	try {
		const e = JSON.parse(raw) as StreamEvent;
		return e.type === 'result' && !e.is_error && typeof e.result === 'string' ? e.result : null;
	} catch {
		return null;
	}
}

type StreamEvent = {type?: string; subtype?: string; message?: {content?: Block[] | string}; result?: string; is_error?: boolean; total_cost_usd?: number; num_turns?: number};

const short = (v: unknown, n = 90) => {
	const s = typeof v === 'string' ? v : JSON.stringify(v ?? '');
	return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};

function toolLine(b: Block): string {
	const i = b.input ?? {};
	const what = i.command ?? i.file_path ?? i.pattern ?? i.skill ?? '';
	return `▶ ${b.name ?? 'инструмент'}${what ? ` ${short(what)}` : ''}`;
}

/** One line of `--output-format stream-json` → the lines to show in the job log ("▶ …" lines become the stage). */
export function claudeLines(raw: string): string[] {
	let e: StreamEvent;
	try {
		e = JSON.parse(raw) as StreamEvent;
	} catch {
		return raw.trim() ? [raw] : [];
	}
	if (e.type === 'system' && e.subtype === 'init') return ['Claude Code запущен'];
	if (e.type === 'assistant' && Array.isArray(e.message?.content)) {
		return e.message.content.flatMap((b) => (b.type === 'text' && b.text ? b.text.split('\n') : b.type === 'tool_use' ? [toolLine(b)] : []));
	}
	if (e.type === 'result') {
		const cost = typeof e.total_cost_usd === 'number' ? ` · ${e.num_turns ?? '?'} шагов · $${e.total_cost_usd.toFixed(2)}` : '';
		const text = e.result ?? '';
		return [`Итог${e.is_error ? ' (ошибка)' : ''}${cost}:`, ...text.split('\n'), ...(e.is_error && needsLogin(text) ? [LOGIN_HINT] : [])];
	}
	return [];
}

const VERSION_TTL_MS = 10 * 60_000;
const vg = globalThis as typeof globalThis & {__mgClaudeVersion?: {version: string; at: number}};

/**
 * `claude --version`: the version, or null when Claude Code is not installed / not on PATH, and whether it ran out of
 * time instead (then null means "unknown"). A version found is remembered for ten minutes: Claude Code can take tens of
 * seconds to start on a busy computer, and the Settings page and «Правка словами» ask often.
 */
export async function probeVersion(timeoutMs = PROBE_TIMEOUT_MS, now = Date.now()): Promise<{version: string | null; timedOut: boolean}> {
	const cached = vg.__mgClaudeVersion;
	if (cached && now - cached.at < VERSION_TTL_MS) return {version: cached.version, timedOut: false};
	const r = await new Promise<{version: string | null; timedOut: boolean}>((resolve) => {
		let out = '';
		let timedOut = false;
		let child: ChildProcess;
		try {
			child = spawn(bin(), ['--version'], {windowsHide: true, shell: process.platform === 'win32'});
		} catch {
			resolve({version: null, timedOut});
			return;
		}
		// On Windows the CLI runs under cmd.exe: kill the whole tree, or claude.exe is left running.
		const timer = setTimeout(() => {
			timedOut = true;
			killTree(child);
		}, timeoutMs);
		child.stdout?.on('data', (c: Buffer) => (out += c.toString('utf8')));
		child.on('error', () => {
			clearTimeout(timer);
			resolve({version: null, timedOut});
		});
		child.on('close', (code) => {
			clearTimeout(timer);
			resolve({version: !timedOut && code === 0 && out.trim() ? out.trim().split('\n')[0]! : null, timedOut});
		});
	});
	if (r.version) vg.__mgClaudeVersion = {version: r.version, at: now};
	else if (!r.timedOut) delete vg.__mgClaudeVersion;
	return r;
}

/** `claude --version`, or null when Claude Code is not installed, not on PATH or did not answer. */
export async function claudeVersion(timeoutMs = PROBE_TIMEOUT_MS): Promise<string | null> {
	return (await probeVersion(timeoutMs)).version;
}

/** Forgets the remembered version (after «Проверить снова», so a removed Claude Code shows as removed). */
export function forgetVersion(): void {
	delete vg.__mgClaudeVersion;
}
