/**
 * Trash (projects/_trash): pure rules shared by the server and the pages.
 * "Удалить" never erases: a reel folder or a version's files move into one trash entry with a trash.json record,
 * and can be put back as long as nothing took their place.
 */

export const TRASH_DIR = '_trash';
export const TRASH_RECORD = 'trash.json';

export type TrashRecord =
	| {kind: 'reel'; slug: string; deletedAt: string}
	| {kind: 'version'; slug: string; version: number; deletedAt: string; files: string[]};

export type TrashEntry = {
	/** Folder name inside projects/_trash; the id the API takes. */
	id: string;
	kind: 'reel' | 'version' | 'unknown';
	slug: string | null;
	version: number | null;
	deletedAt: string | null;
	bytes: number;
	/** Version entries: the files that were moved, relative to the reel folder. */
	files: string[];
};

/** A time that fits in a Windows folder name: 2026-12-06T20-33-37Z (no colons, no milliseconds). */
export function trashStamp(date: Date): string {
	return date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/:/g, '-');
}

/**
 * Longest trash entry folder name in UTF-8 bytes. File systems allow 255 bytes per name; a reel name of 80 CJK letters is
 * already 240, so the reel part of the entry name is shortened to leave room for the time and a "-2" (the full name stays
 * in trash.json).
 */
export const MAX_ENTRY_BYTES = 200;
const utf8Bytes = (s: string): number => new TextEncoder().encode(s).length;

function entryName(slug: string, suffix: string): string {
	let head = '';
	for (const c of slug) {
		if (utf8Bytes(head + c) + utf8Bytes(suffix) > MAX_ENTRY_BYTES - 8) break;
		head += c;
	}
	return `${head.replace(/[-_.]+$/, '') || 'reel'}${suffix}`;
}

export const reelEntryName = (slug: string, date: Date): string => entryName(slug, `__${trashStamp(date)}`);
export const versionEntryName = (slug: string, version: number, date: Date): string => entryName(slug, `__v${version}__${trashStamp(date)}`);

/**
 * Trash entry ids are plain folder names: no separators, no "..". They start with the reel's folder name, so letters of
 * any language are allowed, as in project names (tools/lib/slug.ts), up to MAX_ENTRY_BYTES.
 */
export const isValidEntryId = (id: string): boolean =>
	utf8Bytes(id) <= MAX_ENTRY_BYTES && /^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_.-]*$/u.test(id) && id === id.normalize('NFC') && !id.includes('..');

export type ReelListing = {
	/** File names directly in the reel folder. */
	root: string[];
	/** File names in output/. */
	output: string[];
	/** Folder names in qa/. */
	qa: string[];
};

/**
 * What belongs to version N, relative to the reel folder: edit-vN.json, output/draft-vN*.mp4, output/final-vN*.mp4
 * (old borrador-vN too) and qa/vN/. v1 never takes v10's files.
 */
export function versionFiles(listing: ReelListing, version: number): string[] {
	const out: string[] = [];
	const edit = `edit-v${version}.json`;
	if (listing.root.includes(edit)) out.push(edit);
	const video = new RegExp(`^(draft|final|borrador)-v${version}(?!\\d).*\\.mp4$`, 'i');
	for (const name of [...listing.output].sort()) if (video.test(name)) out.push(`output/${name}`);
	if (listing.qa.includes(`v${version}`)) out.push(`qa/v${version}`);
	return out;
}

/**
 * The archived base folders (bases/bK) an edit-vN.json draws on: its base and its silhouette. Empty when it uses the
 * reel's current base. tools/lib/base-archive.ts moves an older base there when the text changes.
 */
export function archivedBasesOf(edl: unknown, slug: string): string[] {
	if (!edl || typeof edl !== 'object') return [];
	const e = edl as {base?: unknown; texto_vivo?: {persona?: unknown} | null};
	const prefix = `p/${slug}/`;
	const out = new Set<string>();
	for (const path of [e.base, e.texto_vivo?.persona]) {
		if (typeof path !== 'string' || !path.startsWith(prefix)) continue;
		const m = /^(bases\/b\d+)\/[^/]+$/.exec(path.slice(prefix.length));
		if (m) out.add(m[1]);
	}
	return [...out].sort();
}

/**
 * The base folders that leave with version N: the ones it uses that no other version uses.
 * A base still used by another version stays; the last version on it takes it to the trash.
 */
export function basesToTake(slug: string, version: number, edls: Record<number, unknown>): string[] {
	const others = new Set(
		Object.entries(edls)
			.filter(([v]) => Number(v) !== version)
			.flatMap(([, edl]) => archivedBasesOf(edl, slug)),
	);
	return archivedBasesOf(edls[version], slug).filter((b) => !others.has(b));
}

type JobLike = {slug: string | null; status: string; label: string};

/** The queued or running job of this reel, if any: while it exists the reel and its versions stay where they are. */
export function busyJob<T extends JobLike>(jobs: T[], slug: string): T | null {
	return jobs.find((j) => j.slug === slug && (j.status === 'queued' || j.status === 'running')) ?? null;
}

export const busyMessage = (slug: string, label: string): string =>
	`по рилсу «${slug}» идёт задача «${label}». Дождитесь её конца или остановите её в «Задачах» и повторите`;

/** 1 запись · 2 записи · 5 записей. */
export function entriesWord(n: number): string {
	const t = n % 100;
	const u = n % 10;
	if (t >= 11 && t <= 14) return 'записей';
	if (u === 1) return 'запись';
	if (u >= 2 && u <= 4) return 'записи';
	return 'записей';
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} Б`;
	if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} КБ`;
	if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} МБ`;
	return `${(bytes / 1024 ** 3).toFixed(2)} ГБ`;
}

/** Parses a trash.json; anything malformed is null (the entry is then shown as unknown and cannot be restored). */
export function parseTrashRecord(raw: unknown): TrashRecord | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	if (typeof r.slug !== 'string' || typeof r.deletedAt !== 'string') return null;
	if (r.kind === 'reel') return {kind: 'reel', slug: r.slug, deletedAt: r.deletedAt};
	if (r.kind === 'version' && typeof r.version === 'number' && Number.isInteger(r.version) && Array.isArray(r.files) && r.files.every((f) => typeof f === 'string')) {
		return {kind: 'version', slug: r.slug, version: r.version, deletedAt: r.deletedAt, files: r.files as string[]};
	}
	return null;
}

/** What a bulk deletion already moved to the trash, across retries of the same selection. */
export type BulkDeleted = {ids: string[]; deleted: string[]};

/** What a retry still has to do: everything not already done in an earlier attempt. */
export const pending = (all: string[], done: string[]): string[] => all.filter((x) => !done.includes(x));

/** The reels of a selection still to move: a retry never sends one that already went to the trash. */
export const pendingSlugs = (all: string[], done: BulkDeleted): string[] => pending(all, done.deleted);
