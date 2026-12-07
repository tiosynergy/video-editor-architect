import {existsSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {chunksFrom, formatBytes, formatDuration, formatEta, progressText, speedOf, storedName} from '@/lib/shared/upload';

const g = globalThis as unknown as {__mgUploadQueues?: unknown};
const plenty = () => 1024 ** 4;
const video = async () => ({duration: 47, width: 1080, height: 1920});
const notVideo = async (): Promise<{duration: number; width: number; height: number}> => {
	throw new Error('no streams');
};
const today = new Date(2026, 11, 7, 12);
const bytes = (s: string) => new TextEncoder().encode(s);

async function load() {
	vi.resetModules();
	return import('@/lib/server/uploads');
}

describe('uploads API (chunked, resumable)', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'mg-uploads-'));
		process.env.REEL_ROOT = root;
		delete g.__mgUploadQueues;
	});
	afterEach(() => {
		delete process.env.REEL_ROOT;
		delete process.env.MG_UPLOAD_MAX_GB;
	});

	it('takes chunks in order, resumes from the server offset and moves the video into media/', async () => {
		const up = await load();
		const s = up.createUpload({name: 'Мій рілс (1).MOV', size: 10}, plenty);
		expect(s.received).toBe(0);
		const a = await up.writeChunk(s.id, {start: 0, end: 3, total: 10}, bytes('0123'), video, today);
		expect(a.received).toBe(4);
		// A reload: the browser asks where the server stopped.
		expect(up.uploadState(s.id).received).toBe(4);
		const b = await up.writeChunk(s.id, {start: 4, end: 9, total: 10}, bytes('456789'), video, today);
		expect(b.done).toMatchObject({path: 'media/2026-12-07-Мій-рілс-1.mov', name: 'Мій рілс (1).MOV', bytes: 10, duration: 47, width: 1080, height: 1920});
		expect(readFileSync(join(root, 'media', '2026-12-07-Мій-рілс-1.mov'), 'utf8')).toBe('0123456789');
		expect(readdirSync(join(root, 'media', '.uploads'))).toEqual([`${s.id}.json`]);
	});

	it('answers again with the finished file when the answer to the last chunk got lost', async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 4}, plenty);
		const first = await up.writeChunk(s.id, {start: 0, end: 3, total: 4}, bytes('abcd'), video, today);
		expect(up.uploadState(s.id).done).toEqual(first.done);
		const again = await up.writeChunk(s.id, {start: 0, end: 3, total: 4}, bytes('abcd'), video, today);
		expect(again.done).toEqual(first.done);
		expect(readdirSync(join(root, 'media')).filter((n) => n.endsWith('.mp4'))).toEqual(['2026-12-07-a.mp4']);
	});

	it("a state asked for during the last chunk's check waits for its result", async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 4}, plenty);
		let release!: () => void;
		const slow = () => new Promise<{duration: number; width: number; height: number}>((r) => (release = () => r({duration: 1, width: 2, height: 3})));
		const writing = up.writeChunk(s.id, {start: 0, end: 3, total: 4}, bytes('abcd'), slow, today);
		const state = up.uploadStateAfterQueue(s.id);
		await new Promise((r) => setTimeout(r, 20));
		release();
		await writing;
		expect((await state).done?.path).toBe('media/2026-12-07-a.mp4');
	});

	it('a cancel that arrives while the last chunk is being checked leaves nothing in media/', async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 4}, plenty);
		let release!: () => void;
		const slow = () => new Promise<{duration: number; width: number; height: number}>((r) => (release = () => r({duration: 1, width: 2, height: 3})));
		const writing = up.writeChunk(s.id, {start: 0, end: 3, total: 4}, bytes('abcd'), slow, today);
		await new Promise((r) => setTimeout(r, 20));
		const cancelling = up.cancelUpload(s.id);
		release();
		await expect(writing).rejects.toMatchObject({status: 409});
		await cancelling;
		expect(readdirSync(join(root, 'media')).filter((n) => n !== '.uploads')).toEqual([]);
		expect(readdirSync(join(root, 'media', '.uploads'))).toEqual([]);
	});

	it('a cancel of an upload that already finished removes its copy too', async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 4}, plenty);
		await up.writeChunk(s.id, {start: 0, end: 3, total: 4}, bytes('abcd'), video, today);
		expect(existsSync(join(root, 'media', '2026-12-07-a.mp4'))).toBe(true);
		await up.cancelUpload(s.id);
		expect(existsSync(join(root, 'media', '2026-12-07-a.mp4'))).toBe(false);
		expect(readdirSync(join(root, 'media', '.uploads'))).toEqual([]);
	});

	it('all bytes but no result (the server stopped during the check): the last byte sent again finishes it', async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 4}, plenty);
		const dir = join(root, 'media', '.uploads');
		writeFileSync(join(dir, `${s.id}.part`), 'abcd');
		const meta = JSON.parse(readFileSync(join(dir, `${s.id}.json`), 'utf8'));
		writeFileSync(join(dir, `${s.id}.json`), JSON.stringify({...meta, received: 4}));
		expect((await up.uploadStateAfterQueue(s.id)).done).toBeUndefined();
		const r = await up.writeChunk(s.id, {start: 3, end: 3, total: 4}, bytes('d'), video, today);
		expect(r.done?.path).toBe('media/2026-12-07-a.mp4');
		expect(readFileSync(join(root, 'media', '2026-12-07-a.mp4'), 'utf8')).toBe('abcd');
	});

	it('acknowledges a chunk sent twice and refuses one that skips ahead with the offset to resume from', async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 8}, plenty);
		await up.writeChunk(s.id, {start: 0, end: 3, total: 8}, bytes('abcd'), video, today);
		const again = await up.writeChunk(s.id, {start: 0, end: 3, total: 8}, bytes('abcd'), video, today);
		expect(again.received).toBe(4);
		await expect(up.writeChunk(s.id, {start: 6, end: 7, total: 8}, bytes('gh'), video, today)).rejects.toMatchObject({status: 409, received: 4});
	});

	it('refuses a chunk of another size and a chunk that does not match its range', async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 8}, plenty);
		await expect(up.writeChunk(s.id, {start: 0, end: 3, total: 9}, bytes('abcd'), video, today)).rejects.toMatchObject({status: 409});
		await expect(up.writeChunk(s.id, {start: 0, end: 3, total: 8}, bytes('abc'), video, today)).rejects.toMatchObject({status: 400});
	});

	it('serialises chunks of the same upload sent at the same time', async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 8}, plenty);
		const [x, y] = await Promise.allSettled([
			up.writeChunk(s.id, {start: 0, end: 3, total: 8}, bytes('abcd'), video, today),
			up.writeChunk(s.id, {start: 4, end: 7, total: 8}, bytes('efgh'), video, today),
		]);
		expect(x.status).toBe('fulfilled');
		expect(y.status === 'fulfilled' && y.value.done?.path).toBe('media/2026-12-07-a.mp4');
		expect(readFileSync(join(root, 'media', '2026-12-07-a.mp4'), 'utf8')).toBe('abcdefgh');
	});

	it('deletes what is not a video, with a message in Russian', async () => {
		const up = await load();
		const s = up.createUpload({name: 'fake.mp4', size: 4}, plenty);
		await expect(up.writeChunk(s.id, {start: 0, end: 3, total: 4}, bytes('text'), notVideo, today)).rejects.toMatchObject({status: 422, message: expect.stringContaining('Это не видео')});
		expect(readdirSync(join(root, 'media', '.uploads'))).toEqual([]);
		expect(existsSync(join(root, 'media', '2026-12-07-fake.mp4'))).toBe(false);
	});

	it('refuses other extensions, empty files, files over the limit and files the disk has no room for', async () => {
		const up = await load();
		expect(() => up.createUpload({name: 'notes.txt', size: 10}, plenty)).toThrow(expect.objectContaining({status: 415}));
		expect(() => up.createUpload({name: 'a.mp4', size: 0}, plenty)).toThrow(expect.objectContaining({status: 400}));
		process.env.MG_UPLOAD_MAX_GB = '1';
		expect(() => up.createUpload({name: 'a.mp4', size: 2 * 1024 ** 3}, plenty)).toThrow(expect.objectContaining({status: 413}));
		expect(() => up.createUpload({name: 'a.mp4', size: 100 * 1024 ** 2}, () => 200 * 1024 ** 2)).toThrow(
			expect.objectContaining({status: 507, message: expect.stringMatching(/^Не хватает места на диске: нужно .+, свободно 200 МБ\.$/)}),
		);
	});

	it('cancels: the partial file goes and the id is unknown afterwards', async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 8}, plenty);
		await up.writeChunk(s.id, {start: 0, end: 3, total: 8}, bytes('abcd'), video, today);
		await up.cancelUpload(s.id);
		expect(readdirSync(join(root, 'media', '.uploads'))).toEqual([]);
		expect(() => up.uploadState(s.id)).toThrow(expect.objectContaining({status: 404}));
	});

	it('refuses ids that are not upload ids (no paths through the id)', async () => {
		const up = await load();
		expect(() => up.uploadState('../../creator')).toThrow(expect.objectContaining({status: 400}));
		await expect(up.cancelUpload('..')).rejects.toMatchObject({status: 400});
	});

	it('gives the finished file a free name next to one with the same name', async () => {
		const up = await load();
		for (const expected of ['media/2026-12-07-a.mp4', 'media/2026-12-07-a-2.mp4']) {
			const s = up.createUpload({name: 'a.mp4', size: 2}, plenty);
			const r = await up.writeChunk(s.id, {start: 0, end: 1, total: 2}, bytes('ab'), video, today);
			expect(r.done?.path).toBe(expected);
		}
	});

	it('sweeps partial uploads nobody touched for a day', async () => {
		const up = await load();
		const s = up.createUpload({name: 'a.mp4', size: 8}, plenty);
		const fresh = up.createUpload({name: 'b.mp4', size: 8}, plenty);
		const old = (Date.now() - 25 * 3600 * 1000) / 1000;
		for (const ext of ['part', 'json']) utimesSync(join(root, 'media', '.uploads', `${s.id}.${ext}`), old, old);
		writeFileSync(join(root, 'media', '.uploads', 'keep.txt'), 'x');
		expect(up.sweepStale()).toEqual([s.id]);
		// Also while the server keeps running: every new upload sweeps first.
		for (const ext of ['part', 'json']) utimesSync(join(root, 'media', '.uploads', `${fresh.id}.${ext}`), old, old);
		up.createUpload({name: 'c.mp4', size: 8}, plenty);
		expect(() => up.uploadState(fresh.id)).toThrow(expect.objectContaining({status: 404}));
		expect(existsSync(join(root, 'media', '.uploads', 'keep.txt'))).toBe(true);
	});

	it('parses Content-Range', async () => {
		const up = await load();
		expect(up.parseContentRange('bytes 0-8388607/1900000000')).toEqual({start: 0, end: 8388607, total: 1900000000});
		expect(up.parseContentRange('bytes 5-4/10')).toBeNull();
		expect(up.parseContentRange('bytes 0-10/10')).toBeNull();
		expect(up.parseContentRange(null)).toBeNull();
	});
});

describe('upload texts', () => {
	it('formats sizes, durations and time left in Russian', () => {
		expect(formatBytes(1.2 * 1024 ** 3)).toBe('1,2 ГБ');
		expect(formatBytes(312 * 1024 ** 2)).toBe('312 МБ');
		expect(formatBytes(500)).toBe('500 Б');
		expect(formatDuration(47.3)).toBe('0:47');
		expect(formatDuration(3725)).toBe('1:02:05');
		expect(formatEta(20)).toBe('~20 с');
		expect(formatEta(180)).toBe('~3 мин');
		expect(formatEta(3900)).toBe('~1 ч 5 мин');
	});

	it('writes the progress line of the mockup', () => {
		const size = 1.9 * 1024 ** 3;
		const got = 0.635 * size;
		expect(progressText(got, size, (size - got) / 20)).toBe('Загружается: 1,2 ГБ из 1,9 ГБ · 63 % · осталось ~20 с');
		expect(progressText(0, size, null)).toBe('Загружается: 0 Б из 1,9 ГБ · 0 %');
	});

	it('names the stored copy safely, keeping letters of any language', () => {
		expect(storedName('IMG 4817 (1).MOV', today)).toBe('2026-12-07-IMG-4817-1.mov');
		expect(storedName('C:\\x\\Цілі: без бажання?.mp4', today)).toBe('2026-12-07-Цілі-без-бажання.mp4');
		expect(storedName('🎯.webm', today)).toBe('2026-12-07-video.webm');
		expect(storedName('..', today)).toBe('2026-12-07-video.mp4');
		// Letters outside the BMP take 4 bytes each: the name still fits in 255 bytes with a "-2".
		const long = storedName(`${'𝒜'.repeat(100)}.mp4`, today);
		expect(new TextEncoder().encode(long.replace('.mp4', '-99.mp4')).length).toBeLessThanOrEqual(255);
	});

	it('splits what is left into chunks and measures speed over recent samples', () => {
		expect(chunksFrom(4, 10, 4)).toEqual([
			{start: 4, end: 7},
			{start: 8, end: 9},
		]);
		expect(speedOf([{t: 0, bytes: 0}])).toBeNull();
		expect(speedOf([
			{t: 0, bytes: 0},
			{t: 2000, bytes: 4000},
		])).toBe(2000);
	});
});
