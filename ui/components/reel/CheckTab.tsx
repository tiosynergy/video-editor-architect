'use client';

import {ActionableNotification, Button, InlineLoading, InlineNotification, Tag} from '@carbon/react';
import {Renew} from '@carbon/icons-react';
import type {Layer, ValidationResult} from '@/lib/shared/types';
import {findingTime, rulesLine} from '@/lib/shared/validation';
import {formatTime} from '../stage';

type Props = {
	result: ValidationResult | null;
	loading: boolean;
	layers: Layer[];
	hasVersion: boolean;
	onRefresh: () => void;
	onShow: (t: number) => void;
};

/**
 * "Проверка": the one line "passes X of Y rules" first (JS-6.1), then each failure with its rule, place and a
 * "Показать" that jumps to the frame (JS-6.2). Colour always comes with an icon and words (Carbon status rules).
 */
export function CheckTab({result, loading, layers, hasVersion, onRefresh, onShow}: Props) {
	if (!hasVersion) return <p className="rf-muted">Проверка появится после сборки первой версии (edit-v1.json).</p>;
	return (
		<div className="rf-stack" style={{gap: '0.75rem'}}>
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				{result && !result.error ? (
					<strong>
						{(() => {
							const r = rulesLine(result.rules);
							return `Проходит ${r.passed} из ${r.total} правил${r.na ? ` (${r.na} N/A)` : ''}`;
						})()}
					</strong>
				) : (
					<span />
				)}
				{loading ? (
					<InlineLoading description="проверяю…" />
				) : (
					<Button kind="ghost" size="sm" renderIcon={Renew} onClick={onRefresh}>
						Проверить снова
					</Button>
				)}
			</div>
			{result?.error ? <InlineNotification kind="error" hideCloseButton title="Проверка не запустилась" subtitle={result.error} /> : null}
			{result && !result.error && result.ok ? <InlineNotification kind="success" lowContrast hideCloseButton title={`v${result.version}: ошибок нет`} subtitle="Рендер можно запускать." /> : null}
			{result?.findings.map((f, i) => {
				const t = findingTime(f, layers);
				return (
					<ActionableNotification
						key={i}
						inline
						kind="error"
						lowContrast
						hideCloseButton
						title={`${f.numero ?? f.regla} · ${f.donde}${t !== null ? ` · ${formatTime(t)}` : ''}`}
						subtitle={f.detalle}
						actionButtonLabel={t !== null ? 'Показать' : ''}
						onActionButtonClick={() => (t !== null ? onShow(t) : undefined)}
					/>
				);
			})}
			{result?.warnings.map((w, i) => (
				<InlineNotification key={`w-${i}`} kind="warning" lowContrast hideCloseButton title="Совет" subtitle={w} />
			))}
			{result && result.rules.length > 0 ? (
				<details>
					<summary className="rf-muted" style={{cursor: 'pointer'}}>
						Все правила ({result.rules.length})
					</summary>
					<div className="rf-stack" style={{gap: '0.25rem', marginTop: '0.5rem'}}>
						{result.rules.map((r) => (
							<div key={r.regla} className="rf-row" style={{flexWrap: 'nowrap', alignItems: 'flex-start'}}>
								<Tag size="sm" type={r.estado === 'PASA' ? 'green' : r.estado === 'FALLA' ? 'red' : 'gray'}>
									{r.estado === 'PASA' ? '✔' : r.estado === 'FALLA' ? '✖' : '—'} {r.regla}
								</Tag>
								<span style={{fontSize: '0.85rem'}}>
									{r.nombre}: <span className="rf-muted">{r.detalle}</span>
								</span>
							</div>
						))}
					</div>
				</details>
			) : null}
		</div>
	);
}
