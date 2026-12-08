import {mkdtempSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {approvedTextOf} from '@/lib/server/approved-text';
import {currentApprovedText} from '@/lib/shared/text';

const PROPOSED = '## Текст\n\nНовый текст после перезапуска.\n\n## Отброшенные фразы\n';
const EDITED = '## Текст\n\nТекст, который только что отправили.\n\n## Отброшенные фразы\n';

/** A reel folder with the given files written at the given seconds (later = newer). */
function reel(files: Partial<Record<'proposed-text.md' | 'approved-text.txt' | 'edited-text-ui.md', [string, number]>>): string {
	const dir = mkdtempSync(join(tmpdir(), 'mg-approved-'));
	for (const [name, [text, at]] of Object.entries(files)) {
		const path = join(dir, name);
		writeFileSync(path, text);
		const t = new Date(Date.UTC(2026, 11, 8, 12, 0, at));
		utimesSync(path, t, t);
	}
	return dir;
}

describe('the window «Текст» shows only the current text', () => {
	it('after the editing starts over, an approval from the earlier run is stale: the new proposal is the text', () => {
		expect(approvedTextOf(reel({'approved-text.txt': ['Старый текст.\n', 1], 'edited-text-ui.md': [EDITED, 0], 'proposed-text.md': [PROPOSED, 5]}))).toBeNull();
	});

	it('a text just sent to the rebuild shows at once, before cuts.ts writes it as approved', () => {
		expect(approvedTextOf(reel({'proposed-text.md': [PROPOSED, 0], 'approved-text.txt': ['Старый текст.\n', 1], 'edited-text-ui.md': [EDITED, 5]}))).toBe('Текст, который только что отправили.');
	});

	it('once cuts.ts applied it, the approved text (one phrase per line) is the text', () => {
		expect(approvedTextOf(reel({'proposed-text.md': [PROPOSED, 0], 'edited-text-ui.md': [EDITED, 5], 'approved-text.txt': ['Текст, который\n', 6]}))).toBe('Текст, который\n');
	});

	it('no approval yet, or approved as proposed: null (the proposal is the text)', () => {
		expect(approvedTextOf(reel({'proposed-text.md': [PROPOSED, 0]}))).toBeNull();
		expect(approvedTextOf(reel({}))).toBeNull();
	});

	it('ties go to the approved text, then to the edited one; empty files do not count', () => {
		const at = (mtimeMs: number, text: string) => ({mtimeMs, text});
		expect(currentApprovedText({proposed: at(1, PROPOSED), approved: at(1, 'А.'), edited: at(1, EDITED)})).toBe('А.');
		expect(currentApprovedText({proposed: at(1, PROPOSED), approved: null, edited: at(1, EDITED)})).toBe('Текст, который только что отправили.');
		expect(currentApprovedText({proposed: at(0, PROPOSED), approved: at(2, '  \n'), edited: null})).toBeNull();
		expect(currentApprovedText({proposed: at(0, PROPOSED), approved: at(1, 'А.'), edited: at(2, '## Текст\n\n')})).toBe('А.');
	});
});
