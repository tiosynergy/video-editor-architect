import {claudeJob} from '@/lib/server/claude';
import {errorResponse, guard} from '@/lib/server/guard';
import {enqueue} from '@/lib/server/jobs';
import {getProject} from '@/lib/server/projects';

/** POST {text} → a word edit of the latest version through the local Claude Code (/adjust); before v1, of the director's notes. */
export async function POST(request: Request, {params}: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const {slug} = await params;
		const project = getProject(slug);
		if (!project) return Response.json({error: `проект «${slug}» не найден`}, {status: 404});
		const latest = project.versions.at(-1);
		if (latest === undefined && project.checkpoint !== 'direccion') throw new Error('правка словами доступна с этапа режиссуры');
		const {text} = (await request.json()) as {text?: unknown};
		return Response.json({job: enqueue(claudeJob(slug, latest ?? null, typeof text === 'string' ? text : ''))});
	} catch (error) {
		return errorResponse(error);
	}
}
