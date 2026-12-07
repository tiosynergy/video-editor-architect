import 'server-only';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {leerNotas} from '../../../tools/lib/director/notes.ts';
import type {Notes} from '@/lib/shared/direction';
import {busyJob, busyMessage} from '@/lib/shared/trash';
import {listJobs} from './jobs';
import {isValidSlug, projectDir} from './root';
import {moveWithRetry} from './trash';

/**
 * director-notes.json, read and written by the page (stage 8: what Claude or the creator decides by hand).
 * Every write states the version it was made from (baseHash): if the CLI or another tab changed the file meanwhile,
 * the write is refused instead of silently undoing that change.
 */
export const NOTES_FILE = 'director-notes.json';

export class NotesConflictError extends Error {}

const hashOf = (content: string): string => createHash('sha256').update(content).digest('hex').slice(0, 16);

function notesPath(slug: string): string {
	if (!isValidSlug(slug)) throw new Error(`неверное имя рилса: ${slug}`);
	const dir = projectDir(slug);
	if (!existsSync(dir)) throw new Error(`рилс «${slug}» не найден`);
	return join(dir, NOTES_FILE);
}

/** The notes as they are on disk ({} when there is no file yet) and the hash of the file's bytes ('' = no file). */
export function readNotes(slug: string): {notes: Notes; hash: string} {
	const path = notesPath(slug);
	if (!existsSync(path)) return {notes: {}, hash: ''};
	const raw = readFileSync(path, 'utf8');
	let notes: unknown;
	try {
		notes = JSON.parse(raw);
	} catch {
		throw new Error(`${NOTES_FILE} не читается как JSON: исправьте его вручную`);
	}
	if (typeof notes !== 'object' || notes === null || Array.isArray(notes)) throw new Error(`${NOTES_FILE} должен быть объектом`);
	return {notes: notes as Notes, hash: hashOf(raw)};
}

/** Problems the director would stop on (in Russian), and its warnings. */
export function checkNotes(notes: unknown): {problems: string[]; warnings: string[]} {
	const r = leerNotas(notes);
	return {problems: r.problemas, warnings: r.avisos};
}

/** Writes of one reel's notes run one at a time (one Node process serves the studio). */
const g = globalThis as unknown as {__mgStudioNotesQueue?: Map<string, Promise<unknown>>};
function serialBySlug<T>(slug: string, work: () => Promise<T>): Promise<T> {
	const queues = (g.__mgStudioNotesQueue ??= new Map());
	const run = (queues.get(slug) ?? Promise.resolve()).then(work, work);
	queues.set(
		slug,
		run.catch(() => undefined),
	);
	return run;
}

/**
 * Replaces the notes with `notes` if the file is still the one the page read (baseHash). Refuses while a job of the
 * reel is queued or running (it may be reading them), and when the notes would stop the director.
 */
export function writeNotes(slug: string, notes: unknown, baseHash: string): Promise<{hash: string; warnings: string[]}> {
	return serialBySlug(slug, async () => {
		const path = notesPath(slug);
		const job = busyJob(listJobs(), slug);
		if (job) throw new Error(busyMessage(slug, job.label));
		const unchanged = () => {
			const current = existsSync(path) ? hashOf(readFileSync(path, 'utf8')) : '';
			if (current !== baseHash) throw new NotesConflictError('режиссура изменилась, пока вы правили: обновите страницу и повторите');
		};
		unchanged();
		const {problems, warnings} = checkNotes(notes);
		if (problems.length > 0) throw new Error(`заметки режиссёра не прошли проверку: ${problems.join('; ')}`);
		const content = `${JSON.stringify(notes, null, '\t')}\n`;
		const tmp = `${path}.tmp`;
		try {
			writeFileSync(tmp, content);
			// A busy file is retried with pauses: before each attempt the file must still be the one the page read.
			await moveWithRetry(tmp, path, unchanged);
		} catch (error) {
			rmSync(tmp, {force: true});
			throw error;
		}
		return {hash: hashOf(content), warnings};
	});
}
