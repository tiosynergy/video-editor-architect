'use client';

import {ActionableNotification, InlineNotification, Modal} from '@carbon/react';
import {useEffect, useState} from 'react';
import {pending, pendingSlugs, type BulkDeleted} from '@/lib/shared/trash';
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
	/** Called after each attempt that moved something, with every trash id since the modal opened (failed reels keep their errors in the modal). */
	onDone: (ids: string[], deleted: string[]) => void;
};

/** "Переместить в корзину: a, b?" — moves each reel folder to projects/_trash. */
export function DeleteReelsModal({slugs, open, onClose, onDone}: DeleteProps) {
	const [working, setWorking] = useState(false);
	const [errors, setErrors] = useState<string[]>([]);
	// What earlier attempts already moved: a retry sends only the rest, and «Вернуть» gets the whole selection.
	const [done, setDone] = useState<BulkDeleted>({ids: [], deleted: []});
	const left = pendingSlugs(slugs, done);

	// A new selection starts from scratch.
	const selection = slugs.join('\n');
	useEffect(() => {
		if (open) {
			setDone({ids: [], deleted: []});
			setErrors([]);
		}
	}, [open, selection]);

	const submit = async () => {
		setWorking(true);
		setErrors([]);
		const ids = [...done.ids];
		const deleted = [...done.deleted];
		const failed: string[] = [];
		for (const slug of left) {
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
		setDone({ids, deleted});
		// Every id moved so far, not only this attempt's: the undo notice replaces the previous one.
		if (ids.length > done.ids.length) onDone(ids, deleted);
		if (failed.length === 0) onClose();
	};

	return (
		<Modal
			open={open}
			danger
			modalHeading={`Переместить в корзину: ${left.join(', ')}?`}
			primaryButtonText={working ? 'Перемещаю…' : done.deleted.length > 0 ? 'Повторить' : 'В корзину'}
			secondaryButtonText="Отмена"
			primaryButtonDisabled={working || left.length === 0}
			onRequestSubmit={() => void submit()}
			onRequestClose={() => {
				if (!working) {
					setErrors([]);
					onClose();
				}
			}}
		>
			{done.deleted.length > 0 ? (
				<InlineNotification kind="success" lowContrast hideCloseButton title="Уже в корзине" subtitle={done.deleted.join(', ')} />
			) : null}
			<p>
				{left.length > 1 ? 'Папки рилсов уйдут' : 'Папка рилса уйдёт'} в projects/_trash. Исходные видео не трогаются. Вернуть можно в «Корзине».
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
	// Entries an earlier attempt already put back: their records are gone, so a retry skips them.
	const [restored, setRestored] = useState<string[]>([]);
	const key = ids.join('\n');
	useEffect(() => {
		setRestored([]);
		setError(null);
	}, [key]);

	const restore = async () => {
		if (working) return; // a second click while a busy file is retried waits for the first
		setWorking(true);
		setError(null);
		const back = [...restored];
		const failed: string[] = [];
		for (const id of pending(ids, back)) {
			try {
				await api(`/api/trash/restore`, {method: 'POST', body: JSON.stringify({id})});
				back.push(id);
			} catch (e) {
				failed.push(`${id.split('__')[0]}: ${(e as Error).message}`);
			}
		}
		setWorking(false);
		setRestored(back);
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
