'use client';

import {ActionableNotification, InlineNotification, Modal} from '@carbon/react';
import {useState} from 'react';
import {api} from './JobsProvider';

/** Trash ids of the last deletion, kept across a page change (reel page → home) for the "Вернуть" notice. */
const UNDO_KEY = 'mg-studio-trash-undo';

export function rememberUndo(ids: string[], label: string): void {
	try {
		sessionStorage.setItem(UNDO_KEY, JSON.stringify({ids, label}));
	} catch {
		// private mode: the notice is a convenience, the trash page still has everything
	}
}

export function takeUndo(): {ids: string[]; label: string} | null {
	try {
		const raw = sessionStorage.getItem(UNDO_KEY);
		sessionStorage.removeItem(UNDO_KEY);
		const v = raw ? (JSON.parse(raw) as {ids?: unknown; label?: unknown}) : null;
		return v && Array.isArray(v.ids) && typeof v.label === 'string' ? {ids: v.ids.map(String), label: v.label} : null;
	} catch {
		return null;
	}
}

type DeleteProps = {
	slugs: string[];
	open: boolean;
	onClose: () => void;
	/** Called with the trash ids that were created (some reels may have failed: their errors stay in the modal). */
	onDone: (ids: string[], deleted: string[]) => void;
};

/** "Переместить в корзину: a, b?" — moves each reel folder to projects/_trash. */
export function DeleteReelsModal({slugs, open, onClose, onDone}: DeleteProps) {
	const [working, setWorking] = useState(false);
	const [errors, setErrors] = useState<string[]>([]);

	const submit = async () => {
		setWorking(true);
		setErrors([]);
		const ids: string[] = [];
		const deleted: string[] = [];
		const failed: string[] = [];
		for (const slug of slugs) {
			try {
				const r = await api<{id: string}>(`/api/projects/${encodeURIComponent(slug)}`, {method: 'DELETE'});
				ids.push(r.id);
				deleted.push(slug);
			} catch (e) {
				failed.push(`${slug}: ${(e as Error).message}`);
			}
		}
		setWorking(false);
		setErrors(failed);
		if (ids.length > 0) onDone(ids, deleted);
		if (failed.length === 0) onClose();
	};

	return (
		<Modal
			open={open}
			danger
			modalHeading={`Переместить в корзину: ${slugs.join(', ')}?`}
			primaryButtonText={working ? 'Перемещаю…' : 'В корзину'}
			secondaryButtonText="Отмена"
			primaryButtonDisabled={working || slugs.length === 0}
			onRequestSubmit={() => void submit()}
			onRequestClose={() => {
				if (!working) {
					setErrors([]);
					onClose();
				}
			}}
		>
			<p>
				{slugs.length > 1 ? 'Папки рилсов уйдут' : 'Папка рилса уйдёт'} в projects/_trash. Исходные видео не трогаются. Вернуть можно в «Корзине».
			</p>
			{errors.map((e) => (
				<InlineNotification key={e} kind="error" lowContrast hideCloseButton title="Не удалось" subtitle={e} />
			))}
		</Modal>
	);
}

/** "Перемещено в корзину … [Вернуть]" — puts the given trash entries back. */
export function UndoNotice({ids, label, onClose, onRestored}: {ids: string[]; label: string; onClose: () => void; onRestored: () => void}) {
	const [error, setError] = useState<string | null>(null);
	const [working, setWorking] = useState(false);
	const restore = async () => {
		setWorking(true);
		setError(null);
		const failed: string[] = [];
		for (const id of ids) {
			try {
				await api(`/api/trash/restore`, {method: 'POST', body: JSON.stringify({id})});
			} catch (e) {
				failed.push((e as Error).message);
			}
		}
		setWorking(false);
		if (failed.length) setError(failed.join('; '));
		else onClose();
		onRestored();
	};
	return (
		<>
			<ActionableNotification
				kind="success"
				inline
				lowContrast
				title="Перемещено в корзину"
				subtitle={label}
				actionButtonLabel={working ? 'Возвращаю…' : 'Вернуть'}
				onActionButtonClick={() => void restore()}
				onClose={() => {
					onClose();
					return true;
				}}
			/>
			{error ? <InlineNotification kind="error" lowContrast title="Не вернулось" subtitle={error} onClose={() => setError(null)} /> : null}
		</>
	);
}
