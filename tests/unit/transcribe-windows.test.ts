// SPDX-License-Identifier: MIT
import {describe, expect, it} from 'vitest';
import {agruparEnVentanas, calibracionLocal, presetDtw, type Tramo} from '../../tools/transcribe';

const t = (i: number, inicio: number, fin: number): Tramo => ({i, inicio, fin});

describe('agruparEnVentanas', () => {
	it('junta frases cortas con huecos pequeños en una ventana continua', () => {
		const v = agruparEnVentanas([t(0, 1, 3), t(1, 3.5, 5), t(2, 7, 9)]);
		expect(v).toEqual([{i: 0, inicio: 1, fin: 9}]);
	});

	it('corta en un hueco mayor que el máximo', () => {
		const v = agruparEnVentanas([t(0, 0, 2), t(1, 2.5, 4), t(2, 8, 10)], 28, 3);
		expect(v).toEqual([
			{i: 0, inicio: 0, fin: 4},
			{i: 1, inicio: 8, fin: 10},
		]);
	});

	it('no pasa de la ventana máxima (whisper codifica 30 s por pasada)', () => {
		const frases = Array.from({length: 20}, (_, k) => t(k, k * 3, k * 3 + 2));
		const v = agruparEnVentanas(frases, 28, 3);
		for (const w of v) expect(w.fin - w.inicio).toBeLessThanOrEqual(28);
		expect(v.length).toBeLessThan(frases.length);
		// Cubre todas las frases, sin huecos de audio perdidos dentro de una frase.
		for (const f of frases) expect(v.some((w) => w.inicio <= f.inicio && f.fin <= w.fin)).toBe(true);
	});

	it('deja sola una frase más larga que la ventana', () => {
		const v = agruparEnVentanas([t(0, 0, 40), t(1, 41, 43)], 28, 3);
		expect(v).toEqual([
			{i: 0, inicio: 0, fin: 40},
			{i: 1, inicio: 41, fin: 43},
		]);
	});

	it('31 frases de ~2 s de un crudo de 3 min caben en pocas ventanas', () => {
		const huecos = [0.34, 0.21, 1.78, 0, 1.85, 0.37, 0.79, 1.65, 2.74, 0, 19.18, 2.3, 0.66, 3.31, 0.09, 1.33, 3.67, 5.56, 2.68, 2.51, 4.89, 0.72, 2.45, 1.04, 1.14, 0.12, 0, 1.81, 1.53, 1.72];
		const frases: Tramo[] = [];
		let x = 0;
		for (let k = 0; k <= huecos.length; k++) {
			frases.push(t(k, x, x + 2));
			x += 2 + (huecos[k] ?? 0);
		}
		const v = agruparEnVentanas(frases);
		expect(v.length).toBeLessThanOrEqual(8);
	});
});

describe('presetDtw', () => {
	it('elige el preset de --dtw según el archivo del modelo', () => {
		expect(presetDtw('/m/ggml-large-v3.bin')).toBe('large.v3');
		expect(presetDtw(String.raw`C:\models\ggml-small.bin`)).toBe('small');
		expect(presetDtw('/m/ggml-large-v3-turbo-q5_0.bin')).toBe('large.v3.turbo');
		expect(presetDtw('/m/ggml-medium.en.bin')).toBe('medium.en');
		expect(presetDtw('/m/raro.bin')).toBe('large.v3');
	});
});

describe('calibracionLocal', () => {
	it('la k calibrada solo para large-v3; small usa t_dtw sin k', () => {
		const k = {metodo: 'offsets' as const, k_ms: -19, fuente: 'x'};
		expect(calibracionLocal({modelo: '/m/ggml-large-v3.bin'}, () => k as never)).toBe(k);
		expect(calibracionLocal({modelo: String.raw`C:\m\ggml-small.bin`}, () => k as never)).toMatchObject({metodo: 't_dtw', k_ms: 0});
	});
});
