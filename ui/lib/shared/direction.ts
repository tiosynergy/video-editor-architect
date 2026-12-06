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

/** One change waiting for «Применить и пересобрать». `key` is the layer it touches: a newer change of it replaces the older one. */
export type PendingChange =
	| {id: string; kind: 'card'; key: string; label: string; oldText: string | null; variante?: ForcedCard['variante']; card: CardDraft}
	| {id: string; kind: 'remove'; key: string; label: string; layer: 'tarjeta' | 'sticker' | 'other'; removeKey: string; asset?: string}
	| {id: string; kind: 'titular'; key: string; label: string; text: string}
	| {id: string; kind: 'sticker-time'; key: string; label: string; asset: string; from: number; to: number};

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Text as the director compares it: case, punctuation and line breaks do not matter. */
export const sameText = (a: string, b: string): boolean => {
	const c = (s: string) =>
		s
			.toLowerCase()
			.replace(/[¿?¡!.,;:"'«»“”]/g, '')
			.replace(/\s+/g, ' ')
			.trim();
	return c(a) === c(b);
};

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

/** Is this card one the creator forced (in director-notes.json), not one the director chose? */
export const isForcedCard = (notes: Notes, text: string): boolean => forcedIndex(notes, text) >= 0;
export const isForcedSticker = (notes: Notes, asset: string): boolean => (notes.stickers_forzados ?? []).some((s) => s.asset === asset);

/**
 * A card with new text or time. A forced card changes in place (its other keys stay); a card from the draft goes to
 * quitar by its old text and comes back as a forced card; oldText null adds a new card.
 */
export function applyCardEdit(notes: Notes, oldText: string | null, card: CardDraft, variante?: ForcedCard['variante']): Notes {
	const tarjetas = [...(notes.tarjetas_forzadas ?? [])];
	const fresh: ForcedCard = {texto: card.text.trim(), desde: r3(card.from), hasta: r3(card.to)};
	const k = oldText === null ? -1 : forcedIndex(notes, oldText);
	if (k >= 0) {
		const {desde_palabra: _gone, ...rest} = tarjetas[k];
		tarjetas[k] = {...rest, ...fresh};
		return {...notes, tarjetas_forzadas: tarjetas};
	}
	if (variante && variante !== 'normal') fresh.variante = variante;
	tarjetas.push(fresh);
	const quitar = oldText === null ? notes.quitar : withQuitar(notes, oldText);
	return {...notes, tarjetas_forzadas: tarjetas, ...(quitar ? {quitar} : {})};
}

/** Takes a layer out: a forced card or sticker leaves the notes, anything from the draft goes to quitar. */
export function removeLayer(notes: Notes, target: {layer: 'tarjeta' | 'sticker' | 'other'; removeKey: string; asset?: string}): Notes {
	if (target.layer === 'tarjeta') {
		const k = forcedIndex(notes, target.removeKey);
		if (k >= 0) return {...notes, tarjetas_forzadas: (notes.tarjetas_forzadas ?? []).filter((_, i) => i !== k)};
	}
	if (target.layer === 'sticker' && target.asset && isForcedSticker(notes, target.asset)) {
		const k = (notes.stickers_forzados ?? []).findIndex((s) => s.asset === target.asset);
		return {...notes, stickers_forzados: (notes.stickers_forzados ?? []).filter((_, i) => i !== k)};
	}
	return {...notes, quitar: withQuitar(notes, target.removeKey)};
}

/** The headline's text; its box (caja), if the notes had one, stays. */
export function setTitular(notes: Notes, text: string): Notes {
	const t = text.trim();
	const cur = notes.titular;
	return {...notes, titular: cur && typeof cur === 'object' ? {...cur, texto: t} : t};
}

/** New time of a forced sticker. A sticker from the draft has no stable name to move it by: the editor only offers «Убрать». */
export function setStickerTime(notes: Notes, asset: string, from: number, to: number): Notes {
	const stickers = [...(notes.stickers_forzados ?? [])];
	const k = stickers.findIndex((s) => s.asset === asset);
	if (k < 0) throw new Error('время можно менять только у стикера, добавленного вручную');
	const {desde_palabra: _gone, ...rest} = stickers[k];
	stickers[k] = {...rest, desde: r3(from), hasta: r3(to)};
	return {...notes, stickers_forzados: stickers};
}

export function applyChange(notes: Notes, c: PendingChange): Notes {
	switch (c.kind) {
		case 'card':
			return applyCardEdit(notes, c.oldText, c.card, c.variante);
		case 'remove':
			return removeLayer(notes, {layer: c.layer, removeKey: c.removeKey, asset: c.asset});
		case 'titular':
			return setTitular(notes, c.text);
		case 'sticker-time':
			return setStickerTime(notes, c.asset, c.from, c.to);
	}
}

/** All pending changes, in the order they were made, on top of the notes as they are now on disk. */
export const applyPending = (notes: Notes, list: readonly PendingChange[]): Notes => list.reduce(applyChange, notes);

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
const q = (s: string) => `«${s.length > 40 ? `${s.slice(0, 39)}…` : s}»`;

/** One line for the list «Изменения режиссуры». */
export function describeChange(c: PendingChange): string {
	switch (c.kind) {
		case 'card':
			return c.oldText === null
				? `Новая карточка ${q(c.card.text)}, ${span(c.card.from, c.card.to)}`
				: sameText(c.oldText, c.card.text)
					? `Карточка ${q(c.card.text)}: ${span(c.card.from, c.card.to)}`
					: `Карточка ${q(c.oldText)} → ${q(c.card.text)}, ${span(c.card.from, c.card.to)}`;
		case 'remove':
			return `Убрать ${q(c.label)}`;
		case 'titular':
			return `Заголовок → ${q(c.text)}`;
		case 'sticker-time':
			return `Стикер ${q(c.label)}: ${span(c.from, c.to)}`;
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
