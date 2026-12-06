import 'server-only';
import {readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import type {StageRecord} from '@/lib/shared/types';
import {failureMessages} from '@/lib/shared/failures';
import {repoRoot} from './root';

const MAX_BYTES = 256 * 1024;

/** Messages the CLI wrote to projects/_logs/failures.log for this project's last failed stage. */
export function projectFailureMessages(slug: string, stage: StageRecord | undefined): string[] {
	const file = join(repoRoot(), 'projects', '_logs', 'failures.log');
	let text: string;
	try {
		const size = statSync(file).size;
		const all = readFileSync(file, 'utf8');
		text = size > MAX_BYTES ? all.slice(-MAX_BYTES) : all;
	} catch {
		return [];
	}
	return failureMessages(text, slug, stage);
}
