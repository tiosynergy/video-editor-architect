import {errorResponse, guard} from '@/lib/server/guard';
import {installSkill, listSkills, removeSkill, setSkillEnabled} from '@/lib/server/skills';

/** The skills Claude Code sees from this repository: the project's own and the creator's personal ones. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		return Response.json(listSkills());
	} catch (e) {
		return errorResponse(e, 500);
	}
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/**
 * {action: "install", owner, repo, sha, dir} (what the preview showed) · {action: "toggle", name, enabled} ·
 * {action: "remove", name}. Every answer carries the fresh list.
 */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json()) as Record<string, unknown>;
		switch (body.action) {
			case 'install': {
				const {name} = await installSkill({owner: str(body.owner), repo: str(body.repo), sha: str(body.sha), dir: str(body.dir)});
				return Response.json({...listSkills(), installed: name});
			}
			case 'toggle':
				setSkillEnabled(str(body.name), body.enabled === true);
				return Response.json(listSkills());
			case 'remove': {
				const {movedTo} = removeSkill(str(body.name));
				return Response.json({...listSkills(), movedTo});
			}
			default:
				throw new Error('неизвестное действие');
		}
	} catch (e) {
		return errorResponse(e);
	}
}
