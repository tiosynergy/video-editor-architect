import {existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {archivedBasesOf, basesToTake, busyJob, entriesWord, isValidEntryId, parseTrashRecord, pending, pendingSlugs, reelEntryName, trashStamp, versionEntryName, versionFiles} from '@/lib/shared/trash';

const g = globalThis as unknown as {__mgStudioJobs?: unknown};
const when = new Date('2026-12-06T20:33:37.123Z');

describe('trash names', () => {
	it('stamps without colons or milliseconds', () => {
		expect(trashStamp(when)).toBe('2026-12-06T20-33-37Z');
		expect(reelEntryName('test1', when)).toBe('test1__2026-12-06T20-33-37Z');
		expect(versionEntryName('test1', 3, when)).toBe('test1__v3__2026-12-06T20-33-37Z');
	});

	it('entry ids are plain folder names', () => {
		expect(isValidEntryId('test1__2026-12-06T20-33-37Z')).toBe(true);
		expect(isValidEntryId('test1__2026-12-06T20-33-37Z-2')).toBe(true);
		for (const bad of ['..', '../x', 'a/b', 'a\\b', '', 'a..b', 'x🎯', 'tomá'.normalize('NFD')]) expect(isValidEntryId(bad)).toBe(false);
		// Reels named in any language (tools/lib/slug.ts).
		expect(isValidEntryId(reelEntryName('2026-12-07-мій-рілс', when))).toBe(true);
		expect(isValidEntryId(versionEntryName('2026-12-07-tomá', 2, when))).toBe(true);
		// The longest valid reel name (80 CJK letters = 240 UTF-8 bytes) still gives a folder name a file system takes.
		const cjk = '東'.repeat(80);
		for (const id of [reelEntryName(cjk, when), versionEntryName(cjk, 123, when)]) {
			expect(isValidEntryId(id)).toBe(true);
			expect(isValidEntryId(`${id}-99`)).toBe(true);
			expect(new TextEncoder().encode(`${id}-99`).length).toBeLessThanOrEqual(255);
		}
		expect(versionEntryName(cjk, 123, when).endsWith('__v123__2026-12-06T20-33-37Z')).toBe(true);
		expect(isValidEntryId('東'.repeat(70))).toBe(false);
	});

	it('says записи in Russian', () => {
		expect([1, 2, 5, 11, 21, 22].map(entriesWord)).toEqual(['запись', 'записи', 'записей', 'записей', 'запись', 'записи']);
	});
});

describe('versionFiles', () => {
	const listing = {
		root: ['edit-v1.json', 'edit-v2.json', 'edit-v10.json', 'edit.json', 'transcript.json'],
		output: ['draft-v1.mp4', 'final-v1.mp4', 'final-v1-4k.mp4', 'draft-v10.mp4', 'final-v2.mp4', 'borrador-v1.mp4', 'cover-v1.jpg'],
		qa: ['v1', 'v10', 'v2'],
	};

	it('takes the edit, its draft/final videos and qa/vN — never v10 for v1', () => {
		expect(versionFiles(listing, 1)).toEqual(['edit-v1.json', 'output/borrador-v1.mp4', 'output/draft-v1.mp4', 'output/final-v1-4k.mp4', 'output/final-v1.mp4', 'qa/v1']);
		expect(versionFiles(listing, 10)).toEqual(['edit-v10.json', 'output/draft-v10.mp4', 'qa/v10']);
	});

	it('is empty for a version that is not there', () => {
		expect(versionFiles(listing, 7)).toEqual([]);
	});
});

describe('busyJob', () => {
	const jobs = [
		{slug: 'a', status: 'done', label: 'Монтаж'},
		{slug: 'b', status: 'queued', label: 'Рендер'},
		{slug: 'c', status: 'running', label: 'Правка'},
	];
	it('only a queued or running job of that reel blocks it', () => {
		expect(busyJob(jobs, 'a')).toBeNull();
		expect(busyJob(jobs, 'b')?.label).toBe('Рендер');
		expect(busyJob(jobs, 'c')?.label).toBe('Правка');
		expect(busyJob(jobs, 'x')).toBeNull();
	});
});

describe('pendingSlugs', () => {
	it('a retry sends only the reels that did not move yet', () => {
		expect(pendingSlugs(['a', 'b', 'c'], {ids: [], deleted: []})).toEqual(['a', 'b', 'c']);
		expect(pendingSlugs(['a', 'b', 'c'], {ids: ['a__t', 'c__t'], deleted: ['a', 'c']})).toEqual(['b']);
		expect(pendingSlugs(['a'], {ids: ['a__t'], deleted: ['a']})).toEqual([]);
	});

	it('a retry of «Вернуть» sends only the entries not restored yet', () => {
		expect(pending(['a__t', 'b__t'], [])).toEqual(['a__t', 'b__t']);
		expect(pending(['a__t', 'b__t'], ['a__t'])).toEqual(['b__t']);
		expect(pending(['a__t'], ['a__t'])).toEqual([]);
	});
});

describe('parseTrashRecord', () => {
	it('accepts reel and version records and refuses the rest', () => {
		expect(parseTrashRecord({kind: 'reel', slug: 's', deletedAt: 'd'})).toEqual({kind: 'reel', slug: 's', deletedAt: 'd'});
		expect(parseTrashRecord({kind: 'version', slug: 's', version: 2, deletedAt: 'd', files: ['edit-v2.json']})?.kind).toBe('version');
		expect(parseTrashRecord({kind: 'version', slug: 's', version: 'x', deletedAt: 'd', files: []})).toBeNull();
		expect(parseTrashRecord(null)).toBeNull();
	});
});

describe('archived bases', () => {
	const on = (b: string) => ({base: `p/r1/${b}/base.mp4`});
	it('finds bases/bK from the base and the silhouette, never the current base or another reel', () => {
		expect(archivedBasesOf({base: 'p/r1/base.mp4'}, 'r1')).toEqual([]);
		expect(archivedBasesOf({base: 'p/r1/bases/b2/base.mp4', texto_vivo: {persona: 'p/r1/bases/b1/person.webm'}}, 'r1')).toEqual(['bases/b1', 'bases/b2']);
		expect(archivedBasesOf({base: 'p/r2/bases/b1/base.mp4'}, 'r1')).toEqual([]);
		expect(archivedBasesOf({base: 'p/r1/bases/b1/../../x.mp4'}, 'r1')).toEqual([]);
		expect(archivedBasesOf(null, 'r1')).toEqual([]);
	});
	it('a base still used by another version stays; the last one takes it', () => {
		const edls = {1: on('bases/b1'), 2: on('bases/b1'), 3: {base: 'p/r1/base.mp4'}};
		expect(basesToTake('r1', 1, edls)).toEqual([]);
		expect(basesToTake('r1', 1, {1: on('bases/b1'), 3: edls[3]})).toEqual(['bases/b1']);
		expect(basesToTake('r1', 3, edls)).toEqual([]);
	});
});

/** A fake repository with one reel that has two versions. */
function fakeRepo(): string {
	const root = mkdtempSync(join(tmpdir(), 'mg-trash-'));
	const reel = join(root, 'projects', 'r1');
	mkdirSync(join(reel, 'output'), {recursive: true});
	mkdirSync(join(reel, 'qa', 'v2'), {recursive: true});
	mkdirSync(join(root, 'projects', '_logs'), {recursive: true});
	for (const f of ['edit.json', 'edit-v1.json', 'edit-v2.json']) writeFileSync(join(reel, f), '{}');
	writeFileSync(join(reel, 'output', 'draft-v2.mp4'), 'video');
	writeFileSync(join(reel, 'output', 'final-v1.mp4'), 'video');
	writeFileSync(join(reel, 'qa', 'v2', 'report.md'), '# qa');
	return root;
}

describe('trash on disk', () => {
	let root: string;
	beforeEach(() => {
		root = fakeRepo();
		process.env.REEL_ROOT = root;
		g.__mgStudioJobs = {jobs: [], listeners: new Map()};
		vi.resetModules();
	});
	afterEach(() => {
		vi.doUnmock('node:fs');
		delete g.__mgStudioJobs;
		delete process.env.REEL_ROOT;
	});
	const load = () => import('@/lib/server/trash');

	it('moves a reel to _trash with a record, hides it from the list, and puts it back', async () => {
		const trash = await load();
		const {listProjects} = await import('@/lib/server/projects');
		const {id} = await trash.trashReel('r1', when);
		expect(id).toBe('r1__2026-12-06T20-33-37Z');
		expect(existsSync(join(root, 'projects', 'r1'))).toBe(false);
		expect(existsSync(join(root, 'projects', '_trash', id, 'r1', 'edit-v2.json'))).toBe(true);
		expect(JSON.parse(readFileSync(join(root, 'projects', '_trash', id, 'trash.json'), 'utf8'))).toEqual({kind: 'reel', slug: 'r1', deletedAt: when.toISOString()});
		expect(listProjects().map((p) => p.slug)).toEqual([]);
		expect(trash.listTrash()).toMatchObject([{id, kind: 'reel', slug: 'r1', version: null}]);

		await trash.restoreEntry(id);
		expect(existsSync(join(root, 'projects', 'r1', 'edit-v2.json'))).toBe(true);
		expect(trash.listTrash()).toEqual([]);
	});

	it('moves a reel and a version of a reel named in Cyrillic to _trash and back', async () => {
		const trash = await load();
		const slug = '2026-12-07-мій-рілс';
		renameSync(join(root, 'projects', 'r1'), join(root, 'projects', slug));
		const {id: vid} = await trash.trashVersion(slug, 1, when);
		expect(vid).toBe(`${slug}__v1__2026-12-06T20-33-37Z`);
		await trash.restoreEntry(vid);
		expect(existsSync(join(root, 'projects', slug, 'edit-v1.json'))).toBe(true);
		const {id} = await trash.trashReel(slug, when);
		expect(id).toBe(`${slug}__2026-12-06T20-33-37Z`);
		expect(trash.listTrash()).toMatchObject([{id, kind: 'reel', slug}]);
		await trash.restoreEntry(id);
		expect(existsSync(join(root, 'projects', slug, 'edit-v2.json'))).toBe(true);
	});

	it('a reel with the longest name (80 CJK letters) goes to _trash and back, its full name kept in the record', async () => {
		const trash = await load();
		const slug = '東'.repeat(80);
		renameSync(join(root, 'projects', 'r1'), join(root, 'projects', slug));
		const {id} = await trash.trashReel(slug, when);
		expect(trash.listTrash()).toMatchObject([{id, kind: 'reel', slug}]);
		await trash.restoreEntry(id);
		expect(existsSync(join(root, 'projects', slug, 'edit-v2.json'))).toBe(true);
	});

	it('refuses to restore a reel over one with the same name', async () => {
		const trash = await load();
		const {id} = await trash.trashReel('r1', when);
		mkdirSync(join(root, 'projects', 'r1'));
		await expect(trash.restoreEntry(id)).rejects.toThrow(/уже есть/);
		expect(existsSync(join(root, 'projects', '_trash', id, 'r1'))).toBe(true);
	});

	it('two deletions in the same second get separate entries', async () => {
		const trash = await load();
		const first = await trash.trashReel('r1', when);
		await trash.restoreEntry(first.id);
		mkdirSync(join(root, 'projects', '_trash', first.id));
		const second = await trash.trashReel('r1', when);
		expect(second.id).toBe(`${first.id}-2`);
	});

	it('a version on an archived base: the base stays while another version uses it, leaves with the last, and comes back first', async () => {
		const trash = await load();
		const reel = join(root, 'projects', 'r1');
		mkdirSync(join(reel, 'bases', 'b1'), {recursive: true});
		writeFileSync(join(reel, 'bases', 'b1', 'base.mp4'), 'old');
		writeFileSync(join(reel, 'edit-v1.json'), JSON.stringify({base: 'p/r1/bases/b1/base.mp4'}));
		writeFileSync(join(reel, 'edit-v2.json'), JSON.stringify({base: 'p/r1/bases/b1/base.mp4'}));
		writeFileSync(join(reel, 'edit-v3.json'), JSON.stringify({base: 'p/r1/base.mp4'}));

		const a = await trash.trashVersion('r1', 1, when);
		expect(a.files).toEqual(['edit-v1.json', 'output/final-v1.mp4']);
		expect(existsSync(join(reel, 'bases', 'b1', 'base.mp4'))).toBe(true);
		const b = await trash.trashVersion('r1', 2, new Date('2026-12-06T21:00:00Z'));
		expect(b.files).toEqual(['edit-v2.json', 'output/draft-v2.mp4', 'qa/v2', 'bases/b1']);
		expect(existsSync(join(reel, 'bases', 'b1'))).toBe(false);

		// v1 needs b1, which went with v2: refused, nothing moves.
		await expect(trash.restoreEntry(a.id)).rejects.toThrow(/bases\/b1.*вместе с v2: сначала верните v2/);
		expect(existsSync(join(reel, 'edit-v1.json'))).toBe(false);
		await trash.restoreEntry(b.id);
		expect(readFileSync(join(reel, 'bases', 'b1', 'base.mp4'), 'utf8')).toBe('old');
		await trash.restoreEntry(a.id);
		expect(existsSync(join(reel, 'edit-v1.json'))).toBe(true);
	});

	it('a version whose archived base is gone everywhere is not restored', async () => {
		const trash = await load();
		const reel = join(root, 'projects', 'r1');
		writeFileSync(join(reel, 'edit-v2.json'), JSON.stringify({base: 'p/r1/bases/b4/base.mp4'}));
		const {id} = await trash.trashVersion('r1', 2, when);
		await expect(trash.restoreEntry(id)).rejects.toThrow(/bases\/b4.*ни в рилсе, ни в корзине/);
	});

	it('moves a version with its videos and qa, keeping paths; restores unless the number was reused', async () => {
		const trash = await load();
		const {id, files} = await trash.trashVersion('r1', 2, when);
		expect(id).toBe('r1__v2__2026-12-06T20-33-37Z');
		expect(files).toEqual(['edit-v2.json', 'output/draft-v2.mp4', 'qa/v2']);
		expect(existsSync(join(root, 'projects', 'r1', 'edit-v2.json'))).toBe(false);
		expect(existsSync(join(root, 'projects', 'r1', 'output', 'final-v1.mp4'))).toBe(true);
		expect(existsSync(join(root, 'projects', '_trash', id, 'qa', 'v2', 'report.md'))).toBe(true);

		writeFileSync(join(root, 'projects', 'r1', 'edit-v2.json'), '{}');
		await expect(trash.restoreEntry(id)).rejects.toThrow(/edit-v2\.json/);

		const {rmSync} = await import('node:fs');
		rmSync(join(root, 'projects', 'r1', 'edit-v2.json'));
		await trash.restoreEntry(id);
		expect(existsSync(join(root, 'projects', 'r1', 'qa', 'v2', 'report.md'))).toBe(true);
		expect(existsSync(join(root, 'projects', 'r1', 'output', 'draft-v2.mp4'))).toBe(true);
	});

	it('a failed version restore takes back what already moved, so a retry restores everything', async () => {
		const trash = await load();
		const {id} = await trash.trashVersion('r1', 2, when);
		const reel = join(root, 'projects', 'r1');
		const {renameSync, rmSync} = await import('node:fs');
		// output/ is a file now: the 2nd file (output/draft-v2.mp4) cannot go back.
		renameSync(join(reel, 'output'), join(root, 'output-aside'));
		writeFileSync(join(reel, 'output'), 'obstacle');

		await expect(trash.restoreEntry(id)).rejects.toThrow();
		expect(existsSync(join(reel, 'edit-v2.json'))).toBe(false);
		expect(existsSync(join(root, 'projects', '_trash', id, 'edit-v2.json'))).toBe(true);
		expect(existsSync(join(root, 'projects', '_trash', id, 'output', 'draft-v2.mp4'))).toBe(true);
		expect(trash.listTrash()[0].files).toEqual(['edit-v2.json', 'output/draft-v2.mp4', 'qa/v2']);

		rmSync(join(reel, 'output'));
		await trash.restoreEntry(id);
		expect(existsSync(join(reel, 'edit-v2.json'))).toBe(true);
		expect(existsSync(join(reel, 'output', 'draft-v2.mp4'))).toBe(true);
		expect(existsSync(join(reel, 'qa', 'v2', 'report.md'))).toBe(true);
		expect(trash.listTrash()).toEqual([]);
	});

	/** node:fs with one call made to fail, as on a full disk or a locked folder. */
	async function failingFs(fail: {write?: RegExp; rename?: RegExp}) {
		vi.doMock('node:fs', async (importOriginal) => {
			const fs = await importOriginal<typeof import('node:fs')>();
			const boom = (code: string) => Object.assign(new Error(code), {code});
			return {
				...fs,
				writeFileSync: ((path: string, ...rest: unknown[]) => {
					if (fail.write?.test(String(path))) throw boom('ENOSPC');
					return (fs.writeFileSync as (...a: unknown[]) => void)(path, ...rest);
				}) as typeof fs.writeFileSync,
				renameSync: ((from: string, to: string) => {
					if (fail.rename?.test(String(to))) throw boom('EXDEV');
					return fs.renameSync(from, to);
				}) as typeof fs.renameSync,
			};
		});
		return load();
	}

	it('a reel whose trash.json cannot be written stays in place, with no entry left behind', async () => {
		const trash = await failingFs({write: /trash\.json/});
		await expect(trash.trashReel('r1', when)).rejects.toThrow(/ENOSPC/);
		vi.doUnmock('node:fs');
		expect(existsSync(join(root, 'projects', 'r1', 'edit-v2.json'))).toBe(true);
		expect(trash.listTrash()).toEqual([]);
	});

	it('a reel that cannot move stays in place, with no entry left behind', async () => {
		const trash = await failingFs({rename: /_trash[\\/][^\\/]+[\\/]r1$/});
		await expect(trash.trashReel('r1', when)).rejects.toThrow(/EXDEV/);
		vi.doUnmock('node:fs');
		expect(existsSync(join(root, 'projects', 'r1', 'edit-v2.json'))).toBe(true);
		expect(trash.listTrash()).toEqual([]);
	});

	it('a version whose trash.json cannot be written keeps all its files', async () => {
		const trash = await failingFs({write: /trash\.json/});
		await expect(trash.trashVersion('r1', 2, when)).rejects.toThrow(/ENOSPC/);
		vi.doUnmock('node:fs');
		expect(existsSync(join(root, 'projects', 'r1', 'edit-v2.json'))).toBe(true);
		expect(existsSync(join(root, 'projects', 'r1', 'output', 'draft-v2.mp4'))).toBe(true);
		expect(trash.listTrash()).toEqual([]);
	});

	it('an entry with a record but nothing in it gives a clear error', async () => {
		const trash = await load();
		const {id} = await trash.trashVersion('r1', 2, when);
		const {rmSync} = await import('node:fs');
		for (const rel of ['edit-v2.json', 'output', 'qa']) rmSync(join(root, 'projects', '_trash', id, rel), {recursive: true});
		await expect(trash.restoreEntry(id)).rejects.toThrow(/восстанавливать нечего/);
	});

	it('two restores of the same entry at once: one puts everything back, the other finds it gone', async () => {
		const trash = await load();
		const {id} = await trash.trashVersion('r1', 2, when);
		const [a, b] = await Promise.allSettled([trash.restoreEntry(id), trash.restoreEntry(id)]);
		expect(a.status).toBe('fulfilled');
		expect(b.status).toBe('rejected');
		expect((b as PromiseRejectedResult).reason.message).toMatch(/уже нет в корзине/);
		const reel = join(root, 'projects', 'r1');
		for (const rel of ['edit-v2.json', join('output', 'draft-v2.mp4'), join('qa', 'v2', 'report.md')]) expect(existsSync(join(reel, rel))).toBe(true);
	});

	it('a version with an .MP4 video comes back whole', async () => {
		const trash = await load();
		writeFileSync(join(root, 'projects', 'r1', 'output', 'final-v2.MP4'), 'video');
		const {id, files} = await trash.trashVersion('r1', 2, when);
		expect(files).toContain('output/final-v2.MP4');
		await trash.restoreEntry(id);
		expect(existsSync(join(root, 'projects', 'r1', 'output', 'final-v2.MP4'))).toBe(true);
		expect(existsSync(join(root, 'projects', 'r1', 'edit-v2.json'))).toBe(true);
	});

	it('never deletes the only version left', async () => {
		const trash = await load();
		await trash.trashVersion('r1', 2, when);
		await expect(trash.trashVersion('r1', 1, when)).rejects.toThrow(/единственная версия/);
		expect(existsSync(join(root, 'projects', 'r1', 'edit-v1.json'))).toBe(true);
	});

	it('refuses while a job of that reel is queued or running', async () => {
		g.__mgStudioJobs = {jobs: [{id: 'j', slug: 'r1', status: 'running', label: 'Монтаж', command: 'edit', args: [], log: []}], listeners: new Map()};
		const trash = await load();
		await expect(trash.trashReel('r1')).rejects.toThrow(/идёт задача «Монтаж»/);
		await expect(trash.trashVersion('r1', 2)).rejects.toThrow(/идёт задача/);
		expect(existsSync(join(root, 'projects', 'r1', 'edit-v2.json'))).toBe(true);
	});

	it('_trash and _logs are never reels', async () => {
		const {isValidSlug} = await import('@/lib/server/root');
		expect(isValidSlug('_trash')).toBe(false);
		expect(isValidSlug('_logs')).toBe(false);
		const trash = await load();
		await expect(trash.trashReel('_trash')).rejects.toThrow();
		await expect(trash.restoreEntry('../r1')).rejects.toThrow(/неверная запись/);
	});

	it('empties only projects/_trash', async () => {
		const trash = await load();
		await trash.trashVersion('r1', 2, when);
		const r = await trash.emptyTrash();
		expect(r.removed).toBe(1);
		expect(r.bytes).toBeGreaterThan(0);
		expect(trash.listTrash()).toEqual([]);
		expect(existsSync(join(root, 'projects', 'r1', 'edit-v1.json'))).toBe(true);
		expect(existsSync(join(root, 'projects', '_logs'))).toBe(true);
	});
});
