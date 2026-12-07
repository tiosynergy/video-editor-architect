// SPDX-License-Identifier: MIT
import {describe, expect, it} from 'vitest';
import {construirFiltro} from '../../tools/base.ts';
import {filtrosCorreccion, resumenCorreccion} from '../../tools/lib/correction.ts';
import {filtroEstabilizar, hayQueEstabilizar, leerMovimientos, rutaEnFiltro, temblor} from '../../tools/lib/stabilize.ts';

describe('leerMovimientos', () => {
	it('lee dx, dy y salta comentarios', () => {
		const texto = ['0 0 0 0 0 1', '# no fields', '0 -0.5 2.25 -0.0001 0.03 0', '#\t\t\t\t\t 0.28 2', '0 1 -1 0 0 0', ''].join('\r\n');
		expect(leerMovimientos(texto)).toEqual([
			[0, 0],
			[-0.5, 2.25],
			[1, -1],
		]);
	});
});

describe('temblor', () => {
	const n = 120;
	it('trípode: ~0; paneo lento y uniforme: ~0 (no es temblor)', () => {
		expect(temblor(Array.from({length: n}, () => [0, 0] as [number, number]), 1080)).toBe(0);
		expect(temblor(Array.from({length: n}, () => [2, 0] as [number, number]), 1080)).toBeLessThan(0.5);
	});
	it('en mano: zigzag de ±3 px da varios px, y se escala a 1080 de ancho', () => {
		const zig = Array.from({length: n}, (_, i) => [i % 2 ? 6 : -6, i % 3 ? 3 : -3] as [number, number]);
		const a1080 = temblor(zig, 1080);
		expect(a1080).toBeGreaterThan(2);
		expect(temblor(zig, 540)).toBeCloseTo(a1080 * 2, 1);
	});
	it('pocos cuadros o ancho raro: 0', () => {
		expect(temblor([[1, 1]], 1080)).toBe(0);
		expect(temblor([[1, 1], [2, 2], [3, 3]], 0)).toBe(0);
	});
});

describe('decisión y filtro', () => {
	it('umbral por nivel: fuerte estabiliza antes que suave', () => {
		expect(hayQueEstabilizar(0.3, 'fuerte')).toBe(false);
		expect(hayQueEstabilizar(0.6, 'fuerte')).toBe(true);
		expect(hayQueEstabilizar(0.6, 'suave')).toBe(false);
		expect(hayQueEstabilizar(3, 'suave')).toBe(true);
	});
	it('ruta de Windows escapada para el filtro', () => {
		expect(rutaEnFiltro('D:\\Reels\\p\\stab.trf')).toBe("'D\\:/Reels/p/stab.trf'");
		expect(() => rutaEnFiltro("D:/it's/stab.trf")).toThrow();
		expect(filtroEstabilizar('D:/p/stab.trf', 'media')).toBe("vidstabtransform=input='D\\:/p/stab.trf':smoothing=20:optzoom=1:interpol=bicubic");
	});
	it('va primero en la cadena del original, antes del encuadre; sin medición que lo pida no hay filtro', () => {
		const f = filtrosCorreccion({estabilizacion: 'media'}, null, filtroEstabilizar('D:/p/stab.trf', 'media'));
		const filtro = construirFiltro([{inicio: 0, fin: 60}], {video: 0, audio: 1}, {x: 10, y: 20, w: 900, h: 1600}, 1, [1440, 2560], f);
		expect(filtro.startsWith(`[0:0]${f.original},crop=`)).toBe(true);
		expect(filtrosCorreccion({estabilizacion: 'media'}, null).original).toBe('');
	});
	it('resumen', () => {
		expect(resumenCorreccion({estabilizacion: 'media'}, null, {temblor_px: 3.4, estabilizar: true})).toBe('коррекция: стабилизация средне (тряска 3.4 px)');
		expect(resumenCorreccion({estabilizacion: 'media'}, null, {temblor_px: 0.2, estabilizar: false})).toBe('коррекция: стабилизация не понадобилась (тряска 0.2 px)');
	});
});
