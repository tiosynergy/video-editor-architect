import {errorResponse, guard} from '@/lib/server/guard';
import {emptyTrash} from '@/lib/server/trash';

/** POST {confirm: 'empty'} → erases projects/_trash for good. Without the exact confirmation it does nothing. */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	const body = (await request.json().catch(() => ({}))) as {confirm?: unknown};
	if (body.confirm !== 'empty') return Response.json({error: 'очистка корзины требует подтверждения {confirm: "empty"}'}, {status: 400});
	try {
		return Response.json(await emptyTrash());
	} catch (error) {
		return errorResponse(error, 500);
	}
}
