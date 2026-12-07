import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {anotarOrigen, ARCHIVO_ORIGENES, leerOrigenes} from '../../tools/lib/version-origin.ts';

describe('version-origin.ts — de dónde salió cada edit-vN.json', () => {
	it('anota director y ajuste sin pisar las demás versiones', () => {
		const dir = mkdtempSync(join(tmpdir(), 've-origen-'));
		expect(leerOrigenes(dir)).toEqual({});
		anotarOrigen(dir, 1, {tipo: 'director'});
		anotarOrigen(dir, 2, {tipo: 'ajuste', desde: 1});
		const o = leerOrigenes(dir);
		expect(o['1']).toMatchObject({tipo: 'director'});
		expect(o['2']).toMatchObject({tipo: 'ajuste', desde: 1});
		expect(typeof o['2'].en).toBe('string');
		expect(readFileSync(join(dir, ARCHIVO_ORIGENES), 'utf8').endsWith('\n')).toBe(true);
	});

	it('un archivo roto equivale a "desconocido" y se reescribe al anotar', () => {
		const dir = mkdtempSync(join(tmpdir(), 've-origen-'));
		writeFileSync(join(dir, ARCHIVO_ORIGENES), '{roto');
		expect(leerOrigenes(dir)).toEqual({});
		anotarOrigen(dir, 3, {tipo: 'director'});
		expect(Object.keys(leerOrigenes(dir))).toEqual(['3']);
	});
});
