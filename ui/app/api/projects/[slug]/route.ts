import {guard} from '@/lib/server/guard';
import {getProject} from '@/lib/server/projects';

export async function GET(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request);
	if (denied) return denied;
	const {slug} = await ctx.params;
	const project = getProject(slug);
	if (!project) return Response.json({error: `проект «${slug}» не найден`}, {status: 404});
	return Response.json(project);
}
