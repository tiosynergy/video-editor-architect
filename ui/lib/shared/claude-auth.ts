/** How the local Claude Code is signed in: what `claude auth status --json` says, in words for the Settings page. */
export type AuthMethod = 'claude.ai' | 'api_key' | 'oauth_token' | 'api_key_helper' | 'third_party' | 'none';

export type ClaudeAuth = {
	loggedIn: boolean;
	method: AuthMethod;
	email: string | null;
	org: string | null;
	plan: string | null;
	/** Where an API key comes from (ANTHROPIC_API_KEY, apiKeyHelper…): the name only, never the key. */
	keySource: string | null;
};

/** The sign-in started from the Settings page (`claude auth login`), as the page sees it. */
export type LoginState =
	| {state: 'idle'}
	| {state: 'waiting'; kind: LoginKind; url: string | null; codeSent: boolean; startedAt: number}
	| {state: 'done'; at: number}
	| {state: 'failed'; message: string; at: number};

export type LoginKind = 'claudeai' | 'console';

export type ClaudeConnection = {
	/** `claude --version`, or null when Claude Code is not installed / not on PATH. */
	version: string | null;
	auth: ClaudeAuth | null;
	login: LoginState;
	/**
	 * Claude Code did not answer in time (it can take tens of seconds to start on a busy computer). Then a null version
	 * or auth means "unknown", not "not installed" / "signed out".
	 */
	slow: boolean;
};

export const METHOD_LABEL: Record<AuthMethod, string> = {
	'claude.ai': 'аккаунт Claude (claude.ai)',
	api_key: 'API-ключ Anthropic',
	oauth_token: 'долгоживущий токен (claude setup-token)',
	api_key_helper: 'apiKeyHelper из настроек Claude Code',
	third_party: 'Bedrock, Vertex или шлюз',
	none: 'не подключён',
};

export const PLAN_LABEL: Record<string, string> = {pro: 'Pro', max: 'Max', team: 'Team', enterprise: 'Enterprise', free: 'Free'};

const METHODS = new Set<AuthMethod>(['claude.ai', 'api_key', 'oauth_token', 'api_key_helper', 'third_party', 'none']);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Parses `claude auth status --json` (it exits 1 when nobody is signed in, but still prints the JSON). */
export function parseAuthStatus(raw: string): ClaudeAuth | null {
	const start = raw.indexOf('{');
	const end = raw.lastIndexOf('}');
	if (start < 0 || end < start) return null;
	let o: Record<string, unknown>;
	try {
		o = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
	} catch {
		return null;
	}
	if (typeof o.loggedIn !== 'boolean') return null;
	const method = METHODS.has(o.authMethod as AuthMethod) ? (o.authMethod as AuthMethod) : o.loggedIn ? 'oauth_token' : 'none';
	return {loggedIn: o.loggedIn, method, email: str(o.email), org: str(o.orgName), plan: str(o.subscriptionType), keySource: str(o.apiKeySource)};
}

/** Claude Code answers "Not logged in · Please run /login" when it has no account: the word edit cannot run. */
export const needsLogin = (text: string) => /not logged in|please run \/login|invalid api key|oauth token has expired/i.test(text);

export const LOGIN_HINT = 'Следующий шаг: подключите Claude Code в «Настройках» MG-Studio (кнопка «Войти»).';
