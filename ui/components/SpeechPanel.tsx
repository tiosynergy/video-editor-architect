'use client';

import {Button, InlineNotification, Layer, NumberInput, PasswordInput, Select, SelectItem, Stack, Tag} from '@carbon/react';
import {useCallback, useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {DEFAULT_LIMIT_USD, withDefaultLimit} from '@/lib/shared/speech';
import type {CreatorProfile, SpeechEngine, SpeechSettings} from '@/lib/shared/types';

type KeyName = 'XAI_API_KEY' | 'GROQ_API_KEY';
type KeyStatus = Record<KeyName, boolean>;

const CLOUD: Record<Exclude<SpeechEngine, 'local'>, {key: KeyName; title: string; price: string; console: string}> = {
	grok: {key: 'XAI_API_KEY', title: 'Grok (xAI)', price: '$0.10 за час аудио', console: 'https://console.x.ai'},
	groq: {key: 'GROQ_API_KEY', title: 'Groq', price: '$0.11 за час аудио', console: 'https://console.groq.com/keys'},
};

/**
 * Settings → Распознавание речи: local whisper (large-v3 or small) or a paid cloud service, the standing spend
 * limit per video (the creator's own "yes", rule 2), and a field to paste the cloud key. The key is written to
 * ~/.config/claude-editor/.env by the server and never shown again: the panel only knows "есть / нет".
 */
export function SpeechPanel() {
	const [profile, setProfile] = useState<CreatorProfile | null>(null);
	const [speech, setSpeech] = useState<SpeechSettings | null>(null);
	const [keys, setKeys] = useState<KeyStatus | null>(null);
	const [keyValue, setKeyValue] = useState('');
	const [saved, setSaved] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		try {
			const p = await api<CreatorProfile>('/api/creator');
			setProfile(p);
			setSpeech(p.transcripcion);
			setKeys(await api<KeyStatus>('/api/keys'));
		} catch (e) {
			setError((e as Error).message);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	if (!profile || !speech) return null;
	const cloud = speech.motor === 'local' ? null : CLOUD[speech.motor];

	async function saveSettings() {
		if (!profile || !speech) return;
		try {
			// What is sent is what the panel shows: a cloud engine with no limit yet gets the displayed default.
			const transcripcion = withDefaultLimit(speech);
			const p = await api<CreatorProfile>('/api/creator', {method: 'PUT', body: JSON.stringify({transcripcion})});
			setProfile(p);
			setSpeech(p.transcripcion);
			setSaved('Настройки распознавания сохранены');
			setError(null);
		} catch (e) {
			setError((e as Error).message);
		}
	}

	async function saveKey() {
		if (!cloud) return;
		try {
			setKeys(await api<KeyStatus>('/api/keys', {method: 'PUT', body: JSON.stringify({name: cloud.key, value: keyValue})}));
			setKeyValue('');
			setSaved(`Ключ ${cloud.title} сохранён`);
			setError(null);
		} catch (e) {
			setError((e as Error).message);
		}
	}

	async function deleteKey() {
		if (!cloud) return;
		try {
			setKeys(await api<KeyStatus>(`/api/keys?name=${cloud.key}`, {method: 'DELETE'}));
			setSaved(`Ключ ${cloud.title} удалён`);
		} catch (e) {
			setError((e as Error).message);
		}
	}

	const set = (patch: Partial<SpeechSettings>) => {
		setSaved(null);
		setSpeech((s) => (s ? {...s, ...patch} : s));
	};

	return (
		<section className="rf-panel">
			<h3>Распознавание речи</h3>
			<p className="rf-muted" style={{marginBottom: '1rem'}}>
				Локально бесплатно: модель small ставится вместе с программой. В облаке — секунды и меньше цента за ролик.
			</p>
			{error ? <InlineNotification kind="error" title="Ошибка" subtitle={error} onClose={() => setError(null)} /> : null}
			<Layer>
				<Stack gap={6}>
					<Select id="motor" labelText="Где распознавать" value={speech.motor} onChange={(e) => set({motor: e.target.value as SpeechEngine})}>
						<SelectItem value="local" text="На этом компьютере (бесплатно)" />
						<SelectItem value="grok" text={`Grok, xAI (платно, ${CLOUD.grok.price})`} />
						<SelectItem value="groq" text={`Groq (платно, ${CLOUD.groq.price})`} />
					</Select>
					{speech.motor === 'local' ? (
						<Select
							id="modelo_local"
							labelText="Модель whisper"
							helperText="large-v3 точнее, но ставится отдельно (npx tsx tools/install.ts --solo modelo-whisper --si) и для комфортной работы нужен мощный ПК: на 4 ядрах 3 минуты видео распознаются ~20 минут"
							value={speech.modelo_local}
							onChange={(e) => set({modelo_local: e.target.value as SpeechSettings['modelo_local']})}
						>
							<SelectItem value="small" text="small (быстрее, 0,5 ГБ, по умолчанию)" />
							<SelectItem value="large-v3" text="large-v3 (точнее, 3 ГБ, ставится отдельно)" />
						</Select>
					) : (
						<NumberInput
							id="tope_usd"
							label="Лимит расходов на один ролик, $"
							helperText="Это ваше постоянное согласие на расход: дороже этой суммы распознавание не запустится"
							min={0.01}
							max={5}
							step={0.01}
							value={speech.tope_usd ?? DEFAULT_LIMIT_USD}
							onChange={(_e, {value}) => set({tope_usd: typeof value === 'number' ? value : Number(value) || null})}
						/>
					)}
					<div className="rf-row">
						<Button
							onClick={() => void saveSettings()}
						>
							Сохранить
						</Button>
					</div>
					{cloud ? (
						<Stack gap={4}>
							<div className="rf-row">
								<span>Ключ {cloud.title}:</span>
								{keys?.[cloud.key] ? <Tag type="green">есть</Tag> : <Tag type="gray">нет</Tag>}
							</div>
							<PasswordInput
								id="speech-key"
								labelText={keys?.[cloud.key] ? 'Заменить ключ' : 'Вставьте ключ'}
								helperText={`Ключ берётся в ${cloud.console}. Он сохраняется только на этом компьютере и больше нигде не показывается.`}
								value={keyValue}
								autoComplete="off"
								onChange={(e: React.ChangeEvent<HTMLInputElement>) => setKeyValue(e.target.value)}
							/>
							<div className="rf-row">
								<Button kind="secondary" disabled={!keyValue.trim()} onClick={() => void saveKey()}>
									Сохранить ключ
								</Button>
								{keys?.[cloud.key] ? (
									<Button kind="ghost" onClick={() => void deleteKey()}>
										Удалить ключ
									</Button>
								) : null}
							</div>
						</Stack>
					) : null}
					{saved ? <span className="rf-muted">{saved}</span> : null}
				</Stack>
			</Layer>
		</section>
	);
}
