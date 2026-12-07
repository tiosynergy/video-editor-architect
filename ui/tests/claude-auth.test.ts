import {describe, expect, it} from 'vitest';
import {claudeLines} from '@/lib/server/claude';
import {cleanCode, failureText, LOGIN_ARGS, loginUrl} from '@/lib/server/claude-auth';
import {LOGIN_HINT, needsLogin, parseAuthStatus} from '@/lib/shared/claude-auth';

describe('Claude Code sign-in from Settings', () => {
	it('reads `claude auth status --json`, signed in or not', () => {
		expect(parseAuthStatus('{\n  "loggedIn": false,\n  "authMethod": "none",\n  "apiProvider": "firstParty"\n}')).toEqual({loggedIn: false, method: 'none', email: null, org: null, plan: null, keySource: null});
		expect(
			parseAuthStatus(JSON.stringify({loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', email: 'a@b.c', orgId: 'x', orgName: "a@b.c's Organization", subscriptionType: 'max'})),
		).toEqual({loggedIn: true, method: 'claude.ai', email: 'a@b.c', org: "a@b.c's Organization", plan: 'max', keySource: null});
		expect(parseAuthStatus(JSON.stringify({loggedIn: true, authMethod: 'api_key', apiKeySource: 'ANTHROPIC_API_KEY'}))).toMatchObject({method: 'api_key', keySource: 'ANTHROPIC_API_KEY'});
		expect(parseAuthStatus(JSON.stringify({loggedIn: true, authMethod: 'something_new'}))?.method).toBe('oauth_token');
		expect(parseAuthStatus('Not logged in')).toBeNull();
		expect(parseAuthStatus('{"authMethod":"none"}')).toBeNull();
	});

	it('runs only the CLI’s own login, with constant arguments', () => {
		expect(LOGIN_ARGS.claudeai).toEqual(['auth', 'login', '--claudeai']);
		expect(LOGIN_ARGS.console).toEqual(['auth', 'login', '--console']);
	});

	it('shows only real sign-in links', () => {
		const out = "Opening browser to sign in…\nIf the browser didn't open, visit: https://claude.ai/oauth/authorize?code=true&client_id=x&state=y\nPaste code here if prompted > ";
		expect(loginUrl(out)).toBe('https://claude.ai/oauth/authorize?code=true&client_id=x&state=y');
		expect(loginUrl('visit: https://platform.claude.com/oauth/authorize?x=1\n')).toBe('https://platform.claude.com/oauth/authorize?x=1');
		expect(loginUrl('visit: https://evil.example/claude.ai\n')).toBeNull();
		expect(loginUrl('visit: http://claude.ai/oauth\n')).toBeNull();
		expect(loginUrl('no link yet')).toBeNull();
		// stdout split mid-link: wait for the rest instead of keeping a cut link
		expect(loginUrl("visit: https://claude.ai/oauth/authorize?client_id=abc")).toBeNull();
		expect(loginUrl("visit: https://claude.ai/oauth/authorize?client_id=abc&state=y\n")).toBe('https://claude.ai/oauth/authorize?client_id=abc&state=y');
	});

	it('passes on only a code#state, nothing else', () => {
		expect(cleanCode('  abc-DEF_123#st.ate~9 \n')).toBe('abc-DEF_123#st.ate~9');
		expect(cleanCode('abc')).toBeNull();
		expect(cleanCode('abc#def\n/logout')).toBeNull();
		expect(cleanCode('a&b#c')).toBeNull();
		expect(cleanCode(`${'a'.repeat(2000)}#b`)).toBeNull();
	});

	it('keeps the CLI’s failure short and readable', () => {
		expect(failureText('\u001b[31mLogin failed: OAuth error\u001b[0m\nsome detail\n')).toBe('Login failed: OAuth error');
		expect(failureText('boom\n')).toBe('boom');
		expect(failureText('')).toMatch(/не завершил/);
	});

	it('points a failed word edit to Settings when Claude Code is signed out', () => {
		expect(needsLogin('Not logged in · Please run /login')).toBe(true);
		expect(needsLogin('Стикер ниже на 100 px')).toBe(false);
		expect(claudeLines(JSON.stringify({type: 'result', is_error: true, result: 'Not logged in · Please run /login'}))).toEqual(['Итог (ошибка):', 'Not logged in · Please run /login', LOGIN_HINT]);
		expect(claudeLines(JSON.stringify({type: 'result', is_error: false, result: 'готово'}))).toEqual(['Итог:', 'готово']);
	});
});
