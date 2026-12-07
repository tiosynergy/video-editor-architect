import {errorResponse, guard} from '@/lib/server/guard';
import {previewGithub} from '@/lib/server/skills';

/** {url}: reads a GitHub link and returns what would be installed. Writes nothing. */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json()) as {url?: unknown};
		return Response.json(await previewGithub(typeof body.url === 'string' ? body.url : ''));
	} catch (e) {
		return errorResponse(e);
	}
}
