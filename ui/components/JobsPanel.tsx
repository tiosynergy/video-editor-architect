'use client';

import {Button, InlineLoading, InlineNotification, Modal, Tag} from '@carbon/react';
import {useEffect, useRef, useState} from 'react';
import type {JobStatus, JobView} from '@/lib/shared/types';
import {useJobs} from './JobsProvider';
import {stageName} from '@/lib/shared/stages';

const STATUS: Record<JobStatus, {text: string; type: 'gray' | 'blue' | 'green' | 'red' | 'warm-gray'}> = {
	queued: {text: 'в очереди', type: 'gray'},
	running: {text: 'идёт', type: 'blue'},
	done: {text: 'готово', type: 'green'},
	failed: {text: 'ошибка', type: 'red'},
	cancelled: {text: 'отменено', type: 'warm-gray'},
	interrupted: {text: 'прервано', type: 'red'},
};

export function JobStatusTag({status}: {status: JobStatus}) {
	const s = STATUS[status];
	return (
		<Tag type={s.type} size="sm">
			{s.text}
		</Tag>
	);
}

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString() : '');

function duration(job: JobView): string {
	if (!job.startedAt) return '';
	const end = job.endedAt ? Date.parse(job.endedAt) : Date.now();
	const s = Math.round((end - Date.parse(job.startedAt)) / 1000);
	return s >= 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`;
}

/** List of jobs shown in the header panel (UX research: one "Tasks" panel, stages instead of a bare percentage). */
export function JobsList() {
	const {jobs, cancel, setOpenLog} = useJobs();
	if (jobs.length === 0) return <p className="rf-muted">Задач пока нет. Они появятся, когда ты запустишь монтаж, рендер или проверку.</p>;
	const active = jobs.some((j) => j.status === 'running' || j.status === 'queued');
	return (
		<>
			{active ? (
				<InlineNotification
					kind="warning"
					lowContrast
					hideCloseButton
					title="Не останавливай сервер MG-Studio"
					subtitle="Пока задачи идут, не закрывай окно терминала с MG-Studio и не перезапускай его: задачи прервутся, и их придётся запускать заново."
				/>
			) : null}
			{jobs.map((job) => (
				<div key={job.id} className="rf-stack" style={{gap: '0.5rem', borderBottom: '1px solid var(--cds-border-subtle)', paddingBottom: '1rem'}}>
					<div className="rf-row" style={{justifyContent: 'space-between'}}>
						<strong>
							{job.label}
							{job.slug ? ` · ${job.slug}` : ''}
						</strong>
						<JobStatusTag status={job.status} />
					</div>
					{job.status === 'running' ? <InlineLoading description={job.stage ? stageName(job.stage) : 'выполняется…'} /> : null}
					<span className="rf-muted" style={{fontSize: '0.8rem'}}>
						{time(job.createdAt)} {duration(job) ? `· ${duration(job)}` : ''} {job.exitCode !== null ? `· код ${job.exitCode}` : ''}
					</span>
					{job.logTail.length > 0 ? <pre className="rf-log" style={{maxHeight: '6rem'}}>{job.logTail.slice(-3).join('\n')}</pre> : null}
					<div className="rf-row">
						<Button kind="ghost" size="sm" onClick={() => setOpenLog(job.id)}>
							Полный лог
						</Button>
						{job.status === 'running' || job.status === 'queued' ? (
							<Button kind="danger--ghost" size="sm" onClick={() => void cancel(job.id)}>
								Отменить
							</Button>
						) : null}
					</div>
				</div>
			))}
		</>
	);
}

/** Live log of one job (SSE). */
export function JobLogModal() {
	const {openLog, setOpenLog, jobs} = useJobs();
	const [lines, setLines] = useState<string[]>([]);
	const pre = useRef<HTMLPreElement>(null);
	const job = jobs.find((j) => j.id === openLog);

	useEffect(() => {
		if (!openLog) return;
		setLines([]);
		const es = new EventSource(`/api/jobs/stream?id=${encodeURIComponent(openLog)}`);
		es.addEventListener('log', (e) => setLines(JSON.parse((e as MessageEvent).data) as string[]));
		es.addEventListener('line', (e) => setLines((l) => [...l.slice(-1999), JSON.parse((e as MessageEvent).data) as string]));
		return () => es.close();
	}, [openLog]);

	useEffect(() => {
		pre.current?.scrollTo({top: pre.current.scrollHeight});
	}, [lines]);

	return (
		<Modal open={openLog !== null} passiveModal size="lg" modalHeading={job ? `${job.label}${job.slug ? ` · ${job.slug}` : ''}` : 'Лог'} modalLabel={job ? `reel.ts ${job.command} ${job.args.join(' ')}` : ''} onRequestClose={() => setOpenLog(null)}>
			<pre ref={pre} className="rf-log">
				{lines.length ? lines.join('\n') : 'Лог пуст.'}
			</pre>
		</Modal>
	);
}
