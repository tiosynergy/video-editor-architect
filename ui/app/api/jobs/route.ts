import {checkCommand} from '@/lib/server/commands';
import {errorResponse, guard} from '@/lib/server/guard';
import {enqueue, listJobs} from '@/lib/server/jobs';

export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	return Response.json({jobs: listJobs()});
}

/** Starts an allowed CLI command: {command: "edit", args: ["--slug", "x", "--draft"], after?: "<job id it waits for>"}. */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json()) as {command?: unknown; args?: unknown; after?: unknown};
		if (typeof body.command !== 'string') throw new Error('нужна команда');
		const args = Array.isArray(body.args) ? body.args.map(String) : [];
		const after = typeof body.after === 'string' ? body.after : undefined;
		return Response.json({job: enqueue(checkCommand(body.command, args), {after})});
	} catch (error) {
		return errorResponse(error);
	}
}
