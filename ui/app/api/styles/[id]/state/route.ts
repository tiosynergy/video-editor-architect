import {errorResponse, guard} from '@/lib/server/guard';
import {setStyleState, type StyleState} from '@/lib/server/styles';

/** POST {estado: "aprobado" | "en-prueba" | "descartado"} */
export async function POST(request: Request, {params}: {params: Promise<{id: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const {estado} = (await request.json()) as {estado: StyleState};
		setStyleState((await params).id, estado);
		return Response.json({ok: true});
	} catch (error) {
		return errorResponse(error);
	}
}
