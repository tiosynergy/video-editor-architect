import {slugParam} from '@/lib/server/slug-param';
import {existsSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {checkCommand} from '@/lib/server/commands';
import {errorResponse, guard} from '@/lib/server/guard';
import {enqueue, listJobs} from '@/lib/server/jobs';
import {busyJob, busyMessage} from '@/lib/shared/trash';
import {projectDir, repoRoot} from '@/lib/server/root';
import {onlyDeletions, parseProposedText, replaceScript, TEXT_SAVED} from '@/lib/shared/text';

/** All words of transcript.json in recording order ("" when it cannot be read). */
function spokenText(raw: string): string {
	try {
		const data = JSON.parse(raw) as {palabras?: {t?: unknown}[]};
		return (data.palabras ?? []).map((p) => (typeof p.t === 'string' ? p.t : '')).join(' ');
	} catch {
		return '';
	}
}

/**
 * Approves the text (checkpoint 1), or approves it again after «Вернуться к тексту» (`reopen`). With an edited script, writes edited-text-ui.md (the proposal with only
 * "## Guion" replaced) and passes it to `edit --approve-text`; cuts.ts checks that words were only removed or restored.
 */
export async function POST(request: Request, ctx: {params: Promise<{slug: string}>}) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const slug = slugParam((await ctx.params).slug);
		const dir = projectDir(slug);
		const body = (await request.json()) as {script?: string; reopen?: boolean};
		// The text drives the cut: while a job of the reel runs (it may be reading cuts.json or the base), it waits.
		const running = busyJob(listJobs(), slug);
		if (running) return Response.json({error: busyMessage(slug, running.label)}, {status: 409});
		const reopen = body.reopen === true;
		if (reopen && typeof body.script !== 'string') throw new Error('нет текста: откройте текст заново');
		const args = ['--slug', slug, '--approve-text'];
		let warning: string | null = null;
		if (typeof body.script === 'string') {
			const raw = readFileSync(join(dir, 'proposed-text.md'), 'utf8');
			const proposed = parseProposedText(raw);
			// Text opened again after the director: always passed on, even when it equals the proposal (the approved
			// text it replaces may differ from the proposal, and only cuts.ts --aplicar-texto rebuilds the cut).
			if (reopen || body.script.trim() !== proposed.script.trim()) {
				const allowed = [proposed.script, ...proposed.discarded.map((d) => d.text)].join('\n');
				// Restored phrases go back to their place in time: compare with the whole recording, in order.
				const transcript = join(dir, 'transcript.json');
				const spoken = existsSync(transcript) ? spokenText(readFileSync(transcript, 'utf8')) : '';
				if (!onlyDeletions(proposed.script, body.script) && !onlyDeletions(allowed, body.script) && !(spoken && onlyDeletions(spoken, body.script))) {
					warning = 'В тексте есть слова не из записи. Исправленное написание на том же месте монтаж примет (звук и тайминг останутся от услышанного слова), а новые слова и другой порядок — нет.';
				}
				const file = join(dir, 'edited-text-ui.md');
				writeFileSync(file, replaceScript(raw, body.script));
				args.push(relative(repoRoot(), file).split('\\').join('/'));
			}
		}
		if (args.length === 3) {
			// Approved as proposed: an edited text sent earlier (maybe rejected by cuts.ts) is no longer the reel's text,
			// and the window «Текст» must not show it. It is kept aside, not deleted.
			const pending = join(dir, 'edited-text-ui.md');
			if (existsSync(pending)) renameSync(pending, join(dir, 'edited-text-ui.prev.md'));
		}
		let job;
		try {
			job = enqueue(checkCommand('edit', args));
		} catch (error) {
			// The edited text is on disk: the page keeps it open and offers «Пересобрать» (the same request again).
			if (args.length > 3) throw new Error(`${TEXT_SAVED} ${(error as Error).message}`);
			throw error;
		}
		return Response.json({job, warning});
	} catch (error) {
		return errorResponse(error);
	}
}
