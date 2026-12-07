'use client';

import {Button, InlineLoading, InlineNotification, Modal, Tag} from '@carbon/react';
import {Launch, Play, TrashCan} from '@carbon/icons-react';
import {useEffect, useState} from 'react';
import {archivedTitle} from '@/lib/shared/text';
import type {MediaFile, ProjectDetail} from '@/lib/shared/types';
import {api} from '../JobsProvider';
import {UndoNotice} from '../TrashUi';
import {mediaUrl} from '../stage';

type Props = {
	project: ProjectDetail;
	selected: string | null;
	busy: boolean;
	onSelect: (m: MediaFile) => void;
	onNewVersion: (from: number) => void;
	onVersionDeleted: () => void;
};

type Plan = {files: string[]; versions: number[]; only: boolean};

/** "Удалить vN…": lists the files that go to projects/_trash before moving them. */
function DeleteVersionModal({slug, version, onClose, onDone}: {slug: string; version: number | null; onClose: () => void; onDone: (id: string, version: number) => void}) {
	const [plan, setPlan] = useState<{v: number; plan: Plan | null; error: string | null} | null>(null);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	useEffect(() => {
		if (version === null) return;
		let live = true;
		setError(null);
		api<Plan>(`/api/projects/${encodeURIComponent(slug)}/versions/${version}`)
			.then((p) => live && setPlan({v: version, plan: p, error: null}))
			.catch((e: Error) => live && setPlan({v: version, plan: null, error: e.message}));
		return () => {
			live = false;
		};
	}, [slug, version]);
	const current = version !== null && plan?.v === version ? plan : null;
	const submit = async () => {
		if (version === null) return;
		setWorking(true);
		setError(null);
		try {
			const r = await api<{id: string}>(`/api/projects/${encodeURIComponent(slug)}/versions/${version}`, {method: 'DELETE'});
			onDone(r.id, version);
			onClose();
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setWorking(false);
		}
	};
	return (
		<Modal
			open={version !== null}
			danger
			modalHeading={`Переместить в корзину v${version ?? ''}?`}
			primaryButtonText={working ? 'Перемещаю…' : 'В корзину'}
			secondaryButtonText="Отмена"
			primaryButtonDisabled={working || !current?.plan || current.plan.only}
			onRequestSubmit={() => void submit()}
			onRequestClose={() => {
				if (!working) {
					setPlan(null);
					onClose();
				}
			}}
		>
			<p>Эти файлы уйдут в projects/_trash. Вернуть можно в «Корзине».</p>
			{version !== null && !current?.plan && !current?.error ? <InlineLoading description="Смотрю файлы версии…" /> : null}
			{current?.plan ? (
				<ul className="rf-file-list">
					{current.plan.files.map((f) => (
						<li key={f}>
							<code>{f}</code>
						</li>
					))}
				</ul>
			) : null}
			{current?.plan?.only ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Единственная версия" subtitle="Её удалить нельзя: удалите рилс целиком." /> : null}
			{current?.error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Не получилось" subtitle={current.error} /> : null}
			{error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Не удалось" subtitle={error} /> : null}
		</Modal>
	);
}

/**
 * Versions are never overwritten (US-6.1): every render and every edit is a new edit-vN.json.
 * "Новая версия" copies vN to vN+1 (`adjust --from N`); the old one stays as it was.
 */
export function VersionsTab({project, selected, busy, onSelect, onNewVersion, onVersionDeleted}: Props) {
	const latest = project.versions.at(-1);
	const [toDelete, setToDelete] = useState<number | null>(null);
	const [undo, setUndo] = useState<{id: string; label: string} | null>(null);
	const only = project.versions.length <= 1;
	return (
		<div className="rf-stack">
			<div className="rf-stack" style={{gap: '0.5rem'}}>
				<strong style={{fontSize: '0.9rem'}}>Видео</strong>
				{project.media.length === 0 ? <p className="rf-muted">Рендеров пока нет.</p> : null}
				{project.media.map((m) => (
					<div key={m.path} className="rf-row" style={{justifyContent: 'space-between'}}>
						<div className="rf-row" style={{gap: '0.5rem'}}>
							<Tag size="sm" type={m.kind === 'final' ? 'green' : m.kind === 'draft' ? 'blue' : 'gray'}>
								{m.kind === 'final' ? 'финал' : m.kind === 'draft' ? 'черновик' : 'видео'}
							</Tag>
							<span>{m.name}</span>
							<span className="rf-muted" style={{fontSize: '0.8rem'}}>
								{(m.bytes / 1e6).toFixed(1)} МБ · {new Date(m.mtime).toLocaleString()}
							</span>
						</div>
						<div className="rf-row" style={{gap: 0}}>
							<Button kind="ghost" size="sm" hasIconOnly renderIcon={Play} iconDescription="Смотреть" tooltipPosition="left" disabled={selected === m.path} onClick={() => onSelect(m)} />
							<Button kind="ghost" size="sm" hasIconOnly renderIcon={Launch} iconDescription="Открыть в новой вкладке" tooltipPosition="left" href={mediaUrl(m.path)} target="_blank" rel="noreferrer" />
						</div>
					</div>
				))}
			</div>

			<div className="rf-stack" style={{gap: '0.5rem'}}>
				<strong style={{fontSize: '0.9rem'}}>Версии монтажа</strong>
				{project.versions.length === 0 ? <p className="rf-muted">Ещё не собрано ни одной версии.</p> : null}
				{undo ? <UndoNotice ids={[undo.id]} label={undo.label} onClose={() => setUndo(null)} onRestored={onVersionDeleted} /> : null}
				<div className="rf-stack" style={{gap: '0.25rem'}}>
					{project.versions
						.slice()
						.reverse()
						.map((v) => (
							<div key={v} className="rf-row" style={{justifyContent: 'space-between'}}>
								<span className="rf-row" style={{gap: '0.25rem'}}>
									<Tag type={v === latest ? 'cyan' : 'outline'}>edit-v{v}.json</Tag>
									{project.versionBases[String(v)] ? (
										<Tag size="sm" type="warm-gray" title={archivedTitle(project.versionBases[String(v)])}>
											до правки текста
										</Tag>
									) : null}
								</span>
								<Button kind="danger--ghost" size="sm" renderIcon={TrashCan} disabled={busy || only} onClick={() => setToDelete(v)}>
									Удалить v{v}…
								</Button>
							</div>
						))}
					{only ? (
						<p className="rf-muted" style={{fontSize: '0.8rem', margin: 0}}>
							Единственную версию удалить нельзя: чтобы убрать всё, удалите рилс целиком (меню ⋮ в шапке).
						</p>
					) : busy ? (
						<p className="rf-muted" style={{fontSize: '0.8rem', margin: 0}}>
							Пока по рилсу идёт задача, версии не удаляются.
						</p>
					) : null}
				</div>
				{latest !== undefined ? (
					<Button kind="tertiary" size="sm" disabled={busy} onClick={() => onNewVersion(latest)}>
						Новая версия v{latest + 1} для правок
					</Button>
				) : null}
				<p className="rf-muted" style={{fontSize: '0.8rem', margin: 0}}>
					Правку своими словами («подвинь стикер ниже») пишите в панели «Правка словами» под плеером: она сделает новую версию, старая останется.
				</p>
			</div>

			<DeleteVersionModal
				slug={project.slug}
				version={toDelete}
				onClose={() => setToDelete(null)}
				onDone={(id, v) => {
					setUndo({id, label: `${project.slug}: v${v}`});
					onVersionDeleted();
				}}
			/>

			{project.qaReports.length > 0 ? (
				<div className="rf-stack" style={{gap: '0.5rem'}}>
					<strong style={{fontSize: '0.9rem'}}>Контактные листы QA</strong>
					{project.qaReports.slice(0, 1).map((r) => (
						<div key={r.version} className="rf-stack" style={{gap: '0.5rem'}}>
							<div className="rf-row">
								<Tag size="sm">v{r.version}</Tag>
								<a href={mediaUrl(r.path)} target="_blank" rel="noreferrer">
									report.md
								</a>
							</div>
							<div className="rf-sheets">
								{r.sheets.map((s) => (
									<a key={s} href={mediaUrl(s)} target="_blank" rel="noreferrer">
										{/* eslint-disable-next-line @next/next/no-img-element */}
										<img src={mediaUrl(s)} alt={`Лист ${s.split('/').pop()}`} loading="lazy" />
									</a>
								))}
							</div>
						</div>
					))}
				</div>
			) : null}
		</div>
	);
}
