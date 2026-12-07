import {errorResponse, guard} from '@/lib/server/guard';
import {enqueue} from '@/lib/server/jobs';
import {getProject} from '@/lib/server/projects';
import {applyRun, attachJob, prepareRun, reelSkills, rejectRun} from '@/lib/server/skill-adapters';

/** The reel's «Скиллы» tab: connected skills (and whether they run at this stage), their runs and applied results. */
export async function GET(request: Request, {params}: {params: Promise<{slug: string}>}) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		const {slug} = await params;
		const project = getProject(slug);
		if (!project) return Response.json({error: `проект «${slug}» не найден`}, {status: 404});
		return Response.json(reelSkills(slug, project.checkpoint));
	} catch (e) {
		return errorResponse(e, 500);
	}
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** {action: "run", skill, request} · {action: "apply", run} · {action: "reject", run}. */
export async function POST(request: Request, {params}: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const {slug} = await params;
		const project = getProject(slug);
		if (!project) return Response.json({error: `проект «${slug}» не найден`}, {status: 404});
		const body = (await request.json()) as Record<string, unknown>;
		if (body.action === 'run') {
			const {command, run} = prepareRun(slug, str(body.skill), str(body.request), project.checkpoint);
			const job = enqueue(command);
			attachJob(slug, run.id, job.id);
			return Response.json({...reelSkills(slug, project.checkpoint), job});
		}
		if (body.action === 'apply') applyRun(slug, str(body.run));
		else if (body.action === 'reject') rejectRun(slug, str(body.run));
		else throw new Error('неизвестное действие');
		return Response.json(reelSkills(slug, project.checkpoint));
	} catch (e) {
		return errorResponse(e);
	}
}
