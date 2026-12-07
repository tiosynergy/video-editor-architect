'use client';

import {Button, CodeSnippet, CopyButton, InlineLoading, InlineNotification, Link, Tag, TextInput} from '@carbon/react';
import {Checkmark, Close, Play} from '@carbon/icons-react';
import NextLink from 'next/link';
import {useCallback, useEffect, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import {inputLabel, lowerFirst, stageLabel, type ReelSkills, type SkillRun} from '@/lib/shared/skill-adapter';

const time = (iso: string) => new Date(iso).toLocaleString('ru-RU', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});

const RUN_TAG: Record<SkillRun['status'], {text: string; type: 'blue' | 'green' | 'red' | 'gray' | 'purple' | 'warm-gray'}> = {
	running: {text: 'работает', type: 'blue'},
	ready: {text: 'ждёт решения', type: 'purple'},
	failed: {text: 'не получилось', type: 'red'},
	applied: {text: 'применён', type: 'green'},
	replaced: {text: 'заменён новым', type: 'warm-gray'},
	rejected: {text: 'отклонён', type: 'gray'},
};

/**
 * The reel's «Скиллы» tab. Top: what was applied to this reel (its caption…). Then the connected skills: those of
 * this stage run with «Запустить», later ones say from which stage. A result waits for «Применить» or «Отклонить».
 */
export function SkillsTab({slug, onCount}: {slug: string; onCount?: (n: {applied: number; waiting: number}) => void}) {
	const {finishedTick, setOpenLog} = useJobs();
	const [data, setData] = useState<ReelSkills | null>(null);
	const [requests, setRequests] = useState<Record<string, string>>({});
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const refresh = useCallback(async () => {
		try {
			setData(await api<ReelSkills>(`/api/projects/${slug}/skills`));
		} catch (e) {
			setError((e as Error).message);
		}
	}, [slug]);

	useEffect(() => {
		void refresh();
	}, [refresh, finishedTick]);

	// While a skill works, look again every few seconds (its job also refreshes us when it ends).
	const running = data?.runs.some((r) => r.status === 'running') ?? false;
	useEffect(() => {
		if (!running) return;
		const t = setInterval(() => void refresh(), 4000);
		return () => clearInterval(t);
	}, [running, refresh]);

	useEffect(() => {
		if (data) onCount?.({applied: data.applied.length, waiting: data.runs.filter((r) => r.status === 'ready').length});
	}, [data, onCount]);

	async function post(body: unknown) {
		setBusy(true);
		setError(null);
		try {
			setData(await api<ReelSkills>(`/api/projects/${slug}/skills`, {method: 'POST', body: JSON.stringify(body)}));
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	}

	if (!data) return error ? <InlineNotification kind="error" lowContrast title="Скиллы не загрузились" subtitle={error} hideCloseButton /> : <InlineLoading description="Читаю скиллы…" />;

	const titleOf = (s: string) => data.available.find((a) => a.skill === s)?.title ?? `/${s}`;
	const inReel = data.available.filter((a) => a.stage !== 'claude-code');
	const outside = data.available.filter((a) => a.stage === 'claude-code');
	const lastRun = (skill: string) => data.runs.find((r) => r.skill === skill) ?? null;
	// Results still waiting for a decision stay on screen even after a newer run, so none gets lost.
	const shownRuns = (skill: string) => data.runs.filter((r, i, all) => r.skill === skill && (r.status === 'ready' || all.findIndex((x) => x.skill === skill) === i));

	return (
		<div className="rf-stack rf-reel-skills" style={{gap: '1rem'}}>
			{error ? <InlineNotification kind="error" lowContrast title="Не получилось" subtitle={error} onClose={() => setError(null)} /> : null}

			{data.applied.length ? (
				<section className="rf-stack" style={{gap: '0.5rem'}}>
					<h4 className="rf-reel-skills-h">Применено в этом рилсе</h4>
					{data.applied.map((a) => (
						<div key={a.skill} className="rf-skill-result rf-skill-result--applied">
							<div className="rf-row" style={{justifyContent: 'space-between'}}>
								<span>
									<strong>{a.title}</strong> <Tag size="sm" type="green">применён {time(a.at)}</Tag>
								</span>
								<CopyButton iconDescription="Скопировать текст" feedback="Скопировано" onClick={() => void navigator.clipboard.writeText(a.text)} />
							</div>
							<pre className="rf-skill-text">{a.text}</pre>
							<span className="rf-muted" style={{fontSize: '0.75rem'}}>Лежит в {a.file}. На видео не влияет: это текст для публикации.</span>
						</div>
					))}
				</section>
			) : null}

			<section className="rf-stack" style={{gap: '0.75rem'}}>
				<h4 className="rf-reel-skills-h">Скиллы для монтажа</h4>
				{inReel.length === 0 ? (
					<p className="rf-muted">
						Ни один скилл не подключён к рилсам. Подключите их в <Link as={NextLink} href="/settings">Настройки → Скиллы в MG-Studio</Link>.
					</p>
				) : null}
				{inReel.map((a) => {
					const run = lastRun(a.skill);
					const blocked = a.status !== 'connected';
					// A skill that reads another one's result waits until that result is applied here.
					const waitsFor = a.inputs.filter((i) => i.startsWith('resultado:')).map((i) => i.slice('resultado:'.length)).filter((s) => !data.applied.some((x) => x.skill === s));
					return (
						<article key={a.skill} className={`rf-skill-card${a.open ? '' : ' rf-skill-card--later'}`}>
							<div className="rf-row" style={{justifyContent: 'space-between', alignItems: 'baseline'}}>
								<strong>{a.title}</strong>
								<Tag size="sm" type={a.open ? 'blue' : 'gray'}>{a.open ? `этап «${stageLabel(a.stage)}»` : `с этапа «${stageLabel(a.stage)}»`}</Tag>
							</div>
							<p className="rf-skill-desc">{a.summary}</p>
							<p className="rf-skill-meta">
								Прочитает: {a.inputs.map((i) => lowerFirst(inputLabel(i, titleOf))).join(', ')} · Даст: {a.output}
							</p>
							{blocked ? (
								<InlineNotification kind="warning" lowContrast hideCloseButton title={a.status === 'changed' ? 'Скилл изменился' : 'Скилл удалён'} subtitle={a.status === 'changed' ? 'Проверьте его в Настройках, потом запускайте.' : 'Поставьте его снова или отключите.'} />
							) : a.open ? (
								<div className="rf-row rf-skill-run">
									{a.inputs.includes('peticion') ? (
										<TextInput
											id={`req-${a.skill}`}
											size="sm"
											labelText="Пожелание (необязательно)"
											hideLabel
											placeholder="Пожелание: короче, с вопросом в конце…"
											maxLength={500}
											value={requests[a.skill] ?? ''}
											onChange={(e) => setRequests({...requests, [a.skill]: e.target.value})}
										/>
									) : null}
									<Button size="sm" renderIcon={Play} disabled={busy || run?.status === 'running' || waitsFor.length > 0} onClick={() => void post({action: 'run', skill: a.skill, request: requests[a.skill] ?? ''})}>
										{run && run.status !== 'failed' && run.status !== 'running' ? 'Запустить ещё раз' : 'Запустить'}
									</Button>
									{waitsFor.length ? <span className="rf-muted" style={{fontSize: '0.8rem'}}>Сначала примените «{waitsFor.map(titleOf).join('», «')}»: этот скилл работает с ним.</span> : null}
								</div>
							) : (
								<p className="rf-muted" style={{fontSize: '0.8rem'}}>Станет доступен, когда рилс дойдёт до этапа «{stageLabel(a.stage)}».</p>
							)}
							{shownRuns(a.skill).map((r) => (
								<RunView key={r.id} run={r} busy={busy} onApply={() => void post({action: 'apply', run: r.id})} onReject={() => void post({action: 'reject', run: r.id})} onLog={() => r.jobId && setOpenLog(r.jobId)} />
							))}
						</article>
					);
				})}
				<p className="rf-muted" style={{fontSize: '0.75rem'}}>Скилл работает через Claude Code на этом компьютере и расходует лимиты вашей подписки Claude. Монтаж он не меняет: результат попадает в рилс только после «Применить».</p>
			</section>

			{outside.length ? (
				<section className="rf-stack" style={{gap: '0.5rem'}}>
					<h4 className="rf-reel-skills-h">В Claude Code</h4>
					<p className="rf-muted" style={{fontSize: '0.8rem'}}>Этим скиллам нужен браузер или разговор с вами. Скопируйте команду и вставьте в Claude Code, открытый в папке проекта.</p>
					{outside.map((a) => (
						<div key={a.skill} className="rf-skill-outside">
							<span>
								<strong>{a.title}</strong> <span className="rf-muted">· {a.summary}</span>
							</span>
							<CodeSnippet type="single" feedback="Скопировано">
								{a.command}
							</CodeSnippet>
						</div>
					))}
				</section>
			) : null}
		</div>
	);
}

function RunView({run, busy, onApply, onReject, onLog}: {run: SkillRun; busy: boolean; onApply: () => void; onReject: () => void; onLog: () => void}) {
	const tag = RUN_TAG[run.status];
	return (
		<div className={`rf-skill-result rf-skill-result--${run.status}`}>
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<span className="rf-muted" style={{fontSize: '0.75rem'}}>
					Запуск {time(run.at)}
					{run.request ? ` · «${run.request}»` : ''}
				</span>
				<span className="rf-row" style={{gap: '0.25rem'}}>
					<Tag size="sm" type={tag.type}>
						{tag.text}
					</Tag>
					{run.jobId ? (
						<Button kind="ghost" size="sm" onClick={onLog}>
							Лог
						</Button>
					) : null}
				</span>
			</div>
			{run.status === 'running' ? <InlineLoading description="Claude Code работает со скиллом…" /> : null}
			{run.status === 'failed' ? <p className="rf-muted">Результата нет. Откройте лог: там видно, на чём остановился Claude Code.</p> : null}
			{run.result && run.status !== 'running' ? <pre className="rf-skill-text">{run.result}</pre> : null}
			{run.status === 'ready' ? (
				<div className="rf-row">
					<Button size="sm" renderIcon={Checkmark} disabled={busy} onClick={onApply}>
						Применить
					</Button>
					<Button size="sm" kind="ghost" renderIcon={Close} disabled={busy} onClick={onReject}>
						Отклонить
					</Button>
				</div>
			) : null}
		</div>
	);
}
