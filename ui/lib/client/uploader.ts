'use client';

import {CHUNK, fileKey, speedOf} from '@/lib/shared/upload';

/**
 * Sends a video to /api/uploads in 8 MiB chunks (lib/server/uploads.ts). XHR, not fetch: only XHR reports upload
 * progress. A failed chunk is retried 3 times (1, 2, 4 s); after that the upload stops with `retryable` and starting
 * it again for the same file resumes from the server's offset (the upload id is kept in localStorage under the
 * file's name, size and modification time, so this also works after a reload).
 */

export type UploadDone = {path: string; name: string; bytes: number; duration: number; width: number; height: number};
export type UploadProgress = {received: number; size: number; speed: number | null};
export class UploadFailure extends Error {
	constructor(
		message: string,
		readonly retryable: boolean,
	) {
		super(message);
	}
}
export type UploadHandle = {done: Promise<UploadDone>; cancel: () => Promise<void>; pause: () => void};

const STORE = 'mg-upload:';
const RETRIES = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Reply = {status: number; body: {received?: number; done?: UploadDone; error?: string; id?: string}};

function send(method: string, url: string, body: Blob | string | null, headers: Record<string, string>, onSent?: (loaded: number) => void, onXhr?: (x: XMLHttpRequest | null) => void): Promise<Reply> {
	return new Promise((resolve, reject) => {
		const x = new XMLHttpRequest();
		onXhr?.(x);
		x.open(method, url);
		for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
		if (onSent) x.upload.onprogress = (e) => onSent(e.loaded);
		x.onload = () => {
			onXhr?.(null);
			let parsed: Reply['body'] = {};
			try {
				parsed = JSON.parse(x.responseText || '{}') as Reply['body'];
			} catch {
				// Not JSON (a proxy error page): the status says enough.
			}
			resolve({status: x.status, body: parsed});
		};
		x.onerror = () => {
			onXhr?.(null);
			reject(new Error('network'));
		};
		x.onabort = () => {
			onXhr?.(null);
			reject(new Error('aborted'));
		};
		x.send(body);
	});
}

export function uploadFile(file: File, onProgress: (p: UploadProgress) => void): UploadHandle {
	const key = STORE + fileKey(file);
	// cancel(): the server copy is deleted too; pause() (leaving the page): it stays, to resume with the same file.
	let stopped: 'cancel' | 'pause' | null = null;
	/** The upload cancel() already asked the server to delete. */
	let deleted: string | null = null;
	const paused = () => new UploadFailure('загрузка приостановлена: выберите тот же файл, чтобы продолжить', true);
	let current: XMLHttpRequest | null = null;
	let id: string | null = null;
	const samples: {t: number; bytes: number}[] = [];
	const report = (bytes: number) => {
		const t = performance.now();
		samples.push({t, bytes});
		while (samples.length > 2 && t - samples[0].t > 8000) samples.shift();
		onProgress({received: bytes, size: file.size, speed: speedOf(samples)});
	};

	const done = (async (): Promise<UploadDone> => {
		let received = 0;
		const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
		if (saved) {
			const r = await send('GET', `/api/uploads/${saved}`, null, {}).catch(() => null);
			// Finished already (the answer to its last chunk got lost before a reload).
			if (r?.status === 200 && r.body.done) {
				localStorage.removeItem(key);
				report(file.size);
				return r.body.done;
			}
			if (r?.status === 200 && typeof r.body.received === 'number') {
				id = saved;
				received = r.body.received;
			} else if (r && (r.status === 404 || r.status === 400)) {
				// The server no longer has it (cancelled, swept): start over.
				localStorage.removeItem(key);
			} else {
				// No answer or a passing server error: keep the id, so trying again resumes instead of starting over.
				throw new UploadFailure(r?.body.error ?? 'нет связи с MG-Studio', true);
			}
		}
		if (stopped === 'pause') throw paused();
		if (!id) {
			const r = await send('POST', '/api/uploads', JSON.stringify({name: file.name, size: file.size}), {'Content-Type': 'application/json'}).catch(() => null);
			if (!r) throw new UploadFailure('нет связи с MG-Studio', true);
			if (r.status !== 200 || !r.body.id) throw new UploadFailure(r.body.error ?? `ошибка ${r.status}`, false);
			id = r.body.id;
			localStorage.setItem(key, id);
		}
		// Stopped while the upload was being created or looked up: cancel() did not know its id yet.
		if (stopped === 'pause') throw paused();
		if (stopped === 'cancel') {
			localStorage.removeItem(key);
			if (deleted !== id) await send('DELETE', `/api/uploads/${id}`, null, {}).catch(() => undefined);
			throw new UploadFailure('загрузка отменена', false);
		}
		report(received);
		let failures = 0;
		while (!stopped) {
			// All bytes are on the server but no result came (it stopped while checking the video): sending the last byte
			// again makes it check and answer.
			const start = received >= file.size ? file.size - 1 : received;
			const end = received >= file.size ? file.size - 1 : Math.min(file.size, received + CHUNK) - 1;
			let r: Reply | null = null;
			try {
				r = await send('PUT', `/api/uploads/${id}`, file.slice(start, end + 1), {'Content-Range': `bytes ${start}-${end}/${file.size}`}, (loaded) => report(start + loaded), (x) => (current = x));
			} catch {
				r = null;
			}
			if (stopped) break;
			if (r && r.status === 200) {
				failures = 0;
				if (r.body.done) {
					localStorage.removeItem(key);
					report(file.size);
					return r.body.done;
				}
				received = r.body.received ?? end + 1;
				report(received);
				continue;
			}
			// The server has a different offset (a chunk got lost or was sent twice): go on from there.
			if (r && r.status === 409 && typeof r.body.received === 'number') {
				received = r.body.received;
				continue;
			}
			// A refusal that sending again will not fix: not a video, too big, no space, unknown upload.
			if (r && r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) {
				localStorage.removeItem(key);
				throw new UploadFailure(r.body.error ?? `ошибка ${r.status}`, false);
			}
			if (r && r.status === 507) {
				localStorage.removeItem(key);
				throw new UploadFailure(r.body.error ?? 'не хватает места на диске', false);
			}
			if (++failures > RETRIES) throw new UploadFailure(r?.body.error ?? 'связь с MG-Studio прервалась', true);
			await sleep(1000 * 2 ** (failures - 1));
			// Ask where the server stopped before sending again.
			const s = await send('GET', `/api/uploads/${id}`, null, {}).catch(() => null);
			if (s?.status === 200 && s.body.done) {
				localStorage.removeItem(key);
				report(file.size);
				return s.body.done;
			}
			if (s?.status === 200 && typeof s.body.received === 'number') received = s.body.received;
		}
		if (stopped === 'pause') throw paused();
		throw new UploadFailure('загрузка отменена', false);
	})();

	return {
		done,
		cancel: async () => {
			stopped = 'cancel';
			current?.abort();
			// Also after a failure: the id may be known only from localStorage (the lookup itself failed).
			const target = id ?? localStorage.getItem(key);
			localStorage.removeItem(key);
			deleted = target;
			if (target) await send('DELETE', `/api/uploads/${target}`, null, {}).catch(() => undefined);
		},
		pause: () => {
			// Stops sending but keeps what the server has: picking the same file again resumes.
			if (!stopped) stopped = 'pause';
			current?.abort();
		},
	};
}
