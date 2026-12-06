'use client';

import {Button, InlineNotification, Modal, SkeletonText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tag} from '@carbon/react';
import {TrashCan, Undo} from '@carbon/icons-react';
import Link from 'next/link';
import {useCallback, useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {entriesWord, formatBytes, type TrashEntry} from '@/lib/shared/trash';

type Data = {entries: TrashEntry[]; bytes: number};

const what = (e: TrashEntry) => (e.kind === 'reel' ? 'рилс' : e.kind === 'version' ? 'версия' : 'неизвестно');

export default function TrashPage() {
	const [data, setData] = useState<Data | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<{kind: 'success' | 'error'; text: string} | null>(null);
	const [working, setWorking] = useState<string | null>(null);
	const [emptying, setEmptying] = useState(false);

	const load = useCallback(() => {
		api<Data>('/api/trash')
			.then((d) => {
				setData(d);
				setError(null);
			})
			.catch((e: Error) => setError(e.message));
	}, []);
	useEffect(load, [load]);

	const restore = async (e: TrashEntry) => {
		setWorking(e.id);
		setNotice(null);
		try {
			await api('/api/trash/restore', {method: 'POST', body: JSON.stringify({id: e.id})});
			setNotice({kind: 'success', text: e.kind === 'version' ? `${e.slug}: v${e.version} вернулась на место` : `Рилс «${e.slug}» вернулся на место`});
		} catch (err) {
			setNotice({kind: 'error', text: (err as Error).message});
		} finally {
			setWorking(null);
			load();
		}
	};

	const empty = async () => {
		setWorking('*');
		setNotice(null);
		try {
			const r = await api<{removed: number; bytes: number}>('/api/trash/empty', {method: 'POST', body: JSON.stringify({confirm: 'empty'})});
			setNotice({kind: 'success', text: `Корзина очищена: ${r.removed} ${entriesWord(r.removed)}, ${formatBytes(r.bytes)}`});
			setEmptying(false);
		} catch (err) {
			setNotice({kind: 'error', text: (err as Error).message});
		} finally {
			setWorking(null);
			load();
		}
	};

	const entries = data?.entries ?? [];

	return (
		<div className="rf-stack">
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<h1 className="rf-page-title" style={{margin: 0}}>
					Корзина
				</h1>
				<Button kind="danger--tertiary" renderIcon={TrashCan} disabled={entries.length === 0 || working !== null} onClick={() => setEmptying(true)}>
					Очистить корзину…
				</Button>
			</div>
			<p className="rf-muted" style={{margin: 0}}>
				Удалённые рилсы и версии лежат в projects/_trash, пока вы не очистите корзину. Исходные видео сюда не попадают и не удаляются.
			</p>
			{error ? <InlineNotification kind="error" title="Не смог прочитать корзину" subtitle={error} hideCloseButton /> : null}
			{notice ? <InlineNotification kind={notice.kind} lowContrast title={notice.kind === 'success' ? 'Готово' : 'Не получилось'} subtitle={notice.text} onClose={() => setNotice(null)} /> : null}
			{!data && !error ? <SkeletonText paragraph lineCount={4} /> : null}
			{data && entries.length === 0 ? <p className="rf-muted">Корзина пуста.</p> : null}
			{entries.length > 0 ? (
				<>
					<Table size="md" aria-label="Корзина">
						<TableHead>
							<TableRow>
								<TableHeader>Что</TableHeader>
								<TableHeader>Рилс</TableHeader>
								<TableHeader>Версия</TableHeader>
								<TableHeader>Удалено</TableHeader>
								<TableHeader>Размер</TableHeader>
								<TableHeader>
									<span className="cds--visually-hidden">Действия</span>
								</TableHeader>
							</TableRow>
						</TableHead>
						<TableBody>
							{entries.map((e) => (
								<TableRow key={e.id}>
									<TableCell>
										<Tag size="sm" type={e.kind === 'reel' ? 'blue' : e.kind === 'version' ? 'cyan' : 'gray'}>
											{what(e)}
										</Tag>
									</TableCell>
									<TableCell>{e.slug ?? <span className="rf-muted">{e.id}</span>}</TableCell>
									<TableCell>{e.version !== null ? `v${e.version}` : '—'}</TableCell>
									<TableCell>{e.deletedAt ? new Date(e.deletedAt).toLocaleString('ru-RU') : '—'}</TableCell>
									<TableCell>{formatBytes(e.bytes)}</TableCell>
									<TableCell>
										<Button kind="ghost" size="sm" renderIcon={Undo} disabled={e.kind === 'unknown' || working !== null} onClick={() => void restore(e)}>
											{working === e.id ? 'Возвращаю…' : 'Восстановить'}
										</Button>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
					<p className="rf-muted" style={{margin: 0}}>
						Всего: {entries.length} · {formatBytes(data?.bytes ?? 0)}. Восстановленный рилс снова появится в <Link href="/">«Рилсах»</Link>.
					</p>
				</>
			) : null}
			<Modal
				open={emptying}
				danger
				modalHeading="Очистить корзину?"
				primaryButtonText={working === '*' ? 'Очищаю…' : 'Очистить навсегда'}
				secondaryButtonText="Отмена"
				primaryButtonDisabled={working !== null}
				onRequestSubmit={() => void empty()}
				onRequestClose={() => working === null && setEmptying(false)}
			>
				<p>
					Будет удалено навсегда: {entries.length} {entriesWord(entries.length)}, {formatBytes(data?.bytes ?? 0)}. Это нельзя отменить.
				</p>
			</Modal>
		</div>
	);
}
