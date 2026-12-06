import {guard} from '@/lib/server/guard';
import {serveFile} from '@/lib/server/serve';
import {staticPath} from '@/lib/server/static';

/** staticFile() for the preview player: /api/static/p/<slug>/base.mp4 → projects/<slug>/base.mp4 (see lib/server/static.ts). */
export async function GET(request: Request, {params}: {params: Promise<{path: string[]}>}) {
	const denied = guard(request);
	if (denied) return denied;
	const {path} = await params;
	const full = staticPath(path.map((p) => decodeURIComponent(p)));
	if (!full) return new Response('forbidden', {status: 403});
	return serveFile(request, full);
}
