import 'server-only';
import {existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {
	archivedBasesOf,
	basesToTake,
	busyJob,
	busyMessage,
	isValidEntryId,
	parseTrashRecord,
	reelEntryName,
	TRASH_DIR,
	TRASH_RECORD,
	versionEntryName,
	versionFiles,
	type ReelListing,
	type TrashEntry,
	type TrashRecord,
} from '@/lib/shared/trash';
import {listJobs} from './jobs';
import {insideRepo, isInside, isValidSlug, projectDir} from './root';

const TRANSIENT = new Set(['EPERM', 'EACCES', 'EBUSY']);
const WAITS_MS = [20, 50, 100, 200, 400, 800];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A file is open (the player, an antivirus, the indexer): Windows refuses the rename for a moment. */
export class BusyFileError extends Error {}

/** renameSync that survives Windows locks (same idea as tools/lib/rename.ts), without the copy fallback: folders move whole or not at all. */
export async function moveWithRetry(from: string, to: string, precondition?: () => void): Promise<void> {
	for (let attempt = 0; ; attempt++) {
		// Checked before every attempt: during the pauses another program may have changed the target.
		precondition?.();
		try {
			renameSync(from, to);
			return;
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code;
			if (!code || !TRANSIENT.has(code)) throw error;
			if (attempt >= WAITS_MS.length) throw new BusyFileError('файл занят другой программой: закройте видео или плеер с этим рилсом и повторите');
			await sleep(WAITS_MS[attempt]);
		}
	}
}

/**
 * Every change to projects/_trash runs one at a time (one Node process serves the studio).
 * Two clicks on «Вернуть» while a busy file is retried must not move the same files twice:
 * the second call waits and then finds the entry already gone.
 */
const g = globalThis as unknown as {__mgStudioTrashQueue?: Promise<unknown>};
function serial<T>(work: () => Promise<T>): Promise<T> {
	const run = (g.__mgStudioTrashQueue ?? Promise.resolve()).then(work, work);
	g.__mgStudioTrashQueue = run.catch(() => undefined);
	return run;
}

export function trashRoot(): string {
	return insideRepo('projects', TRASH_DIR);
}

function entryDir(id: string): string {
	if (!isValidEntryId(id)) throw new Error(`неверная запись корзины: ${id}`);
	const dir = join(trashRoot(), id);
	if (!isInside(trashRoot(), dir) || dir === trashRoot()) throw new Error(`неверная запись корзины: ${id}`);
	return dir;
}

/** A free entry folder: the name, or the name with -2, -3… if two deletions land in the same second. */
function freeEntry(name: string): {id: string; dir: string} {
	mkdirSync(trashRoot(), {recursive: true});
	for (let n = 1; ; n++) {
		const id = n === 1 ? name : `${name}-${n}`;
		const dir = entryDir(id);
		if (!existsSync(dir)) return {id, dir};
	}
}

function refuseIfBusy(slug: string): void {
	const job = busyJob(listJobs(), slug);
	if (job) throw new Error(busyMessage(slug, job.label));
}

const names = (dir: string, dirs: boolean): string[] =>
	existsSync(dir) ? readdirSync(dir, {withFileTypes: true}).filter((d) => d.isDirectory() === dirs).map((d) => d.name) : [];

function listing(dir: string): ReelListing {
	return {root: names(dir, false), output: names(join(dir, 'output'), false), qa: names(join(dir, 'qa'), true)};
}

const versionsIn = (l: ReelListing): number[] =>
	l.root
		.map((n) => /^edit-v(\d+)\.json$/.exec(n))
		.filter((m): m is RegExpExecArray => m !== null)
		.map((m) => Number(m[1]));

/** trash.json written whole or not at all: a temporary file, then a rename over the old one. */
function writeRecord(entry: string, record: TrashRecord): void {
	const tmp = join(entry, `${TRASH_RECORD}.tmp`);
	try {
		writeFileSync(tmp, `${JSON.stringify(record, null, '\t')}\n`);
		renameSync(tmp, join(entry, TRASH_RECORD));
	} catch (error) {
		rmSync(tmp, {force: true});
		throw error;
	}
}

/** Removes an entry this call just created, and only inside projects/_trash. */
function dropEntry(entry: string): void {
	if (isInside(trashRoot(), entry) && entry !== trashRoot()) rmSync(entry, {recursive: true, force: true});
}

function existingReel(slug: string): string {
	if (!isValidSlug(slug)) throw new Error(`неверное имя рилса: ${slug}`);
	const dir = projectDir(slug);
	if (!existsSync(dir)) throw new Error(`рилс «${slug}» не найден`);
	return dir;
}

/** Moves projects/<slug> into projects/_trash/<slug>__<time>/<slug>/ with a trash.json next to it. */
export function trashReel(slug: string, now = new Date()): Promise<{id: string}> {
	return serial(() => moveReelToTrash(slug, now));
}

async function moveReelToTrash(slug: string, now: Date): Promise<{id: string}> {
	const dir = existingReel(slug);
	refuseIfBusy(slug);
	const {id, dir: entry} = freeEntry(reelEntryName(slug, now));
	mkdirSync(entry);
	try {
		// The record goes first: if it cannot be written (full disk), nothing has moved yet.
		writeRecord(entry, {kind: 'reel', slug, deletedAt: now.toISOString()});
		await moveWithRetry(dir, join(entry, slug));
	} catch (error) {
		dropEntry(entry);
		throw error;
	}
	return {id};
}

function readJson(path: string): unknown {
	try {
		return JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		return null;
	}
}

/**
 * The files version N would take to the trash, relative to the reel folder: its edit, videos and qa, and the archived
 * base (bases/bK) it was built on when no other version still uses it.
 */
export function versionTrashPlan(slug: string, version: number): {files: string[]; versions: number[]} {
	const dir = existingReel(slug);
	const l = listing(dir);
	const versions = versionsIn(l).sort((a, b) => a - b);
	const edls = Object.fromEntries(versions.map((v) => [v, readJson(join(dir, `edit-v${v}.json`))]));
	const bases = basesToTake(slug, version, edls).filter((b) => existsSync(join(dir, b)));
	return {files: [...versionFiles(l, version), ...bases], versions};
}

/** Moves edit-vN.json, its draft/final videos and qa/vN into projects/_trash/<slug>__vN__<time>/, keeping their paths. */
export function trashVersion(slug: string, version: number, now = new Date()): Promise<{id: string; files: string[]}> {
	return serial(() => moveVersionToTrash(slug, version, now));
}

async function moveVersionToTrash(slug: string, version: number, now: Date): Promise<{id: string; files: string[]}> {
	if (!Number.isInteger(version) || version < 1) throw new Error(`неверный номер версии: ${version}`);
	const dir = existingReel(slug);
	refuseIfBusy(slug);
	const {files, versions} = versionTrashPlan(slug, version);
	if (!versions.includes(version)) throw new Error(`у рилса «${slug}» нет версии v${version}`);
	if (versions.length <= 1) throw new Error(`v${version} — единственная версия рилса «${slug}»: удалите рилс целиком`);
	const {id, dir: entry} = freeEntry(versionEntryName(slug, version, now));
	mkdirSync(entry);
	const record: TrashRecord = {kind: 'version', slug, version, deletedAt: now.toISOString(), files};
	try {
		// The record goes first: if it cannot be written (full disk), nothing has moved yet.
		writeRecord(entry, record);
	} catch (error) {
		dropEntry(entry);
		throw error;
	}
	const moved: string[] = [];
	try {
		for (const rel of files) {
			const to = join(entry, rel);
			mkdirSync(dirname(to), {recursive: true});
			await moveWithRetry(join(dir, rel), to);
			moved.push(rel);
		}
	} catch (error) {
		// Put back what already moved, so a half-deleted version never stays behind.
		for (const rel of moved.reverse()) {
			try {
				renameSync(join(entry, rel), join(dir, rel));
			} catch {
				// left in the trash entry; its record below still lets it be restored
			}
		}
		const left = moved.filter((rel) => existsSync(join(entry, rel)));
		if (left.length === 0) dropEntry(entry);
		else writeRecord(entry, {...record, files: left});
		throw error;
	}
	return {id, files};
}

function sizeOf(path: string): number {
	try {
		const st = lstatSync(path);
		if (!st.isDirectory()) return st.size;
		return readdirSync(path).reduce((sum, n) => sum + sizeOf(join(path, n)), 0);
	} catch {
		return 0;
	}
}

function readRecord(entry: string): TrashRecord | null {
	try {
		return parseTrashRecord(JSON.parse(readFileSync(join(entry, TRASH_RECORD), 'utf8')));
	} catch {
		return null;
	}
}

export function listTrash(): TrashEntry[] {
	const root = trashRoot();
	if (!existsSync(root)) return [];
	return readdirSync(root, {withFileTypes: true})
		.filter((d) => d.isDirectory() && isValidEntryId(d.name))
		.map((d): TrashEntry => {
			const dir = join(root, d.name);
			const r = readRecord(dir);
			return {
				id: d.name,
				kind: r?.kind ?? 'unknown',
				slug: r?.slug ?? null,
				version: r?.kind === 'version' ? r.version : null,
				deletedAt: r?.deletedAt ?? null,
				bytes: sizeOf(dir),
				files: r?.kind === 'version' ? r.files : [],
			};
		})
		.sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
}

/** A version file path from a trash.json: one of the shapes versionFiles makes (.mp4 in any case, as there), never anything else. */
const SAFE_VERSION_PATH = /^(edit-v\d+\.json|output\/[^/\\]+\.[mM][pP]4|qa\/v\d+|bases\/b\d+)$/;

/** The trash entry of this reel that holds bases/bK, if one does. */
function entryHolding(slug: string, folder: string): {id: string; version: number} | null {
	for (const e of listTrash()) {
		if (e.kind === 'version' && e.slug === slug && e.files.includes(folder) && existsSync(join(trashRoot(), e.id, folder))) {
			return {id: e.id, version: e.version ?? 0};
		}
	}
	return null;
}

/** Puts an entry back where it came from. Refuses if something already took its place. */
export function restoreEntry(id: string): Promise<{slug: string}> {
	return serial(() => putBack(id));
}

async function putBack(id: string): Promise<{slug: string}> {
	const entry = entryDir(id);
	if (!existsSync(entry)) throw new Error('этой записи уже нет в корзине');
	const record = readRecord(entry);
	if (!record || !isValidSlug(record.slug)) throw new Error('у записи нет trash.json: восстановить её автоматически нельзя');
	const slug = record.slug;
	const target = projectDir(slug);
	refuseIfBusy(slug);

	if (record.kind === 'reel') {
		if (existsSync(target)) throw new Error(`рилс «${slug}» уже есть: переименуйте или удалите его, потом восстанавливайте`);
		const from = join(entry, slug);
		if (!existsSync(from)) throw new Error('в записи нет папки рилса');
		await moveWithRetry(from, target);
		rmSync(entry, {recursive: true, force: true});
		return {slug};
	}

	if (!existsSync(target)) throw new Error(`рилса «${slug}» нет: сначала восстановите сам рилс`);
	const files = record.files.filter((rel) => SAFE_VERSION_PATH.test(rel));
	if (files.length !== record.files.length) throw new Error('в trash.json есть странные пути: восстановить автоматически нельзя');
	// Only what is still in the entry counts: a file already back in the reel is not a conflict.
	const pending = files.filter((rel) => existsSync(join(entry, rel)));
	if (pending.length === 0) throw new Error('в записи нет файлов версии: восстанавливать нечего');
	const taken = pending.filter((rel) => existsSync(join(target, rel)));
	if (taken.length > 0) throw new Error(`уже есть ${taken.join(', ')}: версия с этим номером собрана заново, восстановить поверх нельзя`);
	// A version built on an archived base comes back only with it: otherwise it would not open or render.
	const editRel = `edit-v${record.version}.json`;
	const edl = readJson(existsSync(join(entry, editRel)) ? join(entry, editRel) : join(target, editRel));
	for (const folder of archivedBasesOf(edl, slug)) {
		if (pending.includes(folder) || existsSync(join(target, folder))) continue;
		const holder = entryHolding(slug, folder);
		if (holder) throw new Error(`v${record.version} собрана на базе ${folder}, а она в корзине вместе с v${holder.version}: сначала верните v${holder.version}`);
		throw new Error(`v${record.version} собрана на базе ${folder}, а её нет ни в рилсе, ни в корзине: такая версия не откроется`);
	}
	// The base goes back first: at no moment does a restored edit point at a missing base.
	const ordered = [...pending.filter((rel) => rel.startsWith('bases/')), ...pending.filter((rel) => !rel.startsWith('bases/'))];
	const restored: string[] = [];
	try {
		for (const rel of ordered) {
			mkdirSync(dirname(join(target, rel)), {recursive: true});
			await moveWithRetry(join(entry, rel), join(target, rel));
			restored.push(rel);
		}
	} catch (error) {
		// Take back what already moved, so the entry stays whole and a retry can restore everything.
		let rollbackFailed = false;
		for (const rel of [...restored].reverse()) {
			try {
				mkdirSync(dirname(join(entry, rel)), {recursive: true});
				await moveWithRetry(join(target, rel), join(entry, rel));
			} catch {
				rollbackFailed = true;
			}
		}
		if (rollbackFailed) writeRecord(entry, {...record, files: record.files.filter((rel) => existsSync(join(entry, rel)))});
		throw error;
	}
	rmSync(entry, {recursive: true, force: true});
	return {slug};
}

/** Erases everything in projects/_trash, and only there. */
export function emptyTrash(): Promise<{removed: number; bytes: number}> {
	return serial(async () => eraseTrash());
}

function eraseTrash(): {removed: number; bytes: number} {
	const root = trashRoot();
	if (!existsSync(root)) return {removed: 0, bytes: 0};
	let removed = 0;
	let bytes = 0;
	for (const d of readdirSync(root, {withFileTypes: true})) {
		const path = join(root, d.name);
		if (!isInside(root, path) || path === root) continue;
		bytes += sizeOf(path);
		rmSync(path, {recursive: true, force: true, maxRetries: 3});
		removed++;
	}
	return {removed, bytes};
}
