'use client';

import {Button, InlineLoading} from '@carbon/react';
import {Renew, Undo} from '@carbon/icons-react';
import {describeChange, type PendingChange} from '@/lib/shared/direction';

type Props = {
	changes: PendingChange[];
	busy: boolean;
	applying: boolean;
	/** The notes are saved but the director job did not start: «Пересобрать» starts it again. */
	rebuildNeeded: boolean;
	onUndo: (id: string) => void;
	onApply: () => void;
	onRebuild: () => void;
};

/** «Изменения режиссуры (N)»: what will go to director-notes.json, each with «Отменить», and one rebuild for all. */
export function PendingChanges({changes, busy, applying, rebuildNeeded, onUndo, onApply, onRebuild}: Props) {
	if (changes.length === 0 && !rebuildNeeded) return null;
	return (
		<section className="rf-panel rf-stack rf-decision" style={{gap: '0.5rem'}}>
			<h3 style={{margin: 0}}>Изменения режиссуры ({changes.length})</h3>
			{changes.map((c) => (
				<div key={c.id} className="rf-row" style={{justifyContent: 'space-between', flexWrap: 'nowrap'}}>
					<span style={{fontSize: '0.9rem', minWidth: 0}}>{describeChange(c)}</span>
					<Button kind="ghost" size="sm" renderIcon={Undo} disabled={applying} onClick={() => onUndo(c.id)}>
						Отменить
					</Button>
				</div>
			))}
			{applying ? (
				<InlineLoading description="сохраняю заметки режиссёра…" />
			) : changes.length > 0 ? (
				<Button size="md" renderIcon={Renew} disabled={busy} onClick={onApply}>
					Применить и пересобрать
				</Button>
			) : null}
			{rebuildNeeded && !applying ? (
				<div className="rf-row" style={{justifyContent: 'space-between'}}>
					<span className="rf-muted" style={{fontSize: '0.85rem'}}>Заметки сохранены, но пересборка не запустилась.</span>
					<Button size="sm" kind="secondary" disabled={busy} onClick={onRebuild}>
						Пересобрать
					</Button>
				</div>
			) : null}
			{busy && changes.length > 0 ? <span className="rf-muted" style={{fontSize: '0.8rem'}}>Применить можно, когда закончится текущая задача.</span> : null}
		</section>
	);
}
