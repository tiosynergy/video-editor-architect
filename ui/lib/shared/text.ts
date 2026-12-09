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

/** Where a word sequence starts in `spoken` at or after `from` (-1 if it is not there). */
function findRun(spoken: readonly string[], run: readonly string[], from: number): number {
	if (run.length === 0) return -1;
	for (let k = from; k + run.length <= spoken.length; k++) if (run.every((w, q) => spoken[k + q] === w)) return k;
	return -1;
}

/** Every place a word sequence starts in `spoken`. */
function allRuns(spoken: readonly string[], run: readonly string[]): number[] {
	const out: number[] = [];
	for (let k = findRun(spoken, run, 0); k >= 0; k = findRun(spoken, run, k + 1)) out.push(k);
	return out;
}

/** «12.50 s» → 12.5 (NaN when it is not a time). */
export const secondsOf = (s: string): number => Number(/(\d+(?:[.,]\d+)?)/.exec(s)?.[1]?.replace(',', '.') ?? Number.NaN);

/**
 * Puts a phrase brought back from «Выброшено автоматически» where it was said: before the first paragraph of the
 * script that comes after it in the recording (cuts.ts refuses words out of order). `spoken` is every word of the
 * recording in order (transcript.json). A phrase said more than once (a retake of a kept one) is found by when the
 * thrown-out take started (`take`: its start in the list and the start of every spoken word), not as its first
 * occurrence. null when the phrase or the script cannot be placed: the caller falls back to the cursor.
 */
export function placeRestored(script: string, phrase: string, spoken: readonly string[], take?: {from: number; starts: readonly number[]}): string | null {
	const said = spoken.map((w) => words(w)[0] ?? '');
	const runs = allRuns(said, words(phrase));
	if (runs.length === 0) return null;
	let at = runs[0];
	if (runs.length > 1) {
		if (!take || !Number.isFinite(take.from)) return null; // which take is unknown: the cursor, not a guess
		const dist = (k: number) => Math.abs((take.starts[k] ?? Number.NaN) - take.from);
		const timed = runs.filter((k) => Number.isFinite(dist(k)));
		if (timed.length === 0) return null;
		at = timed.reduce((best, k) => (dist(k) < dist(best) ? k : best));
	}
	// One phrase per line (approved-text.txt) or per paragraph (proposed-text.md): either way each line is a phrase,
	// and the result keeps the script's own separator.
	const paragraphs = script.split('\n').map((p) => p.trim()).filter(Boolean);
	const gap = /\n\s*\n/.test(script.trim()) ? '\n\n' : '\n';
	let cursor = 0;
	for (let i = 0; i < paragraphs.length; i++) {
		const w = words(paragraphs[i]);
		// The whole phrase, or (a spelling was fixed) its first 4 or 2 words: enough to tell two takes apart.
		let k = findRun(said, w, cursor);
		if (k < 0) k = findRun(said, w.slice(0, 4), cursor);
		if (k < 0) k = findRun(said, w.slice(0, 2), cursor);
		if (k < 0) return null;
		if (k > at) return [...paragraphs.slice(0, i), phrase.trim(), ...paragraphs.slice(i)].join(gap);
		cursor = k + Math.max(1, w.length);
	}
	return [...paragraphs, phrase.trim()].join(gap);
}

/**
 * Unapplied changes of the director's work (their times are of the current cut) and a new text do not mix: the text
 * would change the cut and the changes would then land at the old times. null when there are none.
 */
export function pendingBlocksText(pending: number): string | null {
	if (pending === 0) return null;
	return `В списке «Изменения режиссуры» ${pending === 1 ? 'есть неприменённое изменение' : `есть неприменённые изменения (${pending})`}: их время — от нынешнего монтажа. Примените или отмените их, потом утверждайте текст.`;
}

/** Start of the error when the reopened text was saved but its rebuild did not start: the page offers «Пересобрать». */
export const TEXT_SAVED = 'Текст сохранён, но пересборка не запустилась:';

/** The confirmation before the text opens again, with the versions that stay. */
export function reopenWarning(latest: number | undefined): string {
	const kept = latest === undefined ? '' : latest === 1 ? ', версия v1 сохранится и останется доступна' : `, версии v1–v${latest} сохранятся и останутся доступны`;
	return `Текст откроется для правки. После утверждения рилс пересоберётся: режиссура — заново${kept}.`;
}

/** Tooltip of «до правки текста»: when the base changed and where the old one is kept. */
export function archivedTitle(b: {archive: string; date: string | null}): string {
	const when = b.date ? new Date(b.date).toLocaleString('ru-RU', {dateStyle: 'medium', timeStyle: 'short'}) : null;
	return `Собрана на прежнем тексте${when ? `; текст поменяли ${when}` : ''}. Её база хранится в bases/${b.archive}: версия открывается и рендерится как раньше.`;
}

/** One of the reel's text files, as read from disk: when it was last written and what it holds. */
export type TextFile = {mtimeMs: number; text: string};

/**
 * The text the reel goes with now, out of the three files that can hold it: proposed-text.md (cuts.ts, a new proposal),
 * approved-text.txt (cuts.ts --aplicar-texto, the applied one) and edited-text-ui.md (MG-Studio, sent to the rebuild
 * but maybe not applied yet). The newest wins: a new proposal (the editing started over) makes an older approval
 * stale, and a text just sent stands until cuts.ts writes it as approved. null when the proposal is the current text.
 * Ties go to the approved text (it is written last from the edited one), then to the edited one.
 */
export function currentApprovedText(files: {proposed: TextFile | null; approved: TextFile | null; edited: TextFile | null}): string | null {
	const {proposed} = files;
	// An empty file holds no text: it is as if it were not there.
	const approved = files.approved?.text.trim() ? files.approved : null;
	const script = files.edited ? parseProposedText(files.edited.text).script : '';
	const edited = files.edited && script ? {mtimeMs: files.edited.mtimeMs, text: script} : null;
	const after = (a: TextFile, b: TextFile | null) => b === null || a.mtimeMs >= b.mtimeMs;
	if (approved && after(approved, proposed) && after(approved, edited)) return approved.text;
	if (edited && after(edited, proposed) && (approved === null || edited.mtimeMs > approved.mtimeMs)) return edited.text;
	return null;
}

// ───────────────────────── «Исправить слово» ─────────────────────────

/** A word as cuts.ts compares it (normalizarPalabra): lowercase, no accents, no punctuation. */
export const wordKey = (w: string): string => strip(w).replace(/[^\p{L}\p{N}]/gu, '');

export type WordSpan = {start: number; end: number; text: string};

/** Every whole word of `script` (runs of non-space), with its place in the string. */
export function wordSpans(script: string): WordSpan[] {
	const out: WordSpan[] = [];
	for (const m of script.matchAll(/\S+/gu)) out.push({start: m.index ?? 0, end: (m.index ?? 0) + m[0].length, text: m[0]});
	return out.filter((s) => wordKey(s.text) !== '');
}

/** The word under the cursor or the selection (the first one it touches), or null. */
export function wordAt(script: string, from: number, to = from): WordSpan | null {
	return wordSpans(script).find((s) => s.end >= from && s.start <= Math.max(from, to)) ?? null;
}

/** Where the same word appears (compared like cuts.ts, punctuation and case ignored). */
export const sameWord = (script: string, word: string): WordSpan[] => wordSpans(script).filter((s) => wordKey(s.text) === wordKey(word));

/** The letters of a word between its leading and trailing punctuation: «"хелеці,» → [«"», «хелеці», «,»]. */
function splitPunctuation(token: string): [string, string, string] {
	const m = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su.exec(token);
	return m ? [m[1], m[2], m[3]] : ['', token, ''];
}

/**
 * Replaces the spelling of the words in `spans` (from wordSpans of the same `script`) by `to`, keeping each word's
 * punctuation («хелеці.» → «хайлайті.»). The sound and timing stay those of the spoken word: cuts.ts maps the new
 * spelling to the same place in the recording.
 */
export function respell(script: string, spans: readonly WordSpan[], to: string): string {
	const word = to.trim();
	let out = script;
	for (const s of [...spans].sort((a, b) => b.start - a.start)) {
		const [pre, , post] = splitPunctuation(s.text);
		out = out.slice(0, s.start) + pre + word + post + out.slice(s.end);
	}
	return out;
}

/** A correction is one word for one word (cuts.ts maps it 1:1 to the spoken word); null when it is fine. */
export function correctionProblem(from: string, to: string): string | null {
	if (wordKey(from) === '') return 'Выделите в тексте слово, которое распозналось неправильно.';
	if (/\s/.test(from.trim())) return 'Исправляется одно слово за раз: выделите только его.';
	if (wordKey(to) === '') return 'Впишите, как слово пишется правильно.';
	if (/\s/.test(to.trim())) return 'Правильное написание должно быть одним словом: звук и тайминг берутся от одного услышанного слова.';
	if (bare(from.trim()) === bare(to.trim())) return 'Написание не изменилось.';
	return null;
}

export const bare = (w: string): string => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/**
 * Which word of the recording (index into `spoken`, every word in order) a word of the script stands for, found by
 * the word itself and its neighbours on both sides: the script may already carry another spelling («хайлйті» where
 * whisper heard «хелеці»), and part of the recording around it may be cut. Null unless one place clearly wins: two
 * places that match as well (one by the words before, the other by the words after) or a match on one side only
 * while the script has words on both sides is ambiguous, and the page then asks the creator what was heard.
 */
export function heardIndex(script: string, span: WordSpan, spoken: readonly string[]): number | null {
	const keys = spoken.map(wordKey);
	const spans = wordSpans(script);
	const at = spans.findIndex((s) => s.start === span.start);
	if (at < 0) return null;
	const k = spans.map((s) => wordKey(s.text));
	const own = k[at];
	const N = 3;
	const before = k.slice(Math.max(0, at - N), at);
	const after = k.slice(at + 1, at + 1 + N);
	let best = 0;
	let winners: number[] = [];
	let sides: [number, number] = [0, 0];
	for (let p = 0; p < keys.length; p++) {
		let b = 0;
		while (b < before.length && p - 1 - b >= 0 && keys[p - 1 - b] === before[before.length - 1 - b]) b++;
		let a = 0;
		while (a < after.length && p + 1 + a < keys.length && keys[p + 1 + a] === after[a]) a++;
		const self = keys[p] === own ? 1 : 0;
		const score = b + a + self * 2;
		if (score === 0) continue;
		if (score > best) {
			best = score;
			winners = [p];
			sides = [b, a];
		} else if (score === best) winners.push(p);
	}
	if (winners.length !== 1) return null;
	const p = winners[0];
	if (keys[p] === own) return p;
	// Not the word itself: both neighbours must agree, unless the script has none on one side.
	if ((before.length > 0 && sides[0] === 0) || (after.length > 0 && sides[1] === 0)) return null;
	return p;
}

/**
 * Whether word i may be one piece of a dictionary rule over several words: a word of whisper split into several
 * ("Claudelanada" → "Claude de la nada") or several words replaced together ("cloud code" → "Claude Code"). A
 * dictionary entry for that one piece would either replace the whole rule or never fire (transcribe.ts applies the
 * longest rule once), so it is only corrected in the reel. Taken as such whenever a neighbour was changed by the
 * dictionary too: the transcription does not say which rule did it. `heard` holds t_whisper per word, '' when untouched.
 */
export function isSplitPart(heard: readonly string[], i: number): boolean {
	return (heard[i] ?? '') !== '' && ((heard[i - 1] ?? '') !== '' || (heard[i + 1] ?? '') !== '');
}
