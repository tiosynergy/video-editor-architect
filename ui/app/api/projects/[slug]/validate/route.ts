import {slugParam} from '@/lib/server/slug-param';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {guard} from '@/lib/server/guard';
import {runAndCollect} from '@/lib/server/jobs';
import {projectDir} from '@/lib/server/root';
import {parseValidation} from '@/lib/shared/validation';

/** Runs `validate --json` on edit-vN.json and returns findings with a time when the place names one. */
export async function GET(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request);
	if (denied) return denied;
	const slug = slugParam((await ctx.params).slug);
	const version = Number(new URL(request.url).searchParams.get('version'));
	if (!Number.isInteger(version) || version < 1) return Response.json({error: 'нужна версия'}, {status: 400});
	const file = join(projectDir(slug), `edit-v${version}.json`);
	if (!existsSync(file)) return Response.json({error: `нет edit-v${version}.json`}, {status: 404});
	const r = await runAndCollect('validate', [`projects/${slug}/edit-v${version}.json`, '--json']);
	return Response.json(parseValidation(version, r.code, r.stdout, r.stderr));
}
