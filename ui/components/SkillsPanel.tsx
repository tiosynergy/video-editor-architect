'use client';

import {Button, Checkbox, IconButton, InlineLoading, InlineNotification, Link, Modal, Tag, TextInput, Toggle} from '@carbon/react';
import {Launch, LogoGithub, Renew, Reset, TrashCan, WarningAltFilled} from '@carbon/icons-react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {api} from '@/components/JobsProvider';
import type {RemovedSkill, SkillCandidate, SkillInfo, SkillPreview, SkillsListing} from '@/lib/shared/skills';

const DOCS = 'https://code.claude.com/docs/en/skills';

const size = (bytes: number) => (bytes < 1024 ? `${bytes} Б` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} КБ` : `${(bytes / 1024 / 1024).toFixed(1)} МБ`);
const plural = (n: number, one: string, few: string, many: string) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many}`;
const files = (n: number) => plural(n, 'файл', 'файла', 'файлов');
const removedLabel = (iso: string) => new Date(iso).toLocaleString('ru-RU', {day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'});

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
	/** Folders ticked for installation, and the one whose details are open. */
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [focus, setFocus] = useState<string | null>(null);
	const [trust, setTrust] = useState(false);
	const [installing, setInstalling] = useState(false);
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

	type ActResult = SkillsListing & {installed?: string[]; failed?: {dir: string; error: string}[]; movedTo?: string; restored?: string};

	async function act(body: Record<string, unknown>): Promise<ActResult | null> {
		setBusy(true);
		setError(null);
		try {
			const r = await api<ActResult>('/api/skills', {method: 'POST', body: JSON.stringify(body)});
			setList(r);
			return r;
		} catch (e) {
			setError((e as Error).message);
			return null;
		} finally {
			setBusy(false);
		}
	}

	/** Every preview request gets a number; an answer that is not the latest one is dropped (a slow reply must not replace a newer search). */
	const previewSeq = useRef(0);

	async function find() {
		const seq = ++previewSeq.current;
		setLooking(true);
		setError(null);
		setNotice(null);
		setPreview(null);
		setTrust(false);
		try {
			const p = await api<SkillPreview>('/api/skills/preview', {method: 'POST', body: JSON.stringify({url})});
			if (seq !== previewSeq.current) return;
			setPreview(p);
			const free = p.candidates.filter((c) => !c.blocked);
			// One skill in the link: it is the one you want. Several: you choose.
			setSelected(new Set(p.candidates.length === 1 && free.length === 1 ? [free[0].dir] : []));
			setFocus((free[0] ?? p.candidates[0])?.dir ?? null);
		} catch (e) {
			if (seq === previewSeq.current) setError((e as Error).message);
		} finally {
			if (seq === previewSeq.current) setLooking(false);
		}
	}

	const focused = preview?.candidates.find((c) => c.dir === focus) ?? null;
	const installable = preview?.candidates.filter((c) => !c.blocked) ?? [];
	const picked = installable.filter((c) => selected.has(c.dir));
	const risky = picked.filter((c) => c.risks.length);
	const label = (c: SkillCandidate) => `/${c.name ?? '?'}`;

	function choose(dir: string, on: boolean) {
		setTrust(false);
		setSelected((prev) => {
			const next = new Set(prev);
			if (on) next.add(dir);
			else next.delete(dir);
			return next;
		});
	}

	function chooseAll(on: boolean) {
		setTrust(false);
		setSelected(new Set(on ? installable.map((c) => c.dir) : []));
	}

	async function install() {
		if (!preview || picked.length === 0) return;
		setInstalling(true);
		const r = await act({action: 'install', owner: preview.owner, repo: preview.repo, sha: preview.sha, dirs: picked.map((c) => c.dir)});
		setInstalling(false);
		if (!r) return;
		const ok = r.installed ?? [];
		const failed = r.failed ?? [];
		if (ok.length) setNotice(`${ok.length === 1 ? `/${ok[0]} установлен и включён` : `Установлены и включены: ${ok.map((n) => `/${n}`).join(', ')}`}. Claude Code подхватит их в следующем запуске.`);
		if (failed.length) {
			const name = (dir: string) => preview.candidates.find((c) => c.dir === dir)?.name ?? dir;
			setError(failed.map((f) => `/${name(f.dir)}: ${f.error}`).join('; '));
			// What failed stays on screen, ticked, so it can be retried; what was installed now shows as taken.
			setSelected(new Set(failed.map((f) => f.dir)));
			setTrust(false);
			// Refresh what is taken now; «Найти» waits for it, and a newer search wins over it.
			const seq = ++previewSeq.current;
			setLooking(true);
			try {
				const fresh = await api<SkillPreview>('/api/skills/preview', {method: 'POST', body: JSON.stringify({url: preview.url})});
				if (seq === previewSeq.current) setPreview(fresh);
			} catch {
				// the old preview stays
			} finally {
				if (seq === previewSeq.current) setLooking(false);
			}
		} else {
			setPreview(null);
			setUrl('');
		}
	}

	async function remove() {
		const s = removing;
		setRemoving(null);
		if (!s) return;
		const r = await act({action: 'remove', name: s.name});
		if (r?.movedTo) setNotice(`/${s.name} удалён. Вернуть его можно в «Удалённых» ниже, кнопкой «Восстановить».`);
	}

	async function restore(s: RemovedSkill) {
		const r = await act({action: 'restore', id: s.id});
		if (!r?.restored) return;
		// A skill switched off before it was removed keeps its setting: say what the listing shows, not what we hope.
		const back = r.skills.find((x) => x.scope === 'personal' && x.name === r.restored);
		setNotice(back?.enabled === false ? `/${r.restored} снова установлен, но выключен, как был до удаления: включите его переключателем.` : `/${r.restored} снова установлен и включён.`);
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
					{list.removed.length ? (
						<details className="rf-skill-removed">
							<summary>
								Удалённые ({list.removed.length})<span className="rf-muted">: их можно вернуть</span>
							</summary>
							<ul className="rf-skill-list">
								{list.removed.map((s) => (
									<li key={s.id} className="rf-skill rf-skill--off">
										<div className="rf-skill-main">
											<div className="rf-skill-title">
												<code className="rf-skill-name">/{s.name}</code>
											</div>
											{s.description ? <p className="rf-skill-desc">{s.description}</p> : null}
											<p className="rf-skill-meta">
												Удалён {removedLabel(s.removedAt)}
												{s.source ? `, из ${s.source.owner}/${s.source.repo}` : ''}
											</p>
										</div>
										<div className="rf-skill-actions">
											<Button kind="tertiary" size="sm" renderIcon={Reset} onClick={() => void restore(s)} disabled={busy}>
												Восстановить
											</Button>
										</div>
									</li>
								))}
							</ul>
						</details>
					) : null}
				</>
			) : null}

			<div className="rf-skill-add">
				<h4>Добавить из GitHub</h4>
				<p className="rf-muted rf-skill-add-hint">Ссылка на репозиторий, папку со SKILL.md или сам SKILL.md. Сначала покажу, что внутри: можно поставить один скилл или сразу несколько. Ничего не ставится без вашего «Установить».</p>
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
					<div className={`rf-skill-review${risky.length || (picked.length === 0 && focused?.risks.length) ? ' rf-skill-review--risky' : ''}`}>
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
								<legend className="rf-skill-pick-head">
									<Checkbox
										id="cand-all"
										labelText={`Все (${installable.length})`}
										checked={installable.length > 0 && picked.length === installable.length}
										indeterminate={picked.length > 0 && picked.length < installable.length}
										disabled={installable.length === 0 || busy}
										onChange={(_, {checked}) => chooseAll(checked)}
									/>
									<span className="rf-muted">
										Здесь {plural(preview.candidates.length + preview.more, 'скилл', 'скилла', 'скиллов')}. Отметьте нужные; нажмите на имя, чтобы прочитать о скилле.
									</span>
								</legend>
								<ul className="rf-skill-cands">
									{preview.candidates.map((c) => (
										<li key={c.dir} className={`rf-skill-cand${focus === c.dir ? ' rf-skill-cand--focus' : ''}`}>
											<Checkbox
												id={`cand-${c.dir || 'root'}`}
												labelText={`Выбрать ${label(c)}`}
												hideLabel
												checked={selected.has(c.dir)}
												disabled={Boolean(c.blocked) || busy}
												onChange={(_, {checked}) => choose(c.dir, checked)}
											/>
											<button type="button" className="rf-skill-cand-name" onClick={() => setFocus(c.dir)} aria-pressed={focus === c.dir}>
												<code>{label(c)}</code>
												{c.risks.length ? <WarningAltFilled size={14} aria-label="есть предупреждения" className="rf-skill-cand-warn" /> : null}
												{c.blocked ? <span className="rf-muted">{c.blocked}</span> : null}
											</button>
										</li>
									))}
								</ul>
								{preview.more ? <p className="rf-muted">И ещё {preview.more}: дайте ссылку прямо на нужную папку.</p> : null}
							</fieldset>
						) : null}

						{focused ? <CandidateSheet c={focused} /> : null}

						{installable.length === 0 ? (
							<InlineNotification kind="warning" lowContrast hideCloseButton title="Не установить" subtitle={preview.candidates.length === 1 ? (preview.candidates[0].blocked ?? '') : 'все скиллы отсюда уже установлены или не подходят'} />
						) : (
							<>
								{risky.length > 1 ? <p className="rf-skill-meta">С предупреждениями: {risky.map(label).join(', ')}. Откройте каждый, прежде чем ставить.</p> : null}
								<Checkbox
									id="skill-trust"
									labelText={
										picked.length === 1
											? `Я посмотрел(а), что делает ${label(picked[0])}, и доверяю ${preview.owner}/${preview.repo}`
											: `Я посмотрел(а), что делают выбранные скиллы, и доверяю ${preview.owner}/${preview.repo}`
									}
									checked={trust}
									disabled={picked.length === 0}
									onChange={(_, {checked}) => setTrust(checked)}
								/>
								<div className="rf-row">
									<Button onClick={() => void install()} disabled={!trust || busy || picked.length === 0}>
										{picked.length === 0 ? 'Отметьте скиллы' : picked.length === 1 ? `Установить ${label(picked[0])}` : `Установить ${plural(picked.length, 'скилл', 'скилла', 'скиллов')}`}
									</Button>
									<Button
										kind="ghost"
										onClick={() => {
											// Drops any preview still loading, and its spinner with it.
											previewSeq.current++;
											setLooking(false);
											setPreview(null);
										}}
										disabled={busy}
									>
										Отмена
									</Button>
									{installing ? <InlineLoading description={`Скачиваю ${plural(picked.length, 'скилл', 'скилла', 'скиллов')}…`} /> : null}
								</div>
							</>
						)}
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
				<p>Claude Code перестанет видеть этот скилл во всех проектах. Его можно будет вернуть: он появится в «Удалённых» с кнопкой «Восстановить».</p>
			</Modal>
		</section>
	);
}
