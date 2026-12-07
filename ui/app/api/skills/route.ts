import {errorResponse, guard} from '@/lib/server/guard';
import {installSkills, listSkills, removeSkill, restoreSkill, setSkillEnabled} from '@/lib/server/skills';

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
 * {action: "install", owner, repo, sha, dirs: [...]} (what the preview showed) · {action: "toggle", name, enabled} ·
 * {action: "remove", name} · {action: "restore", id}. Every answer carries the fresh list.
 */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json()) as Record<string, unknown>;
		switch (body.action) {
			case 'install': {
				const dirs = Array.isArray(body.dirs) ? body.dirs.map(str) : [str(body.dir)];
				const result = await installSkills({owner: str(body.owner), repo: str(body.repo), sha: str(body.sha), dirs});
				return Response.json({...listSkills(), ...result});
			}
			case 'toggle':
				setSkillEnabled(str(body.name), body.enabled === true);
				return Response.json(listSkills());
			case 'remove': {
				const {movedTo} = removeSkill(str(body.name));
				return Response.json({...listSkills(), movedTo});
			}
			case 'restore': {
				const {name} = restoreSkill(str(body.id));
				return Response.json({...listSkills(), restored: name});
			}
			default:
				throw new Error('неизвестное действие');
		}
	} catch (e) {
		return errorResponse(e);
	}
}
