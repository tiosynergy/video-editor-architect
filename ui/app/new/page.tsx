'use client';

import {Button, Dropdown, InlineNotification, ProgressIndicator, ProgressStep, RadioTile, Select, SelectItem, TextInput, TileGroup, Toggle} from '@carbon/react';
import {useRouter} from 'next/navigation';
import {useEffect, useMemo, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import {suggestSlug} from '@/lib/shared/slug';
import {stateText, styleName, styleSummary} from '@/lib/shared/style-labels';
import type {CreatorProfile, StyleEntry} from '@/lib/shared/types';

type Input = {name: string; path: string; bytes: number; mtime: string};

const VOICES = [
	{id: 'uk', text: 'Украинский'},
	{id: 'ru', text: 'Русский'},
	{id: 'en', text: 'Английский'},
	{id: 'es', text: 'Испанский'},
	{id: 'auto', text: 'Определить автоматически'},
];

const SLUG = /^[a-z0-9_][a-z0-9_-]{0,79}$/;

export default function NewReelPage() {
	const router = useRouter();
	const {run} = useJobs();
	const [step, setStep] = useState(0);
	const [inputs, setInputs] = useState<Input[]>([]);
	const [path, setPath] = useState('');
	const [slug, setSlug] = useState('');
	const [slugTouched, setSlugTouched] = useState(false);
	const [styles, setStyles] = useState<StyleEntry[]>([]);
	const [style, setStyle] = useState<string>('');
	const [voice, setVoice] = useState<string>('uk');
	const [all, setAll] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [sending, setSending] = useState(false);

	useEffect(() => {
		api<{files: Input[]}>('/api/inputs').then((d) => setInputs(d.files)).catch(() => setInputs([]));
		api<{styles: StyleEntry[]}>('/api/styles')
			.then((d) => {
				const usable = d.styles.filter((s) => s.estado !== 'descartado');
				setStyles(usable);
				setStyle((usable.find((s) => s.active) ?? usable[0])?.id ?? '');
			})
			.catch(() => setStyles([]));
		api<CreatorProfile>('/api/creator').then((c) => setVoice(c.idioma_voz ?? 'uk')).catch(() => undefined);
	}, []);

	useEffect(() => {
		if (!slugTouched && path) setSlug(suggestSlug(path));
	}, [path, slugTouched]);

	const slugOk = SLUG.test(slug);
	const fileOk = path.trim().length > 0;
	const canNext = step === 0 ? fileOk && slugOk : step === 1 ? style !== '' : true;
	const voiceItem = useMemo(() => VOICES.find((v) => v.id === voice) ?? VOICES[0], [voice]);

	async function start() {
		setSending(true);
		setError(null);
		try {
			// /edit takes the style and the voice language from creator.json (estilo_activo, idioma_voz).
			await api('/api/creator', {method: 'PUT', body: JSON.stringify({estilo_activo: style, idioma_voz: voice})});
			await run('edit', [path.trim(), '--slug', slug, ...(all ? ['--all'] : [])]);
			router.push(`/reel/${slug}`);
		} catch (e) {
			setError((e as Error).message);
			setSending(false);
		}
	}

	return (
		<div className="rf-stack" style={{maxWidth: '48rem'}}>
			<h1 className="rf-page-title">Новый рилс</h1>
			<ProgressIndicator currentIndex={step} spaceEqually onChange={(i: number) => (i < step ? setStep(i) : undefined)}>
				<ProgressStep label="Видео" description="Сырое видео с телефона или камеры" />
				<ProgressStep label="Стиль" description="Как монтировать" />
				<ProgressStep label="Язык и режим" description="Язык голоса, остановки" />
			</ProgressIndicator>

			{step === 0 ? (
				<div className="rf-stack">
					{inputs.length > 0 ? (
						<Select id="input" labelText="Видео из папки input/" value={inputs.some((i) => i.path === path) ? path : ''} onChange={(e) => setPath(e.target.value)}>
							<SelectItem value="" text="— выбрать —" />
							{inputs.map((i) => (
								<SelectItem key={i.path} value={i.path} text={`${i.name} · ${(i.bytes / 1e6).toFixed(0)} МБ`} />
							))}
						</Select>
					) : null}
					<TextInput id="path" labelText="Или путь к файлу на диске" helperText="Например D:\Videos\IMG_4874.MOV. Оригинал только читается, его не копируют и не меняют." value={path} onChange={(e) => setPath(e.target.value)} />
					<TextInput
						id="slug"
						labelText="Название проекта (папка в projects/)"
						helperText="Только строчные латинские буквы, цифры, «-» и «_»; лучше в формате ГГГГ-ММ-ДД-тема"
						value={slug}
						invalid={slug.length > 0 && !slugOk}
						invalidText="Только a–z, 0–9, «-» и «_», до 80 символов"
						onChange={(e) => {
							setSlugTouched(true);
							setSlug(e.target.value);
						}}
					/>
				</div>
			) : null}

			{step === 1 ? (
				styles.length === 0 ? (
					<InlineNotification kind="warning" title="Стилей нет" subtitle="Не нашёл style/styles/styles.json." hideCloseButton />
				) : (
					<TileGroup className="rf-tilegroup" legend="Стиль монтажа" name="style" valueSelected={style} onChange={(v) => setStyle(String(v))}>
						{styles.map((s) => (
							<RadioTile key={s.id} value={s.id} id={`style-${s.id}`}>
								<strong>{styleName(s)}</strong> <span className="rf-muted">· {stateText(s.estado)}</span>
								{styleSummary(s) ? <p className="rf-muted" style={{marginTop: '0.5rem', fontSize: '0.85rem'}}>{styleSummary(s)}</p> : null}
							</RadioTile>
						))}
					</TileGroup>
				)
			) : null}

			{step === 2 ? (
				<div className="rf-stack">
					<Dropdown id="voice" titleText="Язык голоса в видео" helperText="Отдельно от языка сообщений; сохраняется в creator.json → idioma_voz" label="Язык" items={VOICES} itemToString={(i) => i?.text ?? ''} selectedItem={voiceItem} onChange={({selectedItem}) => selectedItem && setVoice(selectedItem.id)} />
					<Toggle id="all" labelText="Режим" labelA="С остановками: текст → режиссура → ревью" labelB="Всё сразу, без остановок (--all)" toggled={all} onToggle={setAll} />
					<p className="rf-muted" style={{fontSize: '0.85rem'}}>
						Подготовка (транскрипция whisper, нарезка пауз) идёт на твоём ПК и может занять несколько минут. Прогресс виден в панели «Задачи» справа вверху.
					</p>
				</div>
			) : null}

			{error ? <InlineNotification kind="error" title="Не удалось запустить" subtitle={error} hideCloseButton /> : null}

			<div className="rf-row">
				{step > 0 ? (
					<Button kind="secondary" onClick={() => setStep(step - 1)}>
						Назад
					</Button>
				) : null}
				{step < 2 ? (
					<Button disabled={!canNext} onClick={() => setStep(step + 1)}>
						Далее
					</Button>
				) : (
					<Button disabled={sending || !fileOk || !slugOk || !style} onClick={() => void start()}>
						{sending ? 'Запускаю…' : 'Начать монтаж'}
					</Button>
				)}
			</div>
		</div>
	);
}
