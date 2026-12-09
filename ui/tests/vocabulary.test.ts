import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {correctionProblem, heardIndex, isSplitPart, respell, sameWord, wordAt, wordSpans} from '@/lib/shared/text';
import {cleanVocabulary, correctionError, correctionKey} from '@/lib/shared/vocabulary';

describe('«Исправить слово»', () => {
	const script = 'Почитати в цьому хелеці.\n\nДокладніше про «Хелеці», ok?';

	it('finds the word under the cursor and every place it appears', () => {
		const at = script.indexOf('хелеці') + 2;
		expect(wordAt(script, at)?.text).toBe('хелеці.');
		expect(sameWord(script, 'хелеці').map((s) => s.text)).toEqual(['хелеці.', '«Хелеці»,']);
		expect(wordSpans('— а').map((s) => s.text)).toEqual(['а']);
	});

	it('changes only the spelling, keeping the punctuation of each place', () => {
		expect(respell(script, sameWord(script, 'хелеці'), 'хайлайті')).toBe('Почитати в цьому хайлайті.\n\nДокладніше про «хайлайті», ok?');
		const first = sameWord(script, 'хелеці').slice(0, 1);
		expect(respell(script, first, ' хайлайті ')).toBe('Почитати в цьому хайлайті.\n\nДокладніше про «Хелеці», ok?');
	});

	it('says what whisper wrote at that place, even when the script already spells it another way', () => {
		const spoken = ['почитати', 'в', 'цьому', 'хелеці.', 'Докладніше', 'про', 'хелеці'];
		const edited = 'почитати в цьому хайлйті. Докладніше про хелеці';
		expect(heardIndex(edited, wordAt(edited, edited.indexOf('хайлйті'))!, spoken)).toBe(3);
		expect(heardIndex(edited, wordAt(edited, edited.indexOf('цьому'))!, spoken)).toBe(2);
		expect(heardIndex('зовсім інше', wordAt('зовсім інше', 0)!, spoken)).toBeNull();
	});

	it('knows a piece of a word the dictionary split (Codex review)', () => {
		const heard = ['', 'Claudelanada', 'Claudelanada', 'Claudelanada', 'Claudelanada', '', 'chat gpt', '', ''];
		expect(isSplitPart(heard, 1)).toBe(true);
		expect(isSplitPart(heard, 4)).toBe(true);
		expect(isSplitPart(heard, 6)).toBe(false);
		expect(isSplitPart(heard, 7)).toBe(false);
		// "cloud code" → "Claude Code": each word keeps its own t_whisper (Codex review).
		expect(isSplitPart(['', 'cloud', 'code', ''], 1)).toBe(true);
		expect(isSplitPart(['', 'cloud', 'code', ''], 2)).toBe(true);
	});

	it('does not guess when only one side matches and a cut piece sits next to the word (Codex review)', () => {
		const spoken = 'one two three noise wrong four five six'.split(' ');
		const script = 'one two three corrected four five six';
		expect(heardIndex(script, wordAt(script, script.indexOf('corrected'))!, spoken)).toBeNull();
		const both = 'one two three noise corrected four five six';
		expect(heardIndex(both, wordAt(both, both.indexOf('corrected'))!, spoken)).toBe(4);
	});

	it('is one word for one word, with no similarity threshold', () => {
		expect(correctionProblem('хелеці', 'хайлайті')).toBeNull();
		expect(correctionProblem('не', 'да')).toBeNull(); // explicit: the creator chose it
		expect(correctionProblem('', 'x')).not.toBeNull();
		expect(correctionProblem('хелеці', 'хай лайті')).not.toBeNull();
		expect(correctionProblem('хелеці.', 'хелеці')).not.toBeNull();
		expect(correctionProblem('claude', 'Claude')).toBeNull();
	});
});

describe('dictionary', () => {
	it('cleans terms and corrections like the tools read them', () => {
		const v = cleanVocabulary({terminos: [' Claude  Code ', 'claude code', '', 3], correcciones: {' «Хелеці», ': 'хайлайті', cloud: 'Claude', same: 'Same', 'chat gpt': 'ChatGPT', bad: 1}});
		expect(v.terminos).toEqual(['Claude Code']);
		expect(v.correcciones).toEqual({'хелеці': 'хайлайті', cloud: 'Claude', same: 'Same', 'chat gpt': 'ChatGPT'});
		expect(correctionKey(' «Хелеці», ')).toBe('хелеці');
	});

	it('refuses, when writing, a correction that changes the number of words', () => {
		expect(correctionError('a b', 'x y z')).toMatch(/число слов/);
		expect(() => cleanVocabulary({correcciones: {'a b': 'x y z'}}, true)).toThrow(/число слов/);
		expect(cleanVocabulary({correcciones: {'a b': 'x y z'}}).correcciones).toEqual({});
	});
});

describe('dictionary and reel corrections on disk', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'mg-vocab-'));
		mkdirSync(join(root, 'projects', 'r1'), {recursive: true});
		mkdirSync(join(root, 'library'), {recursive: true});
		writeFileSync(join(root, 'library', 'vocabulary.json'), JSON.stringify({_nota: 'x', terminos: ['Remotion'], correcciones: {cloud: 'Claude'}}));
		process.env.REEL_ROOT = root;
		vi.resetModules();
	});
	afterEach(() => {
		delete process.env.REEL_ROOT;
		rmSync(root, {recursive: true, force: true});
	});
	const load = () => import('@/lib/server/vocabulary');
	const local = () => JSON.parse(readFileSync(join(root, 'library', 'vocabulary.local.json'), 'utf8'));

	it('changes one entry at a time in the local file and never writes the shared one', async () => {
		const v = await load();
		v.changeLocalVocabulary({op: 'addTerm', term: 'Claude Code'});
		v.changeLocalVocabulary({op: 'addCorrection', from: 'Хелеці,', to: 'хайлайті'});
		expect(local()).toEqual({terminos: ['Claude Code'], correcciones: {'хелеці': 'хайлайті'}});
		expect(() => v.changeLocalVocabulary({op: 'addTerm', term: 'remotion'})).toThrow(/уже есть/);
		expect(() => v.changeLocalVocabulary({op: 'addCorrection', from: 'a b', to: 'x y z'})).toThrow(/число слов/);
		const state = v.changeLocalVocabulary({op: 'removeCorrection', from: 'хелеці'});
		expect(state.local.correcciones).toEqual({});
		expect(state.shared).toEqual({terminos: ['Remotion'], correcciones: {cloud: 'Claude'}});
		expect(JSON.parse(readFileSync(join(root, 'library', 'vocabulary.json'), 'utf8'))._nota).toBe('x');
	});

	it('«Исправить слово» writes the reel\'s corrections.json and, when asked, the dictionary', async () => {
		const v = await load();
		const r = v.addCorrection('r1', 'хелеці.', 'хайлайті', false);
		expect(r.project).toEqual({'хелеці': ['хайлайті']});
		expect(existsSync(join(root, 'library', 'vocabulary.local.json'))).toBe(false);
		v.addCorrection('r1', 'не', 'да', true);
		v.addCorrection('r1', 'не', 'ні', false);
		// The same heard word fixed differently in two places: both spellings stay allowed (Codex review).
		expect(v.readProjectCorrections('r1')).toEqual({'хелеці': ['хайлайті'], 'не': ['да', 'ні']});
		expect(local()).toEqual({terminos: ['да'], correcciones: {'не': 'да'}});
		expect(() => v.addCorrection('r1', 'хелеці', 'хай лайті', false)).toThrow(/одно слово/);
		// The dictionary had joined "chat gpt" into "ChatGPT": the reel keys the one word, the dictionary whisper's two (Codex review).
		v.addCorrection('r1', 'ChatGPT', 'ЧатГПТ', true, 'chat gpt');
		expect(v.readProjectCorrections('r1').chatgpt).toEqual(['ЧатГПТ']);
		expect(local().correcciones['chat gpt']).toBe('ЧатГПТ');
		// Only the capital letter changes: still a correction (Codex review).
		v.changeLocalVocabulary({op: 'addCorrection', from: 'claude', to: 'Claude'});
		expect(local().correcciones.claude).toBe('Claude');
		expect(() => v.addCorrection('nope', 'a', 'b', false)).toThrow(/не найден/);
	});
});
