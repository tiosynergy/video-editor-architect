'use client';

import {Button, CodeSnippet, InlineLoading, InlineNotification, Link, Modal, Tag} from '@carbon/react';
import {Add, Edit, Renew} from '@carbon/icons-react';
import NextLink from 'next/link';
import {useCallback, useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {blankDraft, SkillAdapterWizard, type WizardDraft} from '@/components/SkillAdapterWizard';
import {inputLabel, lowerFirst, stageLabel, type AdapterListing} from '@/lib/shared/skill-adapter';
import type {SkillsListing} from '@/lib/shared/skills';

const STATUS: Record<string, {text: string; type: 'green' | 'red' | 'warm-gray'}> = {
	connected: {text: 'подключён', type: 'green'},
	changed: {text: 'скилл изменился: проверьте', type: 'red'},
	missing: {text: 'скилл удалён с компьютера', type: 'warm-gray'},
};

const when = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', {day: '2-digit', month: '2-digit'});

/**
 * Settings → «Скиллы в MG-Studio»: which skills are part of the studio (adapters), where each one works, what it reads
 * and makes, and in which reels its result was applied. Installed skills without an adapter can be connected here.
 */
export function SkillAdaptersPanel() {
	const [list, setList] = useState<AdapterListing | null>(null);
	const [skills, setSkills] = useState<SkillsListing | null>(null);
	const [draft, setDraft] = useState<WizardDraft | null>(null);
	const [removing, setRemoving] = useState<{skill: string; title: string} | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const refresh = useCallback(async () => {
		try {
			const [a, s] = await Promise.all([api<AdapterListing>('/api/skills/adapters'), api<SkillsListing>('/api/skills')]);
			setList(a);
			setSkills(s);
		} catch (e) {
			setError((e as Error).message);
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	async function act(body: unknown, done: string) {
		setBusy(true);
		setError(null);
		try {
			setList(await api<AdapterListing>('/api/skills/adapters', {method: 'POST', body: JSON.stringify(body)}));
			setNotice(done);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	}

	async function connectAllPresets() {
		if (!list) return;
		setBusy(true);
		setError(null);
		let last: AdapterListing | null = null;
		const failed: string[] = [];
		// Results first (ig-caption) then what reads them (ig-human): a preset may read another one's result.
		const ordered = [...list.presets].sort((a, b) => Number(a.inputs.some((i) => i.startsWith('resultado:'))) - Number(b.inputs.some((i) => i.startsWith('resultado:'))));
		for (const p of ordered) {
			try {
				last = await api<AdapterListing>('/api/skills/adapters', {method: 'POST', body: JSON.stringify({action: 'save', adapter: p})});
			} catch (e) {
				failed.push(`/${p.skill}: ${(e as Error).message}`);
			}
		}
		if (last) setList(last);
		if (failed.length) setError(failed.join('; '));
		else setNotice(`Подключено готовых настроек: ${ordered.length}.`);
		setBusy(false);
	}

	const connected = list?.adapters ?? [];
	const connectedNames = new Set(connected.map((a) => a.skill));
	const presetNames = new Set(list?.presets.map((p) => p.skill) ?? []);
	const loose = (skills?.skills ?? []).filter((s) => s.scope === 'personal' && !connectedNames.has(s.name) && !presetNames.has(s.name));
	const titles = connected.map((a) => ({skill: a.skill, title: a.title}));
	const titleOf = (s: string) => titles.find((t) => t.skill === s)?.title ?? `/${s}`;
	const inReel = connected.filter((a) => a.stage !== 'claude-code');
	const outside = connected.filter((a) => a.stage === 'claude-code');

	return (
		<section className="rf-panel rf-skills">
			<div className="rf-claude-head">
				<h3>Скиллы в MG-Studio</h3>
				{list ? <Tag type="gray">{connected.length} подключено</Tag> : <Tag type="gray">Читаю…</Tag>}
				<Button kind="ghost" size="sm" hasIconOnly iconDescription="Обновить" tooltipPosition="left" renderIcon={Renew} onClick={() => void refresh()} disabled={busy} className="rf-skills-refresh" />
			</div>
			<div className="rf-skill-where">
				<div>
					<strong>В монтаже рилса</strong>
					<span className="rf-muted">Кнопка «Запустить» во вкладке «Скиллы» на странице рилса, на нужном этапе. Результат вы смотрите и применяете сами.</span>
				</div>
				<div>
					<strong>Только в Claude Code</strong>
					<span className="rf-muted">Скиллам с браузером или диалогом MG-Studio даёт готовую команду для Claude Code.</span>
				</div>
				<div>
					<strong>«Правка словами»</strong>
					<span className="rf-muted">Всегда работает через встроенный /adjust: он меняет монтаж по вашим словам.</span>
				</div>
			</div>

			{error ? <InlineNotification kind="error" lowContrast title="Не получилось" subtitle={error} onClose={() => setError(null)} /> : null}
			{notice ? <InlineNotification kind="success" lowContrast title="Готово" subtitle={notice} onClose={() => setNotice(null)} /> : null}
			{!list ? <InlineLoading description="Читаю подключённые скиллы…" /> : null}

			{list && list.presets.length > 0 ? (
				<div className="rf-skill-group rf-skill-presets">
					<div className="rf-skill-group-head">
						<h4>Готовые настройки ({list.presets.length})</h4>
						<span className="rf-muted">для установленных скиллов: уже известно, где они работают и что им нужно</span>
					</div>
					<ul className="rf-skill-list">
						{list.presets.map((p) => (
							<li key={p.skill} className="rf-skill">
								<div className="rf-skill-main">
									<div className="rf-skill-title">
										<strong>{p.title}</strong>
										<code className="rf-skill-name">/{p.skill}</code>
										<Tag size="sm" type={p.stage === 'claude-code' ? 'cool-gray' : 'blue'}>{stageLabel(p.stage)}</Tag>
									</div>
									<p className="rf-skill-desc">{p.summary}</p>
								</div>
								<div className="rf-skill-actions">
									<Button size="sm" kind="tertiary" renderIcon={Add} disabled={busy} onClick={() => setDraft({...p})}>
										Подключить
									</Button>
								</div>
							</li>
						))}
					</ul>
					<div className="rf-row">
						<Button size="sm" kind="secondary" disabled={busy} onClick={() => void connectAllPresets()}>
							Подключить все готовые ({list.presets.length})
						</Button>
					</div>
				</div>
			) : null}

			{inReel.length > 0 ? (
				<div className="rf-skill-group">
					<div className="rf-skill-group-head">
						<h4>В монтаже рилса</h4>
						<span className="rf-muted">запускаются со страницы рилса, вкладка «Скиллы»</span>
					</div>
					<ul className="rf-skill-list">
						{inReel.map((a) => (
							<li key={a.skill} className="rf-skill">
								<div className="rf-skill-main">
									<div className="rf-skill-title">
										<strong>{a.title}</strong>
										<code className="rf-skill-name">/{a.skill}</code>
										<Tag size="sm" type="blue">этап «{stageLabel(a.stage)}»</Tag>
										<Tag size="sm" type={STATUS[a.status]?.type ?? 'gray'}>{STATUS[a.status]?.text ?? a.status}</Tag>
									</div>
									<p className="rf-skill-desc">{a.summary}</p>
									<p className="rf-skill-meta">
										Читает: {a.inputs.map((i) => lowerFirst(inputLabel(i, titleOf))).join(', ')} · Создаёт: {a.output}
										{a.scripts.length ? ` · Запускает: ${a.scripts.join(', ')}` : ''}
									</p>
									<p className="rf-skill-meta">
										{a.appliedIn.length ? (
											<>
												Применён в:{' '}
												{a.appliedIn.slice(0, 6).map((r, i) => (
													<span key={r.slug}>
														{i ? ', ' : ''}
														<Link as={NextLink} href={`/reel/${r.slug}`} size="sm">
															{r.slug}
														</Link>{' '}
														({when(r.at)})
													</span>
												))}
												{a.appliedIn.length > 6 ? ` и ещё ${a.appliedIn.length - 6}` : ''}
											</>
										) : (
											'Ещё ни в одном рилсе'
										)}
									</p>
								</div>
								<div className="rf-skill-actions">
									<Button size="sm" kind="ghost" renderIcon={Edit} disabled={busy || a.status === 'missing'} onClick={() => setDraft({...a})}>
										{a.status === 'changed' ? 'Проверить' : 'Настроить'}
									</Button>
									<Button size="sm" kind="danger--ghost" disabled={busy} onClick={() => setRemoving(a)}>
										Отключить
									</Button>
								</div>
							</li>
						))}
					</ul>
				</div>
			) : null}

			{outside.length > 0 ? (
				<div className="rf-skill-group">
					<div className="rf-skill-group-head">
						<h4>Только в Claude Code</h4>
						<span className="rf-muted">скопируйте команду и вставьте в Claude Code, открытый в папке проекта</span>
					</div>
					<ul className="rf-skill-list">
						{outside.map((a) => (
							<li key={a.skill} className="rf-skill">
								<div className="rf-skill-main">
									<div className="rf-skill-title">
										<strong>{a.title}</strong>
										<Tag size="sm" type={STATUS[a.status]?.type ?? 'gray'}>{STATUS[a.status]?.text ?? a.status}</Tag>
									</div>
									<p className="rf-skill-desc">{a.summary}</p>
									<CodeSnippet type="single" feedback="Скопировано" className="rf-skill-cmd">
										{a.command}
									</CodeSnippet>
								</div>
								<div className="rf-skill-actions">
									<Button size="sm" kind="ghost" renderIcon={Edit} disabled={busy || a.status === 'missing'} onClick={() => setDraft({...a})}>
										Настроить
									</Button>
									<Button size="sm" kind="danger--ghost" disabled={busy} onClick={() => setRemoving(a)}>
										Отключить
									</Button>
								</div>
							</li>
						))}
					</ul>
				</div>
			) : null}

			{loose.length > 0 ? (
				<div className="rf-skill-group">
					<div className="rf-skill-group-head">
						<h4>Установлены, но не подключены</h4>
						<span className="rf-muted">их видит только Claude Code; подключите, чтобы решить, где они работают в MG-Studio</span>
					</div>
					<ul className="rf-skill-list">
						{loose.map((s) => (
							<li key={s.name} className="rf-skill">
								<div className="rf-skill-main">
									<code className="rf-skill-name">/{s.name}</code>
									<p className="rf-skill-desc">{s.description || 'Без описания'}</p>
								</div>
								<div className="rf-skill-actions">
									<Button size="sm" kind="tertiary" renderIcon={Add} disabled={busy} onClick={() => setDraft(blankDraft(s.name, s.description))}>
										Подключить
									</Button>
								</div>
							</li>
						))}
					</ul>
				</div>
			) : null}

			{list && connected.length === 0 && list.presets.length === 0 && loose.length === 0 ? <p className="rf-muted">Установите скилл из GitHub в разделе «Skills» ниже, и здесь появится кнопка «Подключить».</p> : null}

			<SkillAdapterWizard
				draft={draft}
				connected={titles}
				python={list?.python ?? 'python'}
				onClose={() => setDraft(null)}
				onSaved={(l) => {
					const name = draft?.title ?? '';
					setDraft(null);
					setList(l);
					setNotice(`«${name}» подключён к MG-Studio.`);
				}}
			/>

			<Modal
				open={removing !== null}
				danger
				size="xs"
				modalHeading={`Отключить «${removing?.title ?? ''}»?`}
				primaryButtonText="Отключить"
				secondaryButtonText="Оставить"
				onRequestClose={() => setRemoving(null)}
				onRequestSubmit={() => {
					const r = removing;
					setRemoving(null);
					if (r) void act({action: 'remove', skill: r.skill}, `«${r.title}» отключён от MG-Studio. Сам скилл и уже применённые результаты остались.`);
				}}
			>
				<p>Кнопка скилла пропадёт со страниц рилсов. Сам скилл останется у Claude Code, а уже применённые в рилсах результаты не изменятся.</p>
			</Modal>
		</section>
	);
}
