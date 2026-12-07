/**
 * Editing the director's work by hand (director-notes.json), as pure rules shared by the page and the tests.
 * The UI never writes direction.json: a change becomes notes (tarjetas_forzadas, stickers_forzados, titular, quitar),
 * and the director is run again, so the change survives the next draft (CLAUDE.md, stage 8).
 *
 * A card from the draft is edited as «quitar its old text + a forced card with the new one»; a card that already is a
 * forced card is changed in place. Removing works the same way.
 */

export const MAX_CARD = 48;
/** Shortest card the editor lets through (a card must be readable). */
export const MIN_SPAN_S = 0.5;
/** A card made from a phrase stays at least this long, even if the phrase is shorter. */
export const PHRASE_MIN_S = 1.5;

export type ForcedCard = {
	texto: string;
	variante?: 'normal' | 'grande' | 'prompt';
	grupo?: string;
	entrada?: 'corte' | 'pop' | 'escritura';
	desde?: number;
	hasta?: number;
	desde_palabra?: number | string;
};

export type ForcedSticker = {asset?: string; id_catalogo?: string; ancho?: number; desde?: number; hasta?: number; desde_palabra?: number | string};

/** director-notes.json as read: keys the UI does not know stay as they are. */
export type Notes = Record<string, unknown> & {
	quitar?: string[];
	tarjetas_forzadas?: ForcedCard[];
	stickers_forzados?: ForcedSticker[];
	titular?: string | {texto: string; caja?: unknown} | null;
};

export type CardDraft = {text: string; from: number; to: number};

/**
 * Where the layer being changed is on screen: tells apart two forced cards (or stickers) with the same text (or asset).
 * `words` (the base's words, subtitles.json) are given only when matching, never stored with a pending change: with
 * them an entry placed by a word (desde_palabra, as a text change leaves it) has a time too.
 */
export type At = {from: number; to: number; words?: readonly WordLike[]};
export type WordLike = {i?: number; t: string; d: number};

/** One change waiting for «Применить и пересобрать». `key` is the layer it touches: a newer change of it replaces the older one. */
export type PendingChange =
	| {id: string; kind: 'card'; key: string; label: string; oldText: string | null; variante?: ForcedCard['variante']; card: CardDraft; at?: At}
	| {id: string; kind: 'remove'; key: string; label: string; layer: 'tarjeta' | 'sticker' | 'other'; removeKey: string; asset?: string; catalog?: string; prompt?: boolean; at?: At}
	| {id: string; kind: 'titular'; key: string; label: string; text: string}
	| {id: string; kind: 'sticker-time'; key: string; label: string; asset: string; catalog?: string; from: number; to: number; at?: At}
	/** A long forced prompt the director split into several cards: its whole text changes, its time and other keys stay. */
	| {id: string; kind: 'prompt-text'; key: string; label: string; oldText: string; text: string; at?: At};

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * The director's normalizar (tools/lib/director/text.ts): lower case and no accents («aplicacion» = «aplicación»;
 * ñ, й and ї stay, ё is е, ’ is '). A copy, not an import: this file also runs in the browser; tests/direction.test.ts
 * checks that both give the same result.
 */
export const normalize = (s: string): string =>
	s
		.normalize('NFD')
		.replace(/(?<![иИ])\u0306|(?<![іІ])\u0308|(?![\u0303\u0306\u0308])\p{M}/gu, '')
		.normalize('NFC')
		.replace(/[’ʼ`ʹ]/gu, "'")
		.toLowerCase();

/** Text as the director compares it (plan.ts comparable): case, accents, punctuation and line breaks do not matter. */
const comparable = (s: string) =>
	normalize(s)
		.replace(/[¿?¡!.,;:"'«»“”]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
export const sameText = (a: string, b: string): boolean => comparable(a) === comparable(b);

/** Cuts a phrase to `max` characters at a word boundary (a single long word is cut hard). */
export function trimTo48(text: string, max = MAX_CARD): string {
	const clean = text.replace(/\s+/g, ' ').trim();
	if (clean.length <= max) return clean;
	const cut = clean.slice(0, max + 1);
	const space = cut.lastIndexOf(' ');
	return (space > 0 ? cut.slice(0, space) : clean.slice(0, max)).replace(/[\s,;:–—-]+$/, '');
}

/** null when the times are fine, otherwise what is wrong (in Russian, for the editor). */
export function validateTimes(from: number, to: number, duration: number | null): string | null {
	if (!Number.isFinite(from) || !Number.isFinite(to)) return 'время должно быть числом';
	if (from < 0) return 'начало не может быть раньше 0 с';
	if (to <= from) return 'конец должен быть позже начала';
	if (to - from < MIN_SPAN_S - 1e-9) return `карточка короче ${MIN_SPAN_S} с не успеет прочитаться`;
	if (duration !== null && to > duration + 1e-6) return `конец позже конца рилса (${duration.toFixed(1)} с)`;
	return null;
}

/** null when the card text is fine, otherwise what is wrong. */
export function validateCardText(text: string, variante?: ForcedCard['variante']): string | null {
	const t = text.trim();
	if (!t) return 'текст карточки пустой';
	if (variante !== 'prompt' && t.length > MAX_CARD) return `длиннее ${MAX_CARD} символов бывают только карточки-промпты`;
	if (t.length > 480) return 'слишком длинный текст';
	return null;
}

const withQuitar = (notes: Notes, text: string): string[] => {
	const quitar = [...(notes.quitar ?? [])];
	if (!quitar.some((q) => sameText(q, text))) quitar.push(text);
	return quitar;
};

const forcedIndex = (notes: Notes, text: string): number => (notes.tarjetas_forzadas ?? []).findIndex((t) => sameText(t.texto, text));

/** How far (s) the time on screen may be from the time in the notes and still count as the same entry. */
const AT_TOLERANCE_S = 0.05;

/** A word as the director compares it in a word anchor (plan.ts resolverDesde → normalizar(limpiar(…))): no punctuation at its edges. */
export function wordKey(t: string): string {
	const bare = t.replace(/^[¿¡"'“”‘’«»([{—–-]+/u, '').replace(/[.,;:!?…"'“”‘’«»)\]}—–]+$/u, '');
	return normalize(bare.length > 0 ? bare : t);
}

/**
 * When an entry placed by a word starts: «Apple#2» is the 2nd time «Apple» is said (several words: the 2nd time they are
 * said in a row), a number is the word's index in the transcript. Same rule and word key as tools/lib/director/plan.ts resolverDesde.
 */
export function wordStart(words: readonly WordLike[], desdePalabra: number | string): number | undefined {
	if (typeof desdePalabra === 'number') return words.find((w) => w.i === desdePalabra)?.d;
	const nth = /^(.*\S)\s*#(\d+)$/.exec(desdePalabra.trim());
	const wanted = (nth ? nth[1] : desdePalabra).split(/\s+/).filter(Boolean).map(wordKey);
	const time = nth ? Math.max(1, Number(nth[2])) : 1;
	if (wanted.length === 0) return undefined;
	let n = 0;
	for (let j = 0; j + wanted.length <= words.length; j++) {
		if (wanted.every((w, q) => wordKey(words[j + q].t) === w) && ++n === time) return words[j].d;
	}
	return undefined;
}

type Timed = {desde?: number; hasta?: number; desde_palabra?: number | string};

/** An entry's time in the notes; one placed by a word gets its start from the words, when they are given. */
const timesOf = (e: Timed, at?: At): {desde?: number; hasta?: number} =>
	typeof e.desde === 'number' || e.desde_palabra === undefined || !at?.words ? e : {desde: wordStart(at.words, e.desde_palabra), hasta: e.hasta};

/**
 * Which entry of the notes (same text or asset) is the layer on screen, by its time:
 * - one candidate: it, unless its time in the notes does not even touch the layer's (then the layer is the director's
 *   own, with the same text or asset somewhere else: -1). A small shift by the director still counts as it;
 * - several: the only one whose time holds the layer's; none or several holding it → ambiguous, so a change never lands
 *   on the wrong entry.
 * An entry placed by a word (desde_palabra) has a start only when the words are given; one with a start but no end
 * holds the layer when they start together.
 */
export function pickByTime(candidates: readonly number[], entry: (i: number) => Timed, at?: At): number | 'ambiguous' | -1 {
	const times = (i: number) => timesOf(entry(i), at);
	if (candidates.length === 0) return -1;
	if (candidates.length === 1) {
		const t = times(candidates[0]);
		const timed = at && typeof t.desde === 'number' && typeof t.hasta === 'number';
		return timed && (t.hasta! < at.from - AT_TOLERANCE_S || t.desde! > at.to + AT_TOLERANCE_S) ? -1 : candidates[0];
	}
	if (!at) return 'ambiguous';
	const holding = candidates.filter((i) => {
		const t = times(i);
		if (typeof t.desde !== 'number') return false;
		if (typeof t.hasta !== 'number') return Math.abs(t.desde - at.from) <= AT_TOLERANCE_S;
		return t.desde - AT_TOLERANCE_S <= at.from && at.to <= t.hasta + AT_TOLERANCE_S;
	});
	return holding.length === 1 ? holding[0] : 'ambiguous';
}

const forcedCardAt = (notes: Notes, text: string, at?: At): number | 'ambiguous' | -1 => {
	const list = notes.tarjetas_forzadas ?? [];
	return pickByTime(list.flatMap((t, i) => (sameText(t.texto, text) ? [i] : [])), (i) => list[i], at);
};

/** A forced sticker is written with its asset or with its catalog id (id_catalogo); the layer on screen has both. */
const sameSticker = (s: ForcedSticker, asset: string | undefined, catalog: string | undefined): boolean =>
	(asset !== undefined && s.asset === asset) || (catalog !== undefined && s.id_catalogo === catalog);

const forcedStickerAt = (notes: Notes, asset: string | undefined, at?: At, catalog?: string): number | 'ambiguous' | -1 => {
	const list = notes.stickers_forzados ?? [];
	return pickByTime(list.flatMap((s, i) => (sameSticker(s, asset, catalog) ? [i] : [])), (i) => list[i], at);
};

/** The forced card a card on screen comes from: the same text, or (a long prompt is split into several cards) the one prompt that holds it. */
export type ForcedMatch = {index: number; part: false} | {index: number; part: true; whole: string} | {ambiguous: true} | null;

export function findForcedCard(notes: Notes, text: string, isPrompt: boolean, at?: At): ForcedMatch {
	const k = forcedCardAt(notes, text, at);
	if (k === 'ambiguous') return {ambiguous: true};
	if (k >= 0) return {index: k, part: false};
	// Only a prompt card can be a part: a short card of the director («Claude») is never a piece of the creator's prompt.
	if (!isPrompt) return null;
	const piece = comparable(text);
	if (!piece) return null;
	// Word boundaries on both sides: «бот» is not a part of «работа».
	const holds = (whole: string) => ` ${comparable(whole)} `.includes(` ${piece} `);
	const list = notes.tarjetas_forzadas ?? [];
	const hit = pickByTime(list.flatMap((t, i) => (t.variante === 'prompt' && holds(t.texto) ? [i] : [])), (i) => list[i], at);
	if (hit === 'ambiguous') return {ambiguous: true};
	return hit >= 0 ? {index: hit, part: true, whole: list[hit].texto} : null;
}

const PART_AMBIGUOUS = 'этот текст есть в нескольких карточках заметок, и по времени не понять, какая из них на экране: поправьте director-notes.json вручную или через «Правку словами»';
const STICKER_AMBIGUOUS = 'в заметках несколько таких стикеров, и по времени не понять, какой из них на экране: поправьте director-notes.json вручную или через «Правку словами»';

/** Is this card one the creator forced (in director-notes.json), not one the director chose? */
export const isForcedCard = (notes: Notes, text: string): boolean => forcedIndex(notes, text) >= 0;
export const isForcedSticker = (notes: Notes, asset: string): boolean => (notes.stickers_forzados ?? []).some((s) => s.asset === asset);

/** Is this sticker on screen one of the notes (not the director's own with the same asset)? Ambiguous counts as yes: the editor then explains. */
export const isForcedStickerLayer = (notes: Notes, l: {asset?: string; catalog?: string; removeKey: string | null; from: number; to: number}, words?: readonly WordLike[]): boolean =>
	Boolean(l.asset || l.catalog) && !(l.removeKey ?? '').startsWith('sticker:') && forcedStickerAt(notes, l.asset, {from: l.from, to: l.to, words}, l.catalog) !== -1;

/**
 * The key of a pending change for a layer: one per layer, so a newer change replaces the older one. All the parts of a
 * long forced prompt share the key of that prompt (its place in the notes and its text): removing one part and editing
 * another touch the same entry, while two equal prompts at different moments keep their own keys.
 */
export function pendingKeyOf(notes: Notes, l: {kind: string; id: string; text?: string; label: string; variante?: ForcedCard['variante']; from: number; to: number}, words?: readonly WordLike[]): string {
	if (l.kind === 'tarjeta' && l.variante === 'prompt') {
		const m = findForcedCard(notes, l.text ?? l.label, true, {from: l.from, to: l.to, words});
		if (m && !('ambiguous' in m) && m.part) return `prompt-${m.index}-${m.whole}`;
	}
	return `${l.kind}-${l.id}`;
}

/**
 * The notes while a batch of changes is applied. Every change finds its entry in the notes as they were before the
 * batch (`src`), so two equal cards or stickers can swap their times in one batch; the entries keep their places (a
 * removed one is a hole until the end) and new cards go after them.
 */
type Work = {src: Notes; notes: Notes; cards: (ForcedCard | null)[]; stickers: (ForcedSticker | null)[]; added: ForcedCard[]; cardsTouched: boolean; stickersTouched: boolean};

const startWork = (src: Notes): Work => ({src, notes: {...src}, cards: [...(src.tarjetas_forzadas ?? [])], stickers: [...(src.stickers_forzados ?? [])], added: [], cardsTouched: false, stickersTouched: false});

function finish(w: Work): Notes {
	const out: Notes = {...w.notes};
	if (w.cardsTouched) out.tarjetas_forzadas = [...w.cards.filter((t): t is ForcedCard => t !== null), ...w.added];
	if (w.stickersTouched) out.stickers_forzados = w.stickers.filter((t): t is ForcedSticker => t !== null);
	return out;
}

const GONE = 'эту запись заметок уже убирает другое изменение из списка: отмените одно из них';

function live<T>(list: (T | null)[], k: number): T {
	const cur = list[k];
	if (cur === null || cur === undefined) throw new Error(GONE);
	return cur;
}

const once = (notes: Notes, f: (w: Work) => void): Notes => {
	const w = startWork(notes);
	f(w);
	return finish(w);
};

function cardEdit(w: Work, oldText: string | null, card: CardDraft, variante?: ForcedCard['variante'], at?: At): void {
	const fresh: ForcedCard = {texto: card.text.trim(), desde: r3(card.from), hasta: r3(card.to)};
	const m = oldText === null ? null : findForcedCard(w.src, oldText, variante === 'prompt', at);
	if (m && 'ambiguous' in m) throw new Error(PART_AMBIGUOUS);
	if (m?.part) throw new Error('это часть длинной карточки: правится вся карточка целиком');
	w.cardsTouched = true;
	if (m) {
		const {desde_palabra: _gone, ...rest} = live(w.cards, m.index);
		w.cards[m.index] = {...rest, ...fresh};
		return;
	}
	if (variante && variante !== 'normal') fresh.variante = variante;
	w.added.push(fresh);
	if (oldText !== null) w.notes = {...w.notes, quitar: withQuitar(w.notes, oldText)};
}

function removeFrom(w: Work, target: {layer: 'tarjeta' | 'sticker' | 'other'; removeKey: string; asset?: string; catalog?: string; prompt?: boolean; at?: At}): void {
	if (target.layer === 'tarjeta') {
		// A part of a split prompt takes the whole forced prompt with it: quitar only filters the director's own candidates.
		const m = findForcedCard(w.src, target.removeKey, target.prompt === true, target.at);
		if (m && 'ambiguous' in m) throw new Error(PART_AMBIGUOUS);
		if (m) {
			w.cards[m.index] = null;
			w.cardsTouched = true;
			return;
		}
	}
	// A sticker removed by its concept («sticker:dinero») is the director's own: never one of the notes, even with the same asset.
	if (target.layer === 'sticker' && (target.asset || target.catalog) && !target.removeKey.startsWith('sticker:')) {
		const k = forcedStickerAt(w.src, target.asset, target.at, target.catalog);
		if (k === 'ambiguous') throw new Error(STICKER_AMBIGUOUS);
		if (k >= 0) {
			w.stickers[k] = null;
			w.stickersTouched = true;
			return;
		}
	}
	w.notes = {...w.notes, quitar: withQuitar(w.notes, target.removeKey)};
}

function stickerTime(w: Work, asset: string, from: number, to: number, at?: At, catalog?: string): void {
	const k = forcedStickerAt(w.src, asset, at, catalog);
	if (k === 'ambiguous') throw new Error(STICKER_AMBIGUOUS);
	if (k < 0) throw new Error('время можно менять только у стикера, добавленного вручную');
	const {desde_palabra: _gone, ...rest} = live(w.stickers, k);
	w.stickers[k] = {...rest, desde: r3(from), hasta: r3(to)};
	w.stickersTouched = true;
}

function promptText(w: Work, oldText: string, text: string, at?: At): void {
	const k = forcedCardAt(w.src, oldText, at);
	if (k === 'ambiguous') throw new Error(PART_AMBIGUOUS);
	if (k < 0) throw new Error(`промпт «${oldText.slice(0, 40)}» уже не в заметках: обновите страницу`);
	w.cards[k] = {...live(w.cards, k), texto: text.trim()};
	w.cardsTouched = true;
}

/**
 * A card with new text or time. A forced card changes in place (its other keys stay); a card from the draft goes to
 * quitar by its old text and comes back as a forced card; oldText null adds a new card.
 */
export const applyCardEdit = (notes: Notes, oldText: string | null, card: CardDraft, variante?: ForcedCard['variante'], at?: At): Notes => once(notes, (w) => cardEdit(w, oldText, card, variante, at));

/** Takes a layer out: a forced card or sticker leaves the notes, anything from the draft goes to quitar. */
export const removeLayer = (notes: Notes, target: {layer: 'tarjeta' | 'sticker' | 'other'; removeKey: string; asset?: string; catalog?: string; prompt?: boolean; at?: At}): Notes => once(notes, (w) => removeFrom(w, target));

/** The headline's text; its box (caja), if the notes had one, stays. */
export function setTitular(notes: Notes, text: string): Notes {
	const t = text.trim();
	const cur = notes.titular;
	return {...notes, titular: cur && typeof cur === 'object' ? {...cur, texto: t} : t};
}

/** New time of a forced sticker. A sticker from the draft has no stable name to move it by: the editor only offers «Убрать». */
export const setStickerTime = (notes: Notes, asset: string, from: number, to: number, at?: At, catalog?: string): Notes => once(notes, (w) => stickerTime(w, asset, from, to, at, catalog));

/** New text of a whole forced prompt (found by its full old text); its time, variant and other keys stay. */
export const setPromptText = (notes: Notes, oldText: string, text: string, at?: At): Notes => once(notes, (w) => promptText(w, oldText, text, at));

function step(w: Work, c: PendingChange, words?: readonly WordLike[]): void {
	const at = 'at' in c && c.at ? {...c.at, words} : undefined;
	switch (c.kind) {
		case 'card':
			return cardEdit(w, c.oldText, c.card, c.variante, at);
		case 'remove':
			return removeFrom(w, {layer: c.layer, removeKey: c.removeKey, asset: c.asset, catalog: c.catalog, prompt: c.prompt, at});
		case 'titular':
			w.notes = setTitular(w.notes, c.text);
			return;
		case 'sticker-time':
			return stickerTime(w, c.asset, c.from, c.to, at, c.catalog);
		case 'prompt-text':
			return promptText(w, c.oldText, c.text, at);
	}
}

/** One change on top of the notes; `words` (the base's words) let it find an entry placed by a word. */
export const applyChange = (notes: Notes, c: PendingChange, words?: readonly WordLike[]): Notes => applyPending(notes, [c], words);

/**
 * All pending changes, in the order they were made, on top of the notes as they are now on disk. Each one finds its
 * entry in those notes, not in what the changes before it made of them: every layer was picked on screen before any
 * change was applied.
 */
export function applyPending(notes: Notes, list: readonly PendingChange[], words?: readonly WordLike[]): Notes {
	const w = startWork(notes);
	for (const c of list) step(w, c, words);
	return finish(w);
}

/** Adds a change; a newer change of the same layer replaces the older one (so the list never edits a layer twice). */
export const mergePending = (list: readonly PendingChange[], change: PendingChange): PendingChange[] => [...list.filter((c) => c.key !== change.key), change];

export const undoPending = (list: readonly PendingChange[], id: string): PendingChange[] => list.filter((c) => c.id !== id);

export type Word = {i: number; t: string; d: number; h: number};

/** A card from the words the creator selected: their text (cut to 48 at a word boundary), from the first word to the end of the phrase. */
export function addCardFromPhrase(words: readonly Word[], duration: number | null): CardDraft {
	if (words.length === 0) throw new Error('выберите слова фразы');
	const from = words[0].d;
	const end = Math.max(words.at(-1)!.h, from + PHRASE_MIN_S);
	return {text: trimTo48(words.map((w) => w.t).join(' ')), from: r3(from), to: r3(duration !== null ? Math.min(end, duration) : end)};
}

/** Words between two picked indexes (in either order). */
export const wordRange = (words: readonly Word[], a: number, b: number): Word[] => words.slice(Math.min(a, b), Math.max(a, b) + 1);

const span = (from: number, to: number) => `${from.toFixed(1)}–${to.toFixed(1)} с`;
const short = (s: string) => `«${s.length > 40 ? `${s.slice(0, 39)}…` : s}»`;
const whole = (s: string) => `«${s.replace(/\s+/g, ' ').trim()}»`;

/**
 * One line for the list «Изменения режиссуры» (texts cut to 40 characters), or with `full` every text whole: the
 * request for a word edit must carry the new text to its last character.
 */
export function describeChange(c: PendingChange, full = false): string {
	const line = changeLine(c, full);
	// Two layers can share a text or an asset: the request names the one the creator chose by its time on screen.
	const at = 'at' in c ? c.at : undefined;
	return full && at ? `${line} (выбран слой на ${span(at.from, at.to)} в последней версии)` : line;
}

function changeLine(c: PendingChange, full: boolean): string {
	const q = full ? whole : short;
	switch (c.kind) {
		case 'card':
			return c.oldText === null
				? `Новая карточка ${q(c.card.text)}, ${span(c.card.from, c.card.to)}`
				: sameText(c.oldText, c.card.text)
					? `Карточка ${q(c.card.text)}: ${span(c.card.from, c.card.to)}`
					: `Карточка ${q(c.oldText)} → ${q(c.card.text)}, ${span(c.card.from, c.card.to)}`;
		case 'remove':
			// The label of a card is cut for the list; its removal key is its whole text.
			return `Убрать ${q(full && c.layer === 'tarjeta' ? c.removeKey : c.label)}`;
		case 'titular':
			return `Заголовок → ${q(c.text)}`;
		case 'sticker-time':
			return `Стикер ${q(c.label)}: ${span(c.from, c.to)}`;
		case 'prompt-text':
			return `Промпт ${q(c.oldText)} → ${q(c.text)}`;
	}
}

/** Pending changes are kept per reel in sessionStorage, so a reload of the page does not lose them. */
export function parsePending(raw: string | null): PendingChange[] {
	if (!raw) return [];
	try {
		const v = JSON.parse(raw) as unknown;
		return Array.isArray(v) ? (v.filter((c) => c && typeof c === 'object' && typeof (c as PendingChange).id === 'string' && typeof (c as PendingChange).key === 'string') as PendingChange[]) : [];
	} catch {
		return [];
	}
}

export const newChangeId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Where an edit-vN.json came from (projects/<slug>/versions-origin.json): build-edl from the director, or adjust (a word edit). */
export type VersionOrigin = {tipo: 'director'} | {tipo: 'ajuste'; desde: number};

/**
 * Has the latest version changes that are not in the director's work (word edits)? A rebuild from the notes makes a
 * new version from direction.json and would leave them out.
 * - none: the latest version is a director build;
 * - edited: it comes (through one or more word edits) from the director build `builtFrom`;
 * - unknown: a version made before the studio kept origins: it may have word edits.
 */
export type WordEdits = {state: 'none' | 'edited' | 'unknown'; edited: number[]; builtFrom: number | null};

export function wordEditsSinceBuild(latest: number | undefined, origins: Readonly<Record<string, VersionOrigin | undefined>>): WordEdits {
	if (latest === undefined) return {state: 'none', edited: [], builtFrom: null};
	const edited: number[] = [];
	const seen = new Set<number>();
	for (let v = latest; !seen.has(v); ) {
		seen.add(v);
		const o = origins[String(v)];
		if (o?.tipo === 'director') return {state: edited.length > 0 ? 'edited' : 'none', edited, builtFrom: v};
		if (o?.tipo !== 'ajuste' || !Number.isInteger(o.desde) || o.desde < 1) break;
		edited.push(v);
		v = o.desde;
	}
	return {state: edited.length > 0 ? 'edited' : 'unknown', edited, builtFrom: null};
}

/** Paths that differ between two versions («stickers[k1].caja.y»), at most `max`: what a rebuild would drop. */
export function changedPaths(a: unknown, b: unknown, max = 8): string[] {
	const out: string[] = [];
	const walk = (x: unknown, y: unknown, path: string) => {
		if (out.length >= max) return;
		if (Object.is(x, y)) return;
		if (Array.isArray(x) && Array.isArray(y)) {
			const byId = (arr: unknown[]) => arr.every((e) => e && typeof e === 'object' && typeof (e as {id?: unknown}).id === 'string');
			if (byId(x) && byId(y)) {
				const ids = [...new Set([...x, ...y].map((e) => (e as {id: string}).id))];
				for (const id of ids) walk(x.find((e) => (e as {id: string}).id === id), y.find((e) => (e as {id: string}).id === id), `${path}[${id}]`);
				return;
			}
			if (x.length !== y.length) {
				out.push(path || '(всё)');
				return;
			}
			x.forEach((e, i) => walk(e, y[i], `${path}[${i}]`));
			return;
		}
		if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !Array.isArray(y)) {
			for (const k of [...new Set([...Object.keys(x), ...Object.keys(y)])]) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], path ? `${path}.${k}` : k);
			return;
		}
		out.push(path || '(всё)');
	};
	walk(a, b, '');
	return out;
}

/** The pending changes as one request for a word edit of the latest version (instead of a rebuild from the notes). */
export const pendingAsRequest = (list: readonly PendingChange[]): string => `Поправь в последней версии: ${list.map((c, i) => `${i + 1}) ${describeChange(c, true)}`).join('; ')}.`;
