import {keyStatus, removeKey, saveKey} from '@/lib/server/api-keys';
import {errorResponse, guard} from '@/lib/server/guard';

/** Speech-to-text keys: only "есть / нет" goes out; a value only comes in. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	return Response.json(keyStatus());
}

export async function PUT(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json()) as {name?: unknown; value?: unknown};
		saveKey(body.name, body.value);
		return Response.json(keyStatus());
	} catch (error) {
		return errorResponse(error);
	}
}

export async function DELETE(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		removeKey(new URL(request.url).searchParams.get('name'));
		return Response.json(keyStatus());
	} catch (error) {
		return errorResponse(error);
	}
}
