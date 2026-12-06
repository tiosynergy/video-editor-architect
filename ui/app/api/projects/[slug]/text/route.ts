import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {checkCommand} from '@/lib/server/commands';
import {errorResponse, guard} from '@/lib/server/guard';
import {enqueue} from '@/lib/server/jobs';
import {projectDir, repoRoot} from '@/lib/server/root';
import {onlyDeletions, parseProposedText, replaceScript} from '@/lib/shared/texto';

/**
 * Approves the text (checkpoint 1). With an edited script, writes texto-editado-ui.md (the proposal with only
 * "## Guion" replaced) and passes it to `edit --approve-text`; cortes.ts checks that words were only removed or restored.
 */
/** All words of transcripcion.json in recording order ("" when it cannot be read). */
function spokenText(raw: string): string {
	try {
		const data = JSON.parse(raw) as {palabras?: {t?: unknown}[]};
		return (data.palabras ?? []).map((p) => (typeof p.t === 'string' ? p.t : '')).join(' ');
	} catch {
		return '';
	}
}

export async function POST(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const {slug} = await ctx.params;
		const dir = projectDir(slug);
		const body = (await request.json()) as {script?: string};
		const args = ['--slug', slug, '--approve-text'];
		let warning: string | null = null;
		if (typeof body.script === 'string') {
			const raw = readFileSync(join(dir, 'texto-propuesto.md'), 'utf8');
			const proposed = parseProposedText(raw);
			if (body.script.trim() !== proposed.script.trim()) {
				const allowed = [proposed.script, ...proposed.discarded.map((d) => d.text)].join('\n');
				// Restored phrases go back to their place in time: compare with the whole recording, in order.
				const transcript = join(dir, 'transcripcion.json');
				const spoken = existsSync(transcript) ? spokenText(readFileSync(transcript, 'utf8')) : '';
				if (!onlyDeletions(proposed.script, body.script) && !onlyDeletions(allowed, body.script) && !(spoken && onlyDeletions(spoken, body.script))) {
					warning = 'В тексте есть слова не из записи или другой порядок: cortes.ts может отказаться применять его.';
				}
				const file = join(dir, 'texto-editado-ui.md');
				writeFileSync(file, replaceScript(raw, body.script));
				args.push(relative(repoRoot(), file).split('\\').join('/'));
			}
		}
		const job = enqueue(checkCommand('edit', args));
		return Response.json({job, warning});
	} catch (error) {
		return errorResponse(error);
	}
}
