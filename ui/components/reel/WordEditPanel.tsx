'use client';

import {Button, InlineLoading, InlineNotification, TextArea} from '@carbon/react';
import {MagicWand} from '@carbon/icons-react';
import {useEffect, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import type {JobView} from '@/lib/shared/types';

const EXAMPLES = ['опусти стикер на 100 px', 'убери звук у карточки «Claude»', 'заголовок короче: «3 інструменти»'];

type Props = {slug: string; latest: number | undefined; busy: boolean};

/** «Правка словами»: the request goes to the local Claude Code (/adjust), which writes a new version and renders it. */
export function WordEditPanel({slug, latest, busy}: Props) {
	const {jobs, setOpenLog} = useJobs();
	const [text, setText] = useState('');
	const [claude, setClaude] = useState<string | null | undefined>(undefined);
	const [error, setError] = useState<string | null>(null);
	const [sending, setSending] = useState(false);

	useEffect(() => {
		api<{version: string | null}>('/api/claude')
			.then((r) => setClaude(r.version))
			.catch(() => setClaude(null));
	}, []);

	const last: JobView | undefined = jobs.find((j) => j.slug === slug && j.command === 'claude-adjust');
	const running = last && (last.status === 'running' || last.status === 'queued');
	const summary = last && !running ? last.logTail.slice(Math.max(0, last.logTail.findIndex((l) => l.startsWith('Итог')))) : [];

	async function send() {
		setSending(true);
		setError(null);
		try {
			await api(`/api/projects/${slug}/adjust`, {method: 'POST', body: JSON.stringify({text})});
			setText('');
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setSending(false);
		}
	}

	return (
		<section className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
			<h3 style={{margin: 0}}>Правка словами</h3>
			{claude === null ? (
				<InlineNotification kind="warning" lowContrast hideCloseButton title="Claude Code не найден" subtitle="Установи Claude Code и проверь, что команда claude работает в терминале (или задай CLAUDE_BIN)." />
			) : null}
			<TextArea
				id="word-edit"
				labelText={latest !== undefined ? `Что поменять в v${latest}` : 'Что поменять'}
				helperText={`Например: ${EXAMPLES.join(' · ')}`}
				placeholder="Опиши правку своими словами"
				rows={3}
				maxCount={1000}
				enableCounter
				value={text}
				disabled={latest === undefined || !!running}
				onChange={(e) => setText(e.target.value)}
			/>
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<span className="rf-muted" style={{fontSize: '0.75rem'}}>
					Claude Code сделает v{(latest ?? 0) + 1} и отрендерит её. Использует твою подписку Claude.
				</span>
				<Button size="sm" renderIcon={MagicWand} disabled={latest === undefined || busy || sending || text.trim().length < 3 || claude === null} onClick={() => void send()}>
					Отправить
				</Button>
			</div>
			{error ? <InlineNotification kind="error" lowContrast title="Не отправилось" subtitle={error} onClose={() => setError(null)} /> : null}
			{last ? (
				<div className="rf-stack" style={{gap: '0.25rem'}}>
					{running ? (
						<InlineLoading description={`Claude Code: ${last.status === 'queued' ? 'в очереди' : (last.stage ?? 'думает…')}`} />
					) : (
						<span className="rf-muted" style={{fontSize: '0.75rem'}}>
							Последняя правка: {last.status === 'done' ? 'готово' : last.status === 'cancelled' ? 'отменена' : 'не получилась'}
						</span>
					)}
					{summary.length ? <pre className="rf-log" style={{maxHeight: '10rem', margin: 0}}>{summary.join('\n')}</pre> : null}
					<Button kind="ghost" size="sm" onClick={() => setOpenLog(last.id)}>
						Лог
					</Button>
				</div>
			) : null}
		</section>
	);
}
