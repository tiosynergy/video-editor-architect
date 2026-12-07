import {slugParam} from '@/lib/server/slug-param';
import {NextResponse} from 'next/server';
import {errorResponse, guard} from '@/lib/server/guard';
import {previewEdl} from '@/lib/server/preview';
import {isValidSlug} from '@/lib/server/root';
import type {PreviewSource} from '@/lib/shared/types';

/** GET ?source=direccion|vN → {source, edl}: the props for the Remotion Player. */
export async function GET(request: Request, {params}: {params: Promise<{slug: string}>}) {
	const denied = guard(request);
	if (denied) return denied;
	const slug = slugParam((await params).slug);
	if (!isValidSlug(slug)) return NextResponse.json({error: 'invalid slug'}, {status: 400});
	const source = (new URL(request.url).searchParams.get('source') ?? '') as PreviewSource;
	if (source !== 'direccion' && !/^v\d+$/.test(source)) return NextResponse.json({error: 'source must be direccion or vN'}, {status: 400});
	try {
		return NextResponse.json({source, edl: await previewEdl(slug, source)});
	} catch (e) {
		return errorResponse(e, 422);
	}
}
