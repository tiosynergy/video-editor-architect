import {listStyles} from '@/lib/server/creator';
import {errorResponse, guard} from '@/lib/server/guard';
import {createStyle} from '@/lib/server/styles';
import {DEFAULT_FORM, type StyleForm} from '@/lib/shared/style';

export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		return Response.json({styles: listStyles()});
	} catch (error) {
		return errorResponse(error, 500);
	}
}

/** Creates style/styles/<id>/ "en-prueba" from the wizard (see lib/server/styles.ts). */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json()) as Partial<StyleForm>;
		return Response.json(createStyle({...DEFAULT_FORM, ...body}), {status: 201});
	} catch (error) {
		return errorResponse(error);
	}
}
