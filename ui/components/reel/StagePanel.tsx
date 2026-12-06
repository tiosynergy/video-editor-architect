'use client';

import {Button, InlineLoading} from '@carbon/react';
import {CheckmarkFilled, Information, Renew, WarningAltFilled, WarningFilled} from '@carbon/icons-react';
import type {ReactNode} from 'react';
import type {Checkpoint, ValidationResult} from '@/lib/shared/types';
import {rulesLine} from '@/lib/shared/validation';

type Props = {
	checkpoint: Checkpoint;
	latest: number | undefined;
	hasDraft: boolean;
	hasFinal: boolean;
	layersCount: number;
	validation: ValidationResult | null;
	validating: boolean;
	busy: boolean;
	onApproveDirection: () => void;
	onRerunDirector: () => void;
	onBuildDraft: (version: number) => void;
	onNewDraft: () => void;
	onFinal: (version: number) => void;
	on4k: (version: number) => void;
	onWatchDraft: () => void;
	onShowChecks: () => void;
};

type Tone = 'ok' | 'warn' | 'error' | 'info';
const ICON: Record<Tone, ReactNode> = {
	ok: <CheckmarkFilled size={16} style={{fill: 'var(--cds-support-success)', flex: 'none'}} aria-label="готово" />,
	warn: <WarningAltFilled size={16} style={{fill: 'var(--cds-support-warning)', flex: 'none'}} aria-label="внимание" />,
	error: <WarningFilled size={16} style={{fill: 'var(--cds-support-error)', flex: 'none'}} aria-label="ошибка" />,
	info: <Information size={16} style={{fill: 'var(--cds-icon-secondary)', flex: 'none'}} aria-label="совет" />,
};

/** One line of evidence with the action that fixes or opens it, right next to it. */
function Row({tone, children, action}: {tone: Tone; children: ReactNode; action?: ReactNode}) {
	return (
		<div className="rf-row" style={{justifyContent: 'space-between', flexWrap: 'nowrap', alignItems: 'flex-start'}}>
			<div className="rf-row" style={{flexWrap: 'nowrap', alignItems: 'flex-start', gap: '0.5rem', minWidth: 0}}>
				<span style={{paddingTop: '0.15rem'}}>{ICON[tone]}</span>
				<span style={{fontSize: '0.9rem'}}>{children}</span>
			</div>
			{action ? <div style={{flex: 'none'}}>{action}</div> : null}
		</div>
	);
}

/**
 * The stage's decision and what it rests on, in one place next to the player (UX audit: actions where the decision is
 * made). Review: is there a draft of this version, do the rules pass, then the final render. Direction: approve or re-run.
 */
export function StagePanel(p: Props) {
	const {checkpoint: cp, latest, busy} = p;
	if (cp !== 'direccion' && cp !== 'revision' && cp !== 'listo') return null;

	if (cp === 'direccion') {
		return (
			<section className="rf-panel rf-stack rf-decision" style={{gap: '0.75rem'}}>
				<h3 style={{margin: 0}}>Режиссура готова?</h3>
				<Row tone="info">Посмотрите живое превью: {p.layersCount} элементов на дорожке под плеером. Лишнее можно убрать в списке слоёв.</Row>
				<div className="rf-row">
					<Button size="md" disabled={busy} onClick={p.onApproveDirection}>
						Утвердить и собрать черновик
					</Button>
					<Button size="md" kind="ghost" renderIcon={Renew} disabled={busy} onClick={p.onRerunDirector}>
						Перезапустить режиссёра
					</Button>
				</div>
			</section>
		);
	}

	if (latest === undefined) return null;

	if (cp === 'listo') {
		return (
			<section className="rf-panel rf-stack rf-decision" style={{gap: '0.75rem'}}>
				<h3 style={{margin: 0}}>Рилс готов</h3>
				<Row tone={p.hasFinal ? 'ok' : 'warn'}>{p.hasFinal ? `Финал v${latest} собран: его можно смотреть и скачать во вкладке «Версии».` : `Финального mp4 v${latest} не видно в output/.`}</Row>
				<div className="rf-row">
					<Button size="md" kind="secondary" disabled={busy} onClick={() => p.on4k(latest)}>
						Рендер 4K (если исходник 4K)
					</Button>
				</div>
			</section>
		);
	}

	// Review.
	const v = p.validation;
	const findings = v && !v.error ? v.findings.length : 0;
	const rules = v && !v.error ? rulesLine(v.rules) : null;
	const checksOk = v !== null && !v.error && v.ok;
	const finalBlocked = busy || !p.hasDraft || (v !== null && !v.ok && !v.error);
	const reason = !p.hasDraft
		? `Станет доступен после черновика v${latest}: так вы увидите то, что уйдёт в финал.`
		: v !== null && !v.ok && !v.error
			? 'Сначала исправьте ошибки проверки.'
			: 'Рендер 1440×2560 с выравниванием громкости.';

	return (
		<section className="rf-panel rf-stack rf-decision" style={{gap: '0.75rem'}}>
			<h3 style={{margin: 0}}>Готов ли v{latest} к финалу</h3>
			{p.hasDraft ? (
				<Row tone="ok" action={<Button size="sm" kind="ghost" onClick={p.onWatchDraft}>Смотреть</Button>}>
					Черновик v{latest} собран
				</Row>
			) : (
				<Row tone="warn" action={<Button size="sm" disabled={busy} onClick={() => p.onBuildDraft(latest)}>Собрать черновик v{latest}</Button>}>
					Черновика v{latest} ещё нет: последний mp4 собран из более ранней версии
				</Row>
			)}
			{p.validating ? (
				<InlineLoading description="проверяю правила…" />
			) : v?.error ? (
				<Row tone="error" action={<Button size="sm" kind="ghost" onClick={p.onShowChecks}>Подробнее</Button>}>
					Проверка не запустилась
				</Row>
			) : v ? (
				<Row tone={checksOk ? 'ok' : 'error'} action={<Button size="sm" kind="ghost" onClick={p.onShowChecks}>{findings ? 'Показать' : 'Все правила'}</Button>}>
					{findings ? `Проверка: ошибок ${findings}` : `Проверка: проходит ${rules?.passed ?? 0} из ${rules?.total ?? 0} правил`}
				</Row>
			) : null}
			{v && !v.error && v.warnings.length > 0 ? (
				<Row tone="info" action={<Button size="sm" kind="ghost" onClick={p.onShowChecks}>Советы</Button>}>
					Советов: {v.warnings.length}
				</Row>
			) : null}
			<div className="rf-stack" style={{gap: '0.5rem', borderTop: '1px solid var(--cds-border-subtle)', paddingTop: '0.75rem'}}>
				<div className="rf-row">
					<Button size="md" disabled={finalBlocked} onClick={() => p.onFinal(latest)}>
						Финальный рендер v{latest}
					</Button>
					<Button size="md" kind="ghost" disabled={busy} onClick={p.onNewDraft}>
						Новый черновик от режиссёра
					</Button>
				</div>
				<span className="rf-muted" style={{fontSize: '0.8rem'}}>{reason}</span>
			</div>
		</section>
	);
}
