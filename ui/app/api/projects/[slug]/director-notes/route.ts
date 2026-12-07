import {slugParam} from '@/lib/server/slug-param';
import {errorResponse, guard} from '@/lib/server/guard';
import {NotesConflictError, readNotes, writeNotes} from '@/lib/server/director-notes';

/** GET → {notes, hash}: director-notes.json as it is now ({} and '' when there is none). */
export async function GET(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		const slug = slugParam((await ctx.params).slug);
		return Response.json(readNotes(slug));
	} catch (error) {
		return errorResponse(error);
	}
}

/**
 * PUT {notes, baseHash} → replaces director-notes.json with `notes` if it is still the file read with that hash.
 * 409 when it changed meanwhile; 400 when the notes would stop the director or a job of the reel is running.
 * It does not run the director: the page queues it after a successful write.
 */
export async function PUT(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const slug = slugParam((await ctx.params).slug);
		const body = (await request.json().catch(() => null)) as {notes?: unknown; baseHash?: unknown} | null;
		if (!body || typeof body.notes !== 'object' || body.notes === null || Array.isArray(body.notes)) return Response.json({error: 'нужны заметки режиссёра: {notes: {...}, baseHash}'}, {status: 400});
		if (typeof body.baseHash !== 'string') return Response.json({error: 'нет baseHash: обновите страницу'}, {status: 400});
		return Response.json(await writeNotes(slug, body.notes, body.baseHash));
	} catch (error) {
		return errorResponse(error, error instanceof NotesConflictError ? 409 : 400);
	}
}
