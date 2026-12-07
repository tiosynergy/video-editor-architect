'use client';

import {Button, InlineLoading, InlineNotification, Link, Modal, Tag, TextInput} from '@carbon/react';
import {Launch, Login, Logout, Renew} from '@carbon/icons-react';
import {useCallback, useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {METHOD_LABEL, PLAN_LABEL, type ClaudeConnection, type LoginKind, type LoginState} from '@/lib/shared/claude-auth';

const INSTALL_DOCS = 'https://code.claude.com/docs/en/setup';

/** The status chip next to the panel's title: the one thing to read at a glance. */
function statusTag(c: ClaudeConnection | null) {
	if (!c) return <Tag type="gray">Проверяю…</Tag>;
	if (!c.version && c.slow) return <Tag type="warm-gray">Не отвечает</Tag>;
	if (!c.version) return <Tag type="red">Не установлен</Tag>;
	if (c.login.state === 'waiting') return <Tag type="blue">Идёт вход</Tag>;
	if (!c.auth) return <Tag type="warm-gray">Статус неизвестен</Tag>;
	return c.auth.loggedIn ? <Tag type="green">Подключён</Tag> : <Tag type="gray">Не подключён</Tag>;
}

/**
 * Settings → Claude Code: who the local Claude Code («Правка словами») is signed in as, and a way to sign in.
 * Signing in runs the CLI's own `claude auth login`: claude.ai opens in the browser, where Google works too.
 */
export function ClaudeConnectionPanel() {
	const [conn, setConn] = useState<ClaudeConnection | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [code, setCode] = useState('');
	const [busy, setBusy] = useState(false);
	const [confirmLogout, setConfirmLogout] = useState(false);
	const [justSignedIn, setJustSignedIn] = useState(false);

	/** fresh: «Проверить снова» asks Claude Code for its version again instead of the remembered one. */
	const refresh = useCallback(async (fresh = false) => {
		try {
			setConn(await api<ClaudeConnection>(fresh ? '/api/claude?fresh=1' : '/api/claude'));
		} catch (e) {
			setError((e as Error).message);
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	const login: LoginState = conn?.login ?? {state: 'idle'};
	const waiting = login.state === 'waiting';

	// While the browser tab is open, ask the server every two seconds whether `claude auth login` has finished.
	useEffect(() => {
		if (!waiting) return;
		const timer = setInterval(() => {
			api<{login: LoginState}>('/api/claude/auth')
				.then(({login: next}) => {
					if (next.state === 'waiting') setConn((c) => (c ? {...c, login: next} : c));
					else {
						if (next.state === 'done') setJustSignedIn(true);
						void refresh();
					}
				})
				.catch(() => undefined);
		}, 2000);
		return () => clearInterval(timer);
	}, [waiting, refresh]);

	async function act(body: Record<string, string>) {
		setBusy(true);
		setError(null);
		try {
			const r = await api<{login: LoginState}>('/api/claude/auth', {method: 'POST', body: JSON.stringify(body)});
			setConn((c) => (c ? {...c, login: r.login} : c));
			return true;
		} catch (e) {
			setError((e as Error).message);
			return false;
		} finally {
			setBusy(false);
		}
	}

	const start = (kind: LoginKind) => {
		setJustSignedIn(false);
		void act({action: 'login', kind});
	};

	async function sendCode() {
		if (await act({action: 'code', code})) setCode('');
	}

	async function doLogout() {
		setConfirmLogout(false);
		if (await act({action: 'logout'})) {
			setJustSignedIn(false);
			await refresh();
		}
	}

	const auth = conn?.auth;

	return (
		<section className="rf-panel rf-claude">
			<div className="rf-claude-head">
				<h3>Claude Code</h3>
				{statusTag(conn)}
			</div>
			<p className="rf-muted rf-claude-lead">«Правка словами» работает через Claude Code на этом компьютере и расходует лимиты вашего аккаунта Claude.</p>

			{error ? <InlineNotification kind="error" lowContrast title="Не получилось" subtitle={error} onClose={() => setError(null)} /> : null}
			{justSignedIn && auth?.loggedIn ? <InlineNotification kind="success" lowContrast title="Вход выполнен" subtitle="Claude Code подключён, «Правка словами» готова к работе." onClose={() => setJustSignedIn(false)} /> : null}
			{login.state === 'failed' && !waiting ? <InlineNotification kind="error" lowContrast hideCloseButton title="Вход не завершён" subtitle={login.message} /> : null}

			{!conn ? <InlineLoading description="Спрашиваю Claude Code…" /> : null}

			{conn && !conn.version && conn.slow ? (
				<div className="rf-stack" style={{gap: '0.75rem'}}>
					<p className="rf-claude-copy">
						Claude Code не ответил за минуту. Так бывает, когда компьютер сильно занят, например открыто много окон и сессий Claude Code. Это не значит, что он не установлен: закройте лишние сессии и проверьте ещё раз.
					</p>
					<div className="rf-row">
						<Button kind="tertiary" size="sm" renderIcon={Renew} onClick={() => void refresh(true)}>
							Проверить снова
						</Button>
					</div>
				</div>
			) : null}

			{conn && !conn.version && !conn.slow ? (
				<div className="rf-stack" style={{gap: '0.75rem'}}>
					<p>
						Команда <code>claude</code> не нашлась. Установите Claude Code по <Link href={INSTALL_DOCS} target="_blank" rel="noreferrer" renderIcon={Launch}>инструкции</Link> и перезапустите MG-Studio. Если Claude Code стоит в другом месте, укажите путь в переменной <code>CLAUDE_BIN</code>.
					</p>
					<div className="rf-row">
						<Button kind="tertiary" size="sm" renderIcon={Renew} onClick={() => void refresh(true)}>
							Проверить снова
						</Button>
					</div>
				</div>
			) : null}

			{conn?.version && auth?.loggedIn && !waiting ? (
				<div className="rf-stack" style={{gap: '1rem'}}>
					<dl className="rf-summary rf-claude-account">
						{auth.email ? (
							<>
								<dt>Аккаунт</dt>
								<dd>{auth.email}</dd>
							</>
						) : null}
						<dt>Вход</dt>
						<dd>{METHOD_LABEL[auth.method]}{auth.keySource && auth.method !== 'claude.ai' ? ` (${auth.keySource})` : ''}</dd>
						{auth.plan ? (
							<>
								<dt>Подписка</dt>
								<dd>{PLAN_LABEL[auth.plan] ?? auth.plan}</dd>
							</>
						) : null}
						{auth.org ? (
							<>
								<dt>Организация</dt>
								<dd>{auth.org}</dd>
							</>
						) : null}
						<dt>Версия</dt>
						<dd>{conn.version}</dd>
					</dl>
					<div className="rf-row">
						<Button kind="ghost" size="sm" renderIcon={Renew} onClick={() => void refresh(true)} disabled={busy}>
							Проверить снова
						</Button>
						{auth.method === 'claude.ai' ? (
							<Button kind="danger--tertiary" size="sm" renderIcon={Logout} onClick={() => setConfirmLogout(true)} disabled={busy}>
								Выйти
							</Button>
						) : (
							<span className="rf-muted" style={{fontSize: '0.75rem'}}>
								Этот способ входа настраивается в терминале или в переменных окружения, MG-Studio его не меняет.
							</span>
						)}
					</div>
				</div>
			) : null}

			{conn?.version && !auth && conn.slow && !waiting ? (
				<div className="rf-stack" style={{gap: '0.75rem'}}>
					<p className="rf-claude-copy">Claude Code {conn.version} установлен, но не успел сказать, под каким аккаунтом вошёл: компьютер сильно занят. Проверьте ещё раз через минуту.</p>
					<div className="rf-row">
						<Button kind="tertiary" size="sm" renderIcon={Renew} onClick={() => void refresh(true)}>
							Проверить снова
						</Button>
					</div>
				</div>
			) : null}

			{conn?.version && !auth?.loggedIn && !(conn.slow && !auth) && !waiting ? (
				<div className="rf-stack" style={{gap: '1rem'}}>
					<p className="rf-claude-copy">
						Войдите аккаунтом Claude. В браузере откроется claude.ai: там можно нажать <strong>Continue with Google</strong> или войти по почте. Пароль и ключи MG-Studio не видит.
					</p>
					<div className="rf-row">
						<Button renderIcon={Login} onClick={() => start('claudeai')} disabled={busy}>
							Войти через claude.ai
						</Button>
						<Button kind="ghost" onClick={() => start('console')} disabled={busy}>
							Войти через Anthropic Console
						</Button>
					</div>
					<p className="rf-muted" style={{fontSize: '0.75rem'}}>
						claude.ai подходит для подписок Pro и Max. Console списывает оплату по API. Ключ <code>ANTHROPIC_API_KEY</code> и токен из <code>claude setup-token</code> тоже работают, но задаются в терминале.
					</p>
				</div>
			) : null}

			{waiting ? (
				<div className="rf-stack" style={{gap: '1rem'}}>
					<ol className="rf-claude-steps">
						<li>
							<span>Откройте страницу входа. Обычно браузер открывает её сам.</span>
							{login.url ? (
								<Button kind="tertiary" size="sm" renderIcon={Launch} href={login.url} target="_blank" rel="noreferrer">
									Открыть {login.kind === 'console' ? 'Anthropic Console' : 'claude.ai'}
								</Button>
							) : (
								<InlineLoading description="Жду ссылку от Claude Code…" />
							)}
						</li>
						<li>
							<span>Войдите: «Continue with Google» или почта.</span>
						</li>
						<li>
							<span>Если страница показала код, вставьте его сюда.</span>
							<form
								className="rf-row rf-claude-code"
								onSubmit={(e) => {
									e.preventDefault();
									void sendCode();
								}}
							>
								<TextInput id="claude-code" size="sm" labelText="Код со страницы входа" hideLabel placeholder="Код со страницы входа" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
								<Button type="submit" kind="secondary" size="sm" disabled={busy || code.trim().length < 3}>
									Отправить код
								</Button>
							</form>
						</li>
					</ol>
					<div className="rf-row" style={{justifyContent: 'space-between'}}>
						<InlineLoading description={login.codeSent ? 'Код отправлен, проверяю…' : 'Жду, пока вы войдёте в браузере…'} />
						<Button kind="ghost" size="sm" onClick={() => void act({action: 'cancel'})} disabled={busy}>
							Отменить вход
						</Button>
					</div>
				</div>
			) : null}

			<Modal
				open={confirmLogout}
				danger
				size="xs"
				modalHeading="Выйти из Claude Code?"
				primaryButtonText="Выйти"
				secondaryButtonText="Остаться"
				onRequestClose={() => setConfirmLogout(false)}
				onRequestSubmit={() => void doLogout()}
			>
				<p>Claude Code на этом компьютере забудет аккаунт {auth?.email ?? ''}. Это касается и терминала. «Правка словами» не будет работать, пока вы не войдёте снова.</p>
			</Modal>
		</section>
	);
}
