'use client';

import {ContentSwitcher, InlineLoading, InlineNotification, Select, SelectItem, Switch} from '@carbon/react';
import dynamic from 'next/dynamic';
import {useEffect, useRef, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {mediaUrl} from '@/components/stage';
import type {PreviewSource, ProjectDetail} from '@/lib/shared/types';
import {editingSourceOf} from '@/lib/shared/preview';

// Remotion runs only in the browser.
const ReelPlayer = dynamic(() => import('./ReelPlayer'), {ssr: false, loading: () => <InlineLoading description="Загружаю плеер…" />});

export type PreviewMode = 'live' | 'video';
export type SeekRequest = {seconds: number; n: number} | null;

type Edl = {duracion_s: number} & Record<string, unknown>;

const sourceLabel = (s: PreviewSource) => (s === 'direccion' ? 'Режиссура сейчас (без рендера)' : `Версия ${s} (edit-${s}.json)`);

/** Default source: the director's current work while it waits for approval, else the newest version. */
export function defaultSource(project: ProjectDetail): PreviewSource | null {
	const s = project.previewSources;
	if (s.length === 0) return null;
	if (project.checkpoint === 'direccion' && s.includes('direccion')) return 'direccion';
	return s.find((x) => x !== 'direccion') ?? s[0]!;
}

type Props = {
	slug: string;
	project: ProjectDetail;
	mode: PreviewMode;
	onMode: (m: PreviewMode) => void;
	video: string | null;
	seek: SeekRequest;
	onTime: (seconds: number) => void;
	/** Changes when a job finished: the live EDL is fetched again. */
	reloadKey: number;
};

export function PreviewPanel({slug, project, mode, onMode, video, seek, onTime, reloadKey}: Props) {
	const [source, setSource] = useState<PreviewSource | null>(() => defaultSource(project));
	const [edl, setEdl] = useState<Edl | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const videoRef = useRef<HTMLVideoElement>(null);

	// Keep the source valid when versions appear or disappear; a new version (a word edit, a draft) is shown at once.
	const newest = project.versions.at(-1);
	const [seenNewest, setSeenNewest] = useState(newest);
	const editing = editingSourceOf(project);
	const [seenEditing, setSeenEditing] = useState(editing);
	useEffect(() => {
		if (newest !== undefined && newest !== seenNewest) {
			setSeenNewest(newest);
			setSource(`v${newest}`);
			return;
		}
		if (editing !== seenEditing) {
			setSeenEditing(editing);
			if (editing) {
				setSource(editing);
				return;
			}
		}
		setSource((s) => (s && project.previewSources.includes(s) ? s : defaultSource(project)));
	}, [project, newest, seenNewest, editing, seenEditing]);

	useEffect(() => {
		if (mode !== 'live' || !source) return;
		let cancelled = false;
		setLoading(true);
		setError(null);
		api<{edl: Edl}>(`/api/projects/${slug}/preview?source=${source}`)
			.then((r) => !cancelled && setEdl(r.edl))
			.catch((e: Error) => !cancelled && (setEdl(null), setError(e.message)))
			.finally(() => !cancelled && setLoading(false));
		return () => {
			cancelled = true;
		};
	}, [slug, source, mode, reloadKey]);

	useEffect(() => {
		if (!seek || mode !== 'video') return;
		const v = videoRef.current;
		if (v) {
			v.currentTime = seek.seconds;
			v.pause();
		}
	}, [seek, mode]);

	const canLive = project.previewSources.length > 0;
	const empty = (text: string) => (
		<p className="rf-muted" style={{position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', padding: '1rem', margin: 0}}>
			{text}
		</p>
	);

	return (
		<section className="rf-panel rf-stack" style={{gap: '0.5rem'}}>
			<ContentSwitcher size="sm" selectedIndex={mode === 'live' ? 0 : 1} onChange={({index}) => onMode(index === 0 ? 'live' : 'video')}>
				<Switch name="live" text="Живое превью" disabled={!canLive} />
				<Switch name="video" text="Видео (mp4)" disabled={project.media.length === 0} />
			</ContentSwitcher>

			{mode === 'live' && canLive ? (
				<Select id="preview-source" size="sm" labelText="Что показывать" value={source ?? ''} onChange={(e) => setSource(e.target.value as PreviewSource)}>
					{project.previewSources.map((s) => (
						<SelectItem key={s} value={s} text={sourceLabel(s)} />
					))}
				</Select>
			) : null}

			<div className="rf-preview">
				{mode === 'live' ? (
					edl && !error ? (
						<ReelPlayer key={`${source}-${reloadKey}`} edl={edl} seek={seek} onTime={onTime} onError={setError} />
					) : loading ? (
						empty('Собираю превью…')
					) : !canLive ? (
						empty('Живое превью появится после этапа режиссуры (нужны base.mp4 и direction.json)')
					) : null
				) : video ? (
					<video ref={videoRef} key={video} src={mediaUrl(video)} controls playsInline preload="metadata" onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)} />
				) : (
					empty('Видео появится после черновика 720p')
				)}
				<div className="rf-safezone" title="Safe zone Reels" />
			</div>

			{error ? <InlineNotification kind="error" lowContrast title="Превью не собралось" subtitle={error} onClose={() => setError(null)} /> : null}
			<span className="rf-muted" style={{fontSize: '0.75rem'}}>
				{mode === 'live'
					? 'Живое превью рисует ту же композицию Remotion, что и рендер, прямо в браузере. Финальное качество проверяй в mp4.'
					: `${video ? video.split('/').pop() : ''}`}
				{' · пунктир — safe zone Reels'}
			</span>
		</section>
	);
}
