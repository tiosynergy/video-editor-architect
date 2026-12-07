'use client';

import {ToastNotification} from '@carbon/react';
import {createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import type {JobView} from '@/lib/shared/types';

type Ctx = {
	jobs: JobView[];
	/** Starts an allowed CLI command; returns the job or throws with the server's message. */
	run: (command: string, args: string[], opts?: {after?: string}) => Promise<JobView>;
	cancel: (id: string) => Promise<void>;
	/** Increments when any job ends: pages refetch their data on it. */
	finishedTick: number;
	panelOpen: boolean;
	setPanelOpen: (open: boolean) => void;
	openLog: string | null;
	setOpenLog: (id: string | null) => void;
};

const JobsContext = createContext<Ctx | null>(null);

export function useJobs(): Ctx {
	const ctx = useContext(JobsContext);
	if (!ctx) throw new Error('useJobs outside JobsProvider');
	return ctx;
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
	const res = await fetch(url, {...init, headers: {'Content-Type': 'application/json', ...(init?.headers ?? {})}});
	const data = (await res.json().catch(() => ({}))) as T & {error?: string};
	if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
	return data;
}

type Toast = {id: string; kind: 'success' | 'error' | 'info'; title: string; subtitle: string};

const ENDED = new Set(['done', 'failed', 'cancelled', 'interrupted']);

export function JobsProvider({children}: {children: ReactNode}) {
	const [jobs, setJobs] = useState<JobView[]>([]);
	const [finishedTick, setFinishedTick] = useState(0);
	const [toasts, setToasts] = useState<Toast[]>([]);
	const [panelOpen, setPanelOpen] = useState(false);
	const [openLog, setOpenLog] = useState<string | null>(null);
	const known = useRef(new Map<string, string>());

	const toast = useCallback((t: Omit<Toast, 'id'>) => {
		const id = `${Date.now()}-${Math.random()}`;
		setToasts((list) => [...list.slice(-3), {...t, id}]);
		setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), 8000);
	}, []);

	useEffect(() => {
		const es = new EventSource('/api/jobs/stream');
		es.addEventListener('jobs', (e) => {
			const list = JSON.parse((e as MessageEvent).data) as JobView[];
			for (const j of list) known.current.set(j.id, j.status);
			setJobs(list);
		});
		es.addEventListener('status', (e) => {
			const job = JSON.parse((e as MessageEvent).data) as JobView;
			const before = known.current.get(job.id);
			known.current.set(job.id, job.status);
			setJobs((list) => {
				const i = list.findIndex((j) => j.id === job.id);
				if (i < 0) return [job, ...list];
				const next = list.slice();
				next[i] = job;
				return next;
			});
			if (before !== job.status && ENDED.has(job.status)) {
				setFinishedTick((n) => n + 1);
				const what = `${job.label}${job.slug ? ` · ${job.slug}` : ''}`;
				if (job.status === 'done') toast({kind: 'success', title: 'Готово', subtitle: what});
				else if (job.status === 'failed') toast({kind: 'error', title: `Ошибка (код ${job.exitCode ?? '?'})`, subtitle: `${what}: ${job.logTail.at(-1) ?? ''}`});
			}
		});
		return () => es.close();
	}, [toast]);

	const run = useCallback(async (command: string, args: string[], opts: {after?: string} = {}) => {
		const {job} = await api<{job: JobView}>('/api/jobs', {method: 'POST', body: JSON.stringify({command, args, after: opts.after})});
		const what = `${job.label}${job.slug ? ` · ${job.slug}` : ''}`;
		if (job.duplicate) toast({kind: 'info', title: 'Такая задача уже идёт', subtitle: `${what}: второй раз не запускаю`});
		else toast({kind: 'info', title: 'Задача запущена', subtitle: what});
		return job;
	}, [toast]);

	const cancel = useCallback(async (id: string) => {
		await api(`/api/jobs/${id}`, {method: 'DELETE'});
	}, []);

	return (
		<JobsContext.Provider value={{jobs, run, cancel, finishedTick, panelOpen, setPanelOpen, openLog, setOpenLog}}>
			{children}
			<div className="rf-toasts" aria-live="polite">
				{toasts.map((t) => (
					<ToastNotification key={t.id} kind={t.kind} title={t.title} subtitle={t.subtitle} timeout={0} onClose={() => setToasts((l) => l.filter((x) => x.id !== t.id))} />
				))}
			</div>
		</JobsContext.Provider>
	);
}
