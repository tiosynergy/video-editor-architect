import {listStyles} from '@/lib/server/creator';
import {errorResponse, guard} from '@/lib/server/guard';

export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		return Response.json({styles: listStyles()});
	} catch (error) {
		return errorResponse(error, 500);
	}
}
