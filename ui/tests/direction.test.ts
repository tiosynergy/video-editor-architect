import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
	addCardFromPhrase,
	applyCardEdit,
	applyPending,
	describeChange,
	mergePending,
	parsePending,
	removeLayer,
	setStickerTime,
	setTitular,
	trimTo48,
	undoPending,
	validateCardText,
	validateTimes,
	wordRange,
	type Notes,
	type PendingChange,
} from '@/lib/shared/direction';

describe('trimTo48', () => {
	it('keeps short text and cuts long text at a word boundary', () => {
		expect(trimTo48('  три   инструмента ')).toBe('три инструмента');
		const long = 'это очень длинная фраза которая точно не влезет в одну карточку рилса';
		const cut = trimTo48(long);
		expect(cut.length).toBeLessThanOrEqual(48);
		expect(long.startsWith(cut)).toBe(true);
		expect(cut.endsWith(' ')).toBe(false);
		expect(trimTo48('а'.repeat(60))).toHaveLength(48);
	});
});

describe('validateTimes / validateCardText', () => {
	it('needs from < to, at least 0.5 s, inside the reel', () => {
		expect(validateTimes(1, 2, 10)).toBeNull();
		expect(validateTimes(-0.1, 2, 10)).toMatch(/раньше 0/);
		expect(validateTimes(2, 2, 10)).toMatch(/позже начала/);
		expect(validateTimes(2, 2.3, 10)).toMatch(/0.5/);
		expect(validateTimes(9, 10.5, 10)).toMatch(/конца рилса/);
		expect(validateTimes(Number.NaN, 1, null)).toMatch(/числом/);
		expect(validateTimes(1, 99, null)).toBeNull();
	});
	it('48 characters unless it is a prompt', () => {
		expect(validateCardText('')).toMatch(/пустой/);
		expect(validateCardText('x'.repeat(49))).toMatch(/48/);
		expect(validateCardText('x'.repeat(49), 'prompt')).toBeNull();
	});
});

describe('applyCardEdit', () => {
	const notes: Notes = {quitar: ['старое'], tarjetas_forzadas: [{texto: 'Своя', desde_palabra: 'Apple#2', variante: 'grande'}], _comentario: 'keep'};

	it('a card of the draft goes to quitar and comes back as a forced card', () => {
		const n = applyCardEdit(notes, 'Минуты', {text: 'Секунды', from: 1.23456, to: 3});
		expect(n.quitar).toEqual(['старое', 'Минуты']);
		expect(n.tarjetas_forzadas?.at(-1)).toEqual({texto: 'Секунды', desde: 1.235, hasta: 3});
		expect(n._comentario).toBe('keep');
		expect(notes.quitar).toEqual(['старое']);
	});

	it('a forced card changes in place, keeps its variant, drops desde_palabra', () => {
		const n = applyCardEdit(notes, 'своя', {text: 'Своя 2', from: 4, to: 5});
		expect(n.tarjetas_forzadas).toEqual([{texto: 'Своя 2', variante: 'grande', desde: 4, hasta: 5}]);
		expect(n.quitar).toEqual(['старое']);
	});

	it('a new card is only added; quitar is not repeated', () => {
		expect(applyCardEdit({}, null, {text: 'Новая', from: 0, to: 1.5}).tarjetas_forzadas).toEqual([{texto: 'Новая', desde: 0, hasta: 1.5}]);
		expect(applyCardEdit(notes, 'Старое!', {text: 'x', from: 0, to: 1}).quitar).toEqual(['старое']);
	});
});

describe('removeLayer / setTitular / setStickerTime', () => {
	const notes: Notes = {tarjetas_forzadas: [{texto: 'Своя'}], stickers_forzados: [{asset: 'library/stickers/a.png', desde: 1, hasta: 2}]};
	it('a forced card or sticker leaves the notes; anything else goes to quitar', () => {
		expect(removeLayer(notes, {layer: 'tarjeta', removeKey: 'Своя'}).tarjetas_forzadas).toEqual([]);
		expect(removeLayer(notes, {layer: 'tarjeta', removeKey: 'Минуты'}).quitar).toEqual(['Минуты']);
		expect(removeLayer(notes, {layer: 'sticker', removeKey: 'k1', asset: 'library/stickers/a.png'}).stickers_forzados).toEqual([]);
		expect(removeLayer(notes, {layer: 'sticker', removeKey: 'k2', asset: 'library/stickers/b.png'}).quitar).toEqual(['k2']);
	});
	it('the headline keeps its box', () => {
		expect(setTitular({}, ' Новый ').titular).toBe('Новый');
		expect(setTitular({titular: {texto: 'a', caja: {x: 1, y: 2}}}, 'b').titular).toEqual({texto: 'b', caja: {x: 1, y: 2}});
	});
	it('only a forced sticker gets a new time', () => {
		expect(setStickerTime(notes, 'library/stickers/a.png', 3, 4).stickers_forzados).toEqual([{asset: 'library/stickers/a.png', desde: 3, hasta: 4}]);
		expect(() => setStickerTime(notes, 'x.png', 3, 4)).toThrow(/вручную/);
	});
});

describe('addCardFromPhrase', () => {
	const words = [
		{i: 0, t: 'Три', d: 1, h: 1.2},
		{i: 1, t: 'инструмента', d: 1.2, h: 1.6},
		{i: 2, t: 'для', d: 1.6, h: 1.8},
		{i: 3, t: 'рилсов', d: 1.8, h: 4},
	];
	it('starts at the first word, lasts at least 1.5 s, never past the reel', () => {
		expect(addCardFromPhrase(wordRange(words, 1, 0), 10)).toEqual({text: 'Три инструмента', from: 1, to: 2.5});
		expect(addCardFromPhrase(wordRange(words, 0, 3), 10)).toEqual({text: 'Три инструмента для рилсов', from: 1, to: 4});
		expect(addCardFromPhrase([words[0]], 2)).toEqual({text: 'Три', from: 1, to: 2});
		expect(() => addCardFromPhrase([], 10)).toThrow();
	});
});

describe('pending changes', () => {
	const a: PendingChange = {id: '1', kind: 'card', key: 'tarjeta-t1', label: 'A', oldText: 'Минуты', card: {text: 'A', from: 1, to: 2}};
	const b: PendingChange = {id: '2', kind: 'remove', key: 'tarjeta-t1', label: 'Минуты', layer: 'tarjeta', removeKey: 'Минуты'};
	const c: PendingChange = {id: '3', kind: 'titular', key: 'titular-titular', label: 'T', text: 'T'};

	it('a newer change of the same layer replaces the older one; undo takes one out', () => {
		const list = mergePending(mergePending(mergePending([], a), c), b);
		expect(list.map((x) => x.id)).toEqual(['3', '2']);
		expect(undoPending(list, '3').map((x) => x.id)).toEqual(['2']);
	});

	it('all changes go on top of the notes as they are now', () => {
		const n = applyPending({quitar: ['x']}, [a, c]);
		expect(n.quitar).toEqual(['x', 'Минуты']);
		expect(n.titular).toBe('T');
		expect(n.tarjetas_forzadas).toEqual([{texto: 'A', desde: 1, hasta: 2}]);
	});

	it('says each change in Russian and survives sessionStorage', () => {
		expect(describeChange(a)).toBe('Карточка «Минуты» → «A», 1.0–2.0 с');
		expect(describeChange(b)).toBe('Убрать «Минуты»');
		expect(parsePending(JSON.stringify([a, {nope: 1}]))).toEqual([a]);
		expect(parsePending('not json')).toEqual([]);
	});
});

describe('director-notes on disk', () => {
	let root: string;
	const g = globalThis as unknown as {__mgStudioJobs?: unknown};
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'mg-notes-'));
		mkdirSync(join(root, 'projects', 'r1'), {recursive: true});
		process.env.REEL_ROOT = root;
		g.__mgStudioJobs = {jobs: [], listeners: new Map()};
		vi.resetModules();
	});
	afterEach(() => {
		delete g.__mgStudioJobs;
		delete process.env.REEL_ROOT;
	});
	const load = () => import('@/lib/server/director-notes');
	const file = () => join(root, 'projects', 'r1', 'director-notes.json');

	it('writes when the file is the one read, refuses when it changed meanwhile', async () => {
		const m = await load();
		const first = m.readNotes('r1');
		expect(first).toEqual({notes: {}, hash: ''});
		const w = await m.writeNotes('r1', {quitar: ['Минуты']}, first.hash);
		expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual({quitar: ['Минуты']});
		expect(m.readNotes('r1').hash).toBe(w.hash);

		writeFileSync(file(), '{"quitar": ["CLI"]}\n');
		await expect(m.writeNotes('r1', {quitar: []}, w.hash)).rejects.toBeInstanceOf(m.NotesConflictError);
		expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual({quitar: ['CLI']});
	});

	it('refuses notes the director would stop on, and any write while a job of the reel runs', async () => {
		const m = await load();
		await expect(m.writeNotes('r1', {tarjetas_forzadas: [{texto: 'x'.repeat(60)}]}, '')).rejects.toThrow(/не прошли проверку.*48/);
		g.__mgStudioJobs = {jobs: [{id: 'j', slug: 'r1', status: 'running', label: 'Режиссёр', command: 'direct', args: [], log: []}], listeners: new Map()};
		vi.resetModules();
		const busy = await load();
		await expect(busy.writeNotes('r1', {}, '')).rejects.toThrow(/идёт задача «Режиссёр»/);
	});

	it('two writes from the same version: the second one is refused, not lost silently', async () => {
		const m = await load();
		const [x, y] = await Promise.allSettled([m.writeNotes('r1', {quitar: ['a']}, ''), m.writeNotes('r1', {quitar: ['b']}, '')]);
		expect(x.status).toBe('fulfilled');
		expect(y.status).toBe('rejected');
		expect(JSON.parse(readFileSync(file(), 'utf8'))).toEqual({quitar: ['a']});
	});
});
