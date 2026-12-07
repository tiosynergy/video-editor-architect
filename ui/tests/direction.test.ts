import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
	addCardFromPhrase,
	applyCardEdit,
	applyPending,
	changedPaths,
	describeChange,
	findForcedCard,
	mergePending,
	parsePending,
	pendingAsRequest,
	removeLayer,
	setPromptText,
	setStickerTime,
	setTitular,
	trimTo48,
	isForcedStickerLayer,
	pendingKeyOf,
	normalize,
	sameText,
	wordKey,
	wordStart,
	undoPending,
	validateCardText,
	validateTimes,
	wordEditsSinceBuild,
	wordRange,
	type Notes,
	type PendingChange,
} from '@/lib/shared/direction';
import {limpiar, normalizar} from '../../tools/lib/director/text.ts';
import {resolverDesde} from '../../tools/lib/director/plan.ts';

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

describe('a long prompt split into several cards', () => {
	const whole = 'Сделай мне таблицу с тремя колонками: задача, срок и кто отвечает. Отсортируй по сроку и выдели просроченные красным.';
	const notes: Notes = {tarjetas_forzadas: [{texto: whole, variante: 'prompt', desde_palabra: 'таблицу'}, {texto: 'Своя'}]};
	const part = 'Отсортируй по сроку и выдели просроченные красным.';

	it('a part is found as its whole prompt; a short card of the director never is', () => {
		expect(findForcedCard(notes, part, true)).toEqual({index: 0, part: true, whole});
		expect(findForcedCard(notes, 'Своя', false)).toEqual({index: 1, part: false});
		expect(findForcedCard(notes, 'таблицу', false)).toBeNull();
		expect(findForcedCard(notes, 'табл', true)).toBeNull();
		const two: Notes = {tarjetas_forzadas: [{texto: `${whole} Ещё`, variante: 'prompt'}, {texto: `Начало. ${part}`, variante: 'prompt'}]};
		expect(findForcedCard(two, part, true)).toEqual({ambiguous: true});
	});

	it('removing a part removes the whole forced prompt (quitar would not catch it)', () => {
		const n = removeLayer(notes, {layer: 'tarjeta', removeKey: part, prompt: true});
		expect(n.tarjetas_forzadas).toEqual([{texto: 'Своя'}]);
		expect(n.quitar).toBeUndefined();
		const two: Notes = {tarjetas_forzadas: [{texto: `${whole} Ещё`, variante: 'prompt'}, {texto: `Начало. ${part}`, variante: 'prompt'}]};
		expect(() => removeLayer(two, {layer: 'tarjeta', removeKey: part, prompt: true})).toThrow(/нескольких/);
	});

	it('a part is edited as the whole prompt: text changes, time and variant stay', () => {
		expect(() => applyCardEdit(notes, part, {text: 'x', from: 1, to: 2}, 'prompt')).toThrow(/правится вся карточка/);
		const change: PendingChange = {id: '9', kind: 'prompt-text', key: `prompt-${whole}`, label: 'Новый', oldText: whole, text: ' Новый промпт '};
		expect(applyPending(notes, [change]).tarjetas_forzadas?.[0]).toEqual({texto: 'Новый промпт', variante: 'prompt', desde_palabra: 'таблицу'});
		expect(describeChange(change)).toMatch(/^Промпт «Сделай/);
		expect(() => setPromptText({}, whole, 'x')).toThrow(/обновите страницу/);
	});
});

describe('word edits a rebuild would drop', () => {
	it('follows word edits back to the director build they came from', () => {
		const origins = {'1': {tipo: 'director' as const}, '2': {tipo: 'ajuste' as const, desde: 1}, '3': {tipo: 'ajuste' as const, desde: 2}, '4': {tipo: 'director' as const}};
		expect(wordEditsSinceBuild(3, origins)).toEqual({state: 'edited', edited: [3, 2], builtFrom: 1});
		expect(wordEditsSinceBuild(4, origins)).toEqual({state: 'none', edited: [], builtFrom: 4});
		expect(wordEditsSinceBuild(undefined, origins).state).toBe('none');
	});
	it('a version from before the studio kept origins is unknown, not «none»', () => {
		expect(wordEditsSinceBuild(4, {})).toEqual({state: 'unknown', edited: [], builtFrom: null});
		expect(wordEditsSinceBuild(5, {'5': {tipo: 'ajuste', desde: 4}})).toEqual({state: 'edited', edited: [5], builtFrom: null});
		// A loop in a broken file ends.
		expect(wordEditsSinceBuild(2, {'2': {tipo: 'ajuste', desde: 2}}).state).toBe('edited');
	});
	it('lists what changed, by id where arrays have ids', () => {
		const a = {titular: {texto: 'A'}, stickers: [{id: 'k1', caja: {y: 100}}], subtitulos: [1, 2]};
		const b = {titular: {texto: 'B'}, stickers: [{id: 'k1', caja: {y: 200}}], subtitulos: [1, 2, 3]};
		expect(changedPaths(a, b)).toEqual(['titular.texto', 'stickers[k1].caja.y', 'subtitulos']);
		expect(changedPaths(a, a)).toEqual([]);
		expect(changedPaths({x: [1, 2, 3, 4]}, {x: [5, 6, 7, 8]}, 2)).toHaveLength(2);
	});
	it('turns the pending changes into one request for a word edit', () => {
		const c: PendingChange = {id: '1', kind: 'titular', key: 't', label: 'T', text: 'Новый'};
		expect(pendingAsRequest([c])).toBe('Поправь в последней версии: 1) Заголовок → «Новый».');
	});
});

describe('director-notes: a file changed while a busy rename waits', () => {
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
		vi.doUnmock('node:fs');
		delete g.__mgStudioJobs;
		delete process.env.REEL_ROOT;
	});

	it('the hash is checked again before each attempt: the other program’s save wins, the write is a conflict', async () => {
		const file = join(root, 'projects', 'r1', 'director-notes.json');
		vi.doMock('node:fs', async (importOriginal) => {
			const fs = await importOriginal<typeof import('node:fs')>();
			let first = true;
			return {
				...fs,
				renameSync: ((from: string, to: string) => {
					if (first && String(to).endsWith('director-notes.json')) {
						first = false;
						// Meanwhile the CLI saves its own notes; the studio's rename is blocked once.
						fs.writeFileSync(to, '{"quitar": ["CLI"]}\n');
						throw Object.assign(new Error('EBUSY'), {code: 'EBUSY'});
					}
					return fs.renameSync(from, to);
				}) as typeof fs.renameSync,
			};
		});
		const m = await import('@/lib/server/director-notes');
		await expect(m.writeNotes('r1', {quitar: ['studio']}, '')).rejects.toBeInstanceOf(m.NotesConflictError);
		expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({quitar: ['CLI']});
		expect(existsSync(`${file}.tmp`)).toBe(false);
	});
});

describe('two forced entries with the same text or asset', () => {
	const notes: Notes = {
		tarjetas_forzadas: [
			{texto: 'Цена', desde: 1, hasta: 3},
			{texto: 'Цена', desde: 8, hasta: 10},
		],
		stickers_forzados: [
			{asset: 'library/stickers/money.png', desde: 2, hasta: 4},
			{asset: 'library/stickers/money.png', desde: 12, hasta: 14},
		],
	};

	it('changes and removes the card that is on screen, found by its time', () => {
		const out = applyCardEdit(notes, 'Цена', {text: 'Стоимость', from: 8, to: 10}, undefined, {from: 8, to: 10});
		expect(out.tarjetas_forzadas).toEqual([
			{texto: 'Цена', desde: 1, hasta: 3},
			{texto: 'Стоимость', desde: 8, hasta: 10},
		]);
		expect(removeLayer(notes, {layer: 'tarjeta', removeKey: 'Цена', at: {from: 8, to: 10}}).tarjetas_forzadas).toEqual([{texto: 'Цена', desde: 1, hasta: 3}]);
	});

	it('refuses instead of guessing when the time does not tell them apart', () => {
		expect(() => applyCardEdit(notes, 'Цена', {text: 'Стоимость', from: 8, to: 10})).toThrow(/нескольких карточках/);
		expect(() => removeLayer(notes, {layer: 'tarjeta', removeKey: 'Цена', at: {from: 5, to: 6}})).toThrow(/нескольких карточках/);
		expect(findForcedCard(notes, 'Цена', false, {from: 5, to: 6})).toEqual({ambiguous: true});
	});

	it('moves and removes the sticker that is on screen', () => {
		expect(setStickerTime(notes, 'library/stickers/money.png', 15, 16, {from: 12, to: 14}).stickers_forzados).toEqual([
			{asset: 'library/stickers/money.png', desde: 2, hasta: 4},
			{asset: 'library/stickers/money.png', desde: 15, hasta: 16},
		]);
		expect(removeLayer(notes, {layer: 'sticker', removeKey: 'k2', asset: 'library/stickers/money.png', at: {from: 12, to: 14}}).stickers_forzados).toEqual([{asset: 'library/stickers/money.png', desde: 2, hasta: 4}]);
		expect(() => setStickerTime(notes, 'library/stickers/money.png', 15, 16)).toThrow(/несколько таких стикеров/);
	});

	it('a single entry is found as before, even if the director moved it a little', () => {
		const one: Notes = {tarjetas_forzadas: [{texto: 'Цена', desde: 1, hasta: 3}]};
		expect(findForcedCard(one, 'Цена', false, {from: 1.2, to: 3.4})).toEqual({index: 0, part: false});
	});
});

describe('the word-edit request carries whole texts', () => {
	it('a card, prompt or headline longer than 40 characters is not cut in the request, only in the list', () => {
		const oldText = 'Составь подробный план запуска проекта с бюджетом и сроками';
		const text = 'Составь подробный план запуска проекта с бюджетом без сроков';
		const c: PendingChange = {id: 'a', kind: 'card', key: 'tarjeta-k1', label: text, oldText, variante: 'prompt', card: {text, from: 1, to: 4}};
		expect(describeChange(c)).toContain('…');
		const request = pendingAsRequest([c]);
		expect(request).toContain(`«${oldText}» → «${text}»`);
		expect(request).not.toContain('…');
		const r: PendingChange = {id: 'b', kind: 'remove', key: 'tarjeta-k2', label: 'Очень длинная карточка, которую режиссёр…', layer: 'tarjeta', removeKey: 'Очень длинная карточка, которую режиссёр поставил сам'};
		expect(pendingAsRequest([r])).toContain('«Очень длинная карточка, которую режиссёр поставил сам»');
	});
	it('names the chosen layer by its time when two layers share a text', () => {
		const a: PendingChange = {id: 'a', kind: 'remove', key: 'tarjeta-k1', label: 'Цена', layer: 'tarjeta', removeKey: 'Цена', at: {from: 1, to: 3}};
		const b: PendingChange = {...a, id: 'b', key: 'tarjeta-k2', at: {from: 8, to: 10}};
		expect(pendingAsRequest([a])).toContain('Убрать «Цена» (выбран слой на 1.0–3.0 с в последней версии)');
		expect(pendingAsRequest([b])).toContain('8.0–10.0 с');
		expect(pendingAsRequest([a])).not.toBe(pendingAsRequest([b]));
		// The list in the UI stays short.
		expect(describeChange(a)).toBe('Убрать «Цена»');
		const t: PendingChange = {id: 'c', kind: 'sticker-time', key: 'sticker-k1', label: 'money', asset: 'money.png', from: 5, to: 6, at: {from: 2, to: 3}};
		expect(pendingAsRequest([t])).toContain('Стикер «money»: 5.0–6.0 с (выбран слой на 2.0–3.0 с в последней версии)');
		const p: PendingChange = {id: 'd', kind: 'prompt-text', key: 'prompt-0-x', label: 'x', oldText: 'Старый', text: 'Новый', at: {from: 4, to: 9}};
		expect(pendingAsRequest([p])).toContain('Промпт «Старый» → «Новый» (выбран слой на 4.0–9.0 с');
	});
});

describe('a word anchor is read the way the director reads it', () => {
	it('gives the same word keys as the director', () => {
		for (const w of ['Aplicación,', '¿Claude?', 'año', 'ano', 'ЁЛКА', 'йод', 'їжак', 'пʼять', '«Цена»', 'naïve', '—', 'ÜBER.']) {
			expect(wordKey(w)).toBe(normalizar(limpiar(w)));
		}
	});
	it('normalizes text the way the director does', () => {
		for (const w of ['Aplicación', 'AÑO', 'Ёлка', 'йод', 'їжак', 'пʼять', 'Über’s']) expect(normalize(w)).toBe(normalizar(w));
		// A card or a quitar entry written without accents is the same text for the director (plan.ts comparable).
		expect(sameText('Aplicación nueva', 'aplicacion nueva')).toBe(true);
		expect(sameText('año', 'ano')).toBe(false);
	});
	it('finds a word anchor written without accents, like the director', () => {
		const words = [{t: 'La', d: 0}, {t: 'aplicación', d: 1}, {t: 'nueva,', d: 1.5}, {t: 'aplicación.', d: 7}];
		expect(wordStart(words, 'aplicacion')).toBe(1);
		expect(wordStart(words, 'aplicacion#2')).toBe(7);
		expect(wordStart(words, 'Aplicación nueva')).toBe(1);
		for (const anchor of ['aplicacion', 'aplicacion#2', 'Aplicación nueva']) {
			const r = resolverDesde(words.map((w, i) => ({...w, i, h: w.d + 0.4})), {desde_palabra: anchor});
			expect(r?.t).toBe(wordStart(words, anchor));
		}
	});
	it('two equal forced cards anchored without accents are told apart', () => {
		const words = [{i: 0, t: 'aplicación', d: 1}, {i: 1, t: 'aplicación', d: 7}];
		const notes: Notes = {tarjetas_forzadas: [{texto: 'App', desde_palabra: 'aplicacion', hasta: 3}, {texto: 'App', desde_palabra: 'aplicacion#2', hasta: 9}]};
		const del: PendingChange = {id: 'a', kind: 'remove', key: 'tarjeta-k2', label: 'App', layer: 'tarjeta', removeKey: 'App', at: {from: 7, to: 9}};
		expect(applyPending(notes, [del], words).tarjetas_forzadas).toEqual([{texto: 'App', desde_palabra: 'aplicacion', hasta: 3}]);
	});
});

describe('a batch finds every entry in the notes as they were before it', () => {
	it('two equal cards swap their times in one batch', () => {
		const notes: Notes = {tarjetas_forzadas: [{texto: 'Цена', desde: 1, hasta: 3}, {texto: 'Цена', desde: 8, hasta: 10}]};
		const a: PendingChange = {id: 'a', kind: 'card', key: 'tarjeta-k1', label: 'Цена', oldText: 'Цена', card: {text: 'Цена', from: 8, to: 10}, at: {from: 1, to: 3}};
		const b: PendingChange = {id: 'b', kind: 'card', key: 'tarjeta-k2', label: 'Цена', oldText: 'Цена', card: {text: 'Цена', from: 1, to: 3}, at: {from: 8, to: 10}};
		expect(applyPending(notes, [a, b]).tarjetas_forzadas).toEqual([
			{texto: 'Цена', desde: 8, hasta: 10},
			{texto: 'Цена', desde: 1, hasta: 3},
		]);
	});
	it('two equal forced stickers swap their times in one batch', () => {
		const notes: Notes = {stickers_forzados: [{asset: 'money.png', desde: 1, hasta: 2}, {asset: 'money.png', desde: 5, hasta: 6}]};
		const a: PendingChange = {id: 'a', kind: 'sticker-time', key: 'sticker-k1', label: 'money', asset: 'money.png', from: 5, to: 6, at: {from: 1, to: 2}};
		const b: PendingChange = {id: 'b', kind: 'sticker-time', key: 'sticker-k2', label: 'money', asset: 'money.png', from: 1, to: 2, at: {from: 5, to: 6}};
		expect(applyPending(notes, [a, b]).stickers_forzados).toEqual([
			{asset: 'money.png', desde: 5, hasta: 6},
			{asset: 'money.png', desde: 1, hasta: 2},
		]);
	});
	it('a removal does not shift the entries the next changes point to', () => {
		const notes: Notes = {tarjetas_forzadas: [{texto: 'A', desde: 1, hasta: 2}, {texto: 'Цена', desde: 3, hasta: 4}, {texto: 'Цена', desde: 8, hasta: 9}]};
		const del: PendingChange = {id: 'a', kind: 'remove', key: 'tarjeta-k1', label: 'A', layer: 'tarjeta', removeKey: 'A', at: {from: 1, to: 2}};
		const move: PendingChange = {id: 'b', kind: 'card', key: 'tarjeta-k3', label: 'Цена', oldText: 'Цена', card: {text: 'Цена', from: 10, to: 11}, at: {from: 8, to: 9}};
		expect(applyPending(notes, [del, move]).tarjetas_forzadas).toEqual([
			{texto: 'Цена', desde: 3, hasta: 4},
			{texto: 'Цена', desde: 10, hasta: 11},
		]);
	});
	it('editing an entry another change of the batch removes is refused, not applied to a neighbour', () => {
		const notes: Notes = {tarjetas_forzadas: [{texto: 'Сделай план запуска с бюджетом', desde: 1, hasta: 6, variante: 'prompt'}]};
		const del: PendingChange = {id: 'a', kind: 'remove', key: 'tarjeta-k1', label: 'x', layer: 'tarjeta', removeKey: 'Сделай план запуска с бюджетом', prompt: true, at: {from: 1, to: 6}};
		const edit: PendingChange = {id: 'b', kind: 'prompt-text', key: 'prompt-0-x', label: 'x', oldText: 'Сделай план запуска с бюджетом', text: 'Новый', at: {from: 1, to: 6}};
		expect(() => applyPending(notes, [del, edit])).toThrow(/уже убирает другое изменение/);
	});
});

describe('a director layer with the same text or asset as one entry of the notes', () => {
	const notes: Notes = {tarjetas_forzadas: [{texto: 'Цена', desde: 1, hasta: 3}], stickers_forzados: [{asset: 'library/stickers/money.png', desde: 1, hasta: 3}]};

	it('the director sticker (removed by its concept) goes to quitar; the forced one stays', () => {
		const out = removeLayer(notes, {layer: 'sticker', removeKey: 'sticker:dinero', asset: 'library/stickers/money.png', at: {from: 8, to: 10}});
		expect(out.stickers_forzados).toHaveLength(1);
		expect(out.quitar).toEqual(['sticker:dinero']);
		expect(isForcedStickerLayer(notes, {asset: 'library/stickers/money.png', removeKey: 'sticker:dinero', from: 8, to: 10})).toBe(false);
		expect(isForcedStickerLayer(notes, {asset: 'library/stickers/money.png', removeKey: 'k1', from: 1, to: 3})).toBe(true);
	});

	it('a card elsewhere in time is the director’s own: removed by quitar, the forced one stays; a small shift still finds the forced one', () => {
		const out = removeLayer(notes, {layer: 'tarjeta', removeKey: 'Цена', at: {from: 8, to: 10}});
		expect(out.tarjetas_forzadas).toHaveLength(1);
		expect(out.quitar).toEqual(['Цена']);
		expect(removeLayer(notes, {layer: 'tarjeta', removeKey: 'Цена', at: {from: 1.1, to: 3.3}}).tarjetas_forzadas).toEqual([]);
	});
});

describe('one queue key for all the parts of a long prompt', () => {
	it('removing one part from the list and editing another replace each other, so the batch never fails', () => {
		const whole = 'Составь подробный план запуска проекта: цели, бюджет, сроки, риски и ответственных за каждый этап работы';
		const notes: Notes = {tarjetas_forzadas: [{texto: whole, variante: 'prompt', desde: 2, hasta: 12}]};
		const part1 = {kind: 'tarjeta', id: 'k1', text: 'Составь подробный план запуска проекта:', label: 'Составь подробный план запуска проекта:', variante: 'prompt' as const, from: 2, to: 6};
		const part2 = {kind: 'tarjeta', id: 'k2', text: 'цели, бюджет, сроки, риски', label: 'цели, бюджет, сроки, риски', variante: 'prompt' as const, from: 6, to: 12};
		expect(pendingKeyOf(notes, part1)).toBe(pendingKeyOf(notes, part2));
		const remove: PendingChange = {id: 'a', kind: 'remove', key: pendingKeyOf(notes, part1), label: part1.label, layer: 'tarjeta', removeKey: part1.text, prompt: true};
		const edit: PendingChange = {id: 'b', kind: 'prompt-text', key: pendingKeyOf(notes, part2), label: 'новый', oldText: whole, text: 'Новый промпт целиком'};
		const list = mergePending(mergePending([], remove), edit);
		expect(list).toEqual([edit]);
		expect(applyPending(notes, list).tarjetas_forzadas?.[0].texto).toBe('Новый промпт целиком');
		// A layer that is not a part keeps its own key.
		expect(pendingKeyOf(notes, {kind: 'tarjeta', id: 'k5', label: 'Claude', from: 1, to: 2})).toBe('tarjeta-k5');
	});
});

describe('entries placed by a word (a text change leaves them so) are told apart with the base words', () => {
	const words = [
		{i: 0, t: 'Ціна', d: 1},
		{i: 1, t: 'важлива.', d: 1.5},
		{i: 2, t: 'Ціна', d: 8},
		{i: 3, t: 'знову.', d: 8.5},
	];
	const notes: Notes = {
		tarjetas_forzadas: [
			{texto: 'Цена', desde_palabra: 'Ціна#1', hasta: 3},
			{texto: 'Цена', desde_palabra: 'Ціна#2', hasta: 10},
		],
		stickers_forzados: [
			{asset: 'library/stickers/money.png', desde_palabra: 0},
			{asset: 'library/stickers/money.png', desde_palabra: 2},
		],
	};

	it('finds the start of «word#n» and of a word index', () => {
		expect(wordStart(words, 'Ціна#2')).toBe(8);
		expect(wordStart(words, 'ціна знову')).toBe(8);
		expect(wordStart(words, 2)).toBe(8);
		expect(wordStart(words, 'Ціна#3')).toBeUndefined();
	});

	it('edits and removes the right one with the words; without them it refuses instead of guessing', () => {
		const at = {from: 8, to: 10};
		const out = applyPending(notes, [{id: 'a', kind: 'card', key: 'tarjeta-k2', label: 'Стоимость', oldText: 'Цена', card: {text: 'Стоимость', from: 8, to: 10}, at}], words);
		expect(out.tarjetas_forzadas).toEqual([
			{texto: 'Цена', desde_palabra: 'Ціна#1', hasta: 3},
			{texto: 'Стоимость', desde: 8, hasta: 10},
		]);
		expect(() => applyPending(notes, [{id: 'a', kind: 'remove', key: 'tarjeta-k2', label: 'Цена', layer: 'tarjeta', removeKey: 'Цена', at}])).toThrow(/нескольких карточках/);
		// A sticker without an end is the one that starts with the layer.
		const s = applyPending(notes, [{id: 'b', kind: 'remove', key: 'sticker-k3', label: 'money.png', layer: 'sticker', removeKey: 'k3', asset: 'library/stickers/money.png', at: {from: 8, to: 9.5}}], words);
		expect(s.stickers_forzados).toEqual([{asset: 'library/stickers/money.png', desde_palabra: 0}]);
	});
});

describe('two equal long prompts at different moments keep their own queue keys', () => {
	it('a change of the second never replaces a change of the first', () => {
		const whole = 'Составь подробный план запуска проекта: цели, бюджет, сроки, риски и ответственных за каждый этап работы';
		const notes: Notes = {tarjetas_forzadas: [{texto: whole, variante: 'prompt', desde: 2, hasta: 12}, {texto: whole, variante: 'prompt', desde: 20, hasta: 30}]};
		const part = (id: string, from: number, to: number) => ({kind: 'tarjeta', id, text: 'цели, бюджет, сроки, риски', label: 'цели, бюджет, сроки, риски', variante: 'prompt' as const, from, to});
		expect(pendingKeyOf(notes, part('k1', 6, 12))).not.toBe(pendingKeyOf(notes, part('k4', 24, 30)));
		expect(pendingKeyOf(notes, part('k1', 6, 12))).toBe(pendingKeyOf(notes, {...part('k0', 2, 6), text: 'Составь подробный план запуска проекта:', label: 'x'}));
	});
});

describe('a forced sticker written by its catalog id (id_catalogo, no asset)', () => {
	const notes: Notes = {stickers_forzados: [{id_catalogo: 'logo-apple', desde: 4, hasta: 6}]};
	const layer = {asset: 'library/stickers/logos/apple.png', catalog: 'logo-apple', removeKey: 'k2', from: 4, to: 6};

	it('is recognised by the catalog id of the layer: its time can change and removing it takes it out of the notes', () => {
		expect(isForcedStickerLayer(notes, layer)).toBe(true);
		expect(removeLayer(notes, {layer: 'sticker', removeKey: 'k2', asset: layer.asset, catalog: layer.catalog, at: {from: 4, to: 6}})).toEqual({stickers_forzados: []});
		expect(setStickerTime(notes, layer.asset, 7, 9, {from: 4, to: 6}, 'logo-apple').stickers_forzados).toEqual([{id_catalogo: 'logo-apple', desde: 7, hasta: 9}]);
	});

	it('a director sticker of the same catalog entry elsewhere is not it', () => {
		expect(isForcedStickerLayer(notes, {...layer, removeKey: 'sticker:apple', from: 12, to: 14})).toBe(false);
		expect(isForcedStickerLayer(notes, {...layer, removeKey: 'k5', from: 12, to: 14})).toBe(false);
	});
});
