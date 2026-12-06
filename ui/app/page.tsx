'use client';

import {Button, ClickableTile, InlineNotification, Search, SkeletonText, Tag} from '@carbon/react';
import {Add} from '@carbon/icons-react';
import Link from 'next/link';
import {useEffect, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import {mediaUrl, stageTag} from '@/components/stage';
import type {ProjectSummary} from '@/lib/shared/types';

type Data = {root: string; rootOk: boolean; projects: ProjectSummary[]};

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
			{data && list.length === 0 ? (
				<p className="rf-muted">{data.projects.length === 0 ? 'Пока нет ни одного рилса. Начни с кнопки «Новый рилс».' : 'Ничего не нашлось.'}</p>
			) : null}
			<div className="rf-tiles">
				{list.map((p) => {
					const tag = stageTag(p.checkpoint, p.failedStage);
					return (
						<ClickableTile key={p.slug} href={`/reel/${p.slug}`}>
							{p.latestVideo ? <video className="rf-tile-video" src={`${mediaUrl(p.latestVideo)}#t=0.5`} muted preload="metadata" /> : <div className="rf-tile-video" />}
							<div className="rf-stack" style={{gap: '0.5rem'}}>
								<strong>{p.slug}</strong>
								<div className="rf-row">
									<Tag type={tag.type} size="sm">
										{tag.text}
									</Tag>
									{p.version ? (
										<Tag type="outline" size="sm">
											v{p.version}
										</Tag>
									) : null}
									{busy.has(p.slug) ? (
										<Tag type="cyan" size="sm">
											в работе
										</Tag>
									) : null}
								</div>
								<span className="rf-muted" style={{fontSize: '0.8rem'}}>
									изменён {new Date(p.updatedAt).toLocaleString()}
								</span>
							</div>
						</ClickableTile>
					);
				})}
			</div>
		</div>
	);
}
