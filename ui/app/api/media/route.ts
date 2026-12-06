import {guard} from '@/lib/server/guard';
import {insideRepo, isInside} from '@/lib/server/root';
import {serveFile} from '@/lib/server/serve';

/** Serves outputs under projects/ (videos with Range support, contact sheets, reports). Nothing else. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	const rel = new URL(request.url).searchParams.get('path') ?? '';
	let full: string;
	try {
		full = insideRepo(rel);
	} catch {
		return new Response('forbidden', {status: 403});
	}
	if (!isInside(insideRepo('projects'), full)) return new Response('forbidden', {status: 403});
	return serveFile(request, full);
}
