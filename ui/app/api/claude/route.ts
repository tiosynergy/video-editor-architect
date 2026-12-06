import {claudeVersion} from '@/lib/server/claude';
import {guard} from '@/lib/server/guard';

/** Is Claude Code installed on this machine? {version: "2.x (Claude Code)"} or {version: null}. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	return Response.json({version: await claudeVersion()});
}
