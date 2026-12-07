import {claudeVersion} from '@/lib/server/claude';
import {authStatus, loginState} from '@/lib/server/claude-auth';
import {guard} from '@/lib/server/guard';
import type {ClaudeConnection} from '@/lib/shared/claude-auth';

/** Is Claude Code installed here, and who is it signed in as? Names only: no key or token ever leaves the CLI. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	const version = await claudeVersion();
	const body: ClaudeConnection = {version, auth: version ? await authStatus() : null, login: loginState()};
	return Response.json(body);
}
