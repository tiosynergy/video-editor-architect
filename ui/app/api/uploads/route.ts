import {errorResponse, guard} from '@/lib/server/guard';
import {createUpload, UploadError} from '@/lib/server/uploads';

/** POST {name, size} → a new upload into media/ (see lib/server/uploads.ts). */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json().catch(() => ({}))) as {name?: unknown; size?: unknown};
		return Response.json(createUpload(body));
	} catch (error) {
		return errorResponse(error, error instanceof UploadError ? error.status : 500);
	}
}
