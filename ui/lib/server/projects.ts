import 'server-only';
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import type {Checkpoint, Layer, MediaFile, ProjectDetail, ProjectSummary, ProposedText, SpokenWord, StageRecord} from '@/lib/shared/types';
import {changedPaths, wordEditsSinceBuild, type VersionOrigin} from '@/lib/shared/direction';
import {parseProposedText} from '@/lib/shared/text';
import {approvedTextOf} from './approved-text';
import {projectFailureMessages} from './failures';
import {previewSources} from './preview';
import {insideRepo, isValidSlug, projectDir, repoRoot} from './root';

const readJson = <T>(path: string): T | null => {
	try {
		return JSON.parse(readFileSync(path, 'utf8')) as T;
	} catch {
		return null;
	}
};

const readText = (path: string): string | null => {
	try {
		return readFileSync(path, 'utf8');
	} catch {
		return null;
	}
};

const rel = (path: string) => relative(repoRoot(), path).split('\\').join('/');

type EditarRecord = {punto_de_control?: Checkpoint; etapas?: StageRecord[]; crudo?: string | null};

function versionsOf(dir: string): number[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.map((n) => /^edit-v(\d+)\.json$/.exec(n))
		.filter((m): m is RegExpExecArray => m !== null)
		.map((m) => Number(m[1]))
		.sort((a, b) => a - b);
}

/** Versions whose base was archived (bases/bN) when the base was rebuilt, with when it happened (archive.json). */
export function versionBasesOf(dir: string, versions: number[]): ProjectDetail['versionBases'] {
	const out: ProjectDetail['versionBases'] = {};
	for (const v of versions) {
		const base = readJson<{base?: unknown}>(join(dir, `edit-v${v}.json`))?.base;
		const m = typeof base === 'string' ? /\/bases\/(b\d+)\//.exec(base) : null;
		if (!m) continue;
		const info = readJson<{creado_en?: unknown}>(join(dir, 'bases', m[1], 'archive.json'));
		out[String(v)] = {archive: m[1], date: typeof info?.creado_en === 'string' ? info.creado_en : null};
	}
	return out;
}

/** The words of transcript.json in order, with when each starts ([] when it cannot be read). */
function spokenOf(dir: string): {words: string[]; starts: number[]; heard: string[]} {
	const t = readJson<{palabras?: {t?: unknown; d?: unknown; t_whisper?: unknown}[]}>(join(dir, 'transcript.json'));
	const list = Array.isArray(t?.palabras) ? t.palabras : [];
	const words = list.map((p) => (typeof p?.t === 'string' ? p.t : ''));
	return {
		words,
		starts: list.map((p) => (typeof p?.d === 'number' ? p.d : Number.NaN)),
		// What whisper itself wrote, before the dictionary's corrections ("cloud" where the text says "Claude"); '' when
		// the dictionary did not touch the word.
		heard: list.map((p) => (typeof p?.t_whisper === 'string' && p.t_whisper.trim() !== '' ? p.t_whisper : '')),
	};
}

function mediaOf(dir: string): MediaFile[] {
	const out = join(dir, 'output');
	if (!existsSync(out)) return [];
	return readdirSync(out)
		.filter((n) => n.toLowerCase().endsWith('.mp4'))
		.map((name) => {
			const full = join(out, name);
			const st = statSync(full);
			const m = /^(final|draft|borrador)-v(\d+)/.exec(name);
			const kind: MediaFile['kind'] = m ? (m[1] === 'final' ? 'final' : 'draft') : 'other';
			return {name, path: rel(full), kind, version: m ? Number(m[2]) : null, bytes: st.size, mtime: st.mtime.toISOString()};
		})
		.sort((a, b) => b.mtime.localeCompare(a.mtime));
}

function latestMtime(dir: string): string {
	let latest = statSync(dir).mtime;
	for (const name of readdirSync(dir)) {
		try {
			const m = statSync(join(dir, name)).mtime;
			if (m > latest) latest = m;
		} catch {
			// a file can disappear while we list
		}
	}
	return latest.toISOString();
}

function summary(slug: string): ProjectSummary {
	const dir = projectDir(slug);
	const editar = readJson<EditarRecord>(join(dir, 'edit.json'));
	const versions = versionsOf(dir);
	const media = mediaOf(dir);
	const failed = editar?.etapas?.slice().reverse().find((e) => !e.ok);
	const lastOk = editar?.etapas?.length ? editar.etapas[editar.etapas.length - 1]?.ok : true;
	return {
		slug,
		checkpoint: editar?.punto_de_control ?? null,
		version: versions.at(-1) ?? null,
		updatedAt: latestMtime(dir),
		latestVideo: media[0]?.path ?? null,
		failedStage: !lastOk && failed ? failed.etapa : null,
		stalled: (editar?.punto_de_control ?? null) === null && lastOk !== false,
		rawSource: typeof editar?.crudo === 'string' && editar.crudo ? editar.crudo : null,
	};
}

export function listProjects(): ProjectSummary[] {
	const base = insideRepo('projects');
	if (!existsSync(base)) return [];
	return readdirSync(base, {withFileTypes: true})
		.filter((d) => d.isDirectory() && isValidSlug(d.name))
		.map((d) => summary(d.name))
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

type Timed = {id?: string; desde: number; hasta: number};
type EdlLike = {
	base?: unknown;
	base_huella?: {bytes?: unknown} | null;
	duracion_s?: number;
	/** direction.json keeps its length here (an edit-vN.json at the top: duracion_s). */
	ritmo?: {duracion_s?: unknown} | null;
	titular?: (Timed & {texto: string}) | null;
	tarjetas?: (Timed & {texto: string; grupo?: string | null; variante?: 'normal' | 'grande' | 'prompt'})[];
	stickers?: (Timed & {asset: string; concepto?: string; catalogo?: string})[];
	inserts?: (Timed & {asset: string; tipo: string; layout?: string})[];
	zooms?: (Timed & {escala: number})[];
	efectos?: (Timed & {tipo: string})[];
	sfx_extra?: {en: number; sfx: {asset: string}}[];
};

const short = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const assetName = (a: string) => a.split('/').pop() ?? a;

/** Flattens an EDL (edit-vN.json or direction.json) into one list of layers, by start time. */
export function layersOf(edl: EdlLike): Layer[] {
	const out: Layer[] = [];
	if (edl.titular) out.push({kind: 'titular', id: 'titular', label: edl.titular.texto.replace(/\n/g, ' '), removeKey: null, from: edl.titular.desde, to: edl.titular.hasta, detail: 'заголовок', text: edl.titular.texto});
	for (const t of edl.tarjetas ?? []) {
		const text = t.texto.replace(/\n/g, ' ');
		out.push({kind: 'tarjeta', id: t.id ?? text, label: short(text), removeKey: text, from: t.desde, to: t.hasta, detail: [t.variante && t.variante !== 'normal' ? t.variante : null, t.grupo ? `список ${t.grupo}` : null].filter(Boolean).join(' · '), text, inList: Boolean(t.grupo), variante: t.variante});
	}
	// A sticker from the draft is removed by its concept ("sticker:dinero"): its id (k2) shifts when another layer goes.
	// Versions built before the concept was recorded fall back to the id.
	for (const s of edl.stickers ?? []) out.push({kind: 'sticker', id: s.id ?? s.asset, label: assetName(s.asset), removeKey: s.concepto ? `sticker:${s.concepto}` : (s.id ?? null), from: s.desde, to: s.hasta, detail: s.asset, asset: s.asset, ...(s.catalogo ? {catalog: s.catalogo} : {})});
	for (const i of edl.inserts ?? []) out.push({kind: 'insert', id: i.id ?? i.asset, label: assetName(i.asset), removeKey: i.id ?? null, from: i.desde, to: i.hasta, detail: [i.tipo, i.layout].filter(Boolean).join(' · '), asset: i.asset});
	for (const z of edl.zooms ?? []) out.push({kind: 'zoom', id: z.id ?? `zoom-${z.desde}`, label: `×${z.escala}`, removeKey: null, from: z.desde, to: z.hasta, detail: 'зум'});
	for (const e of edl.efectos ?? []) out.push({kind: 'efecto', id: e.id ?? `fx-${e.desde}`, label: e.tipo, removeKey: null, from: e.desde, to: e.hasta, detail: 'эффект'});
	for (const s of edl.sfx_extra ?? []) out.push({kind: 'sfx', id: `sfx-${s.en}`, label: assetName(s.sfx.asset), removeKey: null, from: s.en, to: s.en + 0.5, detail: 'звук'});
	return out.sort((a, b) => a.from - b.from);
}

/**
 * The layers the editor works on: those of the latest version, unless the base was rebuilt after it (the text was
 * approved again: the version now points at bases/bN and its times are those of the old cut). Then they are the ones of
 * direction.json, made on the new base; a direction.json made before the new base (older, or of another size) gives
 * none, until the director runs again. The archived versions stay as previews.
 */
export function editingLayersOf(dir: string, slug: string, latest: number | undefined): {edl: EdlLike | null; source: string | null} {
	const base = join(dir, 'base.mp4');
	if (latest !== undefined) {
		const edl = readJson<EdlLike>(join(dir, `edit-v${latest}.json`));
		const onOldBase = typeof edl?.base === 'string' && edl.base !== `p/${slug}/base.mp4` && /\/bases\/b\d+\//.test(edl.base);
		if (edl && !onOldBase) return {edl, source: `edit-v${latest}.json`};
	}
	const direction = readJson<EdlLike>(join(dir, 'direction.json'));
	if (!direction) return {edl: null, source: null};
	if (existsSync(base)) {
		const st = statSync(base);
		const bytes = direction.base_huella?.bytes;
		const otherBase = typeof bytes === 'number' ? bytes !== st.size : statSync(join(dir, 'direction.json')).mtimeMs < st.mtimeMs - 1000;
		if (otherBase) return {edl: null, source: null};
	}
	return {edl: direction, source: 'direction.json'};
}

/** Length of the reel an EDL (edit-vN.json) or the director's work (direction.json → ritmo.duracion_s) describes. */
export function durationOf(edl: EdlLike | null): number | null {
	const d = edl?.duracion_s ?? edl?.ritmo?.duracion_s;
	return typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : null;
}

/** Words of subtitles.json on the base timeline, by time. */
export function wordsOf(subs: {subtitulos?: {palabras?: SpokenWord[]}[]} | null): SpokenWord[] {
	const out: SpokenWord[] = [];
	for (const s of subs?.subtitulos ?? []) for (const w of s.palabras ?? []) if (typeof w.t === 'string' && Number.isFinite(w.d) && Number.isFinite(w.h)) out.push({i: w.i, t: w.t, d: w.d, h: w.h});
	return out.sort((a, b) => a.d - b.d);
}

function qaReports(dir: string): ProjectDetail['qaReports'] {
	const qa = join(dir, 'qa');
	if (!existsSync(qa)) return [];
	return readdirSync(qa, {withFileTypes: true})
		.map((d) => (d.isDirectory() ? /^v(\d+)$/.exec(d.name) : null))
		.filter((m): m is RegExpExecArray => m !== null)
		.map((m) => {
			const vdir = join(qa, m[0]);
			const sheets = readdirSync(vdir)
				.filter((n) => /^hoja-\d+\.(jpg|png)$/.test(n))
				.sort()
				.map((n) => rel(join(vdir, n)));
			return {version: Number(m[1]), path: rel(join(vdir, 'report.md')), sheets};
		})
		.sort((a, b) => b.version - a.version);
}

/** Word edits of the latest version since the director build it comes from (versions-origin.json, written by build-edl/adjust). */
function wordEditsOf(dir: string, latest: number | undefined, latestEdl: unknown): ProjectDetail['wordEdits'] {
	const origins = readJson<Record<string, VersionOrigin>>(join(dir, 'versions-origin.json')) ?? {};
	const w = wordEditsSinceBuild(latest, origins);
	const built = w.state === 'edited' && w.builtFrom !== null ? readJson(join(dir, `edit-v${w.builtFrom}.json`)) : null;
	return {...w, changes: built && latestEdl ? changedPaths(built, latestEdl) : []};
}

export function getProject(slug: string): ProjectDetail | null {
	if (!isValidSlug(slug)) return null;
	const dir = projectDir(slug);
	if (!existsSync(dir)) return null;
	const editar = readJson<EditarRecord>(join(dir, 'edit.json'));
	const versions = versionsOf(dir);
	const proposedRaw = readText(join(dir, 'proposed-text.md'));
	const proposedText: ProposedText | null = proposedRaw ? parseProposedText(proposedRaw) : null;
	const notesRaw = readJson<{quitar?: string[]}>(join(dir, 'director-notes.json'));
	const latest = versions.at(-1);
	const lastStage = editar?.etapas?.at(-1);
	const {edl, source: layersSource} = editingLayersOf(dir, slug, latest);
	return {
		...summary(slug),
		stages: editar?.etapas ?? [],
		versions,
		media: mediaOf(dir),
		proposedText,
		// The newest of the approved, the just-sent and the proposed text: a restart or a re-approval never shows the old one.
		approvedText: approvedTextOf(dir),
		...(({words, starts, heard}) => ({spoken: words, spokenStarts: starts, spokenHeard: heard}))(spokenOf(dir)),
		versionBases: versionBasesOf(dir, versions),
		directionMd: readText(join(dir, 'direction.md')),
		notes: notesRaw ? {quitar: notesRaw.quitar ?? [], raw: notesRaw} : null,
		layers: edl ? layersOf(edl) : [],
		layersSource,
		duration: durationOf(edl),
		wordEditTarget: latest !== undefined && layersSource === `edit-v${latest}.json` ? latest : null,
		words: wordsOf(readJson(join(dir, 'subtitles.json'))),
		wordEdits: wordEditsOf(dir, latest, layersSource === `edit-v${latest}.json` ? edl : null),
		qaReports: qaReports(dir),
		previewSources: previewSources(slug, versions),
		failureMessages: lastStage && !lastStage.ok ? projectFailureMessages(slug, lastStage) : [],
	};
}
