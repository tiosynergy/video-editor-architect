import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {fileKey} from '@/lib/shared/upload';

type Sent = {method: string; url: string};
type Answer = {status: number; body: unknown};

/** A stand-in for the browser's XMLHttpRequest: each request waits until the test answers it. */
class FakeXhr {
	static sent: Sent[] = [];
	static pending: {req: FakeXhr; answer: (a: Answer) => void}[] = [];
	upload: {onprogress: ((e: {loaded: number}) => void) | null} = {onprogress: null};
	onload: (() => void) | null = null;
	onerror: (() => void) | null = null;
	onabort: (() => void) | null = null;
	status = 0;
	responseText = '';
	method = '';
	url = '';
	open(method: string, url: string) {
		this.method = method;
		this.url = url;
	}
	setRequestHeader() {}
	send() {
		FakeXhr.sent.push({method: this.method, url: this.url});
		FakeXhr.pending.push({
			req: this,
			answer: ({status, body}) => {
				this.status = status;
				this.responseText = JSON.stringify(body);
				this.onload?.();
			},
		});
	}
	abort() {
		this.onabort?.();
	}
}

const store = new Map<string, string>();
const file = new File(['abcd'], 'a.mp4', {lastModified: 1});
const key = `mg-upload:${fileKey(file)}`;
const ID = '11111111-2222-3333-4444-555555555555';
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('uploader: leaving the page is not cancelling', () => {
	beforeEach(() => {
		FakeXhr.sent = [];
		FakeXhr.pending = [];
		store.clear();
		store.set(key, ID);
		const g = globalThis as Record<string, unknown>;
		g.XMLHttpRequest = FakeXhr;
		g.localStorage = {getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k)};
	});
	afterEach(() => {
		const g = globalThis as Record<string, unknown>;
		delete g.XMLHttpRequest;
		delete g.localStorage;
	});

	it('pause() while the saved upload is being looked up keeps it on the server and in the browser', async () => {
		const {uploadFile} = await import('@/lib/client/uploader');
		const h = uploadFile(file, () => undefined);
		await tick();
		expect(FakeXhr.sent).toEqual([{method: 'GET', url: `/api/uploads/${ID}`}]);
		h.pause();
		FakeXhr.pending.shift()!.answer({status: 200, body: {id: ID, received: 2, size: 4}});
		await expect(h.done).rejects.toMatchObject({retryable: true});
		expect(FakeXhr.sent.map((s) => s.method)).toEqual(['GET']);
		expect(store.get(key)).toBe(ID);
	});

	it('cancel() while it is being looked up deletes it', async () => {
		const {uploadFile} = await import('@/lib/client/uploader');
		const h = uploadFile(file, () => undefined);
		await tick();
		// Watched from the start: the upload ends as soon as the lookup answers, before the DELETE does (the page, too,
		// attaches its handler to `done` right when it starts an upload).
		const ended = expect(h.done).rejects.toMatchObject({retryable: false});
		const cancelling = h.cancel();
		FakeXhr.pending.shift()!.answer({status: 200, body: {id: ID, received: 2, size: 4}});
		await tick();
		FakeXhr.pending.shift()?.answer({status: 200, body: {}});
		await cancelling;
		await ended;
		expect(FakeXhr.sent.map((s) => s.method)).toEqual(['GET', 'DELETE']);
		expect(store.has(key)).toBe(false);
	});

	it('a lookup that gets no answer keeps the saved id to resume later', async () => {
		const {uploadFile} = await import('@/lib/client/uploader');
		const h = uploadFile(file, () => undefined);
		await tick();
		FakeXhr.pending.shift()!.answer({status: 503, body: {error: 'занят'}});
		await expect(h.done).rejects.toMatchObject({retryable: true});
		expect(store.get(key)).toBe(ID);
	});

	it('cancel() after a failure that could be retried still deletes what was sent', async () => {
		const {uploadFile} = await import('@/lib/client/uploader');
		const h = uploadFile(file, () => undefined);
		await tick();
		FakeXhr.pending.shift()!.answer({status: 503, body: {error: 'занят'}});
		await expect(h.done).rejects.toMatchObject({retryable: true});
		const cancelling = h.cancel();
		await tick();
		FakeXhr.pending.shift()!.answer({status: 200, body: {}});
		await cancelling;
		expect(FakeXhr.sent).toEqual([
			{method: 'GET', url: `/api/uploads/${ID}`},
			{method: 'DELETE', url: `/api/uploads/${ID}`},
		]);
		expect(store.has(key)).toBe(false);
	});
});
