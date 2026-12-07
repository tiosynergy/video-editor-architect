import 'server-only';
import {spawn, type ChildProcess} from 'node:child_process';
import {parseAuthStatus, type ClaudeAuth, type LoginKind, type LoginState} from '@/lib/shared/claude-auth';

/**
 * Signing the local Claude Code in from the Settings page. MG-Studio never sees a password or a key: it runs the
 * CLI's own `claude auth login`, which opens claude.ai (or the Anthropic Console) in the browser, where the creator
 * signs in however they like, Google included. The arguments are constants (cmd.exe needs a shell on Windows);
 * the only thing that comes from the page is the one-time code, which goes on stdin and is checked first.
 */
const bin = () => process.env.CLAUDE_BIN || 'claude';
const LOGIN_TIMEOUT_MS = 10 * 60_000;

export const LOGIN_ARGS: Record<LoginKind, readonly string[]> = {
	claudeai: ['auth', 'login', '--claudeai'],
	console: ['auth', 'login', '--console'],
};

/** Sign-in pages Claude Code opens. Anything else printed as a link is not shown. */
const SIGN_IN_HOSTS = [/(^|\.)claude\.ai$/, /(^|\.)claude\.com$/, /(^|\.)anthropic\.com$/];

/** The sign-in link from the CLI's output ("If the browser didn't open, visit: https://…"), if it is a real one. */
export function loginUrl(text: string): string | null {
	// Only a link followed by whitespace is complete: stdout can split it across chunks.
	for (const m of text.matchAll(/https:\/\/[^\s"'<>]+(?=\s)/g)) {
		try {
			const u = new URL(m[0]);
			if (u.protocol === 'https:' && SIGN_IN_HOSTS.some((h) => h.test(u.hostname))) return u.toString();
		} catch {
			// not a URL
		}
	}
	return null;
}

/** The code claude.ai shows after signing in, as "<code>#<state>". Nothing else goes to the CLI's stdin. */
export function cleanCode(text: string): string | null {
	const code = text.replace(/\s+/g, '');
	return code.length <= 2000 && /^[A-Za-z0-9_\-.~]+#[A-Za-z0-9_\-.~]+$/.test(code) ? code : null;
}

/** The CLI's last error line, without control characters and short enough for a notification. */
export function failureText(stderr: string): string {
	const lines = stderr
		.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
		.split('\n')
		.map((l) => l.replace(/[\u0000-\u001f\u007f]/g, ' ').trim())
		.filter(Boolean);
	const last = lines.find((l) => /^Login failed/i.test(l)) ?? lines.at(-1);
	return last ? last.slice(0, 300) : 'Claude Code не завершил вход.';
}

const spawnClaude = (args: readonly string[]): ChildProcess =>
	spawn(bin(), [...args], {env: {...process.env, FORCE_COLOR: '0', NO_COLOR: '1'}, windowsHide: true, shell: process.platform === 'win32'});

/** On Windows the CLI runs under cmd.exe: kill the whole tree, or claude.exe keeps waiting for a sign-in nobody sees. */
export function killTree(child: ChildProcess) {
	if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {windowsHide: true}).on('error', () => child.kill());
	else child.kill();
}

/**
 * How long a short Claude Code command may take. Claude Code starts slowly on a busy computer (measured on Windows with
 * many sessions open: 6 to 45 s for `--version` and `auth status`), so a short wait reported a working install as missing.
 */
export const PROBE_TIMEOUT_MS = 60_000;

/** Runs a short Claude Code command and returns its stdout and exit code (null code: it could not start). */
function runShort(args: readonly string[], timeoutMs = PROBE_TIMEOUT_MS): Promise<{out: string; err: string; code: number | null; timedOut: boolean}> {
	return new Promise((resolve) => {
		let out = '';
		let err = '';
		let timedOut = false;
		let child: ChildProcess;
		try {
			child = spawnClaude(args);
		} catch {
			resolve({out, err, code: null, timedOut});
			return;
		}
		const timer = setTimeout(() => {
			timedOut = true;
			killTree(child);
		}, timeoutMs);
		child.stdout?.on('data', (c: Buffer) => (out += c.toString('utf8')));
		child.stderr?.on('data', (c: Buffer) => (err += c.toString('utf8')));
		child.on('error', () => {
			clearTimeout(timer);
			resolve({out, err, code: null, timedOut});
		});
		child.on('close', (code) => {
			clearTimeout(timer);
			resolve({out, err, code: code ?? 1, timedOut});
		});
	});
}

/** Who Claude Code is signed in as (null when it is not installed or did not answer), and whether it ran out of time. */
export async function authProbe(): Promise<{auth: ClaudeAuth | null; timedOut: boolean}> {
	const r = await runShort(['auth', 'status', '--json']);
	return {auth: r.code === null || r.timedOut ? null : parseAuthStatus(r.out), timedOut: r.timedOut};
}

export async function authStatus(): Promise<ClaudeAuth | null> {
	return (await authProbe()).auth;
}

type Store = {state: LoginState; child: ChildProcess | null; timer: NodeJS.Timeout | null};
const g = globalThis as typeof globalThis & {__mgClaudeLogin?: Store};
const store = (): Store => (g.__mgClaudeLogin ??= {state: {state: 'idle'}, child: null, timer: null});

export const loginState = (): LoginState => store().state;

function finish(s: Store, state: LoginState) {
	if (s.timer) clearTimeout(s.timer);
	s.timer = null;
	s.child = null;
	s.state = state;
}

/** Starts `claude auth login`. One sign-in at a time: a second click while one waits returns the same one. */
export function startLogin(kind: LoginKind): LoginState {
	const s = store();
	if (s.child && s.state.state === 'waiting') return s.state;
	let child: ChildProcess;
	try {
		child = spawnClaude(LOGIN_ARGS[kind]);
	} catch (e) {
		finish(s, {state: 'failed', message: `Не удалось запустить Claude Code (${(e as Error).message}).`, at: Date.now()});
		return s.state;
	}
	s.child = child;
	s.state = {state: 'waiting', kind, url: null, codeSent: false, startedAt: Date.now()};
	let out = '';
	let err = '';
	child.stdout?.on('data', (c: Buffer) => {
		out += c.toString('utf8');
		const url = loginUrl(out);
		if (url && s.child === child && s.state.state === 'waiting' && !s.state.url) s.state = {...s.state, url};
	});
	child.stderr?.on('data', (c: Buffer) => (err += c.toString('utf8')));
	child.on('error', (e) => {
		if (s.child === child) finish(s, {state: 'failed', message: `Не удалось запустить Claude Code (${e.message}). Проверьте, что команда claude работает в терминале.`, at: Date.now()});
	});
	child.on('close', (code) => {
		if (s.child !== child) return;
		finish(s, code === 0 ? {state: 'done', at: Date.now()} : {state: 'failed', message: failureText(err || out), at: Date.now()});
	});
	s.timer = setTimeout(() => {
		if (s.child === child) {
			killTree(child);
			finish(s, {state: 'failed', message: 'Вход не завершён за 10 минут. Нажмите «Войти» ещё раз.', at: Date.now()});
		}
	}, LOGIN_TIMEOUT_MS);
	return s.state;
}

/** Passes the code from the claude.ai page to the waiting `claude auth login`. */
export function submitCode(text: string): LoginState {
	const s = store();
	if (!s.child || s.state.state !== 'waiting') throw new Error('вход не запущен: нажмите «Войти»');
	const code = cleanCode(text);
	if (!code) throw new Error('это не похоже на код со страницы входа: скопируйте его целиком');
	s.child.stdin?.write(`${code}\n`, 'utf8');
	s.state = {...s.state, codeSent: true};
	return s.state;
}

export function cancelLogin(): LoginState {
	const s = store();
	if (s.child) killTree(s.child);
	finish(s, {state: 'idle'});
	return s.state;
}

/** `claude auth logout`: forgets the claude.ai account stored by Claude Code on this computer. */
export async function logout(): Promise<void> {
	const r = await runShort(['auth', 'logout']);
	if (r.code === null) throw new Error('Claude Code не найден');
	if (r.code !== 0) throw new Error(failureText(r.err || r.out));
	const s = store();
	if (s.state.state !== 'waiting') s.state = {state: 'idle'};
}
