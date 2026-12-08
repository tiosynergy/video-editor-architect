import 'server-only';
import {chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';

/**
 * Settings → Распознавание речи: the creator pastes a cloud speech-to-text key here and MG-Studio writes it to
 * ~/.config/claude-editor/.env (the same file tools/lib/keys.ts reads). Rule 3 of the house: the value is only
 * written, never read back, logged or returned. The API answers just "есть / нет" per key.
 */
export const SPEECH_KEYS = ['XAI_API_KEY', 'GROQ_API_KEY'] as const;
export type SpeechKey = (typeof SPEECH_KEYS)[number];

/** A key is one line of visible ASCII, no spaces or quotes (so it can never break the .env format). */
const VALUE = /^[\x21-\x7e]{16,400}$/;
const FORBIDDEN = /["'`\\#=]/;

export const keysFile = (home: string = homedir()): string => join(home, '.config', 'claude-editor', '.env');

function lines(path: string): string[] {
	return existsSync(path) ? readFileSync(path, 'utf8').split(/\r?\n/) : [];
}

const lineName = (line: string): string | null => /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)?.[1] ?? null;

function hasValue(line: string): boolean {
	const v = line.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
	return v.length > 0;
}

export function isSpeechKey(name: unknown): name is SpeechKey {
	return typeof name === 'string' && (SPEECH_KEYS as readonly string[]).includes(name);
}

/** Which speech keys exist (file or environment). Never the values. */
export function keyStatus(home?: string, env: Readonly<Record<string, string | undefined>> = process.env): Record<SpeechKey, boolean> {
	const content = lines(keysFile(home));
	const out = {} as Record<SpeechKey, boolean>;
	for (const k of SPEECH_KEYS) out[k] = content.some((l) => lineName(l) === k && hasValue(l)) || Boolean(env[k]?.trim());
	return out;
}

/** Writes (or replaces) one key in the .env, keeping every other line as it was. Folder 700, file 600. */
export function saveKey(name: unknown, value: unknown, home?: string): void {
	if (!isSpeechKey(name)) throw new Error('неизвестный ключ');
	const v = typeof value === 'string' ? value.trim() : '';
	if (!VALUE.test(v) || FORBIDDEN.test(v)) throw new Error('это не похоже на ключ: вставьте его одной строкой, без пробелов и кавычек');
	const path = keysFile(home);
	mkdirSync(dirname(path), {recursive: true, mode: 0o700});
	const kept = lines(path).filter((l) => lineName(l) !== name);
	while (kept.length && kept.at(-1) === '') kept.pop();
	writeFileSync(path, `${[...kept, `${name}=${v}`].join('\n')}\n`, {mode: 0o600});
	try {
		chmodSync(path, 0o600);
	} catch {
		// Windows has no POSIX modes: the file stays in the user's profile.
	}
}

/** Removes one key from the .env (other lines stay). */
export function removeKey(name: unknown, home?: string): void {
	if (!isSpeechKey(name)) throw new Error('неизвестный ключ');
	const path = keysFile(home);
	if (!existsSync(path)) return;
	const kept = lines(path).filter((l) => lineName(l) !== name);
	writeFileSync(path, kept.join('\n'), {mode: 0o600});
}
