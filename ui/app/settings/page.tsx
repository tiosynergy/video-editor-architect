'use client';

import {Button, Form, InlineNotification, Layer, Select, SelectItem, Stack, TextInput} from '@carbon/react';
import {useEffect, useState} from 'react';
import {ClaudeConnectionPanel} from '@/components/ClaudeConnectionPanel';
import {SkillAdaptersPanel} from '@/components/SkillAdaptersPanel';
import {SkillsPanel} from '@/components/SkillsPanel';
import {SpeechPanel} from '@/components/SpeechPanel';
import {VocabularyPanel} from '@/components/VocabularyPanel';
import {api, useJobs} from '@/components/JobsProvider';
import type {CreatorProfile} from '@/lib/shared/types';

export default function SettingsPage() {
	const {run, setOpenLog} = useJobs();
	const [profile, setProfile] = useState<CreatorProfile | null>(null);
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		api<CreatorProfile>('/api/creator')
			.then(setProfile)
			.catch((e: Error) => setError(e.message));
	}, []);

	async function save() {
		if (!profile) return;
		try {
			// transcripcion belongs to the «Распознавание речи» panel: this form never sends it back stale.
			const {transcripcion: _speech, ...fields} = profile;
			setProfile(await api<CreatorProfile>('/api/creator', {method: 'PUT', body: JSON.stringify(fields)}));
			setSaved(true);
			setError(null);
		} catch (e) {
			setError((e as Error).message);
		}
	}

	async function launch(command: string) {
		try {
			const job = await run(command, []);
			setOpenLog(job.id);
		} catch (e) {
			setError((e as Error).message);
		}
	}

	const set = (patch: Partial<CreatorProfile>) => {
		setSaved(false);
		setProfile((p) => (p ? {...p, ...patch} : p));
	};

	return (
		<div className="rf-stack" style={{maxWidth: '40rem'}}>
			<h1 className="rf-page-title">Настройки</h1>
			{error ? <InlineNotification kind="error" title="Ошибка" subtitle={error} onClose={() => setError(null)} /> : null}

			<ClaudeConnectionPanel />

			<SpeechPanel />

			<VocabularyPanel />

			<SkillAdaptersPanel />

			<SkillsPanel />

			<section className="rf-panel">
				<h3>Профиль креатора (creator.json)</h3>
				{profile ? (
					<Layer>
					<Form
						onSubmit={(e) => {
							e.preventDefault();
							void save();
						}}
					>
						<Stack gap={6}>
							<TextInput id="nombre" labelText="Имя" value={profile.nombre} onChange={(e) => set({nombre: e.target.value})} />
							<TextInput id="handle" labelText="Ник в соцсети" value={profile.handle} onChange={(e) => set({handle: e.target.value})} />
							<Select id="plataforma" labelText="Платформа" value={profile.plataforma} onChange={(e) => set({plataforma: e.target.value})}>
								<SelectItem value="instagram" text="Instagram Reels" />
								<SelectItem value="tiktok" text="TikTok" />
								<SelectItem value="youtube" text="YouTube Shorts" />
							</Select>
							<Select id="idioma" labelText="Язык сообщений инструментов" helperText="Язык, на котором CLI и Claude пишут сообщения" value={profile.idioma} onChange={(e) => set({idioma: e.target.value})}>
								<SelectItem value="ru" text="Русский" />
								<SelectItem value="en" text="English" />
								<SelectItem value="es" text="Español" />
							</Select>
							<Select id="idioma_voz" labelText="Язык голоса в видео" helperText="Для whisper, субтитров и проверки кириллицы" value={profile.idioma_voz ?? ''} onChange={(e) => set({idioma_voz: e.target.value || null})}>
								<SelectItem value="" text="Как язык сообщений" />
								<SelectItem value="uk" text="Украинский" />
								<SelectItem value="ru" text="Русский" />
								<SelectItem value="en" text="Английский" />
								<SelectItem value="es" text="Испанский" />
								<SelectItem value="auto" text="Автоматически" />
							</Select>
							<div className="rf-row">
								<Button type="submit">Сохранить</Button>
								{saved ? <span className="rf-muted">Сохранено</span> : null}
							</div>
						</Stack>
					</Form>
					</Layer>
				) : null}
			</section>

			<section className="rf-panel">
				<h3>Проверка установки</h3>
				<p className="rf-muted" style={{marginBottom: '1rem'}}>
					«Диагностика» показывает ✔/✖ по каждой зависимости и есть ли ключи (только «есть / нет», без значений). «План установки» только печатает, что и сколько скачается: сама установка (<code>--yes</code>) запускается из терминала или Claude Code.
				</p>
				<div className="rf-row">
					<Button kind="tertiary" onClick={() => void launch('doctor')}>
						Диагностика
					</Button>
					<Button kind="ghost" onClick={() => void launch('setup')}>
						План установки
					</Button>
				</div>
			</section>
		</div>
	);
}
