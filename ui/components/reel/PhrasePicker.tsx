'use client';

import {Button} from '@carbon/react';
import {Add} from '@carbon/icons-react';
import {useState} from 'react';
import {addCardFromPhrase, wordRange, type CardDraft} from '@/lib/shared/direction';
import type {SpokenWord} from '@/lib/shared/types';

type Props = {
	words: SpokenWord[];
	duration: number | null;
	busy: boolean;
	onSeek: (t: number) => void;
	/** Opens the card editor with this card filled in. */
	onCard: (card: CardDraft) => void;
};

/**
 * The spoken words, to make a card from a phrase: click the first word, then the last one (or shift+click).
 * The card starts at the first word and lasts to the end of the phrase (at least 1.5 s).
 */
export function PhrasePicker({words, duration, busy, onSeek, onCard}: Props) {
	const [a, setA] = useState<number | null>(null);
	const [b, setB] = useState<number | null>(null);
	const [open, setOpen] = useState(false);

	if (words.length === 0) return null;
	const picked = a === null ? [] : wordRange(words, a, b ?? a);
	const inPick = (k: number) => a !== null && k >= Math.min(a, b ?? a) && k <= Math.max(a, b ?? a);

	const click = (k: number, shift: boolean) => {
		onSeek(words[k].d);
		if (a === null || (!shift && b !== null)) {
			setA(k);
			setB(null);
		} else setB(k);
	};

	return (
		<section className="rf-panel rf-stack" style={{gap: '0.5rem'}}>
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<h3 style={{margin: 0}}>Карточка из фразы</h3>
				<Button kind="ghost" size="sm" onClick={() => setOpen((o) => !o)}>
					{open ? 'Свернуть' : 'Показать слова'}
				</Button>
			</div>
			{open ? (
				<>
					<span className="rf-muted" style={{fontSize: '0.8rem'}}>Нажмите первое слово фразы, потом последнее.</span>
					<div style={{maxHeight: '16rem', overflowY: 'auto', lineHeight: 1.9}}>
						{words.map((w, k) => (
							<button
								key={`${w.i}-${k}`}
								type="button"
								onClick={(e) => click(k, e.shiftKey)}
								aria-pressed={inPick(k)}
								style={{
									border: 'none',
									cursor: 'pointer',
									padding: '0 0.15rem',
									margin: '0 0.05rem',
									font: 'inherit',
									color: 'inherit',
									background: inPick(k) ? 'var(--cds-layer-selected-01)' : 'transparent',
									outline: inPick(k) ? '1px solid var(--cds-border-interactive)' : undefined,
								}}
							>
								{w.t}
							</button>
						))}
					</div>
					{picked.length > 0 ? (
						<div className="rf-row" style={{justifyContent: 'space-between'}}>
							<span style={{fontSize: '0.85rem'}}>
								«{picked.map((w) => w.t).join(' ')}» · {picked[0].d.toFixed(1)}–{picked.at(-1)!.h.toFixed(1)} с
							</span>
							<Button
								size="sm"
								renderIcon={Add}
								disabled={busy}
								onClick={() => {
									onCard(addCardFromPhrase(picked, duration));
									setA(null);
									setB(null);
								}}
							>
								Добавить карточку из фразы
							</Button>
						</div>
					) : null}
				</>
			) : null}
		</section>
	);
}
