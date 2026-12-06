'use client';

import {Breadcrumb, BreadcrumbItem, Button, InlineLoading, InlineNotification, ProgressIndicator, ProgressStep, SkeletonText, Tab, TabList, TabPanel, TabPanels, Tabs, Tag} from '@carbon/react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import {CheckTab} from '@/components/reel/CheckTab';
import {LayersTab} from '@/components/reel/LayersTab';
import {Minimap} from '@/components/reel/Minimap';
import {RecoveryBanner} from '@/components/reel/RecoveryBanner';
import {PreviewPanel, type PreviewMode, type SeekRequest} from '@/components/reel/PreviewPanel';
import {TranscriptPanel} from '@/components/reel/TranscriptPanel';
import {VersionsTab} from '@/components/reel/VersionsTab';
import {WordEditPanel} from '@/components/reel/WordEditPanel';
import {STEPS, stageTag, stepIndex} from '@/components/stage';
import type {JobView, ProjectDetail, ValidationResult} from '@/lib/shared/types';
import {findingTime} from '@/lib/shared/validation';
import {stageName} from '@/lib/shared/stages';

export default function ReelPage() {
	const {slug} = useParams<{slug: string}>();
	const {jobs, run, finishedTick, setOpenLog} = useJobs();
	const [project, setProject] = useState<ProjectDetail | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	const [video, setVideo] = useState<string | null>(null);
	const [playhead, setPlayhead] = useState(0);
	const [validation, setValidation] = useState<ValidationResult | null>(null);
	const [validating, setValidating] = useState(false);
	const [mode, setMode] = useState<PreviewMode | null>(null);
	const [seekReq, setSeekReq] = useState<SeekRequest>(null);

	const load = useCallback(() => {
		api<ProjectDetail>(`/api/projects/${slug}`)
			.then((p) => {
				setProject(p);
				setError(null);
				setVideo((v) => (v && p.media.some((m) => m.path === v) ? v : (p.media[0]?.path ?? null)));
				setMode((m) => m ?? (p.previewSources.length > 0 ? 'live' : 'video'));
			})
			.catch((e: Error) => setError(e.message));
	}, [slug]);

	useEffect(load, [load, finishedTick]);

	const latest = project?.versions.at(-1);
	const validate = useCallback(() => {
		if (latest === undefined) return;
		setValidating(true);
		api<ValidationResult>(`/api/projects/${slug}/validate?version=${latest}`)
			.then(setValidation)
			.catch((e: Error) => setValidation({version: latest, ok: false, findings: [], rules: [], warnings: [], error: e.message}))
			.finally(() => setValidating(false));
	}, [slug, latest]);

	useEffect(() => {
		setValidation(null);
		validate();
	}, [validate]);

	const myJobs = jobs.filter((j) => j.slug === slug);
	const active: JobView | undefined = myJobs.find((j) => j.status === 'running') ?? myJobs.find((j) => j.status === 'queued');
	const busy = active !== undefined;

	const seek = useCallback((t: number) => {
		setSeekReq((r) => ({seconds: t, n: (r?.n ?? 0) + 1}));
		setPlayhead(t);
	}, []);

	const act = useCallback(
		async (fn: () => Promise<unknown>) => {
			setActionError(null);
			try {
				await fn();
			} catch (e) {
				setActionError((e as Error).message);
			}
		},
		[],
	);

	const errorTimes = useMemo(() => (validation && project ? validation.findings.map((f) => findingTime(f, project.layers)).filter((t): t is number => t !== null) : []), [validation, project]);

	if (error) return <InlineNotification kind="error" title="Проект не открылся" subtitle={error} hideCloseButton />;
	if (!project) return <SkeletonText paragraph lineCount={6} />;

	const cp = project.checkpoint;
	const tag = stageTag(cp, project.failedStage, project.stalled && !busy);
	const removed = project.notes?.quitar ?? [];
	const hasDraft = latest !== undefined && project.media.some((m) => m.kind === 'draft' && m.version === latest);
	const rawSource = project.rawSource;
	const retryPreparation = rawSource ? () => void act(() => run('edit', [rawSource, '--slug', slug])) : null;

	const approveText = (script: string | null) =>
		act(async () => {
			const r = await api<{job: JobView; warning: string | null}>(`/api/projects/${slug}/text`, {method: 'POST', body: JSON.stringify(script === null ? {} : {script})});
			if (r.warning) setActionError(r.warning);
		});
	const rerunDirector = () => act(() => run('direct', [slug]));
	const changeNotes = (body: {remove?: string; restore?: string}) =>
		act(async () => {
			await api(`/api/projects/${slug}/notes`, {method: 'POST', body: JSON.stringify(body)});
			await run('direct', [slug]);
			// After the review checkpoint the change needs a new draft (a new edit-vN.json); before it the director is enough.
			if (cp === 'revision' || cp === 'listo') await run('edit', ['--slug', slug, '--draft']);
		});

	const primary = (() => {
		switch (cp) {
			case 'texto':
				return null; // the transcript panel carries "Утвердить текст"
			case 'direccion':
				return (
					<>
						<Button disabled={busy} onClick={() => void act(() => run('edit', ['--slug', slug, '--draft']))}>
							Утвердить режиссуру и собрать черновик
						</Button>
						<Button kind="secondary" disabled={busy} onClick={() => void rerunDirector()}>
							Перезапустить режиссёра
						</Button>
					</>
				);
			case 'revision':
				// The final render is a decision on what you have seen: without a draft of this version there is nothing to judge.
				if (latest !== undefined && !hasDraft)
					return (
						<>
							<Button disabled={busy} onClick={() => void act(() => run('render', [slug, '--version', String(latest), '--draft']))}>
								Собрать черновик v{latest}
							</Button>
							<Button kind="secondary" disabled>
								Финальный рендер v{latest}
							</Button>
						</>
					);
				return (
					<>
						<Button disabled={busy || latest === undefined || (validation !== null && !validation.ok && !validation.error)} onClick={() => void act(() => run('edit', ['--slug', slug, '--final', '--version', String(latest)]))}>
							Финальный рендер v{latest}
						</Button>
						<Button kind="secondary" disabled={busy} onClick={() => void act(() => run('edit', ['--slug', slug, '--draft']))}>
							Пересобрать черновик
						</Button>
					</>
				);
			case 'listo':
				return (
					<Button kind="secondary" disabled={busy || latest === undefined} onClick={() => void act(() => run('render', [slug, '--version', String(latest), '--4k']))}>
						Рендер 4K (если исходник 4K)
					</Button>
				);
			default:
				return null;
		}
	})();

	return (
		<div className="rf-stack">
			<Breadcrumb noTrailingSlash>
				<BreadcrumbItem>
					<Link href="/">Рилсы</Link>
				</BreadcrumbItem>
				<BreadcrumbItem isCurrentPage>{slug}</BreadcrumbItem>
			</Breadcrumb>

			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<div className="rf-row">
					<h1 className="rf-page-title" style={{margin: 0}}>
						{slug}
					</h1>
					<Tag type={tag.type}>{tag.text}</Tag>
					{latest !== undefined ? <Tag type="outline">v{latest}</Tag> : null}
				</div>
				<div className="rf-row">{primary}</div>
			</div>

			<ProgressIndicator currentIndex={stepIndex(cp)} spaceEqually>
				{STEPS.map((s, i) => (
					<ProgressStep key={s.key} label={s.label} description={s.hint} secondaryLabel={s.hint} complete={cp === 'listo' || i < stepIndex(cp)} current={cp !== 'listo' && i === stepIndex(cp)} invalid={project.failedStage !== null && i === stepIndex(cp)} />
				))}
			</ProgressIndicator>

			{active ? (
				<div className="rf-row rf-panel" style={{justifyContent: 'space-between'}}>
					<InlineLoading description={`${active.label}: ${active.status === 'queued' ? 'в очереди' : (active.stage ? stageName(active.stage) : 'выполняется…')}`} />
					<Button kind="ghost" size="sm" onClick={() => setOpenLog(active.id)}>
						Лог
					</Button>
				</div>
			) : null}
			{!active ? (
				<RecoveryBanner checkpoint={cp} failedStage={project.failedStage} stalled={project.stalled} messages={project.failureMessages} lastJob={myJobs[0]} onRetry={retryPreparation} onOpenLog={setOpenLog} />
			) : null}
			{cp === 'revision' && latest !== undefined && !hasDraft && !active ? (
				<p className="rf-muted" style={{margin: 0}}>
					Черновика v{latest} ещё нет: последний mp4 собран из более ранней версии. Соберите черновик v{latest}, посмотрите его, и финальный рендер станет доступен.
				</p>
			) : null}
			{actionError ? <InlineNotification kind="warning" title="Внимание" subtitle={actionError} onClose={() => setActionError(null)} /> : null}

			<div className="rf-workspace">
				<TranscriptPanel project={project} editable={cp === 'texto'} busy={busy} onApprove={approveText} />

				<div className="rf-stack" style={{gap: '1rem'}}>
					<PreviewPanel slug={slug} project={project} mode={mode ?? 'video'} onMode={setMode} video={video} seek={seekReq} onTime={setPlayhead} reloadKey={finishedTick} />
					{latest !== undefined ? <WordEditPanel slug={slug} latest={latest} busy={busy} /> : null}
				</div>

				<section className="rf-panel">
					<Tabs>
						<TabList aria-label="Панели рилса">
							<Tab>Слои ({project.layers.length})</Tab>
							<Tab>Проверка{validation && validation.findings.length ? ` (${validation.findings.length})` : ''}</Tab>
							<Tab>Версии</Tab>
							<Tab>Режиссёр</Tab>
						</TabList>
						<TabPanels>
							<TabPanel>
								<LayersTab layers={project.layers} source={project.layersSource} removed={removed} busy={busy} onShow={seek} onRemove={(k) => void changeNotes({remove: k})} onRestore={(k) => void changeNotes({restore: k})} />
							</TabPanel>
							<TabPanel>
								<CheckTab result={validation} loading={validating} layers={project.layers} hasVersion={latest !== undefined} onRefresh={validate} onShow={seek} />
							</TabPanel>
							<TabPanel>
								<VersionsTab project={project} selected={video} busy={busy} onSelect={(m) => {
										setVideo(m.path);
										setMode('video');
									}} onNewVersion={(from) => void act(() => run('adjust', [slug, '--from', String(from)]))} />
							</TabPanel>
							<TabPanel>
								{project.directionMd ? <pre className="rf-log" style={{maxHeight: '36rem'}}>{project.directionMd}</pre> : <p className="rf-muted">direction.md появится после этапа режиссуры.</p>}
							</TabPanel>
						</TabPanels>
					</Tabs>
				</section>
			</div>

			<Minimap duration={project.duration ?? 0} layers={project.layers} errors={errorTimes} playhead={playhead} onSeek={seek} />
		</div>
	);
}
