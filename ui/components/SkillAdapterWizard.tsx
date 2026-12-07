'use client';

import {Button, Checkbox, ComposedModal, InlineLoading, InlineNotification, ModalBody, ModalFooter, ModalHeader, ProgressIndicator, ProgressStep, RadioTile, TextArea, TextInput, TileGroup} from '@carbon/react';
import {useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {BASE_INPUTS, inputLabel, lowerFirst, stageLabel, STAGES, type AdapterInput, type AdapterListing, type AdapterStage, type SkillAdapter} from '@/lib/shared/skill-adapter';

export type WizardDraft = Pick<SkillAdapter, 'skill' | 'title' | 'summary' | 'stage' | 'inputs' | 'output' | 'scripts' | 'command'>;

/** A blank draft for a skill without a preset: the creator fills in the rest. */
export const blankDraft = (skill: string, description: string): WizardDraft => ({
	skill,
	title: '',
	summary: description.slice(0, 240),
	stage: 'listo',
	inputs: ['texto', 'creador'],
	output: '',
	scripts: [],
	command: `/${skill}`,
});

const STEPS = ['Что делает', 'Где работает', 'Права и проверка'];

/**
 * «Подключить к MG-Studio»: three steps, one decision each. 1) what the skill does, in the creator's words;
 * 2) where it works (a reel stage, or Claude Code only) and what it reads and makes; 3) what it may run, then «Подключить».
 */
export function SkillAdapterWizard({draft, connected, python, onClose, onSaved}: {draft: WizardDraft | null; connected: {skill: string; title: string}[]; python: string; onClose: () => void; onSaved: (l: AdapterListing) => void}) {
	const [step, setStep] = useState(0);
	const [d, setD] = useState<WizardDraft | null>(draft);
	const [scripts, setScripts] = useState<string[] | null>(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		setD(draft);
		setStep(0);
		setError(null);
		setScripts(null);
		if (!draft) return;
		api<{scripts: string[]}>(`/api/skills/adapters?scripts=${encodeURIComponent(draft.skill)}`)
			.then((r) => {
				setScripts(r.scripts);
				// A script the skill no longer has cannot stay allowed: drop it, so the check can be saved again.
				setD((cur) => (cur && cur.skill === draft.skill ? {...cur, scripts: cur.scripts.filter((s) => r.scripts.includes(s))} : cur));
			})
			.catch(() => setScripts([]));
	}, [draft]);

	if (!d) return null;
	const set = <K extends keyof WizardDraft>(k: K, v: WizardDraft[K]) => setD({...d, [k]: v});
	const inReel = d.stage !== 'claude-code';
	const others = connected.filter((c) => c.skill !== d.skill);
	const inputs: {id: AdapterInput; label: string; hint: string}[] = [...BASE_INPUTS, ...others.map((c) => ({id: `resultado:${c.skill}` as AdapterInput, label: `Результат «${c.title}»`, hint: 'то, что вы применили из этого скилла в рилсе'}))];
	const toggleInput = (i: AdapterInput, on: boolean) => set('inputs', on ? [...d.inputs, i] : d.inputs.filter((x) => x !== i));

	const stepOk = [d.title.trim().length >= 2 && d.summary.trim().length >= 5, inReel ? d.inputs.length > 0 && d.output.trim().length >= 3 : d.command.trim().startsWith(`/${d.skill}`), true];
	const titleOf = (s: string) => connected.find((c) => c.skill === s)?.title ?? `/${s}`;

	async function save() {
		if (!d) return;
		setSaving(true);
		setError(null);
		try {
			const l = await api<AdapterListing>('/api/skills/adapters', {method: 'POST', body: JSON.stringify({action: 'save', adapter: d})});
			onSaved(l);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setSaving(false);
		}
	}

	return (
		<ComposedModal open size="md" onClose={onClose} preventCloseOnClickOutside>
			<ModalHeader label={`Подключить к MG-Studio · /${d.skill}`} title={STEPS[step]} />
			<ModalBody hasForm>
				<ProgressIndicator currentIndex={step} spaceEqually className="rf-wizard-steps" onChange={(i: number) => (i < step ? setStep(i) : undefined)}>
					{STEPS.map((s, i) => (
						<ProgressStep key={s} label={s} complete={i < step} />
					))}
				</ProgressIndicator>

				{step === 0 ? (
					<div className="rf-stack">
						<p className="rf-muted">Назовите скилл так, как вам будет понятно на странице рилса. Это название и описание увидите только вы.</p>
						<TextInput id="ad-title" labelText="Название" placeholder="Например: Подпись для Instagram" maxLength={60} value={d.title} onChange={(e) => set('title', e.target.value)} />
						<TextArea id="ad-summary" labelText="Что делает, одной фразой" rows={3} maxCount={240} enableCounter value={d.summary} onChange={(e) => set('summary', e.target.value)} />
					</div>
				) : null}

				{step === 1 ? (
					<div className="rf-stack">
						<TileGroup legend="Где работает скилл" name="ad-stage" valueSelected={d.stage} onChange={(v) => set('stage', String(v) as AdapterStage)} className="rf-tilegroup">
							{STAGES.map((s) => (
								<RadioTile key={s.id} id={`ad-stage-${s.id}`} value={s.id}>
									<strong>{s.label}</strong>
									<p className="rf-muted" style={{fontSize: '0.8rem', marginTop: '0.25rem'}}>{s.hint}</p>
								</RadioTile>
							))}
						</TileGroup>
						{inReel ? (
							<>
								<fieldset className="rf-stack" style={{gap: '0.25rem'}}>
									<legend className="cds--label">Что скилл прочитает (больше ничего из рилса он не увидит)</legend>
									{inputs.map((i) => (
										<Checkbox key={i.id} id={`ad-in-${i.id}`} labelText={`${i.label} — ${i.hint}`} checked={d.inputs.includes(i.id)} onChange={(_, {checked}) => toggleInput(i.id, checked)} />
									))}
								</fieldset>
								<TextInput id="ad-output" labelText="Что получится" helperText="Результат всегда текст: вы увидите его и решите, применять ли" placeholder="Например: подпись к рилсу" maxLength={80} value={d.output} onChange={(e) => set('output', e.target.value)} />
							</>
						) : (
							<TextInput id="ad-command" labelText="Команда для Claude Code" helperText={`Начинается с /${d.skill}. В угловых скобках то, что автор допишет сам.`} value={d.command} onChange={(e) => set('command', e.target.value)} />
						)}
					</div>
				) : null}

				{step === 2 ? (
					<div className="rf-stack">
						{inReel ? (
							<>
								<fieldset className="rf-stack" style={{gap: '0.25rem'}}>
									<legend className="cds--label">Какие программы скилла можно запускать</legend>
									{scripts === null ? <InlineLoading description="Смотрю папку скилла…" /> : null}
									{scripts?.length === 0 ? <p className="rf-muted">В папке скилла нет программ на Python: он будет только читать и писать текст.</p> : null}
									{scripts?.map((s) => (
										<Checkbox key={s} id={`ad-sc-${s}`} labelText={`${python} ${s}`} checked={d.scripts.includes(s)} onChange={(_, {checked}) => set('scripts', checked ? [...d.scripts, s] : d.scripts.filter((x) => x !== s))} />
									))}
								</fieldset>
								<div className="rf-panel rf-stack rf-adapter-summary" style={{gap: '0.4rem'}}>
									<strong>Что будет, когда вы нажмёте «Запустить» на этапе «{stageLabel(d.stage)}»</strong>
									<span>Claude Code получит отдельную папку только с этим: {d.inputs.map((i) => lowerFirst(inputLabel(i, titleOf))).join(', ')}.</span>
									<span>{d.scripts.length ? `Сможет запускать: ${d.scripts.map((s) => `${python} ${s}`).join(', ')}.` : 'Запускать программы не сможет.'}</span>
									<span>Не сможет: ходить в интернет, менять монтаж, файлы вне своей папки, делать коммиты.</span>
									<span>Результат («{d.output}») появится во вкладке «Скиллы» рилса. В рилс он попадёт только после вашего «Применить».</span>
									<span className="rf-muted">Каждый запуск расходует лимиты вашей подписки Claude, как «Правка словами».</span>
								</div>
							</>
						) : (
							<div className="rf-panel rf-stack rf-adapter-summary" style={{gap: '0.4rem'}}>
								<strong>Этот скилл MG-Studio не запускает</strong>
								<span>На странице рилса и здесь будет готовая команда «{d.command}». Её нужно вставить в Claude Code (терминал или приложение), открытый в папке проекта: там у скилла есть браузер и диалог с вами.</span>
							</div>
						)}
					</div>
				) : null}

				{error ? <InlineNotification kind="error" lowContrast title="Не подключилось" subtitle={error} onClose={() => setError(null)} /> : null}
			</ModalBody>
			<ModalFooter>
				<Button kind="secondary" onClick={step === 0 ? onClose : () => setStep(step - 1)}>
					{step === 0 ? 'Отмена' : 'Назад'}
				</Button>
				{step < 2 ? (
					<Button disabled={!stepOk[step]} onClick={() => setStep(step + 1)}>
						Далее
					</Button>
				) : (
					<Button disabled={saving || !stepOk[0] || !stepOk[1]} onClick={() => void save()}>
						{saving ? 'Подключаю…' : 'Подключить'}
					</Button>
				)}
			</ModalFooter>
		</ComposedModal>
	);
}
