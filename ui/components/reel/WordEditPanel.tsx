'use client';

import {Button, DismissibleTag, InlineLoading, InlineNotification, TextArea} from '@carbon/react';
import {MagicWand} from '@carbon/icons-react';
import NextLink from 'next/link';
import {useEffect, useRef, useState} from 'react';
import {api, useJobs} from '@/components/JobsProvider';
import {needsLogin, type ClaudeConnection} from '@/lib/shared/claude-auth';
import type {JobView, Layer} from '@/lib/shared/types';
import {MAX_REQUEST} from '@/lib/shared/limits';
import {formatTime} from '../stage';
import {KIND} from './Minimap';

const EXAMPLES = ['опусти стикер на 100 px', 'убери звук у карточки «Claude»', 'заголовок короче: «3 інструменти»'];

type Props = {
	slug: string;
	latest: number | undefined;
	busy: boolean;
	/** The layer picked in the list, on the strip or by a check: the request is about it. */
	context: Layer | null;
	onClearContext: () => void;
};

const MAX_LABEL = 60;

const shortLabel = (s: string) => (s.length > MAX_LABEL ? `${s.slice(0, MAX_LABEL - 1)}…` : s);

/** The picked layer goes in front of the request, so Claude Code knows what "it" is without guessing. */
export const contextLine = (l: Layer) => `[${KIND[l.kind].text} «${shortLabel(l.label)}», ${formatTime(l.from)}–${formatTime(l.to)}]`;

/** Room left for the creator's words once the context line and its space are in front: the request is never cut. */
export const maxTextFor = (l: Layer | null) => MAX_REQUEST - (l ? contextLine(l).length + 1 : 0);

/** «Правка словами»: the request goes to the local Claude Code (/adjust), which writes a new version and renders it. */
export function WordEditPanel({slug, latest, busy, context, onClearContext}: Props) {
	const {jobs, setOpenLog} = useJobs();
	const [text, setText] = useState('');
	const [claude, setClaude] = useState<string | null | undefined>(undefined);
	/** true / false from `claude auth status`, null when unknown. */
	const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [sending, setSending] = useState(false);
	// A ref, not the state: two clicks in one frame both see sending === false.
	const sendingRef = useRef(false);

	// Checked on mount and whenever the tab gets focus again: the creator may have signed in from Settings or a terminal.
	useEffect(() => {
		const check = () =>
			api<ClaudeConnection>('/api/claude')
				.then((r) => {
					// Slow to answer is "unknown" (undefined), not "not installed" (null).
					setClaude(r.version ?? (r.slow ? undefined : null));
					setLoggedIn(r.version && r.auth ? r.auth.loggedIn : null);
				})
				.catch(() => setClaude(null));
		void check();
		window.addEventListener('focus', check);
		return () => window.removeEventListener('focus', check);
	}, []);
	const signedOut = loggedIn === false;

	const maxText = maxTextFor(context);
	const last: JobView | undefined = jobs.find((j) => j.slug === slug && j.command === 'claude-adjust');
	const running = last && (last.status === 'running' || last.status === 'queued');
	// Signed out now, or the last edit failed with Claude Code's "Not logged in": point to Settings.
	const loginNeeded = signedOut || (loggedIn !== true && last?.status === 'failed' && last.logTail.some(needsLogin));
	const summary = last && !running ? last.logTail.slice(Math.max(0, last.logTail.findIndex((l) => l.startsWith('Итог')))) : [];

	async function send() {
		if (sendingRef.current) return;
		sendingRef.current = true;
		setSending(true);
		setError(null);
		try {
			await api(`/api/projects/${slug}/adjust`, {method: 'POST', body: JSON.stringify({text: context ? `${contextLine(context)} ${text}` : text})});
			setText('');
		} catch (e) {
			setError((e as Error).message);
		} finally {
			sendingRef.current = false;
			setSending(false);
		}
	}

	return (
		<section className="rf-panel rf-stack" style={{gap: '0.75rem'}}>
			<h3 style={{margin: 0}}>Правка словами</h3>
			{context ? (
				<div className="rf-row" style={{gap: '0.25rem'}}>
					<span className="rf-muted" style={{fontSize: '0.8rem'}}>Про:</span>
					<DismissibleTag type="high-contrast" size="sm" text={`${KIND[context.kind].text} «${context.label}» · ${formatTime(context.from)}`} title="Снять привязку" onClose={onClearContext} />
				</div>
			) : (
				<span className="rf-muted" style={{fontSize: '0.8rem'}}>Выберите слой в списке или на дорожке, чтобы правка была про него.</span>
			)}
			{claude === null ? (
				<InlineNotification kind="warning" lowContrast hideCloseButton title="Claude Code не найден" subtitle="Установи Claude Code и проверь, что команда claude работает в терминале (или задай CLAUDE_BIN)." />
			) : null}
			{claude && loginNeeded ? (
				<InlineNotification kind="warning" lowContrast hideCloseButton title="Claude Code не подключён">
					<span>
						Войдите аккаунтом Claude (можно через Google) в <NextLink href="/settings">Настройках</NextLink>, потом отправьте правку снова.
					</span>
				</InlineNotification>
			) : null}
			<TextArea
				id="word-edit"
				labelText={latest !== undefined ? `Что поменять в v${latest}` : 'Что поменять в режиссуре'}
				helperText={`Например: ${EXAMPLES.join(' · ')}`}
				placeholder="Опиши правку своими словами"
				rows={3}
				maxCount={maxText}
				enableCounter
				value={text}
				disabled={!!running}
				onChange={(e) => setText(e.target.value)}
			/>
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<span className="rf-muted" style={{fontSize: '0.75rem'}}>
					{latest !== undefined
						? `Claude Code сделает v${latest + 1} из v${latest}, v${latest} останется как есть. Использует вашу подписку Claude.`
						: 'Claude Code поправит заметки режиссёра и перезапустит его. Использует вашу подписку Claude.'}
				</span>
				<Button size="sm" renderIcon={MagicWand} disabled={busy || sending || text.trim().length < 3 || text.length > maxText || claude === null || signedOut} onClick={() => void send()}>
					{latest !== undefined ? `Сделать v${latest + 1}` : 'Поправить режиссуру'}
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
