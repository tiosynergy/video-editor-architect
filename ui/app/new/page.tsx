'use client';

import {
	Accordion,
	AccordionItem,
	Button,
	Dropdown,
	FileUploaderButton,
	FileUploaderDropContainer,
	FileUploaderItem,
	InlineNotification,
	ProgressBar,
	Select,
	SelectItem,
	TextInput,
	Toggle,
} from '@carbon/react';
import {useRouter} from 'next/navigation';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import {takePendingVideo} from '@/lib/client/pending-video';
import {uploadFile, UploadFailure, type UploadDone, type UploadHandle} from '@/lib/client/uploader';
import {localDate, topicFromFile} from '@/lib/shared/slug';
import {stateText, styleName} from '@/lib/shared/style-labels';
import type {CreatorProfile, ProjectSummary, StyleEntry} from '@/lib/shared/types';
import {fileKey, formatBytes, formatDuration, progressText, VIDEO_ACCEPT, VIDEO_EXT} from '@/lib/shared/upload';
import {slugDe, slugLibre} from '../../../tools/lib/slug.ts';

type Input = {name: string; path: string; bytes: number; mtime: string};

/** The video the reel starts from: a file being copied in, one already on this machine, or a path typed by hand. */
type Video =
	| {kind: 'upload'; file: File; state: 'uploading'; received: number; speed: number | null}
	| {kind: 'upload'; file: File; state: 'done'; done: UploadDone}
	| {kind: 'upload'; file: File; state: 'failed'; error: string; retryable: boolean}
	| {kind: 'rejected'; name: string; error: string}
	| {kind: 'existing'; path: string}
	| {kind: 'path'; path: string};

const VOICES = [
	{id: 'uk', text: 'Украинский'},
	{id: 'ru', text: 'Русский'},
	{id: 'en', text: 'Английский'},
	{id: 'es', text: 'Испанский'},
	{id: 'auto', text: 'Определить автоматически'},
];

const NOT_VIDEO = 'Это не видео. Выберите файл MP4, MOV, M4V, MKV или WEBM.';

export default function NewReelPage() {
	const router = useRouter();
	const {run} = useJobs();
	const [video, setVideo] = useState<Video | null>(null);
	// The upload of the file shown: kept after a failure that can be retried, so «убрать» can still delete what was sent.
	const upload = useRef<UploadHandle | null>(null);
	const uploadKey = useRef<string | null>(null);
	const [inputs, setInputs] = useState<Input[]>([]);
	const [taken, setTaken] = useState<Set<string>>(new Set());
	const [date, setDate] = useState(localDate());
	const [topic, setTopic] = useState('');
	const [topicTouched, setTopicTouched] = useState(false);
	const [styles, setStyles] = useState<StyleEntry[]>([]);
	const [style, setStyle] = useState('');
	const [voice, setVoice] = useState('uk');
	const [all, setAll] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [sending, setSending] = useState(false);

	useEffect(() => {
		api<{files: Input[]}>('/api/inputs').then((d) => setInputs(d.files)).catch(() => setInputs([]));
		api<{projects: ProjectSummary[]}>('/api/projects').then((d) => setTaken(new Set(d.projects.map((p) => p.slug)))).catch(() => undefined);
		api<{styles: StyleEntry[]}>('/api/styles')
			.then((d) => {
				const usable = d.styles.filter((s) => s.estado !== 'descartado');
				setStyles(usable);
				setStyle((usable.find((s) => s.active) ?? usable[0])?.id ?? '');
			})
			.catch(() => setStyles([]));
		api<CreatorProfile>('/api/creator').then((c) => setVoice(c.idioma_voz ?? 'uk')).catch(() => undefined);
	}, []);

	const suggestTopic = useCallback(
		(fileName: string) => {
			if (!topicTouched) setTopic(topicFromFile(fileName));
		},
		[topicTouched],
	);

	const startUpload = useCallback(
		(file: File) => {
			// The same file again (a retry): its sent part stays to resume; another file: the old upload goes.
			if (upload.current && uploadKey.current === fileKey(file)) upload.current.pause();
			else void upload.current?.cancel();
			uploadKey.current = null;
			setError(null);
			suggestTopic(file.name);
			if (!VIDEO_EXT.test(file.name)) {
				upload.current = null;
				setVideo({kind: 'rejected', name: file.name, error: NOT_VIDEO});
				return;
			}
			setVideo({kind: 'upload', file, state: 'uploading', received: 0, speed: null});
			const handle = uploadFile(file, (p) => setVideo((v) => (v?.kind === 'upload' && v.file === file && v.state === 'uploading' ? {...v, received: p.received, speed: p.speed} : v)));
			upload.current = handle;
			uploadKey.current = fileKey(file);
			handle.done.then(
				(done) => {
					if (upload.current !== handle) return;
					upload.current = null;
					setVideo({kind: 'upload', file, state: 'done', done});
				},
				(e: unknown) => {
					if (upload.current !== handle) return;
					const f = e instanceof UploadFailure ? e : new UploadFailure(String(e), true);
					if (!f.retryable) upload.current = null;
					setVideo({kind: 'upload', file, state: 'failed', error: f.message, retryable: f.retryable});
				},
			);
		},
		[suggestTopic],
	);

	// A video dropped on the home page arrives here already picked.
	const pendingTaken = useRef(false);
	useEffect(() => {
		if (pendingTaken.current) return;
		pendingTaken.current = true;
		const f = takePendingVideo();
		if (f) startUpload(f);
	}, [startUpload]);

	const uploading = video?.kind === 'upload' && video.state === 'uploading';
	useEffect(() => {
		if (!uploading) return;
		const warn = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = '';
		};
		window.addEventListener('beforeunload', warn);
		return () => window.removeEventListener('beforeunload', warn);
	}, [uploading]);
	// Leaving the page (in the app) stops the upload; the part already sent stays for a day, to resume. Checked a tick
	// later: React's development double mount unmounts and mounts again at once, and that must not stop it.
	const alive = useRef(false);
	useEffect(() => {
		alive.current = true;
		return () => {
			alive.current = false;
			setTimeout(() => {
				if (alive.current) return;
				upload.current?.pause();
				upload.current = null;
			}, 0);
		};
	}, []);

	const cancelUpload = async () => {
		const h = upload.current;
		upload.current = null;
		setVideo(null);
		await h?.cancel();
	};

	const sourcePath = video?.kind === 'upload' && video.state === 'done' ? video.done.path : video?.kind === 'existing' || video?.kind === 'path' ? video.path.trim() : '';
	const base = useMemo(() => slugDe(date, topic), [date, topic]);
	const slug = base ? slugLibre(base, (s) => taken.has(s)) : null;
	const canStart = !!sourcePath && !!slug && !!style && !sending;
	const voiceItem = VOICES.find((v) => v.id === voice) ?? VOICES[0];

	async function start() {
		if (!canStart || !slug) return;
		setSending(true);
		setError(null);
		try {
			// /edit takes the style and the voice language from creator.json (estilo_activo, idioma_voz).
			await api('/api/creator', {method: 'PUT', body: JSON.stringify({estilo_activo: style, idioma_voz: voice})});
			await run('edit', [sourcePath, '--slug', slug, ...(all ? ['--all'] : [])]);
			router.push(`/reel/${encodeURIComponent(slug)}`);
		} catch (e) {
			setError((e as Error).message);
			setSending(false);
		}
	}

	const pick = (files: readonly File[]) => {
		if (files.length > 0) startUpload(files[0]);
	};

	return (
		<div className="rf-newreel">
			<div className="rf-stack rf-newreel-main">
				<div>
					<h1 className="rf-page-title">Новый рилс</h1>
					<p className="rf-muted">Добавьте видео с телефона или камеры. Оно скопируется в MG-Studio (папка media/), а оригинал останется на месте.</p>
				</div>

				<section className="rf-stack" aria-labelledby="video-title" style={{gap: '0.75rem'}}>
					<h2 id="video-title" className="rf-section-label">
						Видео
					</h2>
					<FileUploaderDropContainer accept={VIDEO_ACCEPT} multiple={false} disabled={uploading} labelText="Перетащите видео сюда или нажмите, чтобы выбрать файл" onAddFiles={(_e, {addedFiles}) => pick(addedFiles)} />
					<div className="rf-row" style={{alignItems: 'center'}}>
						<FileUploaderButton
							buttonKind="tertiary"
							size="md"
							labelText="Выбрать файл…"
							accept={VIDEO_ACCEPT}
							multiple={false}
							disabled={uploading}
							disableLabelChanges
							onChange={(e: React.ChangeEvent<HTMLInputElement>) => pick(Array.from(e.target.files ?? []))}
						/>
						<span className="rf-muted" style={{fontSize: '0.8rem'}}>
							MP4, MOV, M4V, MKV, WEBM · один файл · до 20 ГБ
						</span>
					</div>

					{video?.kind === 'upload' || video?.kind === 'rejected' ? (
						<div className="rf-stack" style={{gap: '0.5rem'}}>
							<FileUploaderItem
								name={video.kind === 'upload' ? video.file.name : video.name}
								size="md"
								status={video.kind === 'upload' && video.state === 'uploading' ? 'uploading' : video.kind === 'upload' && video.state === 'done' ? 'complete' : 'edit'}
								iconDescription={uploading ? 'Отменить загрузку' : 'Убрать файл'}
								invalid={video.kind === 'rejected' || (video.kind === 'upload' && video.state === 'failed')}
								errorSubject={video.kind === 'rejected' ? video.error : video.kind === 'upload' && video.state === 'failed' ? video.error : undefined}
								errorBody={video.kind === 'upload' && video.state === 'failed' && video.retryable ? 'Уже загруженная часть сохранена: продолжим с того же места.' : undefined}
								onDelete={() => void cancelUpload()}
							/>
							{video.kind === 'upload' && video.state === 'uploading' ? (
								<div className="rf-row" style={{alignItems: 'flex-end'}}>
									<div style={{flex: 1, minWidth: 0}}>
										<ProgressBar label="Загрузка видео" hideLabel value={video.received} max={video.file.size} helperText={progressText(video.received, video.file.size, video.speed)} />
									</div>
									<Button kind="ghost" size="sm" onClick={() => void cancelUpload()}>
										Отменить
									</Button>
								</div>
							) : null}
							{video.kind === 'upload' && video.state === 'done' ? (
								<p className="rf-muted" style={{fontSize: '0.8rem'}}>
									Загружено · {formatDuration(video.done.duration)} · {video.done.width}×{video.done.height} · {formatBytes(video.done.bytes)} · {video.done.path}
								</p>
							) : null}
							{video.kind === 'upload' && video.state === 'failed' && video.retryable ? (
								<Button kind="secondary" size="sm" style={{alignSelf: 'flex-start'}} onClick={() => startUpload(video.file)}>
									Повторить загрузку
								</Button>
							) : null}
						</div>
					) : null}

					{inputs.length > 0 ? (
						<Select
							id="input"
							labelText="Или видео, которое уже есть в MG-Studio (input/, media/)"
							value={video?.kind === 'existing' ? video.path : ''}
							disabled={uploading}
							onChange={(e) => {
								const p = e.target.value;
								setVideo(p ? {kind: 'existing', path: p} : null);
								if (p) suggestTopic(p);
							}}
						>
							<SelectItem value="" text="— не выбрано —" />
							{inputs.map((i) => (
								<SelectItem key={i.path} value={i.path} text={`${i.path} · ${formatBytes(i.bytes)}`} />
							))}
						</Select>
					) : null}

					<Accordion size="sm">
						<AccordionItem title="Указать путь к файлу на диске (без копирования)">
							<TextInput
								id="path"
								labelText="Путь к видео"
								helperText="Для очень больших файлов, которые не стоит копировать. Например D:\Videos\IMG_4874.MOV: оригинал только читается."
								value={video?.kind === 'path' ? video.path : ''}
								disabled={uploading}
								onChange={(e) => {
									const p = e.target.value;
									setVideo(p.trim() ? {kind: 'path', path: p} : null);
									if (p.trim()) suggestTopic(p);
								}}
							/>
						</AccordionItem>
					</Accordion>
				</section>

				<section className="rf-stack" aria-labelledby="name-title" style={{gap: '0.75rem'}}>
					<h2 id="name-title" className="rf-section-label">
						Название
					</h2>
					<div className="rf-newreel-name">
						<TextInput id="date" type="date" labelText="Дата" value={date} invalid={!/^\d{4}-\d{2}-\d{2}$/.test(date)} invalidText="Укажите дату" onChange={(e) => setDate(e.target.value)} />
						<span className="rf-newreel-dash" aria-hidden="true">
							–
						</span>
						<TextInput
							id="topic"
							labelText="Тема (на любом языке)"
							placeholder="например, цілі без бажання"
							value={topic}
							maxLength={120}
							invalid={topic.trim().length > 0 && !base}
							invalidText="Нужна хотя бы одна буква или цифра"
							onChange={(e) => {
								setTopicTouched(true);
								setTopic(e.target.value);
							}}
						/>
					</div>
					<p className="rf-muted" style={{fontSize: '0.8rem'}} aria-live="polite">
						{slug ? (
							<>
								Папка: <code>projects/{slug}</code>
								{base && slug !== base ? ` · папка «${base}» уже есть, ничего не перезапишем` : ''}
							</>
						) : (
							'Папка появится, когда будут дата и тема. Пробелы и знаки станут «-», эмодзи уберутся.'
						)}
					</p>
				</section>

				<section className="rf-stack" style={{gap: '1rem'}}>
					{styles.length === 0 ? (
						<InlineNotification kind="warning" title="Стилей нет" subtitle="Не нашёл style/styles/styles.json." hideCloseButton lowContrast />
					) : (
						<Select id="style" labelText="Стиль" value={style} onChange={(e) => setStyle(e.target.value)}>
							{styles.map((s) => (
								<SelectItem key={s.id} value={s.id} text={`${styleName(s)} · ${stateText(s.estado)}${s.active ? ' (по умолчанию)' : ''}`} />
							))}
						</Select>
					)}
					<Dropdown id="voice" titleText="Язык голоса в видео" label="Язык" items={VOICES} itemToString={(i) => i?.text ?? ''} selectedItem={voiceItem} onChange={({selectedItem}) => selectedItem && setVoice(selectedItem.id)} />
					<Toggle id="all" labelText="Режим" labelA="С остановками: текст → режиссура → ревью" labelB="Всё сразу, без остановок" toggled={all} onToggle={setAll} />
				</section>

				{error ? <InlineNotification kind="error" title="Не удалось запустить" subtitle={error} hideCloseButton /> : null}

				<div className="rf-stack" style={{gap: '0.5rem'}}>
					<div className="rf-row">
						<Button kind="secondary" onClick={() => router.push('/')}>
							Отмена
						</Button>
						<Button disabled={!canStart} onClick={() => void start()}>
							{sending ? 'Запускаю…' : 'Создать и начать подготовку'}
						</Button>
					</div>
					{!sourcePath ? (
						<span className="rf-muted" style={{fontSize: '0.8rem'}}>
							{uploading ? 'Кнопка станет активной, когда видео загрузится.' : 'Сначала добавьте видео.'}
						</span>
					) : null}
				</div>
			</div>

			<aside className="rf-stack rf-newreel-aside">
				<div className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
					<strong>Что будет дальше</strong>
					<ol className="rf-steps">
						<li>Видео копируется в media/ рядом с проектами</li>
						<li>Транскрипция и черновой текст (несколько минут на минуту видео)</li>
						<li>Вы утверждаете текст: убрать или вернуть фразы</li>
						<li>Режиссура, черновик, ревью</li>
					</ol>
				</div>
				<div className="rf-panel rf-stack" style={{gap: '0.5rem'}}>
					<strong>Если такая папка уже есть</strong>
					<span className="rf-muted">Добавим «-2», «-3» к имени и покажем его выше. Ничего не перезапишем.</span>
				</div>
				<div className="rf-panel rf-stack" style={{gap: '0.5rem'}}>
					<strong>Если связь прервётся</strong>
					<span className="rf-muted">Загрузка продолжится сама. После перезагрузки страницы выберите тот же файл: продолжим с того же места.</span>
				</div>
			</aside>
		</div>
	);
}
