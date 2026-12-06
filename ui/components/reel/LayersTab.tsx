'use client';

import {Button, InlineNotification, Tag} from '@carbon/react';
import {Edit, Undo, View} from '@carbon/icons-react';
import type {Layer} from '@/lib/shared/types';
import {formatTime} from '../stage';
import {KIND} from './Minimap';

type Props = {
	layers: Layer[];
	source: string | null;
	removed: string[];
	busy: boolean;
	onShow: (t: number) => void;
	/** Key of the picked layer (layerKey), highlighted here and on the strip. */
	selected: string | null;
	/** Picks the layer for «Правка словами» and jumps to it. */
	onPick: (layer: Layer) => void;
	/** Adds the text to director-notes.json → quitar and re-runs the director. */
	onRemove: (key: string) => void;
	onRestore: (key: string) => void;
};

/**
 * Layers as a list (type, text, time) with one main action each (UX research): "Показать" and "Убрать".
 * Removal goes by text through director-notes.json (US-5.2), so it survives the next draft.
 */
export const layerKey = (l: Layer) => `${l.kind}-${l.id}`;

export function LayersTab({layers, source, removed, busy, onShow, selected, onPick, onRemove, onRestore}: Props) {
	return (
		<div className="rf-stack" style={{gap: '0.75rem'}}>
			<span className="rf-muted" style={{fontSize: '0.8rem'}}>
				{source ? `Из ${source}` : 'Режиссура ещё не готова'} · {layers.length} элементов
			</span>
			{removed.length > 0 ? (
				<InlineNotification kind="info" lowContrast hideCloseButton title="Убрано в director-notes.json" subtitle="Вернётся после перезапуска режиссёра, если снять отметку." />
			) : null}
			{removed.map((r) => (
				<div key={`r-${r}`} className="rf-row" style={{justifyContent: 'space-between'}}>
					<span className="rf-discarded">{r}</span>
					<Button kind="ghost" size="sm" renderIcon={Undo} disabled={busy} onClick={() => onRestore(r)}>
						Вернуть
					</Button>
				</div>
			))}
			{layers.map((l) => (
				<div key={layerKey(l)} className="rf-row" aria-current={selected === layerKey(l) ? 'true' : undefined} style={{justifyContent: 'space-between', flexWrap: 'nowrap', borderBottom: '1px solid var(--cds-border-subtle)', padding: '0.25rem 0.5rem 0.5rem', margin: '0 -0.5rem', background: selected === layerKey(l) ? 'var(--cds-layer-selected-01)' : undefined}}>
					<div style={{minWidth: 0}}>
						<div className="rf-row" style={{gap: '0.5rem', flexWrap: 'nowrap'}}>
							<Tag size="sm" type="outline" style={{borderColor: KIND[l.kind].color}}>
								{KIND[l.kind].text}
							</Tag>
							<span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>{l.label}</span>
						</div>
						<div className="rf-muted" style={{fontSize: '0.8rem'}}>
							{formatTime(l.from)}–{formatTime(l.to)}
							{l.detail ? ` · ${l.detail}` : ''}
						</div>
					</div>
					<div className="rf-row" style={{flexWrap: 'nowrap', gap: 0}}>
						<Button kind="ghost" size="sm" hasIconOnly renderIcon={View} iconDescription="Показать" tooltipPosition="left" onClick={() => onShow(l.from)} />
						<Button kind="ghost" size="sm" hasIconOnly renderIcon={Edit} iconDescription="Править словами" tooltipPosition="left" onClick={() => onPick(l)} />
						{l.removeKey ? (
							<Button kind="danger--ghost" size="sm" disabled={busy} onClick={() => onRemove(l.removeKey!)}>
								Убрать
							</Button>
						) : null}
					</div>
				</div>
			))}
		</div>
	);
}
