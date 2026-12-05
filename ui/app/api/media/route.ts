import {createReadStream, existsSync, statSync} from 'node:fs';
import {extname} from 'node:path';
import {Readable} from 'node:stream';
import {guard} from '@/lib/server/guard';
import {insideRepo, isInside} from '@/lib/server/root';

const TYPES: Record<string, string> = {'.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8'};

/** Serves outputs under proyectos/ (videos with Range support, contact sheets, reports). Nothing else. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	const rel = new URL(request.url).searchParams.get('path') ?? '';
	let full: string;
	try {
		full = insideRepo(rel);
	} catch {
		return new Response('forbidden', {status: 403});
	}
	const type = TYPES[extname(full).toLowerCase()];
	if (!isInside(insideRepo('proyectos'), full) || !type) return new Response('forbidden', {status: 403});
	if (!existsSync(full)) return new Response('not found', {status: 404});
	const size = statSync(full).size;
	const range = request.headers.get('range');
	const m = range ? /bytes=(\d*)-(\d*)/.exec(range) : null;
	if (m && (m[1] || m[2])) {
		const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
		const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
		if (start > end || start >= size) return new Response(null, {status: 416, headers: {'Content-Range': `bytes */${size}`}});
		const body = Readable.toWeb(createReadStream(full, {start, end})) as ReadableStream;
		return new Response(body, {
			status: 206,
			headers: {'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store'},
		});
	}
	const body = Readable.toWeb(createReadStream(full)) as ReadableStream;
	return new Response(body, {headers: {'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store'}});
}
