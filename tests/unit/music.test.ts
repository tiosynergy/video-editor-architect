// SPDX-License-Identifier: MIT
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {dbAGanancia, EdicionBase, Musica, tramosVoz, volumenMusica} from '../../src/schema/edl.ts';
import {elegirMusica} from '../../tools/director.ts';
import {NotasEsquema} from '../../tools/lib/director/plan.ts';

const m = Musica.parse({asset: 'p/x/music/a.mp3'});

describe('Musica', () => {
	it('valores por defecto', () => {
		expect(m).toEqual({asset: 'p/x/music/a.mp3', ganancia_db: -18, duck_db: 10, fundido_s: 1, inicio_s: 0});
		expect(Musica.safeParse({asset: 'a.mp3', ganancia_db: 0}).success).toBe(false);
	});
});

describe('tramosVoz', () => {
	it('une huecos cortos y separa pausas largas', () => {
		const subs = [{palabras: [{d: 0, h: 0.3}, {d: 0.4, h: 0.7}]}, {palabras: [{d: 2, h: 2.5}]}];
		expect(tramosVoz(subs)).toEqual([[0, 0.7], [2, 2.5]]);
	});
});

describe('volumenMusica', () => {
	const voz: Array<[number, number]> = [[3, 5]];
	const v = (t: number): number => volumenMusica(Math.round(t * 30), m, voz, 10);
	it('fundido de entrada y salida', () => {
		expect(v(0)).toBe(0);
		expect(v(0.5)).toBeCloseTo(dbAGanancia(-18) * 0.5, 5);
		expect(v(10)).toBe(0);
	});
	it('baja duck_db mientras hablas y vuelve después', () => {
		expect(v(2)).toBeCloseTo(dbAGanancia(-18), 6);
		expect(v(4)).toBeCloseTo(dbAGanancia(-28), 6);
		expect(v(6)).toBeCloseTo(dbAGanancia(-18), 6);
		const rampa = v(5.2);
		expect(rampa).toBeGreaterThan(dbAGanancia(-28));
		expect(rampa).toBeLessThan(dbAGanancia(-18));
	});
});

describe('elegirMusica', () => {
	const raiz = mkdtempSync(join(tmpdir(), 'musica-'));
	const notas = (x: unknown) => NotasEsquema.parse(x);
	it('notas mandan; false = ninguna; sin notas, la única pista de music/', () => {
		const dir = join(raiz, 'r1');
		mkdirSync(join(dir, 'music'), {recursive: true});
		const avisos: string[] = [];
		expect(elegirMusica('r1', dir, null, avisos)).toBeNull();
		writeFileSync(join(dir, 'music', 'pista.mp3'), '');
		expect(elegirMusica('r1', dir, null, avisos)?.asset).toBe('p/r1/music/pista.mp3');
		expect(elegirMusica('r1', dir, notas({musica: false}), avisos)).toBeNull();
		expect(elegirMusica('r1', dir, notas({musica: {asset: 'p/r1/music/otra.mp3', duck_db: 6}}), avisos)).toMatchObject({asset: 'p/r1/music/otra.mp3', duck_db: 6});
		writeFileSync(join(dir, 'music', 'pista2.wav'), '');
		expect(elegirMusica('r1', dir, null, avisos)).toBeNull();
		expect(avisos.at(-1)).toContain('треков: 2');
	});
	it('la EDL acepta musica opcional', () => {
		expect(EdicionBase.shape.musica.safeParse(undefined).success).toBe(true);
		expect(EdicionBase.shape.musica.safeParse(null).success).toBe(true);
		expect(EdicionBase.shape.musica.safeParse(m).success).toBe(true);
	});
});
