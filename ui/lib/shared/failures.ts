import {SLUG_CUERPO} from '../../../tools/lib/slug.ts';
import type {StageRecord} from './types';

/** Seconds after a stage ends in which its CLI may still write to failures.log. */
const SLACK_S = 5;
const MAX_MESSAGES = 5;
/** projects/<slug>/ or projects\\<slug>\\ inside a message (a slug in any language: tools/lib/slug.ts). */
const PROJECT_DIR = new RegExp(`projects[/\\\\](${SLUG_CUERPO})[/\\\\]`, 'gu');

/**
 * failures.log has one line per failure: `<ISO time> {"mensaje": …}`. It does not name the project, so a line
 * belongs to a project when it falls inside the failed stage's run (edit.json → etapas) or names projects/<slug>/.
 */
export function failureMessages(logText: string, slug: string, stage: StageRecord | undefined): string[] {
	const from = stage ? Date.parse(stage.inicio) : NaN;
	const to = Number.isFinite(from) && stage ? from + (stage.duracion_s + SLACK_S) * 1000 : NaN;
	const out: string[] = [];
	for (const line of logText.split('\n')) {
		const space = line.indexOf(' ');
		if (space < 0) continue;
		const at = Date.parse(line.slice(0, space));
		if (!Number.isFinite(at)) continue;
		let message: string;
		try {
			const body = JSON.parse(line.slice(space + 1)) as {mensaje?: unknown};
			message = typeof body.mensaje === 'string' ? body.mensaje : '';
		} catch {
			continue;
		}
		if (!message) continue;
		// Jobs of different reels can run at the same time: a line that names another reel's folder is never ours.
		const named = [...message.matchAll(PROJECT_DIR)].map((m) => m[1]);
		if (named.some((n) => n !== slug)) continue;
		const inStage = Number.isFinite(from) && at >= from && at <= to;
		const names = named.includes(slug);
		if (inStage || (names && (!Number.isFinite(from) || at >= from))) out.push(message);
	}
	return out.slice(-MAX_MESSAGES);
}
