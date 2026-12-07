import {errorResponse, guard} from '@/lib/server/guard';
import {cancelUpload, parseContentRange, UploadError, uploadStateAfterQueue, writeChunk} from '@/lib/server/uploads';
import {MAX_CHUNK} from '@/lib/shared/upload';

type Ctx = {params: Promise<{id: string}>};

const fail = (error: unknown) =>
	error instanceof UploadError
		? Response.json({error: error.message, ...(error.received !== undefined ? {received: error.received} : {})}, {status: error.status})
		: errorResponse(error, 500);

/** GET → how many bytes the server has (to resume), or the finished file; waits for a running last-chunk check. */
export async function GET(request: Request, ctx: Ctx) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		return Response.json(await uploadStateAfterQueue((await ctx.params).id));
	} catch (error) {
		return fail(error);
	}
}

/** PUT with Content-Range: bytes <start>-<end>/<total> → one chunk; the last one answers with {done}. */
export async function PUT(request: Request, ctx: Ctx) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const {id} = await ctx.params;
		const range = parseContentRange(request.headers.get('content-range'));
		if (!range) throw new UploadError('нет заголовка Content-Range', 400);
		if (range.end - range.start + 1 > MAX_CHUNK) throw new UploadError('кусок файла слишком большой', 413);
		const body = new Uint8Array(await request.arrayBuffer());
		return Response.json(await writeChunk(id, range, body));
	} catch (error) {
		return fail(error);
	}
}

/** DELETE → cancels the upload and removes what was received. */
export async function DELETE(request: Request, ctx: Ctx) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		await cancelUpload((await ctx.params).id);
		return Response.json({ok: true});
	} catch (error) {
		return fail(error);
	}
}
