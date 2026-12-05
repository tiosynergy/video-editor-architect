import {guard} from '@/lib/server/guard';
import {cancelJob, getJob} from '@/lib/server/jobs';

export async function GET(request: Request, ctx: {params: Promise<{id: string}>}) {
	const denied = guard(request);
	if (denied) return denied;
	const {id} = await ctx.params;
	const job = getJob(id);
	return job ? Response.json(job) : Response.json({error: 'задача не найдена'}, {status: 404});
}

export async function DELETE(request: Request, ctx: {params: Promise<{id: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	const {id} = await ctx.params;
	return Response.json({cancelled: cancelJob(id)});
}
