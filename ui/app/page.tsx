'use client';

import {Button, InlineNotification, Search, SkeletonText, Tag} from '@carbon/react';
import {Add} from '@carbon/icons-react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import {mediaUrl} from '@/components/stage';
import {compareHome, homeEntry, type HomeEntry, type HomeGroup} from '@/lib/shared/home';
import type {ProjectSummary} from '@/lib/shared/types';

type Data = {root: string; rootOk: boolean; projects: ProjectSummary[]};
type Item = {p: ProjectSummary; entry: HomeEntry};

const SECTIONS: {group: HomeGroup; title: string; empty: string}[] = [
	{group: 'attention', title: 'Ждут вас', empty: 'Сейчас ничего не ждёт вашего решения.'},
	{group: 'working', title: 'В работе', empty: 'Сейчас ничего не монтируется.'},
	{group: 'done', title: 'Готово', empty: 'Готовых рилсов пока нет.'},
];

function ReelCard({p, entry}: Item) {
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
		<div className={`rf-home-card rf-home-card--${entry.tone}`}>
			{p.latestVideo ? (
				<video className="rf-home-thumb" src={`${mediaUrl(p.latestVideo)}#t=0.5`} muted preload="metadata" />
			) : (
				<div className="rf-home-thumb rf-home-thumb--empty">нет видео</div>
			)}
			<div className="rf-home-body">
				<Link href={href} className="rf-home-title">
					{p.slug}
				</Link>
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
	const [data, setData] = useState<Data | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [query, setQuery] = useState('');

	useEffect(() => {
		api<Data>('/api/projects')
			.then((d) => {
				setData(d);
				setError(null);
			})
			.catch((e: Error) => setError(e.message));
	}, [finishedTick]);

	const busy = new Set(jobs.filter((j) => j.status === 'running' || j.status === 'queued').map((j) => j.slug));
	const list = (data?.projects ?? []).filter((p) => p.slug.includes(query.trim().toLowerCase()));
	const items: Item[] = list.map((p) => ({p, entry: homeEntry(p, busy.has(p.slug))}));

	return (
		<div className="rf-stack">
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<h1 className="rf-page-title" style={{margin: 0}}>
					Рилсы
				</h1>
				<Button as={Link} href="/new" renderIcon={Add}>
					Новый рилс
				</Button>
			</div>
			{error ? <InlineNotification kind="error" title="Не смог прочитать проекты" subtitle={error} hideCloseButton /> : null}
			{data && !data.rootOk ? (
				<InlineNotification kind="warning" title="Не вижу репозиторий" subtitle={`В ${data.root} нет tools/reel.ts. Запусти UI из папки ui/ внутри репозитория или задай REEL_ROOT.`} hideCloseButton />
			) : null}
			<Search labelText="Найти рилс" placeholder="Найти по названию" size="lg" value={query} onChange={(e) => setQuery(e.target.value)} />
			{!data && !error ? <SkeletonText paragraph lineCount={4} /> : null}
			{data && data.projects.length === 0 ? <p className="rf-muted">Пока нет ни одного рилса. Начни с кнопки «Новый рилс».</p> : null}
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
											<ReelCard key={i.p.slug} {...i} />
										))}
									</div>
								)}
							</section>
						);
					})
				: null}
		</div>
	);
}
