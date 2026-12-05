import {guard, errorResponse} from '@/lib/server/guard';
import {listProjects} from '@/lib/server/projects';
import {repoRoot, rootLooksValid} from '@/lib/server/root';

export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		return Response.json({root: repoRoot(), rootOk: rootLooksValid(), projects: listProjects()});
	} catch (error) {
		return errorResponse(error, 500);
	}
}
