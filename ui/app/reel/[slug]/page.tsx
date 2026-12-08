'use client';

import {Breadcrumb, BreadcrumbItem, Button, InlineLoading, InlineNotification, OverflowMenu, OverflowMenuItem, ProgressIndicator, ProgressStep, SkeletonText, Tab, TabList, TabPanel, TabPanels, Tabs, Tag} from '@carbon/react';
import Link from 'next/link';
import {useParams, useRouter} from 'next/navigation';
import {slugDeUrl} from '../../../../tools/lib/slug.ts';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import {CheckTab} from '@/components/reel/CheckTab';
import {LayersTab, layerKey} from '@/components/reel/LayersTab';
import {SkillsTab} from '@/components/reel/SkillsTab';
import {LayerEditor} from '@/components/reel/LayerEditor';
import {PendingChanges} from '@/components/reel/PendingChanges';
import {PhrasePicker} from '@/components/reel/PhrasePicker';
import {MAX_REQUEST} from '@/lib/shared/limits';
import {applyPending, mergePending, newChangeId, pendingKeyOf, parsePending, pendingAsRequest, undoPending, type CardDraft, type Notes, type PendingChange} from '@/lib/shared/direction';
import {RebuildConfirm} from '@/components/reel/RebuildConfirm';
import {StagePanel} from '@/components/reel/StagePanel';
import {Minimap} from '@/components/reel/Minimap';
import {RecoveryBanner} from '@/components/reel/RecoveryBanner';
import {DeleteReelsModal, rememberUndo} from '@/components/TrashUi';
import {PreviewPanel, type PreviewMode, type SeekRequest} from '@/components/reel/PreviewPanel';
import {TranscriptPanel} from '@/components/reel/TranscriptPanel';
import {VersionsTab} from '@/components/reel/VersionsTab';
import {WordEditPanel} from '@/components/reel/WordEditPanel';
import {STEPS, stageTag, stepIndex} from '@/components/stage';
import type {JobView, Layer, ProjectDetail, ValidationResult} from '@/lib/shared/types';
import {findingTime} from '@/lib/shared/validation';
import {stageName} from '@/lib/shared/stages';
import {pendingBlocksText} from '@/lib/shared/text';

export default function ReelPage() {
	// A folder name in any language may come percent-encoded from the URL.
	const slug = slugDeUrl(useParams<{slug: string}>().slug);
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
	const [picked, setPicked] = useState<Layer | null>(null);
	// Tabs follow the stage until the creator picks one: the tab that holds the stage's evidence opens first.
	const [tab, setTab] = useState<number | null>(null);
	// The «Скиллы» tab reports how many results are applied or wait for a decision (shown in its title).
	const [skillCount, setSkillCount] = useState({applied: 0, waiting: 0});
	const [deleting, setDeleting] = useState(false);
	// Hand edits of the director's work wait here until «Применить и пересобрать» (kept per reel across reloads).
	const pendingKey = `mg-studio-direction-${slug}`;
	const [pending, setPending] = useState<PendingChange[]>([]);
	const [applying, setApplying] = useState(false);
	const applyingRef = useRef(false);
	const [rebuildNeeded, setRebuildNeeded] = useState(false);
	const [newCard, setNewCard] = useState<CardDraft | null>(null);
	/** What the director warned about the saved notes (it may still drop a forced card that does not fit). */
	const [notesWarning, setNotesWarning] = useState<string | null>(null);
	/** The last job of a rebuild (director → draft): «Пересобрать» stays offered until it ends well. */
	const [chainJob, setChainJob] = useState<string | null>(null);
	/** A rebuild from the notes that waits for «Пересобрать без них» (the latest version has word edits). */
	const [confirm, setConfirm] = useState<null | {kind: 'apply'} | {kind: 'notes'; body: {remove?: string; restore?: string}}>(null);
	const router = useRouter();

	useEffect(() => {
		try {
			setPending(parsePending(sessionStorage.getItem(pendingKey)));
		} catch {
			setPending([]);
		}
	}, [pendingKey]);
	const savePending = useCallback(
		(next: PendingChange[]) => {
			setPending(next);
			try {
				if (next.length) sessionStorage.setItem(pendingKey, JSON.stringify(next));
				else sessionStorage.removeItem(pendingKey);
			} catch {
				// private mode: the list still lives until the page is closed
			}
		},
		[pendingKey],
	);
	/** After a save: drops only the changes that went in it. One added while the request was on its way stays in the list. */
	const dropSent = useCallback(
		(sent: readonly PendingChange[]) => {
			const ids = new Set(sent.map((c) => c.id));
			setPending((prev) => {
				const next = prev.filter((c) => !ids.has(c.id));
				try {
					if (next.length) sessionStorage.setItem(pendingKey, JSON.stringify(next));
					else sessionStorage.removeItem(pendingKey);
				} catch {
					// private mode: the list still lives until the page is closed
				}
				return next;
			});
		},
		[pendingKey],
	);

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

	// The rebuild ends when its last job does: the draft is cancelled by the queue if the director failed.
	useEffect(() => {
		if (!chainJob) return;
		const j = jobs.find((x) => x.id === chainJob);
		if (!j || j.status === 'queued' || j.status === 'running') return;
		setChainJob(null);
		if (j.status === 'done') {
			setRebuildNeeded(false);
			return;
		}
		setRebuildNeeded(true);
		setActionError(`Пересборка не закончилась: «${j.label}» — ${j.logTail.at(-1) ?? 'задача остановлена'}`);
	}, [jobs, chainJob]);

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
			// The window «Текст» shows the text just sent at once, not the old one until the whole rebuild ends.
			load();
		});
	// «Вернуться к тексту»: the reopened text goes to the same edit --approve-text job (the old versions keep their base).
	const reapproveText = async (script: string): Promise<string | null> => {
		// Changes staged on the current cut would land at its old times once the text changes the cut.
		const blocked = pendingBlocksText(pending.length);
		if (blocked) return blocked;
		try {
			const r = await api<{job: JobView; warning: string | null}>(`/api/projects/${slug}/text`, {method: 'POST', body: JSON.stringify({script, reopen: true})});
			if (r.warning) setActionError(r.warning);
			load();
			return null;
		} catch (e) {
			return (e as Error).message;
		}
	};
	const rerunDirector = () => act(() => run('direct', [slug]));
	// After the review checkpoint a change of the notes needs a new draft (a new edit-vN.json); before it the director is enough.
	// The draft waits for the director in the queue and starts only if it ended well (a failed director must not
	// become a new version made from the old direction).
	const rebuild = async () => {
		setRebuildNeeded(false);
		const director = await run('direct', [slug]);
		const last = cp === 'revision' || cp === 'listo' ? await run('edit', ['--slug', slug, '--draft'], {after: director.id}) : director;
		setChainJob(last.id);
	};
	// A rebuild from the notes makes the new version from direction.json: word edits of the latest version would be lost.
	const needsConfirm = (cp === 'revision' || cp === 'listo') && project.wordEdits.state !== 'none';
	const addChange = (c: PendingChange) => {
		savePending(mergePending(pending, c));
		if (c.kind === 'card' && c.oldText === null) setNewCard(null);
		if (c.kind === 'remove') setPicked(null);
	};
	const applyChanges = async (confirmed = false) => {
		if (applyingRef.current || pending.length === 0) return;
		if (needsConfirm && !confirmed) {
			setConfirm({kind: 'apply'});
			return;
		}
		applyingRef.current = true;
		setApplying(true);
		setActionError(null);
		setNotesWarning(null);
		let warnings: string[] = [];
		const sent = pending;
		try {
			// The changes go on top of the notes as they are now; the hash makes the server refuse if they change meanwhile.
			const cur = await api<{notes: Notes; hash: string}>(`/api/projects/${slug}/director-notes`);
			({warnings} = await api<{hash: string; warnings: string[]}>(`/api/projects/${slug}/director-notes`, {method: 'PUT', body: JSON.stringify({notes: applyPending(cur.notes, sent, project.words), baseHash: cur.hash})}));
		} catch (e) {
			// Nothing was written: the list stays as it is.
			setActionError(`Изменения не сохранены: ${(e as Error).message}`);
			applyingRef.current = false;
			setApplying(false);
			return;
		}
		dropSent(sent);
		setPicked(null);
		if (warnings.length > 0) setNotesWarning(warnings.join(' · '));
		try {
			await rebuild();
		} catch (e) {
			setRebuildNeeded(true);
			setActionError(`Заметки режиссёра сохранены, но пересборка не запустилась: ${(e as Error).message}`);
		} finally {
			applyingRef.current = false;
			setApplying(false);
		}
	};
	const changeNotes = (body: {remove?: string; restore?: string}, confirmed = false) => {
		if (needsConfirm && !confirmed) {
			setConfirm({kind: 'notes', body});
			return Promise.resolve();
		}
		return act(async () => {
			await api(`/api/projects/${slug}/notes`, {method: 'POST', body: JSON.stringify(body)});
			try {
				await rebuild();
			} catch (e) {
				setRebuildNeeded(true);
				throw new Error(`Заметки режиссёра сохранены, но пересборка не запустилась: ${(e as Error).message}`);
			}
		});
	};
	// Instead of a rebuild: the pending changes go to the latest version as a word edit (its earlier word edits stay).
	const sendAsWordEdit = async () => {
		setConfirm(null);
		if (applyingRef.current || pending.length === 0) return;
		applyingRef.current = true;
		setApplying(true);
		setActionError(null);
		const sent = pending;
		try {
			const request = pendingAsRequest(sent);
			if (request.length > MAX_REQUEST) throw new Error(`в правке словами помещается ${MAX_REQUEST} символов, а здесь ${request.length}: отправьте часть изменений или пересоберите из заметок`);
			await api(`/api/projects/${slug}/adjust`, {method: 'POST', body: JSON.stringify({text: request})});
			dropSent(sent);
			setPicked(null);
		} catch (e) {
			setActionError(`Правка словами не запустилась, изменения остались в списке: ${(e as Error).message}`);
		} finally {
			applyingRef.current = false;
			setApplying(false);
		}
	};

	const hasFinal = latest !== undefined && project.media.some((m) => m.kind === 'final' && m.version === latest);
	const pick = (l: Layer) => {
		setNewCard(null);
		setPicked(l);
		seek(l.from);
	};
	const watch = (kind: 'draft' | 'final') => {
		const m = project.media.find((x) => x.kind === kind && x.version === latest);
		if (m) {
			setVideo(m.path);
			setMode('video');
		}
	};
	const findings = validation && !validation.error ? validation.findings.length : 0;
	const stageTab = cp === 'revision' && findings > 0 ? 1 : cp === 'listo' ? 2 : 0;
	const currentTab = tab ?? stageTab;
	// The pick is kept by key and read again from the current layers: after a new version the text or the timing may differ.
	const pickedLayer = picked ? (project.layers.find((l) => layerKey(l) === layerKey(picked)) ?? null) : null;
	const pickedKey = pickedLayer ? layerKey(pickedLayer) : null;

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
				<OverflowMenu flipped aria-label="Действия с рилсом" iconDescription="Действия с рилсом">
					<OverflowMenuItem itemText={busy ? 'Удалить рилс… (идёт задача)' : 'Удалить рилс…'} isDelete disabled={busy} onClick={() => setDeleting(true)} />
				</OverflowMenu>
			</div>
			<DeleteReelsModal
				slugs={[slug]}
				open={deleting}
				onClose={() => setDeleting(false)}
				onDone={(ids) => {
					rememberUndo(ids, slug);
					router.push('/');
				}}
			/>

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
			{actionError ? <InlineNotification kind="warning" title="Внимание" subtitle={actionError} onClose={() => setActionError(null)} /> : null}
			{notesWarning ? <InlineNotification kind="info" title="Сохранено. Режиссёр предупреждает:" subtitle={notesWarning} onClose={() => setNotesWarning(null)} /> : null}

			<div className="rf-workspace">
				<div className="rf-stack" style={{gap: '1rem'}}>
					<TranscriptPanel project={project} editable={cp === 'texto'} busy={busy} onApprove={approveText} reopenable={cp === 'direccion' || cp === 'revision' || cp === 'listo'} onReapprove={reapproveText} />
					{cp === 'direccion' || cp === 'revision' || cp === 'listo' ? (
						<PhrasePicker
							words={project.words}
							duration={project.duration}
							busy={busy}
							onSeek={seek}
							onCard={(c) => {
								setPicked(null);
								setNewCard(c);
								seek(c.from);
							}}
						/>
					) : null}
				</div>

				<div className="rf-stack" style={{gap: '0.5rem'}}>
					<PreviewPanel slug={slug} project={project} mode={mode ?? 'video'} onMode={setMode} video={video} seek={seekReq} onTime={setPlayhead} reloadKey={finishedTick} />
					<Minimap duration={project.duration ?? 0} layers={project.layers} errors={errorTimes} playhead={playhead} onSeek={seek} selected={pickedKey} onPick={pick} />
				</div>

				<div className="rf-stack" style={{gap: '1rem'}}>
					<StagePanel
						checkpoint={cp}
						latest={latest}
						hasDraft={hasDraft}
						hasFinal={hasFinal}
						layersCount={project.layers.length}
						validation={validation}
						validating={validating}
						busy={busy}
						onApproveDirection={() => void act(() => run('edit', ['--slug', slug, '--draft']))}
						onRerunDirector={() => void rerunDirector()}
						onBuildDraft={(v) => void act(() => run('render', [slug, '--version', String(v), '--draft']))}
						onNewDraft={() => void act(() => run('edit', ['--slug', slug, '--draft']))}
						onFinal={(v) => void act(() => run('edit', ['--slug', slug, '--final', '--version', String(v)]))}
						on4k={(v) => void act(() => run('render', [slug, '--version', String(v), '--4k']))}
						onWatchDraft={() => watch('draft')}
						onShowChecks={() => setTab(1)}
					/>
					<PendingChanges
						changes={pending}
						busy={busy}
						applying={applying}
						rebuildNeeded={rebuildNeeded}
						onUndo={(id) => savePending(undoPending(pending, id))}
						onApply={() => void applyChanges()}
						onRebuild={() => void act(rebuild)}
					/>
					{latest !== undefined ? (
						<RebuildConfirm
							open={confirm !== null}
							latest={latest}
							wordEdits={project.wordEdits}
							canSendAsWordEdit={confirm?.kind === 'apply'}
							onCancel={() => setConfirm(null)}
							onWordEdit={() => void sendAsWordEdit()}
							onRebuild={() => {
								const c = confirm;
								setConfirm(null);
								if (c?.kind === 'apply') void applyChanges(true);
								else if (c?.kind === 'notes') void changeNotes(c.body, true);
							}}
						/>
					) : null}
					{cp === 'direccion' || cp === 'revision' || cp === 'listo' ? (
						<LayerEditor
							words={project.words}
							layer={newCard ? null : pickedLayer}
							draft={newCard}
							notes={(project.notes?.raw ?? {}) as Notes}
							duration={project.duration}
							playhead={playhead}
							busy={applying}
							onAdd={addChange}
							onClose={() => {
								setNewCard(null);
								setPicked(null);
							}}
						/>
					) : null}
					{project.wordEditTarget !== null || cp === 'direccion' ? <WordEditPanel slug={slug} latest={project.wordEditTarget ?? undefined} busy={busy} context={pickedLayer} onClearContext={() => setPicked(null)} /> : null}

					<section className="rf-panel">
						<Tabs selectedIndex={currentTab} onChange={({selectedIndex}: {selectedIndex: number}) => setTab(selectedIndex)}>
							<TabList aria-label="Панели рилса">
								<Tab>Слои ({project.layers.length})</Tab>
								<Tab>Проверка{findings ? ` (${findings})` : ''}</Tab>
								<Tab>Версии</Tab>
								<Tab>Режиссёр</Tab>
								<Tab>Скиллы{skillCount.waiting ? ` (ждут: ${skillCount.waiting})` : skillCount.applied ? ` (${skillCount.applied})` : ''}</Tab>
							</TabList>
							<TabPanels>
								<TabPanel>
									<LayersTab layers={project.layers} source={project.layersSource} removed={removed} busy={busy || applying} onShow={seek} selected={pickedKey} onPick={pick} onRemove={(l) => addChange({id: newChangeId(), kind: 'remove', key: pendingKeyOf((project.notes?.raw ?? {}) as Notes, l, project.words), label: l.label, layer: l.kind === 'tarjeta' ? 'tarjeta' : l.kind === 'sticker' ? 'sticker' : 'other', removeKey: l.removeKey ?? l.label, asset: l.asset, ...(l.catalog ? {catalog: l.catalog} : {}), prompt: l.variante === 'prompt', at: {from: l.from, to: l.to}})} onRestore={(k) => void changeNotes({restore: k})} />
								</TabPanel>
								<TabPanel>
									<CheckTab result={validation} loading={validating} layers={project.layers} hasVersion={latest !== undefined} onRefresh={validate} onShow={seek} />
								</TabPanel>
								<TabPanel>
									<VersionsTab
										project={project}
										selected={video}
										busy={busy}
										onSelect={(m) => {
											setVideo(m.path);
											setMode('video');
										}}
										onNewVersion={(from) => void act(() => run('adjust', [slug, '--from', String(from)]))}
										onVersionDeleted={load}
									/>
								</TabPanel>
								<TabPanel>
									{project.directionMd ? <pre className="rf-log" style={{maxHeight: '36rem'}}>{project.directionMd}</pre> : <p className="rf-muted">direction.md появится после этапа режиссуры.</p>}
								</TabPanel>
								<TabPanel>
									<SkillsTab slug={slug} onCount={setSkillCount} />
								</TabPanel>
							</TabPanels>
						</Tabs>
					</section>
				</div>
			</div>
		</div>
	);
}
