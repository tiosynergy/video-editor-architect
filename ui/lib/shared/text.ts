import type {DiscardedPhrase, ProposedText} from './types';

const strip = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Finds the line index of a "## <title>" heading (accents and case ignored); any of the titles matches. */
function headingIndex(lines: string[], titles: readonly string[]): number {
	const wanted = titles.map(strip);
	return lines.findIndex((l) => {
		const m = /^\s*##\s+(.+?)\s*$/.exec(l);
		return m !== null && wanted.includes(strip(m[1]));
	});
}

/** Section titles: Russian (written now) and Spanish (proposed-text.md written before the translation). */
const SCRIPT = ['Текст', 'Guion'];
const DISCARDED_TITLES = ['Отброшенные фразы', 'Frases descartadas'];

function sectionBody(lines: string[], start: number): string[] {
	if (start < 0) return [];
	const body: string[] = [];
	for (let i = start + 1; i < lines.length; i++) {
		if (/^\s*##\s+/.test(lines[i])) break;
		body.push(lines[i]);
	}
	return body;
}

/** Discarded phrase line: `1. «text» (12.3–13.0) — reason.` */
const DISCARDED = /^\s*(\d+)\.\s*«(.+)»\s*\(([^–)]+)–([^)]+)\)\s*[—-]\s*(.+?)\.?\s*$/;

/** Reads proposed-text.md, written by tools/cuts.ts: "## Текст" and "## Отброшенные фразы" (or the old Spanish titles). */
export function parseProposedText(raw: string): ProposedText {
	const lines = raw.replace(/\r\n/g, '\n').split('\n');
	const script = sectionBody(lines, headingIndex(lines, SCRIPT)).join('\n').trim();
	const discarded: DiscardedPhrase[] = [];
	for (const line of sectionBody(lines, headingIndex(lines, DISCARDED_TITLES))) {
		const m = DISCARDED.exec(line);
		if (m) discarded.push({n: Number(m[1]), text: m[2], from: m[3].trim(), to: m[4].trim(), reason: m[5]});
	}
	return {script, discarded, raw};
}

/**
 * Builds the approved text file: the original markdown with only the "## Текст" section replaced.
 * cuts.ts --aplicar-texto reads only that section, so the rest is kept as context.
 */
export function replaceScript(raw: string, script: string): string {
	const lines = raw.replace(/\r\n/g, '\n').split('\n');
	const start = headingIndex(lines, SCRIPT);
	if (start < 0) return `## Текст\n\n${script.trim()}\n`;
	let end = lines.length;
	for (let i = start + 1; i < lines.length; i++) {
		if (/^\s*##\s+/.test(lines[i])) {
			end = i;
			break;
		}
	}
	return [...lines.slice(0, start + 1), '', script.trim(), '', ...lines.slice(end)].join('\n');
}

/** Words of a text, for the "only delete, never add" check (US-3.2). */
export const words = (s: string): string[] =>
	strip(s)
		.split(/\s+/)
		// Same as cuts.ts normalizarPalabra: punctuation inside a word (' ’ -) is dropped, so «м'ята» = «м’ята».
		.map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
		.filter(Boolean);

function letterDistance(a: string, b: string): number {
	const x = [...a];
	const y = [...b];
	let row = Array.from({length: y.length + 1}, (_, j) => j);
	for (let i = 1; i <= x.length; i++) {
		const next = [i];
		for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
		row = next;
	}
	return row[y.length];
}

/** Same rule as cuts.ts esCorreccion: fixing how whisper spelled a spoken word («тілі» → «цілі») is allowed. */
export function isSpellingFix(mine: string, spoken: string): boolean {
	const a = [...mine].length;
	const b = [...spoken].length;
	if (mine === spoken || Math.min(a, b) < 3) return false;
	return letterDistance(mine, spoken) <= (Math.max(a, b) > 5 ? 2 : 1);
}

/**
 * True when every word of `edited` appears in `original` in the same order (a subsequence):
 * the creator may only remove words, never add or reorder them.
 */
export function onlyDeletions(original: string, edited: string): boolean {
	const a = words(original);
	const b = words(edited);
	let i = 0;
	for (const w of b) {
		while (i < a.length && a[i] !== w && !isSpellingFix(w, a[i])) i++;
		if (i === a.length) return false;
		i++;
	}
	return true;
}
