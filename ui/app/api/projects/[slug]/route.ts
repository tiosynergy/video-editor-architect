import {slugParam} from '@/lib/server/slug-param';
import {errorResponse, guard} from '@/lib/server/guard';
import {getProject} from '@/lib/server/projects';
import {BusyFileError, trashReel} from '@/lib/server/trash';

export async function GET(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request);
	if (denied) return denied;
	const slug = slugParam((await ctx.params).slug);
	const project = getProject(slug);
	if (!project) return Response.json({error: `проект «${slug}» не найден`}, {status: 404});
	return Response.json(project);
}

/** Moves the reel folder to projects/_trash (never erases it). The raw video outside projects/ is not touched. */
export async function DELETE(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const slug = slugParam((await ctx.params).slug);
		return Response.json(await trashReel(slug));
	} catch (error) {
		return errorResponse(error, error instanceof BusyFileError ? 423 : 400);
	}
}
