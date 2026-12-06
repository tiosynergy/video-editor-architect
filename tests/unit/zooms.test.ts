// SPDX-License-Identifier: MIT
import {describe, expect, it} from 'vitest';
import {configZooms, DURACION_MAX_S, DURACION_MIN_S, ORIGEN_SIN_CARA, planearZooms, SEPARACION_S, type ConfigZooms} from '../../tools/lib/director/zooms.ts';
import {NotasEsquema} from '../../tools/lib/director/plan.ts';
import {MOTOR_NEUTRO, PerfilMotorParcialEsquema} from '../../tools/lib/style-profile.ts';
import type {Palabra} from '../../tools/lib/director/text.ts';

/** Palabras de 0.3 s seguidas; un "." cierra frase y deja una pausa de 0.4 s. */
function hablar(texto: string): Palabra[] {
	const salida: Palabra[] = [];
	let t = 0;
	texto.split(/\s+/).forEach((w, i) => {
		salida.push({i, t: w, d: Math.round(t * 1000) / 1000, h: Math.round((t + 0.3) * 1000) / 1000});
		t += /[.!?]$/.test(w) ? 0.7 : 0.32;
	});
	return salida;
}

const FRASE = 'Сьогодні покажу три речі які змінять твою роботу з відео.';
const palabras = hablar(Array.from({length: 8}, () => FRASE).join(' '));
const duracion = palabras.at(-1)!.h + 0.5;
const config: ConfigZooms = {por_min: 6, escala: 1.12, transicion: 'corte', fuente: 'prueba'};

describe('planearZooms', () => {
	it('propone zooms al inicio de frase, dentro de los límites y separados', () => {
		const z = planearZooms({palabras, duracion, cara: null, ocupado: [], config});
		expect(z.length).toBe(Math.round((config.por_min * duracion) / 60));
		const inicios = new Set(palabras.filter((_, k) => k === 0 || /\.$/.test(palabras[k - 1].t)).map((p) => p.d));
		for (const x of z) {
			expect(inicios.has(x.desde)).toBe(true);
			expect(x.hasta - x.desde).toBeGreaterThanOrEqual(DURACION_MIN_S);
			expect(x.hasta - x.desde).toBeLessThanOrEqual(DURACION_MAX_S + 1e-9);
			expect(x.origen).toEqual(ORIGEN_SIN_CARA);
			expect(x.escala).toBe(1.12);
		}
		for (let k = 1; k < z.length; k++) expect(z[k].desde - z[k - 1].hasta).toBeGreaterThanOrEqual(SEPARACION_S);
		expect(z.map((x) => x.id)).toEqual(z.map((_, k) => `z${k + 1}`));
		expect(z[0].desde).toBe(0); // el gancho pesa más
	});

	it('nunca pone un zoom bajo otra capa', () => {
		const ocupado: Array<[number, number]> = [[0, duracion / 2]];
		const z = planearZooms({palabras, duracion, cara: null, ocupado, config});
		for (const x of z) expect(x.desde).toBeGreaterThanOrEqual(duracion / 2);
		expect(planearZooms({palabras, duracion, cara: null, ocupado: [[0, duracion]], config})).toEqual([]);
	});

	it('apunta al centro de la cara y limita la escala', () => {
		const cara = {fps: 30, cuadros: Array.from({length: Math.ceil(duracion * 30)}, (_, k) => ({t: k / 30, cara: {x: 400, y: 600, w: 200, h: 300}, barbilla_y: 900, coronilla_y: 600}))};
		const z = planearZooms({palabras, duracion, cara: cara as never, ocupado: [], config: {...config, escala: 3}});
		expect(z[0].origen).toEqual({x: 500, y: 750});
		expect(z[0].escala).toBe(1.5);
	});

	it('sin por_min o con un reel muy corto: ninguno', () => {
		expect(planearZooms({palabras, duracion, cara: null, ocupado: [], config: {...config, por_min: 0}})).toEqual([]);
		const corto = hablar('Hola. Esto dura poco.');
		expect(planearZooms({palabras: corto, duracion: 2, cara: null, ocupado: [], config: {...config, por_min: 1}})).toEqual([]);
	});
});

describe('configZooms', () => {
	const medido = {valor: 3, n: 12, fuente: 'style.json'};
	it('manda notas > perfil > medido', () => {
		expect(configZooms({notas: {sin_zooms: true, zooms_por_min: 9}, motor: {por_min: 4}, medido}).config).toBeNull();
		expect(configZooms({notas: {zooms_por_min: 9}, motor: {por_min: 4}, medido}).config?.por_min).toBe(9);
		expect(configZooms({notas: {zooms_por_min: 0}, motor: {por_min: 4}, medido}).config).toBeNull();
		expect(configZooms({notas: null, motor: {por_min: 4, escala: 1.2, transicion: 'suave'}, medido}).config).toMatchObject({por_min: 4, escala: 1.2, transicion: 'suave'});
		expect(configZooms({notas: null, motor: null, medido}).config).toMatchObject({por_min: 3, escala: 1.12, transicion: 'corte'});
		expect(configZooms({notas: null, motor: null, medido: {valor: null, n: 0, fuente: 'N/A'}}).config).toBeNull();
		expect(configZooms({notas: null, motor: {por_min: 0}, medido}).config).toBeNull();
	});
	it('los esquemas aceptan los campos nuevos', () => {
		expect(MOTOR_NEUTRO.zooms).toBeNull();
		expect(PerfilMotorParcialEsquema.safeParse({zooms: {por_min: 4, decision: 'x'}}).success).toBe(true);
		expect(PerfilMotorParcialEsquema.safeParse({zooms: {por_min: 4, escala: 2, decision: 'x'}}).success).toBe(false);
		expect(NotasEsquema.safeParse({zooms_por_min: 5, sin_zooms: false}).success).toBe(true);
	});
});
