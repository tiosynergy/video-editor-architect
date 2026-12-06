import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {errorResponse, guard} from '@/lib/server/guard';
import {projectDir} from '@/lib/server/root';

/**
 * Edits director-notes.json → quitar (US-5.2): elements are removed by their text, so the change survives a new draft.
 * Other keys of the file stay as they were. The director is re-run by the client afterwards.
 */
export async function POST(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const {slug} = await ctx.params;
		const path = join(projectDir(slug), 'director-notes.json');
		const body = (await request.json()) as {remove?: string; restore?: string};
		const notes = (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}) as Record<string, unknown>;
		const quitar = Array.isArray(notes.quitar) ? (notes.quitar as unknown[]).filter((q): q is string => typeof q === 'string') : [];
		const clean = (s: unknown) => (typeof s === 'string' ? s.trim().slice(0, 200) : '');
		const remove = clean(body.remove);
		const restore = clean(body.restore);
		if (remove && !quitar.includes(remove)) quitar.push(remove);
		const next = restore ? quitar.filter((q) => q !== restore) : quitar;
		notes.quitar = next;
		writeFileSync(path, `${JSON.stringify(notes, null, '\t')}\n`);
		return Response.json({quitar: next});
	} catch (error) {
		return errorResponse(error);
	}
}
