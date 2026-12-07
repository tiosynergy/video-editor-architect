import {forgetVersion, probeVersion} from '@/lib/server/claude';
import {authProbe, loginState} from '@/lib/server/claude-auth';
import {guard} from '@/lib/server/guard';
import type {ClaudeConnection} from '@/lib/shared/claude-auth';

/**
 * Is Claude Code installed here, and who is it signed in as? Names only: no key or token ever leaves the CLI.
 * Both questions run at once (each start of Claude Code can take tens of seconds). `?fresh=1` («Проверить снова»)
 * asks for the version again instead of using the remembered one.
 */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	if (new URL(request.url).searchParams.get('fresh') === '1') forgetVersion();
	const [v, a] = await Promise.all([probeVersion(), authProbe()]);
	const body: ClaudeConnection = {version: v.version, auth: v.version ? a.auth : null, login: loginState(), slow: v.timedOut || (Boolean(v.version) && a.timedOut)};
	return Response.json(body);
}
