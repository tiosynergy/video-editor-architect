import {slugParam} from '@/lib/server/slug-param';
import {errorResponse, guard} from '@/lib/server/guard';
import {BusyFileError, trashVersion, versionTrashPlan} from '@/lib/server/trash';

type Ctx = {params: Promise<{slug: string; version: string}>};

/** GET → the files version N would take to the trash (for the confirmation). */
export async function GET(request: Request, ctx: Ctx) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		const {slug: rawSlug, version} = await ctx.params;
		const slug = slugParam(rawSlug);
		const plan = versionTrashPlan(slug, Number(version));
		return Response.json({...plan, only: plan.versions.length <= 1});
	} catch (error) {
		return errorResponse(error);
	}
}

/** DELETE → moves edit-vN.json, its videos and qa/vN to projects/_trash. The only version left cannot go. */
export async function DELETE(request: Request, ctx: Ctx) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const {slug: rawSlug, version} = await ctx.params;
		const slug = slugParam(rawSlug);
		return Response.json(await trashVersion(slug, Number(version)));
	} catch (error) {
		return errorResponse(error, error instanceof BusyFileError ? 423 : 400);
	}
}
