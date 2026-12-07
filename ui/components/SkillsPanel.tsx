'use client';

import {Button, Checkbox, IconButton, InlineLoading, InlineNotification, Link, Modal, RadioButton, Tag, TextInput, Toggle} from '@carbon/react';
import {Launch, LogoGithub, Renew, TrashCan, WarningAltFilled} from '@carbon/icons-react';
import {useCallback, useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import type {SkillCandidate, SkillInfo, SkillPreview, SkillsListing} from '@/lib/shared/skills';

const DOCS = 'https://code.claude.com/docs/en/skills';

const size = (bytes: number) => (bytes < 1024 ? `${bytes} Б` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} КБ` : `${(bytes / 1024 / 1024).toFixed(1)} МБ`);
const plural = (n: number, one: string, few: string, many: string) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many}`;
const files = (n: number) => plural(n, 'файл', 'файла', 'файлов');

function SkillRow({skill, busy, onToggle, onRemove}: {skill: SkillInfo; busy: boolean; onToggle: (on: boolean) => void; onRemove: () => void}) {
	const locked = skill.required && skill.enabled;
	const fromOther = skill.overrideFrom === 'user' || skill.overrideFrom === 'project';
	return (
		<li className={`rf-skill${skill.enabled ? '' : ' rf-skill--off'}`}>
			<div className="rf-skill-main">
				<div className="rf-skill-title">
					<code className="rf-skill-name">/{skill.name}</code>
					{skill.manualOnly ? <Tag size="sm" type="cool-gray">только по команде</Tag> : null}
					{skill.required ? <Tag size="sm" type="blue">нужен «Правке словами»</Tag> : null}
					{skill.shadowed ? <Tag size="sm" type="warm-gray">заменён личным</Tag> : null}
				</div>
				{skill.description ? <p className="rf-skill-desc">{skill.description}</p> : <p className="rf-skill-desc rf-muted">Без описания</p>}
				{skill.source ? (
					<p className="rf-skill-meta">
						Из{' '}
						<Link href={skill.source.url} target="_blank" rel="noreferrer" size="sm">
							{skill.source.owner}/{skill.source.repo}
						</Link>
						, коммит {skill.source.sha.slice(0, 7)}
					</p>
				) : null}
				{fromOther && !skill.enabled ? <p className="rf-skill-meta">Выключен в {skill.overrideFrom === 'user' ? 'ваших общих настройках Claude Code' : '.claude/settings.json проекта'}; переключатель включит его здесь.</p> : null}
			</div>
			<div className="rf-skill-actions">
				<Toggle
					id={`skill-${skill.scope}-${skill.name}`}
					size="sm"
					labelText=""
					aria-label={`/${skill.name}: ${skill.enabled ? 'выключить' : 'включить'}`}
					labelA="Выкл"
					labelB="Вкл"
					toggled={skill.enabled}
					disabled={busy || locked || skill.shadowed}
					onToggle={(on: boolean) => onToggle(on)}
				/>
				{skill.removable ? (
					<IconButton kind="ghost" size="sm" label={`Удалить /${skill.name}`} align="left" onClick={onRemove} disabled={busy}>
						<TrashCan />
					</IconButton>
				) : null}
			</div>
		</li>
	);
}

function CandidateSheet({c}: {c: SkillCandidate}) {
	return (
		<div className="rf-skill-sheet">
			<div className="rf-skill-title">
				<code className="rf-skill-name">/{c.name ?? '?'}</code>
				{c.manualOnly ? <Tag size="sm" type="cool-gray">только по команде</Tag> : null}
				<span className="rf-skill-meta">
					{files(c.files)}, {size(c.bytes)}
				</span>
			</div>
			<p className="rf-skill-desc rf-skill-desc--full">{c.description || 'Описания нет: Claude Code возьмёт первый абзац SKILL.md.'}</p>
			{c.risks.length ? (
				<ul className="rf-skill-risks">
					{c.risks.map((r) => (
						<li key={r.kind}>
							<WarningAltFilled size={16} />
							<span>{r.text}</span>
						</li>
					))}
				</ul>
			) : (
				<p className="rf-skill-meta">Только текст: ни программ, ни разрешений на инструменты.</p>
			)}
			<details className="rf-skill-md">
				<summary>Прочитать SKILL.md</summary>
				<pre>{c.skillMd}</pre>
			</details>
		</div>
	);
}

/**
 * Settings → Skills: what Claude Code has to work with here. A skill is someone's instructions (and sometimes code),
 * so adding one always goes through a preview of exactly what will be written, pinned to one commit.
 */
export function SkillsPanel() {
	const [list, setList] = useState<SkillsListing | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [url, setUrl] = useState('');
	const [preview, setPreview] = useState<SkillPreview | null>(null);
	const [pick, setPick] = useState<string | null>(null);
	const [trust, setTrust] = useState(false);
	const [looking, setLooking] = useState(false);
	const [removing, setRemoving] = useState<SkillInfo | null>(null);

	const refresh = useCallback(async () => {
		try {
			setList(await api<SkillsListing>('/api/skills'));
		} catch (e) {
			setError((e as Error).message);
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	async function act(body: Record<string, unknown>): Promise<(SkillsListing & {installed?: string; movedTo?: string}) | null> {
		setBusy(true);
		setError(null);
		try {
			const r = await api<SkillsListing & {installed?: string; movedTo?: string}>('/api/skills', {method: 'POST', body: JSON.stringify(body)});
			setList(r);
			return r;
		} catch (e) {
			setError((e as Error).message);
			return null;
		} finally {
			setBusy(false);
		}
	}

	async function find() {
		setLooking(true);
		setError(null);
		setNotice(null);
		setPreview(null);
		setTrust(false);
		try {
			const p = await api<SkillPreview>('/api/skills/preview', {method: 'POST', body: JSON.stringify({url})});
			setPreview(p);
			setPick((p.candidates.find((c) => !c.blocked) ?? p.candidates[0])?.dir ?? null);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setLooking(false);
		}
	}

	const chosen = preview?.candidates.find((c) => c.dir === pick) ?? null;

	async function install() {
		if (!preview || !chosen) return;
		const r = await act({action: 'install', owner: preview.owner, repo: preview.repo, sha: preview.sha, dir: chosen.dir});
		if (r?.installed) {
			setNotice(`/${r.installed} установлен и включён. Claude Code подхватит его в следующем запуске.`);
			setPreview(null);
			setUrl('');
		}
	}

	async function remove() {
		const s = removing;
		setRemoving(null);
		if (!s) return;
		const r = await act({action: 'remove', name: s.name});
		if (r?.movedTo) setNotice(`/${s.name} удалён. Папка лежит в ${r.movedTo}, если захотите вернуть.`);
	}

	const personal = list?.skills.filter((s) => s.scope === 'personal') ?? [];
	const project = list?.skills.filter((s) => s.scope === 'project') ?? [];
	const enabled = list?.skills.filter((s) => s.enabled && !s.shadowed).length ?? 0;

	const group = (title: string, hint: string, items: SkillInfo[], empty: string) => (
		<div className="rf-skill-group">
			<div className="rf-skill-group-head">
				<h4>{title}</h4>
				<span className="rf-muted">{hint}</span>
			</div>
			{items.length ? (
				<ul className="rf-skill-list">
					{items.map((s) => (
						<SkillRow key={`${s.scope}/${s.name}`} skill={s} busy={busy} onToggle={(on) => void act({action: 'toggle', name: s.name, enabled: on})} onRemove={() => setRemoving(s)} />
					))}
				</ul>
			) : (
				<p className="rf-muted rf-skill-empty">{empty}</p>
			)}
		</div>
	);

	return (
		<section className="rf-panel rf-skills">
			<div className="rf-claude-head">
				<h3>Skills</h3>
				{list ? <Tag type="gray">{enabled} включено</Tag> : <Tag type="gray">Читаю…</Tag>}
				<Button kind="ghost" size="sm" hasIconOnly iconDescription="Обновить список" tooltipPosition="left" renderIcon={Renew} onClick={() => void refresh()} disabled={busy} className="rf-skills-refresh" />
			</div>
			<p className="rf-muted rf-claude-lead">
				Скилл это готовая инструкция для Claude Code: как сделать определённую работу. Включённые скиллы видит «Правка словами» и Claude Code в этом проекте. <Link href={DOCS} target="_blank" rel="noreferrer" size="sm" renderIcon={Launch}>Как устроены скиллы</Link>
			</p>

			{error ? <InlineNotification kind="error" lowContrast title="Не получилось" subtitle={error} onClose={() => setError(null)} /> : null}
			{notice ? <InlineNotification kind="success" lowContrast title="Готово" subtitle={notice} onClose={() => setNotice(null)} /> : null}

			{!list ? <InlineLoading description="Читаю папки скиллов…" /> : null}
			{list ? (
				<>
					{group('Личные', 'для всех проектов на этом компьютере', personal, 'Пока нет. Добавьте скилл из GitHub ниже.')}
					{group('Этого проекта', 'входят в репозиторий, удаляются только через git', project, 'В .claude/skills нет скиллов.')}
				</>
			) : null}

			<div className="rf-skill-add">
				<h4>Добавить из GitHub</h4>
				<p className="rf-muted rf-skill-add-hint">Ссылка на репозиторий, папку со SKILL.md или сам SKILL.md. Сначала покажу, что внутри; ничего не ставится без вашего «Установить».</p>
				<form
					className="rf-row rf-skill-url"
					onSubmit={(e) => {
						e.preventDefault();
						void find();
					}}
				>
					<TextInput id="skill-url" size="md" labelText="Ссылка на GitHub" hideLabel placeholder="https://github.com/владелец/репозиторий/tree/main/skills/имя" value={url} onChange={(e) => setUrl(e.target.value)} autoComplete="off" />
					<Button type="submit" kind="secondary" size="md" renderIcon={LogoGithub} disabled={looking || busy || url.trim().length < 3}>
						Найти
					</Button>
				</form>
				{looking ? <InlineLoading description="Смотрю репозиторий…" /> : null}

				{preview ? (
					<div className={`rf-skill-review${chosen?.risks.length ? ' rf-skill-review--risky' : ''}`}>
						<p className="rf-skill-source">
							<Link href={preview.url} target="_blank" rel="noreferrer" renderIcon={Launch}>
								{preview.owner}/{preview.repo}
							</Link>
							<span className="rf-muted">
								ветка {preview.ref}, коммит {preview.sha.slice(0, 7)}: ставится именно эта версия
							</span>
						</p>

						{preview.candidates.length > 1 ? (
							<fieldset className="rf-skill-pick">
								<legend className="rf-muted">Здесь {plural(preview.candidates.length + preview.more, 'скилл', 'скилла', 'скиллов')}, выберите один</legend>
								{preview.candidates.map((c) => (
									<RadioButton
										key={c.dir}
										id={`cand-${c.dir || 'root'}`}
										name="skill-candidate"
										value={c.dir}
										checked={pick === c.dir}
										onChange={() => {
											setPick(c.dir);
											setTrust(false);
										}}
										labelText={
											<span>
												<code>/{c.name ?? '?'}</code>
												{c.blocked ? <span className="rf-muted">: {c.blocked}</span> : null}
											</span>
										}
									/>
								))}
								{preview.more ? <p className="rf-muted">И ещё {preview.more}: дайте ссылку прямо на нужную папку.</p> : null}
							</fieldset>
						) : null}

						{chosen ? <CandidateSheet c={chosen} /> : null}

						{chosen?.blocked ? (
							<InlineNotification kind="warning" lowContrast hideCloseButton title="Не установить" subtitle={chosen.blocked} />
						) : chosen ? (
							<>
								<Checkbox
									id="skill-trust"
									labelText={`Я посмотрел(а), что делает /${chosen.name}, и доверяю ${preview.owner}/${preview.repo}`}
									checked={trust}
									onChange={(_, {checked}) => setTrust(checked)}
								/>
								<div className="rf-row">
									<Button onClick={() => void install()} disabled={!trust || busy}>
										Установить /{chosen.name}
									</Button>
									<Button kind="ghost" onClick={() => setPreview(null)} disabled={busy}>
										Отмена
									</Button>
								</div>
							</>
						) : null}
					</div>
				) : null}
			</div>

			<Modal
				open={removing !== null}
				danger
				size="xs"
				modalHeading={`Удалить /${removing?.name ?? ''}?`}
				primaryButtonText="Удалить"
				secondaryButtonText="Оставить"
				onRequestClose={() => setRemoving(null)}
				onRequestSubmit={() => void remove()}
			>
				<p>Claude Code перестанет видеть этот скилл во всех проектах. Папка переедет в ~/.claude/mg-studio/removed-skills: оттуда её можно вернуть вручную.</p>
			</Modal>
		</section>
	);
}
