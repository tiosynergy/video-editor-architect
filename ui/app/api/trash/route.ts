import {errorResponse, guard} from '@/lib/server/guard';
import {listTrash} from '@/lib/server/trash';

export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		const entries = listTrash();
		return Response.json({entries, bytes: entries.reduce((s, e) => s + e.bytes, 0)});
	} catch (error) {
		return errorResponse(error, 500);
	}
}
