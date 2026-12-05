import {existsSync, readdirSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {guard} from '@/lib/server/guard';
import {insideRepo, repoRoot} from '@/lib/server/root';

const VIDEO = /\.(mp4|mov|m4v|mkv|webm)$/i;

/** Raw videos in entrada/ (the repository's input folder), newest first, to pick one without typing a path. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	const dir = insideRepo('entrada');
	if (!existsSync(dir)) return Response.json({files: []});
	const files = readdirSync(dir)
		.filter((n) => VIDEO.test(n))
		.map((n) => {
			const full = join(dir, n);
			const st = statSync(full);
			return {name: n, path: relative(repoRoot(), full).split('\\').join('/'), bytes: st.size, mtime: st.mtime.toISOString()};
		})
		.sort((a, b) => b.mtime.localeCompare(a.mtime));
	return Response.json({files});
}
