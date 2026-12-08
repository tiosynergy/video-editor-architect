import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {archivedTitle, pendingBlocksText, placeRestored, reopenWarning, secondsOf} from '@/lib/shared/text';

// The recording of a real reel: the second sentence was a retake, thrown out automatically.
const SPOKEN = 'А що якщо ти не втратила бажання, а просто не хочеш того, чого хотіла раніше? Те, що раніше не мотивує. Те, що раніше мотивувало, більше не відвукається. старі тілі не надихають. поки немає.'.split(' ');
const SCRIPT = 'А що якщо ти не втратила бажання, а просто не хочеш того, чого хотіла раніше?\n\nТе, що раніше мотивувало, більше не відвукається.\n\nстарі тілі не надихають.\n\nпоки немає.';
const PHRASE = 'Те, що раніше не мотивує.';

describe('placeRestored — a thrown-out phrase goes back where it was said', () => {
	it('lands between the sentence before it and the retake after it, though both start with the same words', () => {
		expect(placeRestored(SCRIPT, PHRASE, SPOKEN)).toBe(
			'А що якщо ти не втратила бажання, а просто не хочеш того, чого хотіла раніше?\n\nТе, що раніше не мотивує.\n\nТе, що раніше мотивувало, більше не відвукається.\n\nстарі тілі не надихають.\n\nпоки немає.',
		);
	});

	it('the approved text has one phrase per line: it goes on its own line in the same place, spelling fixes and all', () => {
		const approved = `${SCRIPT.split('\n\n').join('\n').replace('відвукається', 'відгукається').replace('тілі', 'цілі')}\n`;
		expect(placeRestored(approved, PHRASE, SPOKEN)).toBe(
			'А що якщо ти не втратила бажання, а просто не хочеш того, чого хотіла раніше?\nТе, що раніше не мотивує.\nТе, що раніше мотивувало, більше не відгукається.\nстарі цілі не надихають.\nпоки немає.',
		);
	});

	it('a phrase said after the whole script goes at the end', () => {
		const short = 'А що якщо ти не втратила бажання, а просто не хочеш того, чого хотіла раніше?';
		expect(placeRestored(short, 'поки немає.', SPOKEN)).toBe(`${short}\nпоки немає.`);
		expect(placeRestored(`${short}\n\nТе, що раніше мотивувало, більше не відвукається.`, 'поки немає.', SPOKEN)?.endsWith('\n\nпоки немає.')).toBe(true);
	});

	it('a paragraph whose spelling was fixed is still found by its first words', () => {
		const fixed = SCRIPT.replace('відвукається', 'відгукується');
		expect(placeRestored(fixed, PHRASE, SPOKEN)?.split('\n\n')[1]).toBe(PHRASE);
	});

	it('null when the phrase is not in the recording or the script cannot be followed', () => {
		expect(placeRestored(SCRIPT, 'Цього ніхто не казав.', SPOKEN)).toBeNull();
		expect(placeRestored('Зовсім інший текст.', PHRASE, SPOKEN)).toBeNull();
	});
});

describe('texts of «Вернуться к тексту»', () => {
	it('names the versions that stay', () => {
		expect(reopenWarning(4)).toBe('Текст откроется для правки. После утверждения рилс пересоберётся: режиссура — заново, версии v1–v4 сохранятся и останутся доступны.');
		expect(reopenWarning(1)).toMatch(/версия v1 сохранится/);
		expect(reopenWarning(undefined)).toBe('Текст откроется для правки. После утверждения рилс пересоберётся: режиссура — заново.');
	});

	it('the «до правки текста» tooltip says where the old base is', () => {
		expect(archivedTitle({archive: 'b2', date: null})).toBe('Собрана на прежнем тексте. Её база хранится в bases/b2: версия открывается и рендерится как раньше.');
		expect(archivedTitle({archive: 'b1', date: '2026-12-07T10:00:00Z'})).toMatch(/^Собрана на прежнем тексте; текст поменяли .*2026.*bases\/b1/);
	});
});

const g = globalThis as unknown as {__mgStudioJobs?: unknown};

/** A fake repository with one reel past the director; its "tsx" only waits. */
function fakeRepo(): string {
	const root = mkdtempSync(join(tmpdir(), 'mg-text-'));
	mkdirSync(join(root, 'node_modules', 'tsx', 'dist'), {recursive: true});
	writeFileSync(join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'setTimeout(() => {}, 5000);\n');
	const reel = join(root, 'projects', 'r1');
	mkdirSync(join(reel, 'bases', 'b1'), {recursive: true});
	writeFileSync(join(reel, 'proposed-text.md'), `# Предлагаемый текст · r1\n\n## Текст\n\n${SCRIPT}\n\n## Отброшенные фразы\n\n1. «${PHRASE}» (8.84 s–10.20 s) — повторный дубль.\n`);
	writeFileSync(join(reel, 'transcript.json'), JSON.stringify({palabras: SPOKEN.map((t) => ({t}))}));
	writeFileSync(join(reel, 'edit-v1.json'), JSON.stringify({base: 'p/r1/bases/b1/base.mp4'}));
	writeFileSync(join(reel, 'edit-v2.json'), JSON.stringify({base: 'p/r1/base.mp4'}));
	writeFileSync(join(reel, 'bases', 'b1', 'archive.json'), JSON.stringify({creado_en: '2026-12-07T10:00:00.000Z'}));
	return root;
}

describe('POST /api/projects/[slug]/text with reopen', () => {
	let root: string;
	beforeEach(() => {
		root = fakeRepo();
		process.env.REEL_ROOT = root;
		delete g.__mgStudioJobs;
		vi.resetModules();
	});
	afterEach(async () => {
		const jobs = await import('@/lib/server/jobs');
		for (const j of jobs.listJobs()) jobs.cancelJob(j.id);
		delete g.__mgStudioJobs;
		delete process.env.REEL_ROOT;
	});

	const post = async (body: unknown) => {
		const {POST} = await import('@/app/api/projects/[slug]/text/route');
		const res = await POST(new Request('http://127.0.0.1:3000/api/projects/r1/text', {method: 'POST', headers: {host: '127.0.0.1:3000'}, body: JSON.stringify(body)}), {params: Promise.resolve({slug: 'r1'})});
		return {status: res.status, json: (await res.json()) as {job?: {args: string[]}; error?: string; warning?: string | null}};
	};

	it('writes the text and approves it again, even when it equals the proposal', async () => {
		const r = await post({script: SCRIPT, reopen: true});
		expect(r.status).toBe(200);
		expect(r.json.job?.args).toEqual(['--slug', 'r1', '--approve-text', 'projects/r1/edited-text-ui.md']);
		expect(readFileSync(join(root, 'projects', 'r1', 'edited-text-ui.md'), 'utf8')).toContain(SCRIPT);
	});

	it('approving the unchanged proposal sets aside an edited text sent before (cuts.ts may have rejected it)', async () => {
		const reel = join(root, 'projects', 'r1');
		writeFileSync(join(reel, 'edited-text-ui.md'), '## Текст\n\nСлова не из записи.\n');
		const r = await post({script: SCRIPT});
		expect(r.json.job?.args).toEqual(['--slug', 'r1', '--approve-text']);
		expect(existsSync(join(reel, 'edited-text-ui.md'))).toBe(false);
		expect(readFileSync(join(reel, 'edited-text-ui.prev.md'), 'utf8')).toContain('Слова не из записи.');
		const {getProject} = await import('@/lib/server/projects');
		expect(getProject('r1')?.approvedText).toBeNull();
	});

	it('a restored phrase in its place passes without a warning', async () => {
		const r = await post({script: placeRestored(SCRIPT, PHRASE, SPOKEN), reopen: true});
		expect(r.status).toBe(200);
		expect(r.json.warning).toBeNull();
	});

	it('refuses while a job of the reel runs, and without a text', async () => {
		expect((await post({script: SCRIPT, reopen: true})).status).toBe(200);
		const busy = await post({script: SCRIPT, reopen: true});
		expect(busy.status).toBe(409);
		expect(busy.json.error).toMatch(/Монтаж/);
		const jobs = await import('@/lib/server/jobs');
		for (const j of jobs.listJobs()) jobs.cancelJob(j.id);
		expect((await post({reopen: true})).json.error).toMatch(/нет текста/);
	});

	it('a word edit goes to the latest version, and to the director notes once the text was approved again after it', async () => {
		const {getProject} = await import('@/lib/server/projects');
		expect(getProject('r1')?.wordEditTarget).toBe(2);
		// Reopened and approved again: the base was rebuilt, v2 now keeps the old one in bases/b1.
		writeFileSync(join(root, 'projects', 'r1', 'edit-v2.json'), JSON.stringify({base: 'p/r1/bases/b1/base.mp4'}));
		expect(getProject('r1')?.wordEditTarget).toBeNull();
	});

	it('the versions page knows which versions keep an archived base', async () => {
		const {versionBasesOf} = await import('@/lib/server/projects');
		expect(versionBasesOf(join(root, 'projects', 'r1'), [1, 2])).toEqual({'1': {archive: 'b1', date: '2026-12-07T10:00:00.000Z'}});
	});
});

describe('the layers to edit after the text was approved again', () => {
	it('come from the new direction.json, not from the latest version on the archived base; a direction older than the base gives none', async () => {
		const {durationOf, editingLayersOf} = await import('@/lib/server/projects');
		const dir = join(mkdtempSync(join(tmpdir(), 'mg-layers-')), 'r1');
		mkdirSync(dir, {recursive: true});
		writeFileSync(join(dir, 'base.mp4'), Buffer.alloc(2048, 1));
		const card = (texto: string, desde: number) => ({id: 'k1', desde, hasta: desde + 2, texto});
		writeFileSync(join(dir, 'edit-v2.json'), JSON.stringify({base: 'p/r1/base.mp4', duracion_s: 30, tarjetas: [card('Старая', 20)]}));
		expect(editingLayersOf(dir, 'r1', 2).source).toBe('edit-v2.json');

		// The text is approved again: the base is rebuilt, v2 goes to bases/b1, the director runs on the new base.
		writeFileSync(join(dir, 'edit-v2.json'), JSON.stringify({base: 'p/r1/bases/b1/base.mp4', duracion_s: 30, tarjetas: [card('Старая', 20)]}));
		// As tools/director.ts writes it: the length is in ritmo.duracion_s, not at the top.
		writeFileSync(join(dir, 'direction.json'), JSON.stringify({base_huella: {bytes: 2048, sha256: 'x'.repeat(64)}, ritmo: {duracion_s: 22}, tarjetas: [card('Новая', 12)]}));
		const now = editingLayersOf(dir, 'r1', 2);
		expect(now.source).toBe('direction.json');
		expect(durationOf(now.edl)).toBe(22);
		expect(durationOf({duracion_s: 30})).toBe(30);
		expect(now.edl?.tarjetas?.[0].texto).toBe('Новая');

		// The director has not run yet: its direction.json is of the old base (another size) → no layers to edit.
		writeFileSync(join(dir, 'direction.json'), JSON.stringify({base_huella: {bytes: 4096, sha256: 'x'.repeat(64)}, duracion_s: 30, tarjetas: [card('Старая', 20)]}));
		expect(editingLayersOf(dir, 'r1', 2)).toEqual({edl: null, source: null});
	});
});

describe('placeRestored — a phrase said twice goes back as the take that was picked', () => {
	// Recording: A, B, A (a retake of A, thrown out), C. The script kept A, B, C.
	const spoken = 'Перша фраза. Друга фраза. Перша фраза. Третя фраза.'.split(' ');
	const starts = [0.5, 1.0, 2.0, 2.5, 4.0, 4.5, 6.0, 6.5];
	const script = ['Перша фраза.', 'Друга фраза.', 'Третя фраза.'].join('\n');

	it('the second take (by its time in the list) lands after B, not before it', () => {
		expect(placeRestored(script, 'Перша фраза.', spoken, {from: secondsOf('4.00 s'), starts})).toBe(['Перша фраза.', 'Друга фраза.', 'Перша фраза.', 'Третя фраза.'].join('\n'));
	});

	it('without knowing which take, it does not guess: the caller puts it at the cursor', () => {
		expect(placeRestored(script, 'Перша фраза.', spoken)).toBeNull();
		expect(placeRestored(script, 'Перша фраза.', spoken, {from: Number.NaN, starts})).toBeNull();
	});

	it('reads the times of the list', () => {
		expect(secondsOf('12.50 s')).toBe(12.5);
		expect(secondsOf('3,2 с')).toBe(3.2);
		expect(secondsOf('—')).toBeNaN();
	});
});

describe('a new text waits for the unapplied changes of the director’s work', () => {
	it('blocks while any change is staged (its times are of the current cut), and lets it through with none', () => {
		expect(pendingBlocksText(0)).toBeNull();
		expect(pendingBlocksText(1)).toMatch(/неприменённое изменение/);
		expect(pendingBlocksText(3)).toMatch(/\(3\)/);
	});
});

describe('the live preview follows what the editor works on', () => {
	it('after the text was approved again it is the new direction, while the old versions stay selectable', async () => {
		const {editingSourceOf} = await import('@/lib/shared/preview');
		const sources = ['direccion' as const, 'v2' as const, 'v1' as const];
		expect(editingSourceOf({layersSource: 'edit-v2.json', previewSources: sources})).toBe('v2');
		expect(editingSourceOf({layersSource: 'direction.json', previewSources: sources})).toBe('direccion');
		// The director has not run on the new base yet: nothing to follow, the preview stays where it was.
		expect(editingSourceOf({layersSource: null, previewSources: sources})).toBeNull();
		expect(editingSourceOf({layersSource: 'direction.json', previewSources: ['v2']})).toBeNull();
	});
});
