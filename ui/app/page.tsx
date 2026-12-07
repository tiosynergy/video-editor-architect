'use client';

import {Button, Checkbox, InlineNotification, OverflowMenu, OverflowMenuItem, Search, SkeletonText, Tag} from '@carbon/react';
import {Add, TrashCan} from '@carbon/icons-react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useCallback, useEffect, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import {DeleteReelsModal, takeUndo, UndoNotice} from '@/components/TrashUi';
import {mediaUrl} from '@/components/stage';
import {setPendingVideo} from '@/lib/client/pending-video';
import {VIDEO_EXT} from '@/lib/shared/upload';
import {compareHome, homeEntry, type HomeEntry, type HomeGroup} from '@/lib/shared/home';
import type {ProjectSummary} from '@/lib/shared/types';

type Data = {root: string; rootOk: boolean; projects: ProjectSummary[]};
type Item = {p: ProjectSummary; entry: HomeEntry};
type CardProps = Item & {busy: boolean; selecting: boolean; selected: boolean; onToggle: () => void; onDelete: () => void};

const SECTIONS: {group: HomeGroup; title: string; empty: string}[] = [
	{group: 'attention', title: 'Ждут вас', empty: 'Сейчас ничего не ждёт вашего решения.'},
	{group: 'working', title: 'В работе', empty: 'Сейчас ничего не монтируется.'},
	{group: 'done', title: 'Готово', empty: 'Готовых рилсов пока нет.'},
];

function ReelCard({p, entry, busy, selecting, selected, onToggle, onDelete}: CardProps) {
	const {run} = useJobs();
	const router = useRouter();
	const [starting, setStarting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const href = `/reel/${p.slug}`;

	const retry = async () => {
		if (!p.rawSource) return;
		setStarting(true);
		setError(null);
		try {
			await run('edit', [p.rawSource, '--slug', p.slug]);
			router.push(href);
		} catch (e) {
			setError((e as Error).message);
			setStarting(false);
		}
	};

	return (
		<div className={`rf-home-card rf-home-card--${entry.tone}${selected ? ' rf-home-card--selected' : ''}`}>
			{selecting ? (
				<div className="rf-home-check">
					<Checkbox id={`pick-${p.slug}`} labelText={`Выбрать ${p.slug}`} hideLabel checked={selected} disabled={busy} title={busy ? 'Идёт задача: удалить нельзя' : undefined} onChange={onToggle} />
				</div>
			) : null}
			{p.latestVideo ? (
				<video className="rf-home-thumb" src={`${mediaUrl(p.latestVideo)}#t=0.5`} muted preload="metadata" />
			) : (
				<div className="rf-home-thumb rf-home-thumb--empty">нет видео</div>
			)}
			<div className="rf-home-body">
				<div className="rf-home-head">
					<Link href={href} className="rf-home-title">
						{p.slug}
					</Link>
					{!selecting ? (
						<OverflowMenu size="sm" flipped aria-label={`Действия с ${p.slug}`} iconDescription="Действия">
							<OverflowMenuItem itemText={busy ? 'Удалить… (идёт задача)' : 'Удалить…'} isDelete disabled={busy} onClick={onDelete} />
						</OverflowMenu>
					) : null}
				</div>
				<span>{entry.status}</span>
				<span className="rf-muted" style={{fontSize: '0.8rem'}}>
					изменён {new Date(p.updatedAt).toLocaleString('ru-RU')}
				</span>
				<div className="rf-row" style={{marginTop: 'auto'}}>
					{entry.action.kind === 'retry' ? (
						<>
							<Button size="sm" onClick={() => void retry()} disabled={starting}>
								{starting ? 'Запускаю…' : entry.action.label}
							</Button>
							<Button size="sm" kind="ghost" as={Link} href={href}>
								Открыть
							</Button>
						</>
					) : (
						<Button size="sm" kind={entry.group === 'attention' ? 'primary' : 'tertiary'} as={Link} href={href}>
							{entry.action.label}
						</Button>
					)}
				</div>
				{error ? <InlineNotification kind="error" lowContrast title="Не запустилось" subtitle={error} hideCloseButton /> : null}
			</div>
		</div>
	);
}

export default function ReelsPage() {
	const {finishedTick, jobs} = useJobs();
	const router = useRouter();
	const [dragging, setDragging] = useState(false);
	const [data, setData] = useState<Data | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [query, setQuery] = useState('');
	const [selecting, setSelecting] = useState(false);
	const [picked, setPicked] = useState<Set<string>>(new Set());
	const [toDelete, setToDelete] = useState<string[] | null>(null);
	const [undo, setUndo] = useState<{ids: string[]; label: string} | null>(null);

	const load = useCallback(() => {
		api<Data>('/api/projects')
			.then((d) => {
				setData(d);
				setError(null);
			})
			.catch((e: Error) => setError(e.message));
	}, []);

	useEffect(load, [load, finishedTick]);
	// A video dropped anywhere on the list starts a new reel: /new opens with its upload already running.
	useEffect(() => {
		const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
		let depth = 0;
		const enter = (e: DragEvent) => {
			if (!hasFiles(e)) return;
			depth++;
			setDragging(true);
		};
		const leave = (e: DragEvent) => {
			if (!hasFiles(e)) return;
			depth = Math.max(0, depth - 1);
			if (depth === 0) setDragging(false);
		};
		const over = (e: DragEvent) => {
			if (hasFiles(e)) e.preventDefault();
		};
		const drop = (e: DragEvent) => {
			if (!hasFiles(e)) return;
			e.preventDefault();
			depth = 0;
			setDragging(false);
			const file = Array.from(e.dataTransfer?.files ?? []).find((f) => VIDEO_EXT.test(f.name));
			if (!file) return;
			setPendingVideo(file);
			router.push('/new');
		};
		window.addEventListener('dragenter', enter);
		window.addEventListener('dragleave', leave);
		window.addEventListener('dragover', over);
		window.addEventListener('drop', drop);
		return () => {
			window.removeEventListener('dragenter', enter);
			window.removeEventListener('dragleave', leave);
			window.removeEventListener('dragover', over);
			window.removeEventListener('drop', drop);
		};
	}, [router]);
	// A reel deleted on its own page comes back here with its "Вернуть".
	useEffect(() => {
		const u = takeUndo();
		if (u) setUndo(u);
	}, []);

	const busy = new Set(jobs.filter((j) => j.status === 'running' || j.status === 'queued').map((j) => j.slug));
	const toggle = (slug: string) =>
		setPicked((s) => {
			const next = new Set(s);
			if (next.has(slug)) next.delete(slug);
			else next.add(slug);
			return next;
		});
	const stopSelecting = () => {
		setSelecting(false);
		setPicked(new Set());
	};
	const list = (data?.projects ?? []).filter((p) => p.slug.includes(query.trim().toLowerCase()));
	const items: Item[] = list.map((p) => ({p, entry: homeEntry(p, busy.has(p.slug))}));

	return (
		<div className="rf-stack">
			{dragging ? <div className="rf-home-drop">Отпустите видео — начнём новый рилс</div> : null}
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<h1 className="rf-page-title" style={{margin: 0}}>
					Рилсы
				</h1>
				<div className="rf-row">
					{data && data.projects.length > 0 && !selecting ? (
						<Button kind="ghost" onClick={() => setSelecting(true)}>
							Выбрать
						</Button>
					) : null}
					<Button as={Link} href="/new" renderIcon={Add}>
						Новый рилс
					</Button>
				</div>
			</div>
			{selecting ? (
				<div className="rf-row rf-panel" style={{justifyContent: 'space-between'}}>
					<span>{picked.size ? `Выбрано: ${picked.size}` : 'Отметьте рилсы, которые нужно убрать'}</span>
					<div className="rf-row">
						<Button kind="danger" size="sm" renderIcon={TrashCan} disabled={picked.size === 0} onClick={() => setToDelete([...picked])}>
							Удалить выбранные ({picked.size})
						</Button>
						<Button kind="secondary" size="sm" onClick={stopSelecting}>
							Отмена
						</Button>
					</div>
				</div>
			) : null}
			{undo ? <UndoNotice ids={undo.ids} label={undo.label} onClose={() => setUndo(null)} onRestored={load} /> : null}
			{error ? <InlineNotification kind="error" title="Не смог прочитать проекты" subtitle={error} hideCloseButton /> : null}
			{data && !data.rootOk ? (
				<InlineNotification kind="warning" title="Не вижу репозиторий" subtitle={`В ${data.root} нет tools/reel.ts. Запусти UI из папки ui/ внутри репозитория или задай REEL_ROOT.`} hideCloseButton />
			) : null}
			<Search labelText="Найти рилс" placeholder="Найти по названию" size="lg" value={query} onChange={(e) => setQuery(e.target.value)} />
			{!data && !error ? <SkeletonText paragraph lineCount={4} /> : null}
			{data && data.projects.length === 0 ? <p className="rf-muted">Пока нет ни одного рилса. Начните с кнопки «Новый рилс» или перетащите видео сюда.</p> : null}
			{data && data.projects.length > 0 && list.length === 0 ? <p className="rf-muted">Ничего не нашлось.</p> : null}
			{data && list.length > 0
				? SECTIONS.map((s) => {
						const inGroup = items.filter((i) => i.entry.group === s.group).sort(compareHome);
						return (
							<section key={s.group} className="rf-stack" style={{gap: '0.75rem'}} aria-labelledby={`home-${s.group}`}>
								<h2 id={`home-${s.group}`} className="rf-home-h2">
									{s.title}
									<Tag type={inGroup.length ? 'blue' : 'gray'} size="sm">
										{inGroup.length}
									</Tag>
								</h2>
								{inGroup.length === 0 ? (
									<p className="rf-muted">{s.empty}</p>
								) : (
									<div className="rf-home-list">
										{inGroup.map((i) => (
											<ReelCard
												key={i.p.slug}
												{...i}
												busy={busy.has(i.p.slug)}
												selecting={selecting}
												selected={picked.has(i.p.slug)}
												onToggle={() => toggle(i.p.slug)}
												onDelete={() => setToDelete([i.p.slug])}
											/>
										))}
									</div>
								)}
							</section>
						);
					})
				: null}
			<DeleteReelsModal
				slugs={toDelete ?? []}
				open={toDelete !== null}
				onClose={() => setToDelete(null)}
				onDone={(ids, deleted) => {
					setUndo({ids, label: deleted.join(', ')});
					setPicked((s) => new Set([...s].filter((x) => !deleted.includes(x))));
					if (selecting && [...picked].every((x) => deleted.includes(x))) stopSelecting();
					load();
				}}
			/>
		</div>
	);
}
