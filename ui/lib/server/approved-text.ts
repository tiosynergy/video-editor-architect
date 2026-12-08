import 'server-only';
import {readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {currentApprovedText, type TextFile} from '@/lib/shared/text';

function textFile(path: string): TextFile | null {
	try {
		return {mtimeMs: statSync(path).mtimeMs, text: readFileSync(path, 'utf8')};
	} catch {
		return null;
	}
}

/** The reel's current approved text (see currentApprovedText); null when the proposal is the current text. */
export function approvedTextOf(dir: string): string | null {
	return currentApprovedText({
		proposed: textFile(join(dir, 'proposed-text.md')),
		approved: textFile(join(dir, 'approved-text.txt')),
		edited: textFile(join(dir, 'edited-text-ui.md')),
	});
}
