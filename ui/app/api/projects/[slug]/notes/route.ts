import {slugParam} from '@/lib/server/slug-param';
import {errorResponse, guard} from '@/lib/server/guard';
import {NotesConflictError, readNotes, writeNotes} from '@/lib/server/director-notes';

/**
 * Edits director-notes.json → quitar (US-5.2): elements are removed by their text, so the change survives a new draft.
 * Other keys of the file stay as they were. The director is re-run by the client afterwards.
 * Goes through the same checked, one-at-a-time write as the layer editor (lib/server/director-notes.ts).
 */
export async function POST(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const slug = slugParam((await ctx.params).slug);
		const body = (await request.json()) as {remove?: string; restore?: string};
		const {notes, hash} = readNotes(slug);
		const quitar = Array.isArray(notes.quitar) ? notes.quitar.filter((q): q is string => typeof q === 'string') : [];
		const clean = (s: unknown) => (typeof s === 'string' ? s.trim().slice(0, 200) : '');
		const remove = clean(body.remove);
		const restore = clean(body.restore);
		if (remove && !quitar.includes(remove)) quitar.push(remove);
		const next = restore ? quitar.filter((q) => q !== restore) : quitar;
		await writeNotes(slug, {...notes, quitar: next}, hash);
		return Response.json({quitar: next});
	} catch (error) {
		return errorResponse(error, error instanceof NotesConflictError ? 409 : 400);
	}
}
