'use client';

import {Button, InlineNotification, TextArea, TextInput} from '@carbon/react';
import {Close, Save, TrashCan} from '@carbon/icons-react';
import {useEffect, useState} from 'react';
import {findForcedCard, isForcedStickerLayer, MAX_CARD, pendingKeyOf, newChangeId, validateCardText, validateTimes, type CardDraft, type Notes, type PendingChange, type WordLike} from '@/lib/shared/direction';
import type {Layer} from '@/lib/shared/types';
import {KIND} from './Minimap';
import {layerKey} from './LayersTab';

type Props = {
	/** The picked layer, or null with `draft` set for a new card (from a phrase). */
	layer: Layer | null;
	draft: CardDraft | null;
	notes: Notes;
	/** The base's words: they place the entries of the notes that start at a word (desde_palabra). */
	words: readonly WordLike[];
	duration: number | null;
	/** The player's current time, in seconds. */
	playhead: number;
	busy: boolean;
	onAdd: (change: PendingChange) => void;
	onClose: () => void;
};

/** Milliseconds: ±0.1 moves by exactly 0.1 s, it does not snap to a 0.1 grid. */
const r1 = (x: number) => Math.round(x * 1000) / 1000;

/** Seconds with −0.1 / +0.1 and «на текущий кадр». */
function TimeField({id, label, value, playhead, onChange}: {id: string; label: string; value: number; playhead: number; onChange: (v: number) => void}) {
	return (
		<div className="rf-stack" style={{gap: '0.25rem'}}>
			<div className="rf-row" style={{gap: '0.25rem', flexWrap: 'nowrap', alignItems: 'flex-end'}}>
				<Button kind="ghost" size="sm" onClick={() => onChange(r1(value - 0.1))} aria-label={`${label}: −0,1 с`}>
					−0,1
				</Button>
				<TextInput id={id} labelText={label} size="sm" type="number" step={0.1} min={0} value={Number.isFinite(value) ? String(value) : ''} onChange={(e) => onChange(Number(e.target.value))} style={{width: '6rem'}} />
				<Button kind="ghost" size="sm" onClick={() => onChange(r1(value + 0.1))} aria-label={`${label}: +0,1 с`}>
					+0,1
				</Button>
			</div>
			<Button kind="ghost" size="sm" style={{alignSelf: 'flex-start'}} onClick={() => onChange(Math.round(playhead * 1000) / 1000)}>
				Поставить на текущий кадр ({playhead.toFixed(1)} с)
			</Button>
		</div>
	);
}

/**
 * Editing one layer by hand. Nothing is rendered here: «Сохранить в режиссуру» adds a pending change, and the list
 * «Изменения режиссуры» writes them all to director-notes.json and runs the director once.
 */
export function LayerEditor({layer, draft, notes, words, duration, playhead, busy, onAdd, onClose}: Props) {
	// A new card from another phrase (even one starting on the same word) is another form: its text, end and «added» reset.
	const key = layer ? layerKey(layer) : draft ? `new-${draft.from}-${draft.to}-${draft.text}` : 'none';
	// A part of a split prompt is edited as the whole prompt it comes from.
	const partOf = (() => {
		if (layer?.kind !== 'tarjeta' || layer.variante !== 'prompt') return null;
		const m = findForcedCard(notes, layer.text ?? layer.label, true, {from: layer.from, to: layer.to, words});
		return m && !('ambiguous' in m) && m.part ? m.whole : null;
	})();
	const startText = partOf ?? layer?.text ?? draft?.text ?? '';
	const [text, setText] = useState(startText);
	const [from, setFrom] = useState(layer?.from ?? draft?.from ?? 0);
	const [to, setTo] = useState(layer?.to ?? draft?.to ?? 0);
	// A new card is added once: a second click must not add it twice.
	const [added, setAdded] = useState(false);

	// Another layer (or a rebuilt one) starts the form again.
	useEffect(() => {
		setText(startText);
		setFrom(layer?.from ?? draft?.from ?? 0);
		setTo(layer?.to ?? draft?.to ?? 0);
		setAdded(false);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [key, startText, layer?.from, layer?.to, draft?.from, draft?.to]);

	if (!layer && !draft) return null;

	const title = layer ? `${KIND[layer.kind].text} «${layer.label}»` : 'Новая карточка из фразы';
	const close = (
		<Button kind="ghost" size="sm" hasIconOnly renderIcon={Close} iconDescription="Закрыть" tooltipPosition="left" onClick={onClose} />
	);
	const header = (
		<div className="rf-row" style={{justifyContent: 'space-between', flexWrap: 'nowrap'}}>
			<h3 style={{margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>{title}</h3>
			{close}
		</div>
	);
	const removeButton = (what: string, change: PendingChange | null) =>
		change ? (
			<Button kind="danger--ghost" size="sm" renderIcon={TrashCan} disabled={busy} onClick={() => onAdd(change)}>
				{what}
			</Button>
		) : null;

	// Where the layer is now: tells apart two entries of the notes with the same text (or sticker).
	const at = layer ? {from: layer.from, to: layer.to} : undefined;
	// For matching only: the words never go into a pending change (it is kept in sessionStorage).
	const atWords = at ? {...at, words} : undefined;
	const isCard = !layer || layer.kind === 'tarjeta';
	if (isCard) {
		const variante = layer?.variante;
		const prompt = variante === 'prompt';
		const textError = validateCardText(text, variante);
		const timeError = validateTimes(from, to, duration);
		const changed = !layer || text.trim() !== (layer.text ?? '').trim() || Math.abs(from - layer.from) > 1e-3 || Math.abs(to - layer.to) > 1e-3;
		const forcedMatch = layer ? findForcedCard(notes, layer.text ?? layer.label, false, atWords) : null;
		const forced = forcedMatch !== null;
		const removal: PendingChange | null = layer?.removeKey ? {id: newChangeId(), kind: 'remove', key: layerKey(layer), label: layer.label, layer: 'tarjeta', removeKey: layer.removeKey, prompt, at} : null;
		const match = layer ? findForcedCard(notes, layer.text ?? layer.label, prompt, atWords) : null;
		if (match && 'ambiguous' in match) {
			return (
				<section className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
					{header}
					<p className="rf-muted" style={{margin: 0, fontSize: '0.85rem'}}>Такой же текст есть в нескольких ваших карточках, и по времени не понять, какая из них на экране: поправьте director-notes.json вручную или через «Правку словами».</p>
				</section>
			);
		}
		if (layer && match?.part) {
			const whole = match.whole;
			const wholeError = validateCardText(text, 'prompt');
			const partKey = pendingKeyOf(notes, layer, words);
			return (
				<section className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
					{header}
					<span className="rf-muted" style={{fontSize: '0.8rem'}}>Это часть длинной карточки — правится вся карточка. Режиссёр сам разделит её на части; время остаётся прежним.</span>
					<TextArea id="layer-text" labelText="Весь текст промпта" rows={5} value={text} onChange={(e) => setText(e.target.value)} invalid={!!wholeError} invalidText={wholeError ?? undefined} />
					<div className="rf-row">
						<Button size="sm" renderIcon={Save} disabled={busy || !!wholeError || text.trim() === whole.trim()} onClick={() => onAdd({id: newChangeId(), kind: 'prompt-text', key: partKey, label: text.trim(), oldText: whole, text: text.trim(), at})}>
							Сохранить в режиссуру
						</Button>
						{removeButton('Убрать всю карточку', {id: newChangeId(), kind: 'remove', key: partKey, label: whole, layer: 'tarjeta', removeKey: whole, prompt: true, at})}
					</div>
				</section>
			);
		}
		if (layer?.inList) {
			return (
				<section className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
					{header}
					<p className="rf-muted" style={{margin: 0, fontSize: '0.85rem'}}>Это пункт списка: его место зависит от соседних пунктов, поэтому здесь его можно только убрать.</p>
					{removeButton('Убрать карточку', removal)}
				</section>
			);
		}
		return (
			<section className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
				{header}
				{layer ? (
					<span className="rf-muted" style={{fontSize: '0.8rem'}}>
						{forced ? 'Карточка из ваших заметок: поменяю её на месте.' : 'Карточка режиссёра: уберу её и поставлю вашу вместо неё.'}
					</span>
				) : null}
				{prompt ? (
					<TextArea id="layer-text" labelText="Текст промпта" rows={4} value={text} onChange={(e) => setText(e.target.value)} invalid={!!textError} invalidText={textError ?? undefined} />
				) : (
					<TextInput id="layer-text" labelText="Текст карточки" value={text} enableCounter maxCount={MAX_CARD} onChange={(e) => setText(e.target.value)} invalid={!!textError} invalidText={textError ?? undefined} />
				)}
				<div className="rf-row" style={{gap: '1rem', alignItems: 'flex-start'}}>
					<TimeField id="layer-from" label="С, с" value={from} playhead={playhead} onChange={setFrom} />
					<TimeField id="layer-to" label="До, с" value={to} playhead={playhead} onChange={setTo} />
				</div>
				{timeError ? <InlineNotification kind="error" lowContrast hideCloseButton title="Время" subtitle={timeError} /> : null}
				<div className="rf-row">
					<Button
						size="sm"
						renderIcon={Save}
						disabled={busy || added || !changed || !!textError || !!timeError}
						onClick={() => {
							if (!layer) setAdded(true);
							onAdd({id: newChangeId(), kind: 'card', key: layer ? layerKey(layer) : `new-${newChangeId()}`, label: text.trim(), oldText: layer ? (layer.text ?? layer.label) : null, variante, card: {text: text.trim(), from, to}, ...(at ? {at} : {})});
						}}
					>
						Сохранить в режиссуру
					</Button>
					{removeButton('Убрать карточку', removal)}
				</div>
			</section>
		);
	}

	if (layer!.kind === 'titular') {
		const l = layer!;
		const empty = !text.trim();
		return (
			<section className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
				{header}
				<TextArea id="titular-text" labelText="Текст заголовка" rows={2} value={text} onChange={(e) => setText(e.target.value)} invalid={empty} invalidText="заголовок не может быть пустым" />
				<Button size="sm" renderIcon={Save} style={{alignSelf: 'flex-start'}} disabled={busy || empty || text.trim() === (l.text ?? '').trim()} onClick={() => onAdd({id: newChangeId(), kind: 'titular', key: layerKey(l), label: text.trim(), text: text.trim()})}>
					Сохранить в режиссуру
				</Button>
			</section>
		);
	}

	const l = layer!;
	if (l.kind === 'sticker') {
		const forced = isForcedStickerLayer(notes, l, words);
		const timeError = validateTimes(from, to, duration);
		const removal: PendingChange | null = l.removeKey || forced ? {id: newChangeId(), kind: 'remove', key: layerKey(l), label: l.label, layer: 'sticker', removeKey: l.removeKey ?? l.label, asset: l.asset, ...(l.catalog ? {catalog: l.catalog} : {}), at} : null;
		return (
			<section className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
				{header}
				{forced && l.asset ? (
					<>
						<div className="rf-row" style={{gap: '1rem', alignItems: 'flex-start'}}>
							<TimeField id="sticker-from" label="С, с" value={from} playhead={playhead} onChange={setFrom} />
							<TimeField id="sticker-to" label="До, с" value={to} playhead={playhead} onChange={setTo} />
						</div>
						{timeError ? <InlineNotification kind="error" lowContrast hideCloseButton title="Время" subtitle={timeError} /> : null}
						<Button size="sm" renderIcon={Save} style={{alignSelf: 'flex-start'}} disabled={busy || !!timeError || (Math.abs(from - l.from) < 1e-3 && Math.abs(to - l.to) < 1e-3)} onClick={() => onAdd({id: newChangeId(), kind: 'sticker-time', key: layerKey(l), label: l.label, asset: l.asset!, ...(l.catalog ? {catalog: l.catalog} : {}), from, to, at})}>
							Сохранить в режиссуру
						</Button>
					</>
				) : (
					<p className="rf-muted" style={{margin: 0, fontSize: '0.85rem'}}>Этот стикер выбрал режиссёр: его можно убрать. Время меняется у стикеров, добавленных в заметки вручную.</p>
				)}
				{removeButton('Убрать стикер', removal)}
			</section>
		);
	}

	const removal: PendingChange | null = l.removeKey ? {id: newChangeId(), kind: 'remove', key: layerKey(l), label: l.label, layer: 'other', removeKey: l.removeKey, at: {from: l.from, to: l.to}} : null;
	return (
		<section className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
			{header}
			<p className="rf-muted" style={{margin: 0, fontSize: '0.85rem'}}>{removal ? 'Этот слой можно убрать; остальное — через «Правку словами».' : 'Этот слой меняется через «Правку словами».'}</p>
			{removeButton('Убрать', removal)}
		</section>
	);
}
