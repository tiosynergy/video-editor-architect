import {errorResponse, guard} from '@/lib/server/guard';
import {readStyleForm, updateStyle} from '@/lib/server/styles';
import {DEFAULT_FORM, type StyleForm} from '@/lib/shared/style';

export async function GET(request: Request, {params}: {params: Promise<{id: string}>}) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		return Response.json(readStyleForm((await params).id));
	} catch (error) {
		return errorResponse(error, 404);
	}
}

export async function PUT(request: Request, {params}: {params: Promise<{id: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json()) as Partial<StyleForm>;
		return Response.json(updateStyle((await params).id, {...DEFAULT_FORM, ...body}));
	} catch (error) {
		return errorResponse(error);
	}
}
