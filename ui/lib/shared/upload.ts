import {localDate} from './slug';

/** Raw video formats MG-Studio takes (the same the CLI reads with ffmpeg). */
export const VIDEO_EXT = /\.(mp4|mov|m4v|mkv|webm)$/i;
export const VIDEO_ACCEPT = ['.mp4', '.mov', '.m4v', '.mkv', '.webm', 'video/mp4', 'video/quicktime', 'video/x-matroska', 'video/webm'];
/** A chunk the browser sends (8 MiB) and the most the server takes in one request. */
export const CHUNK = 8 * 1024 * 1024;
export const MAX_CHUNK = 32 * 1024 * 1024;

const nf1 = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 1, minimumFractionDigits: 1});
const nf0 = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 0});

/** 1_288_490_189 → "1,2 ГБ" (binary units, Russian decimal comma). */
export function formatBytes(n: number): string {
	if (!Number.isFinite(n) || n < 0) return '—';
	if (n < 1024) return `${nf0.format(n)} Б`;
	if (n < 1024 ** 2) return `${nf0.format(n / 1024)} КБ`;
	if (n < 1024 ** 3) return `${nf0.format(n / 1024 ** 2)} МБ`;
	return `${nf1.format(n / 1024 ** 3)} ГБ`;
}

/** 47.3 → "0:47", 3725 → "1:02:05". */
export function formatDuration(s: number): string {
	const t = Math.max(0, Math.round(s));
	const [h, m, sec] = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60];
	const p = (n: number) => String(n).padStart(2, '0');
	return h > 0 ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`;
}

/** Seconds left → "~20 с", "~3 мин", "~1 ч 5 мин". */
export function formatEta(s: number): string {
	if (!Number.isFinite(s) || s < 0) return '';
	if (s < 60) return `~${Math.max(1, Math.round(s))} с`;
	if (s < 3600) return `~${Math.round(s / 60)} мин`;
	return `~${Math.floor(s / 3600)} ч ${Math.round((s % 3600) / 60)} мин`;
}

/** "Загружается: 1,2 ГБ из 1,9 ГБ · 63 % · осталось ~20 с". */
export function progressText(received: number, size: number, bytesPerSecond: number | null): string {
	const pct = size > 0 ? Math.floor((received / size) * 100) : 0;
	const eta = bytesPerSecond && bytesPerSecond > 0 ? formatEta((size - received) / bytesPerSecond) : '';
	return `Загружается: ${formatBytes(received)} из ${formatBytes(size)} · ${pct} %${eta ? ` · осталось ${eta}` : ''}`;
}

/**
 * The name the finished upload gets in media/: the date, then the original name with anything a file system or the
 * command line might trip on turned into «-» (letters of any language stay): "IMG 4817 (1).MOV" → "2026-12-07-IMG-4817-1.MOV".
 */
export function storedName(original: string, today = new Date()): string {
	const clean = original.replace(/^.*[\\/]/, '').normalize('NFC');
	const dot = clean.lastIndexOf('.');
	const ext = (dot > 0 ? clean.slice(dot) : '.mp4').toLowerCase();
	const stem = (dot > 0 ? clean.slice(0, dot) : clean)
		.replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-')
		.replace(/-{2,}/g, '-')
		.replace(/^[-_.]+|-+$/g, '');
	// At most 60 letters and 180 UTF-8 bytes: with the date, "-2" and the extension the name stays under the 255 bytes a
	// file system allows (60 letters outside the BMP would be 240 bytes alone).
	let short = '';
	for (const c of Array.from(stem).slice(0, 60)) {
		if (new TextEncoder().encode(short + c).length > 180) break;
		short += c;
	}
	short = short.replace(/-+$/, '') || 'video';
	return `${localDate(today)}-${short}${VIDEO_EXT.test(ext) ? ext : '.mp4'}`;
}

/** Ranges of the chunks still to send, from the server's offset on. */
export function chunksFrom(received: number, size: number, chunk = CHUNK): {start: number; end: number}[] {
	const out: {start: number; end: number}[] = [];
	for (let s = received; s < size; s += chunk) out.push({start: s, end: Math.min(size, s + chunk) - 1});
	return out;
}

/** Speed over the last samples (bytes per second), so one slow or fast chunk does not swing the time left. */
export function speedOf(samples: readonly {t: number; bytes: number}[]): number | null {
	if (samples.length < 2) return null;
	const a = samples[0];
	const b = samples[samples.length - 1];
	const dt = (b.t - a.t) / 1000;
	return dt > 0.2 ? (b.bytes - a.bytes) / dt : null;
}

/** A file picked again after a reload is the same upload when its name, size and modification time match. */
export const fileKey = (f: {name: string; size: number; lastModified: number}): string => `${f.name}|${f.size}|${f.lastModified}`;
