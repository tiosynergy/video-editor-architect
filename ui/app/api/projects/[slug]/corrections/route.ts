import {slugParam} from '@/lib/server/slug-param';
import {errorResponse, guard} from '@/lib/server/guard';
import {addCorrection, readProjectCorrections} from '@/lib/server/vocabulary';

/** GET → {correcciones}: the reel's own spelling corrections (projects/<slug>/corrections.json). */
export async function GET(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		return Response.json({correcciones: readProjectCorrections(slugParam((await ctx.params).slug))});
	} catch (error) {
		return errorResponse(error);
	}
}

/**
 * POST {from, heard?, to, remember} → «Исправить слово»: `from` (as whisper wrote it) is spelled `to` in this reel, and with
 * `remember` in the creator's dictionary too. It changes no text and runs nothing: the page edits the script itself.
 */
export async function POST(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const slug = slugParam((await ctx.params).slug);
		const body = (await request.json().catch(() => null)) as {from?: unknown; heard?: unknown; to?: unknown; remember?: unknown} | null;
		if (!body || typeof body.from !== 'string' || typeof body.to !== 'string') return Response.json({error: 'нужно {from, to}: как распознано и как правильно'}, {status: 400});
		return Response.json(addCorrection(slug, body.from, body.to, body.remember === true, typeof body.heard === 'string' ? body.heard : undefined));
	} catch (error) {
		return errorResponse(error);
	}
}
