'use client';

import {Button, ComposedModal, ModalBody, ModalFooter, ModalHeader} from '@carbon/react';
import type {ProjectDetail} from '@/lib/shared/types';

type Props = {
	open: boolean;
	latest: number;
	wordEdits: ProjectDetail['wordEdits'];
	/** Offered only for the pending layer changes: they can go to the latest version as a word edit instead. */
	canSendAsWordEdit: boolean;
	onRebuild: () => void;
	onWordEdit: () => void;
	onCancel: () => void;
};

/**
 * A rebuild from the director's notes makes a new version from direction.json + subtitles: word edits of the latest
 * version (adjust edits the EDL, not the notes) would be left out. Asked before, with «Отмена» focused.
 */
export function RebuildConfirm({open, latest, wordEdits, canSendAsWordEdit, onRebuild, onWordEdit, onCancel}: Props) {
	const versions = wordEdits.edited.map((v) => `v${v}`).join(', ');
	return (
		<ComposedModal open={open} size="sm" onClose={onCancel} selectorPrimaryFocus="#rebuild-cancel">
			<ModalHeader title="Пересборка уберёт правки словами" />
			<ModalBody>
				{wordEdits.state === 'edited' ? (
					<>
						<p>
							В {versions} есть правки словами{wordEdits.builtFrom !== null ? ` (поверх v${wordEdits.builtFrom})` : ''}
							{wordEdits.changes.length > 0 ? `: ${wordEdits.changes.join(', ')}` : ''}. Пересборка из режиссуры их не сохранит.
						</p>
					</>
				) : (
					<p>Не знаю, правили ли v{latest} словами: она сделана раньше, чем студия стала это отмечать. Если правили, пересборка из режиссуры эти правки не сохранит.</p>
				)}
				{canSendAsWordEdit ? (
					<p className="rf-muted" style={{fontSize: '0.85rem'}}>
						«Применить правкой словами к v{latest}» отдаст ваши изменения Claude Code для v{latest}: прежние правки останутся, но в заметки режиссёра новые не попадут.
					</p>
				) : null}
			</ModalBody>
			<ModalFooter>
				<Button id="rebuild-cancel" kind="secondary" onClick={onCancel}>
					Отмена
				</Button>
				{canSendAsWordEdit ? (
					<Button kind="tertiary" onClick={onWordEdit}>
						Применить правкой словами к v{latest}
					</Button>
				) : null}
				<Button kind="danger" onClick={onRebuild}>
					Пересобрать без них
				</Button>
			</ModalFooter>
		</ComposedModal>
	);
}
