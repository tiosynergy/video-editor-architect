'use client';

import type {Layer, LayerKind} from '@/lib/shared/types';
import {formatTime} from '../stage';

/** Lane and colour per layer kind (Carbon categorical tokens). */
export const KIND: Record<LayerKind, {lane: number; color: string; text: string}> = {
	titular: {lane: 0, color: 'var(--cds-support-info)', text: 'Заголовок'},
	tarjeta: {lane: 1, color: '#8a3ffc', text: 'Карточка'},
	sticker: {lane: 2, color: '#08bdba', text: 'Стикер'},
	insert: {lane: 3, color: '#ff7eb6', text: 'Вставка'},
	zoom: {lane: 3, color: '#d2a106', text: 'Зум'},
	efecto: {lane: 3, color: '#a56eff', text: 'Эффект'},
	sfx: {lane: 4, color: '#6fdc8c', text: 'Звук'},
};

type Props = {
	duration: number;
	layers: Layer[];
	errors: number[];
	playhead: number;
	onSeek: (t: number) => void;
	selected?: string | null;
	onPick?: (layer: Layer) => void;
};

/**
 * A thin time strip instead of a multitrack timeline (UX research: solo creators found Descript's timeline confusing):
 * layer marks, validation errors in red, the playhead. Click to jump; nothing is dragged.
 */
export function Minimap({duration, layers, errors, playhead, onSeek, selected = null, onPick}: Props) {
	if (!duration || duration <= 0) return null;
	const pct = (t: number) => `${Math.max(0, Math.min(100, (t / duration) * 100))}%`;
	return (
		<div
			className="rf-minimap"
			role="slider"
			aria-label="Полоса времени"
			aria-valuemin={0}
			aria-valuemax={Math.round(duration)}
			aria-valuenow={Math.round(playhead)}
			aria-valuetext={formatTime(playhead)}
			tabIndex={0}
			onKeyDown={(e) => {
				if (e.key === 'ArrowRight') onSeek(Math.min(duration, playhead + 1));
				if (e.key === 'ArrowLeft') onSeek(Math.max(0, playhead - 1));
			}}
			onClick={(e) => {
				const r = e.currentTarget.getBoundingClientRect();
				onSeek(((e.clientX - r.left) / r.width) * duration);
			}}
		>
			{layers.map((l) => (
				<span
					key={`${l.kind}-${l.id}`}
					className="rf-minimap-mark"
					title={`${KIND[l.kind].text}: ${l.label} (${formatTime(l.from)}–${formatTime(l.to)})`}
					onClick={(e) => {
						if (!onPick) return;
						e.stopPropagation();
						onPick(l);
					}}
					style={{left: pct(l.from), width: `max(3px, calc(${pct(l.to)} - ${pct(l.from)}))`, top: `${0.35 + KIND[l.kind].lane * 0.6}rem`, background: KIND[l.kind].color, outline: selected === `${l.kind}-${l.id}` ? '2px solid var(--cds-text-primary)' : undefined, opacity: selected === `${l.kind}-${l.id}` ? 1 : undefined}}
				/>
			))}
			{errors.map((t, i) => (
				<span key={`e-${i}`} className="rf-minimap-error" style={{left: pct(t)}} />
			))}
			<span className="rf-minimap-head" style={{left: pct(playhead)}} />
		</div>
	);
}
