'use client';

import {Button, Tag} from '@carbon/react';
import {Launch, Play} from '@carbon/icons-react';
import type {MediaFile, ProjectDetail} from '@/lib/shared/types';
import {mediaUrl} from '../stage';

type Props = {
	project: ProjectDetail;
	selected: string | null;
	busy: boolean;
	onSelect: (m: MediaFile) => void;
	onNewVersion: (from: number) => void;
};

/**
 * Versions are never overwritten (US-6.1): every render and every edit is a new edicion-vN.json.
 * "Новая версия" copies vN to vN+1 (`adjust --from N`); the old one stays as it was.
 */
export function VersionsTab({project, selected, busy, onSelect, onNewVersion}: Props) {
	const latest = project.versions.at(-1);
	return (
		<div className="rf-stack">
			<div className="rf-stack" style={{gap: '0.5rem'}}>
				<strong style={{fontSize: '0.9rem'}}>Видео</strong>
				{project.media.length === 0 ? <p className="rf-muted">Рендеров пока нет.</p> : null}
				{project.media.map((m) => (
					<div key={m.path} className="rf-row" style={{justifyContent: 'space-between'}}>
						<div className="rf-row" style={{gap: '0.5rem'}}>
							<Tag size="sm" type={m.kind === 'final' ? 'green' : m.kind === 'borrador' ? 'blue' : 'gray'}>
								{m.kind === 'final' ? 'финал' : m.kind === 'borrador' ? 'черновик' : 'видео'}
							</Tag>
							<span>{m.name}</span>
							<span className="rf-muted" style={{fontSize: '0.8rem'}}>
								{(m.bytes / 1e6).toFixed(1)} МБ · {new Date(m.mtime).toLocaleString()}
							</span>
						</div>
						<div className="rf-row" style={{gap: 0}}>
							<Button kind="ghost" size="sm" hasIconOnly renderIcon={Play} iconDescription="Смотреть" tooltipPosition="left" disabled={selected === m.path} onClick={() => onSelect(m)} />
							<Button kind="ghost" size="sm" hasIconOnly renderIcon={Launch} iconDescription="Открыть в новой вкладке" tooltipPosition="left" href={mediaUrl(m.path)} target="_blank" rel="noreferrer" />
						</div>
					</div>
				))}
			</div>

			<div className="rf-stack" style={{gap: '0.5rem'}}>
				<strong style={{fontSize: '0.9rem'}}>Версии монтажа</strong>
				{project.versions.length === 0 ? <p className="rf-muted">Ещё не собрано ни одной версии.</p> : null}
				<div className="rf-row">
					{project.versions.map((v) => (
						<Tag key={v} type={v === latest ? 'cyan' : 'outline'}>
							edicion-v{v}.json
						</Tag>
					))}
				</div>
				{latest !== undefined ? (
					<Button kind="tertiary" size="sm" disabled={busy} onClick={() => onNewVersion(latest)}>
						Новая версия v{latest + 1} для правок
					</Button>
				) : null}
				<p className="rf-muted" style={{fontSize: '0.8rem', margin: 0}}>
					Правки словами («подвинь стикер ниже») пока делает Claude Code: <code>/adjust {project.slug}</code>. После этого здесь появится новая версия.
				</p>
			</div>

			{project.qaReports.length > 0 ? (
				<div className="rf-stack" style={{gap: '0.5rem'}}>
					<strong style={{fontSize: '0.9rem'}}>Контактные листы QA</strong>
					{project.qaReports.slice(0, 1).map((r) => (
						<div key={r.version} className="rf-stack" style={{gap: '0.5rem'}}>
							<div className="rf-row">
								<Tag size="sm">v{r.version}</Tag>
								<a href={mediaUrl(r.path)} target="_blank" rel="noreferrer">
									reporte.md
								</a>
							</div>
							<div className="rf-sheets">
								{r.sheets.map((s) => (
									<a key={s} href={mediaUrl(s)} target="_blank" rel="noreferrer">
										{/* eslint-disable-next-line @next/next/no-img-element */}
										<img src={mediaUrl(s)} alt={`Лист ${s.split('/').pop()}`} loading="lazy" />
									</a>
								))}
							</div>
						</div>
					))}
				</div>
			) : null}
		</div>
	);
}
