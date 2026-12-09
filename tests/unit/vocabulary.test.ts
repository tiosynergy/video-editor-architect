import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll, describe, expect, it} from 'vitest';
import {leerVocabulario, rutasVocabulario, VocabularioInvalido, vocabularioOFallo} from '../../tools/lib/vocabulary.ts';
import {FalloEditor} from '../../tools/lib/failure.ts';

describe('vocabulario común + local', () => {
	const raiz = mkdtempSync(join(tmpdir(), 'vocab-'));
	afterAll(() => rmSync(raiz, {recursive: true, force: true}));
	const [comun, local] = [join(raiz, 'vocabulary.json'), join(raiz, 'vocabulary.local.json')];

	it('suma los términos sin repetir y las correcciones del local mandan', () => {
		writeFileSync(comun, JSON.stringify({terminos: ['Claude Code', 'Remotion'], correcciones: {cloud: 'Claude', 'хелеці': 'хайлайці'}}));
		writeFileSync(local, '﻿' + JSON.stringify({terminos: ['remotion', 'MG-Studio'], correcciones: {'Хелеці': 'хайлайті'}}));
		const v = leerVocabulario([comun, local]);
		expect(v.terminos).toEqual(['Claude Code', 'Remotion', 'MG-Studio']);
		expect(v.correcciones).toEqual({cloud: 'Claude', 'Хелеці': 'хайлайті'});
	});

	it('un archivo que falta no aporta nada; uno roto da código 2', () => {
		expect(leerVocabulario([join(raiz, 'no.json')])).toEqual({terminos: [], correcciones: {}});
		writeFileSync(local, '{roto');
		expect(() => leerVocabulario([comun, local])).toThrow(VocabularioInvalido);
		expect(() => vocabularioOFallo([comun, local])).toThrow(FalloEditor);
	});

	it('el local vive junto al común en library/', () => {
		expect(rutasVocabulario('/r').map((r) => r.replace(/\\/g, '/'))).toEqual(['/r/library/vocabulary.json', '/r/library/vocabulary.local.json']);
	});
});
