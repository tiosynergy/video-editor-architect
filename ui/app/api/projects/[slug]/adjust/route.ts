import {slugParam} from '@/lib/server/slug-param';
import {claudeJob} from '@/lib/server/claude';
import {errorResponse, guard} from '@/lib/server/guard';
import {enqueue} from '@/lib/server/jobs';
import {getProject} from '@/lib/server/projects';

/** POST {text} → a word edit of the latest version through the local Claude Code (/adjust); before v1 (or after the text was approved again), of the director's notes. */
export async function POST(request: Request, {params}: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const slug = slugParam((await params).slug);
		const project = getProject(slug);
		if (!project) return Response.json({error: `проект «${slug}» не найден`}, {status: 404});
		// After the text was approved again the latest version is of the old cut: the edit goes to the new director's notes.
		const target = project.wordEditTarget;
		if (target === null && project.checkpoint !== 'direccion') throw new Error('правка словами доступна с этапа режиссуры');
		const {text} = (await request.json()) as {text?: unknown};
		return Response.json({job: enqueue(claudeJob(slug, target, typeof text === 'string' ? text : ''))});
	} catch (error) {
		return errorResponse(error);
	}
}
