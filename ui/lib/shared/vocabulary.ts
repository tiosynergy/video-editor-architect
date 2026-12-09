/** Dictionary of terms and corrections (library/vocabulary.json + vocabulary.local.json), as the page sees it. */
export type Vocabulary = {
	/** Names whisper should recognize (brands, products, people): they go into whisper's prompt. */
	terminos: string[];
	/** "how whisper hears it": "how it is spelled", applied at the end of every transcription. */
	correcciones: Record<string, string>;
};

export type VocabularyState = {shared: Vocabulary; local: Vocabulary};

/** One change to the creator's own dictionary (POST /api/vocabulary). */
export type VocabularyChange =
	| {op: 'addTerm'; term: string}
	| {op: 'removeTerm'; term: string}
	| {op: 'addCorrection'; from: string; to: string}
	| {op: 'removeCorrection'; from: string};

export const MAX_TERMS = 200;
export const MAX_CORRECTIONS = 500;
const MAX_LENGTH = 80;

const wordsOf = (s: string): string[] => s.trim().split(/\s+/).filter(Boolean);

/** The key a correction is stored under: the heard words in lowercase, without the punctuation around them. */
export const correctionKey = (from: string): string =>
	wordsOf(from)
		.map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
		.filter(Boolean)
		.join(' ')
		.toLocaleLowerCase();

/**
 * Why a correction cannot be used by tools/transcribe.ts (aplicarCorrecciones), or null: the replacement has one word,
 * the same number of words as the key, or the key has one word.
 */
export function correctionError(from: string, to: string): string | null {
	const a = wordsOf(from);
	const b = wordsOf(to);
	if (a.length === 0 || b.length === 0) return 'пустое исправление';
	if (from.length > MAX_LENGTH || to.length > MAX_LENGTH) return `«${from}» → «${to}»: слишком длинно (до ${MAX_LENGTH} знаков)`;
	if (b.length !== 1 && b.length !== a.length && a.length !== 1) return `«${from}» → «${to}» меняет число слов`;
	return null;
}

/**
 * Terms and corrections from any JSON: trimmed, without duplicates. Not strict: what does not fit is dropped (reading
 * a file). Strict: the first problem is thrown, in Russian (writing what the creator typed).
 */
export function cleanVocabulary(raw: unknown, strict = false): Vocabulary {
	const problem = (message: string): void => {
		if (strict) throw new Error(message);
	};
	const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as {terminos?: unknown; correcciones?: unknown}) : {};
	const terminos: string[] = [];
	const seen = new Set<string>();
	for (const t of Array.isArray(data.terminos) ? data.terminos : []) {
		if (typeof t !== 'string' || t.trim() === '') continue;
		const term = t.trim().replace(/\s+/g, ' ');
		if (term.length > MAX_LENGTH) {
			problem(`термин «${term.slice(0, 20)}…» длиннее ${MAX_LENGTH} знаков`);
			continue;
		}
		if (seen.has(term.toLocaleLowerCase())) continue;
		seen.add(term.toLocaleLowerCase());
		terminos.push(term);
	}
	if (terminos.length > MAX_TERMS) problem(`терминов больше ${MAX_TERMS}: whisper всё равно читает только первые`);
	const correcciones: Record<string, string> = {};
	const source = data.correcciones && typeof data.correcciones === 'object' && !Array.isArray(data.correcciones) ? (data.correcciones as Record<string, unknown>) : {};
	for (const [from, to] of Object.entries(source)) {
		if (typeof to !== 'string') continue;
		const key = correctionKey(from);
		const value = to.trim().replace(/\s+/g, ' ');
		if (key === '' || value === '') continue;
		const error = correctionError(key, value);
		if (error) {
			problem(error);
			continue;
		}
		// Only an identical spelling is a no-op: «claude» → «Claude» fixes the capital letter, and transcribe.ts applies it.
		if (key === value) continue;
		correcciones[key] = value;
	}
	if (Object.keys(correcciones).length > MAX_CORRECTIONS) problem(`исправлений больше ${MAX_CORRECTIONS}`);
	return {terminos: terminos.slice(0, MAX_TERMS), correcciones};
}
