import {readCreator, updateCreator} from '@/lib/server/creator';
import {errorResponse, guard} from '@/lib/server/guard';

export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		return Response.json(readCreator());
	} catch (error) {
		return errorResponse(error, 500);
	}
}

export async function PUT(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		return Response.json(updateCreator(await request.json()));
	} catch (error) {
		return errorResponse(error);
	}
}
