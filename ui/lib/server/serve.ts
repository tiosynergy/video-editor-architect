import 'server-only';
import {createReadStream, existsSync, statSync} from 'node:fs';
import {extname} from 'node:path';
import {Readable} from 'node:stream';

/** Content types the UI serves. Anything else is refused (403). */
export const TYPES: Record<string, string> = {
	'.mp4': 'video/mp4',
	'.mov': 'video/quicktime',
	'.webm': 'video/webm',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.svg': 'image/svg+xml',
	'.json': 'application/json; charset=utf-8',
	'.md': 'text/markdown; charset=utf-8',
	'.mp3': 'audio/mpeg',
	'.wav': 'audio/wav',
	'.m4a': 'audio/mp4',
	'.aac': 'audio/aac',
	'.ogg': 'audio/ogg',
	'.ttf': 'font/ttf',
	'.otf': 'font/otf',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
};

export const typeOf = (path: string): string | undefined => TYPES[extname(path).toLowerCase()];

/** Streams a file with HTTP Range support (video seeking). The caller has already checked that the path is allowed. */
export function serveFile(request: Request, full: string): Response {
	const type = typeOf(full);
	if (!type) return new Response('forbidden', {status: 403});
	if (!existsSync(full) || !statSync(full).isFile()) return new Response('not found', {status: 404});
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
