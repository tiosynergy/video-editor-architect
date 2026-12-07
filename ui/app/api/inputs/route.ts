import {existsSync, readdirSync, statSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import {guard} from '@/lib/server/guard';
import {insideRepo, repoRoot} from '@/lib/server/root';
import {VIDEO_EXT} from '@/lib/shared/upload';

/**
 * Raw videos already in the repository, newest first, to pick one without typing a path: input/ (put there by hand)
 * and media/ (uploaded through MG-Studio; its partial uploads in media/.uploads/ are not listed).
 */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	const files = ['input', 'media'].flatMap((folder) => {
		const dir = insideRepo(folder);
		if (!existsSync(dir)) return [];
		return readdirSync(dir, {withFileTypes: true})
			.filter((d) => d.isFile() && VIDEO_EXT.test(d.name))
			.map((d) => {
				const full = join(dir, d.name);
				const st = statSync(full);
				return {name: d.name, path: relative(repoRoot(), full).split(sep).join('/'), bytes: st.size, mtime: st.mtime.toISOString()};
			});
	});
	files.sort((a, b) => b.mtime.localeCompare(a.mtime));
	return Response.json({files});
}
