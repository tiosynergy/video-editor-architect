import {errorResponse, guard} from '@/lib/server/guard';
import {BusyFileError, restoreEntry} from '@/lib/server/trash';

/** POST {id} → puts a trash entry back; refuses if a reel or a version file with that name already exists. */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const {id} = (await request.json()) as {id?: unknown};
		if (typeof id !== 'string') throw new Error('нужен id записи корзины');
		return Response.json(await restoreEntry(id));
	} catch (error) {
		return errorResponse(error, error instanceof BusyFileError ? 423 : 400);
	}
}
