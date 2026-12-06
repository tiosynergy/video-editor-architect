// SPDX-License-Identifier: MIT
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {argumentosEditar, correrLote, crudosDe} from '../../tools/batch.ts';
import {nombreTrozo, proponerTrozos, trocear} from '../../tools/split.ts';

/** Un "video largo": frases de ~5 s separadas por pausas de 1 s. */
function largo(frases: string[]): Array<{t: string; d: number; h: number}> {
	const p: Array<{t: string; d: number; h: number}> = [];
	let t = 0;
	for (const f of frases) {
		const ws = f.split(' ');
		ws.forEach((w) => {
			p.push({t: w, d: t, h: t + 0.4});
			t += 5 / ws.length;
		});
		t += 1;
	}
	return p;
}

const relleno = 'Тут я розповідаю деталі про процес і показую кожен крок на екрані.';
const frases = [
	relleno, relleno, '3 помилки в монтажі рилсів?', relleno, relleno, relleno, relleno, relleno, relleno,
	relleno, relleno, relleno, 'Як я монтую за 10 хвилин?', relleno, relleno, relleno, relleno, relleno, relleno, relleno, relleno,
];

describe('proponerTrozos', () => {
	const p = largo(frases);
	it('trozos dentro del rango, sin pisarse, empezando en frase y prefiriendo ganchos', () => {
		const t = proponerTrozos(p, {min_s: 30, max_s: 50, cantidad: 3});
		expect(t.length).toBeGreaterThanOrEqual(2);
		for (const x of t) {
			expect(x.duracion).toBeGreaterThanOrEqual(30);
			expect(x.duracion).toBeLessThanOrEqual(50 + 0.5 + 1e-9);
		}
		for (let k = 1; k < t.length; k++) expect(t[k].desde).toBeGreaterThanOrEqual(t[k - 1].hasta - 0.5);
		const aperturas = t.map((x) => x.primera_frase);
		expect(aperturas).toContain('3 помилки в монтажі рилсів?');
		expect(aperturas).toContain('Як я монтую за 10 хвилин?');
		expect(t.map((x) => x.n)).toEqual(t.map((_, k) => k + 1));
	});
	it('determinista y vacío si el video es más corto que el mínimo', () => {
		expect(proponerTrozos(p, {min_s: 30, max_s: 50, cantidad: 3})).toEqual(proponerTrozos(p, {min_s: 30, max_s: 50, cantidad: 3}));
		expect(proponerTrozos(largo([relleno, relleno]), {min_s: 30, max_s: 90})).toEqual([]);
	});
	it('escribe chunks.json y chunks.md', async () => {
		const raiz = mkdtempSync(join(tmpdir(), 'trocear-'));
		mkdirSync(join(raiz, 'largo'));
		writeFileSync(join(raiz, 'largo', 'transcript.json'), JSON.stringify({palabras: p}));
		const r = await trocear({slug: 'largo', proyectos: raiz, opciones: {min_s: 30, max_s: 50, cantidad: undefined}});
		expect(r.trozos.length).toBeGreaterThan(0);
		expect(nombreTrozo(3)).toBe('parte-03.mov');
	});
});

describe('lote', () => {
	it('elige videos en orden natural', () => {
		expect(crudosDe(['parte-10.mov', '.oculto.mp4', 'notas.txt', 'parte-2.mov', 'A.MP4'])).toEqual(['A.MP4', 'parte-2.mov', 'parte-10.mov']);
		expect(argumentosEditar('/x/a.mov', {todo: true, slug: 'tema-01'})).toEqual(['/x/a.mov', '--slug', 'tema-01', '--todo']);
		expect(argumentosEditar('/x/a.mov', {todo: false, slug: null})).toEqual(['/x/a.mov']);
	});
	it('sigue aunque uno falle y numera los slugs', () => {
		const dir = mkdtempSync(join(tmpdir(), 'lote-'));
		for (const n of ['b.mov', 'a.mp4', 'c.txt']) writeFileSync(join(dir, n), '');
		const llamadas: string[][] = [];
		const r = correrLote({carpeta: dir, todo: false, prefijo: 'tema', correrUno: (args) => (llamadas.push(args), args[0].endsWith('a.mp4') ? 2 : 0)});
		expect(r.map((x) => [x.slug, x.ok, x.codigo])).toEqual([['tema-01', false, 2], ['tema-02', true, 0]]);
		expect(llamadas[1]).toEqual([join(dir, 'b.mov'), '--slug', 'tema-02']);
		expect(() => correrLote({carpeta: dir, todo: false, prefijo: 'Mal Prefijo'})).toThrow();
	});
});
