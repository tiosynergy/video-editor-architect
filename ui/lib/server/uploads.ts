import 'server-only';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync} from 'node:fs';
import {open} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {basename, join} from 'node:path';
import {promisify} from 'node:util';
import {MAX_CHUNK, VIDEO_EXT, formatBytes, storedName} from '@/lib/shared/upload';
import {insideRepo} from './root';

/**
 * A raw video the creator drops in MG-Studio is copied, in chunks, to media/ at the repository root (gitignored, like
 * input/). The original on the creator's disk is only read by the browser; nothing under projects/ is touched until
 * the edit starts from the copy.
 *
 *   POST   /api/uploads            {name, size}      → {id, received: 0}
 *   PUT    /api/uploads/<id>       Content-Range     → {received} or, after the last byte, {done}
 *   GET    /api/uploads/<id>                         → {received, size}, and {done} once finished (to resume or recover)
 *   DELETE /api/uploads/<id>                         → cancels and removes the partial file
 *
 * A chunk is written at its offset into media/.uploads/<id>.part; only the next expected offset is taken, so a chunk
 * sent twice (a retry after a lost answer) is acknowledged, not written twice. The last chunk is checked with ffprobe:
 * something that is not a video is deleted with a clear message; a video is renamed into media/ under a safe name.
 */

export class UploadError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly received?: number,
	) {
		super(message);
	}
}

export type UploadDone = {path: string; name: string; bytes: number; duration: number; width: number; height: number};
/** `done` stays in the record after the file is moved into media/: an answer lost on the way can be asked for again. */
type Meta = {id: string; name: string; size: number; received: number; created: string; updated: string; done?: UploadDone};
export type UploadState = {id: string; name: string; size: number; received: number; done?: UploadDone};
type Probe = (path: string) => Promise<{duration: number; width: number; height: number}>;

/** Upload size limit: MG_UPLOAD_MAX_GB (default 20 GB). */
export const maxUploadBytes = (): number => Math.round(Number(process.env.MG_UPLOAD_MAX_GB || 20) * 1024 ** 3);
/** Space left free on the disk after an upload: the edit itself needs room for audio, base and renders. */
const DISK_RESERVE = 1024 ** 3;
const STALE_MS = 24 * 3600 * 1000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const mediaDir = (): string => insideRepo('media');
const partsDir = (): string => join(mediaDir(), '.uploads');
const metaPath = (id: string) => join(partsDir(), `${id}.json`);
const partPath = (id: string) => join(partsDir(), `${id}.part`);

type RawStream = {codec_type?: string; width?: number; height?: number; duration?: string; disposition?: {attached_pic?: number}; tags?: {rotate?: string}; side_data_list?: {rotation?: number}[]};

/**
 * ffprobe on the finished file: its length and the size it shows at (a phone video turned 90° shows tall). Its own
 * small call, not tools/lib/ffprobe.ts: that one pulls in the CLI's creator profile, which the UI bundle cannot load.
 */
const defaultProbe: Probe = async (path) => {
	const {stdout} = await promisify(execFile)('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path], {maxBuffer: 32 * 1024 * 1024});
	const raw = JSON.parse(stdout) as {streams?: RawStream[]; format?: {duration?: string}};
	const v = (raw.streams ?? []).find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
	if (!v?.width || !v.height) throw new Error('no video stream');
	const rotation = Math.abs(Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0)) % 180;
	const [width, height] = rotation === 90 ? [v.height, v.width] : [v.width, v.height];
	return {duration: Number(raw.format?.duration ?? v.duration ?? 0), width, height};
};

/** One queue per upload: chunks, the final check and a cancel never run at the same time for the same id. */
const g = globalThis as unknown as {__mgUploadQueues?: Map<string, Promise<unknown>>};
const queues = (g.__mgUploadQueues ??= new Map());

/** Uploads cancelled while something of theirs was still running (the last chunk's ffprobe): it must not keep the copy. */
const cancelled = ((g as {__mgUploadsCancelled?: Set<string>}).__mgUploadsCancelled ??= new Set<string>());

function serial<T>(id: string, task: () => Promise<T>): Promise<T> {
	const prev = queues.get(id) ?? Promise.resolve();
	const next = prev.then(task, task);
	const tail = next.catch(() => undefined);
	queues.set(id, tail);
	void tail.then(() => {
		if (queues.get(id) === tail) queues.delete(id);
	});
	return next;
}

function readMeta(id: string): Meta {
	if (!ID.test(id)) throw new UploadError('неверный номер загрузки', 400);
	try {
		return JSON.parse(readFileSync(metaPath(id), 'utf8')) as Meta;
	} catch {
		throw new UploadError('загрузка не найдена: начните её заново', 404);
	}
}

function writeMeta(m: Meta): void {
	const tmp = `${metaPath(m.id)}.tmp`;
	writeFileSync(tmp, JSON.stringify(m));
	renameSync(tmp, metaPath(m.id));
}

function removeUpload(id: string): void {
	for (const p of [partPath(id), metaPath(id), `${metaPath(id)}.tmp`]) rmSync(p, {force: true});
}

/** Uploads nobody touched for a day are removed (partial files and the records of finished ones), with each new upload. */
export function sweepStale(now = Date.now()): string[] {
	const dir = partsDir();
	if (!existsSync(dir)) return [];
	const gone: string[] = [];
	for (const f of readdirSync(dir)) {
		const id = f.replace(/\.(part|json|json\.tmp)$/, '');
		if (!ID.test(id) || queues.has(id)) continue;
		try {
			if (now - statSync(join(dir, f)).mtimeMs > STALE_MS) {
				rmSync(join(dir, f), {force: true});
				if (!gone.includes(id)) gone.push(id);
			}
		} catch {
			// Removed meanwhile.
		}
	}
	return gone;
}

/** Free bytes on the disk that holds media/ (null when the system does not say). */
export function freeBytes(dir = mediaDir()): number | null {
	try {
		const s = statfsSync(dir);
		return Number(s.bavail) * Number(s.bsize);
	} catch {
		return null;
	}
}

export function createUpload(input: {name?: unknown; size?: unknown}, free: (dir: string) => number | null = freeBytes): UploadState {
	const name = typeof input.name === 'string' ? input.name.trim() : '';
	const size = typeof input.size === 'number' ? input.size : NaN;
	if (!name || name.length > 255) throw new UploadError('у файла нет имени', 400);
	if (!VIDEO_EXT.test(name)) throw new UploadError('Это не видео. Выберите файл MP4, MOV, M4V, MKV или WEBM.', 415);
	if (!Number.isSafeInteger(size) || size <= 0) throw new UploadError('файл пустой', 400);
	const max = maxUploadBytes();
	if (size > max) throw new UploadError(`Файл больше ${formatBytes(max)}: так много MG-Studio не копирует. Укажите путь к нему на диске.`, 413);
	mkdirSync(partsDir(), {recursive: true});
	sweepStale();
	const left = free(partsDir());
	if (left !== null && left < size + DISK_RESERVE) {
		throw new UploadError(`Не хватает места на диске: нужно ${formatBytes(size + DISK_RESERVE)}, свободно ${formatBytes(left)}.`, 507);
	}
	const now = new Date().toISOString();
	const m: Meta = {id: randomUUID(), name, size, received: 0, created: now, updated: now};
	writeFileSync(partPath(m.id), '');
	writeMeta(m);
	return {id: m.id, name, size, received: 0};
}

/** The state after whatever is running for this upload (the last chunk's check included): never "all bytes, no result". */
export function uploadStateAfterQueue(id: string): Promise<UploadState> {
	if (!ID.test(id)) return Promise.reject(new UploadError('неверный номер загрузки', 400));
	return serial(id, async () => uploadState(id));
}

export function uploadState(id: string): UploadState {
	const m = readMeta(id);
	return {id, name: m.name, size: m.size, received: m.received, ...(m.done ? {done: m.done} : {})};
}

/** "bytes 0-8388607/1900000000" → its numbers, or null. */
export function parseContentRange(header: string | null): {start: number; end: number; total: number} | null {
	const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header?.trim() ?? '');
	if (!m) return null;
	const [start, end, total] = [Number(m[1]), Number(m[2]), Number(m[3])];
	return Number.isSafeInteger(total) && start <= end && end < total ? {start, end, total} : null;
}

/** A free name in media/ for the finished upload: "2026-12-07-IMG_4817.MOV", then "…-2.MOV". */
function finalName(original: string, today: Date): string {
	const base = storedName(original, today);
	const dot = base.lastIndexOf('.');
	const [stem, ext] = [base.slice(0, dot), base.slice(dot)];
	for (let n = 1; ; n++) {
		const candidate = n === 1 ? base : `${stem}-${n}${ext}`;
		if (!existsSync(join(mediaDir(), candidate))) return candidate;
	}
}

/**
 * Writes one chunk. Only the next expected offset is taken: an earlier one (already written, e.g. retried after a lost
 * answer) is acknowledged with the current offset, a later one is refused with 409 and the offset to resume from.
 */
export function writeChunk(id: string, range: {start: number; end: number; total: number}, body: Uint8Array, probe: Probe = defaultProbe, today = new Date()): Promise<UploadState> {
	return serial(id, async () => {
		const m = readMeta(id);
		// Already finished: the last chunk sent again after its answer was lost gets the same result.
		if (m.done) return {id, name: m.name, size: m.size, received: m.received, done: m.done};
		if (range.total !== m.size) throw new UploadError(`размер файла изменился (${range.total} вместо ${m.size}): начните загрузку заново`, 409, m.received);
		if (body.byteLength !== range.end - range.start + 1) throw new UploadError('кусок файла пришёл не целиком', 400, m.received);
		if (body.byteLength > MAX_CHUNK) throw new UploadError('кусок файла слишком большой', 413, m.received);
		// All bytes are here but the check never ended (the server stopped during ffprobe): any chunk sent again runs it.
		if (m.received === m.size) return {id, name: m.name, size: m.size, received: m.received, done: await finish(m, probe, today)};
		if (range.end < m.received) return {id, name: m.name, size: m.size, received: m.received};
		if (range.start !== m.received) throw new UploadError(`ожидался кусок с ${m.received}-го байта`, 409, m.received);
		const fh = await open(partPath(id), 'r+');
		try {
			// write() may write less than asked (a full disk): go on until all of it is there, then move the offset.
			for (let done = 0; done < body.byteLength; ) {
				const {bytesWritten} = await fh.write(body, done, body.byteLength - done, range.start + done);
				if (bytesWritten <= 0) throw new UploadError('не получилось записать кусок файла на диск', 507, m.received);
				done += bytesWritten;
			}
		} finally {
			await fh.close();
		}
		m.received = range.end + 1;
		m.updated = new Date().toISOString();
		writeMeta(m);
		if (m.received < m.size) return {id, name: m.name, size: m.size, received: m.received};
		return {id, name: m.name, size: m.size, received: m.received, done: await finish(m, probe, today)};
	});
}

async function finish(m: Meta, probe: Probe, today: Date): Promise<UploadDone> {
	const part = partPath(m.id);
	if (statSync(part).size !== m.size) {
		removeUpload(m.id);
		throw new UploadError('файл пришёл не полностью: загрузите его заново', 422);
	}
	let info: {duration: number; width: number; height: number};
	try {
		info = await probe(part);
		if (!(info.duration > 0) || !(info.width > 0) || !(info.height > 0)) throw new Error('no video');
	} catch {
		removeUpload(m.id);
		throw new UploadError('Это не видео или файл повреждён: ffprobe не нашёл в нём видеодорожку. Выберите файл MP4, MOV, MKV или WEBM.', 422);
	}
	// Cancelled during the check: nothing goes into media/.
	if (cancelled.has(m.id)) {
		removeUpload(m.id);
		throw new UploadError('загрузка отменена', 409);
	}
	const name = finalName(m.name, today);
	renameSync(part, join(mediaDir(), name));
	const done: UploadDone = {path: `media/${name}`, name: m.name, bytes: m.size, duration: info.duration, width: info.width, height: info.height};
	writeMeta({...m, done, updated: new Date().toISOString()});
	return done;
}

export function cancelUpload(id: string): Promise<void> {
	if (!ID.test(id)) return Promise.reject(new UploadError('неверный номер загрузки', 400));
	// Marked at once, not after the queue: a check of the last chunk that is running sees it before moving the file.
	cancelled.add(id);
	return serial(id, async () => {
		try {
			// Finished before the cancel arrived (the browser had not seen the answer yet): its copy goes too.
			let done: UploadDone | undefined;
			try {
				done = (JSON.parse(readFileSync(metaPath(id), 'utf8')) as Meta).done;
			} catch {
				// No record: nothing finished.
			}
			if (done) rmSync(join(mediaDir(), basename(done.path)), {force: true});
			removeUpload(id);
		} finally {
			cancelled.delete(id);
		}
	});
}
