// SPDX-License-Identifier: MIT
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, writeFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {CUADRICULA, elegirMomento, hacerPortada, titularFueraDeCuadricula} from '../../tools/cover.ts';

const HAY_FFMPEG = (() => {
	try {
		execFileSync('ffmpeg', ['-version'], {stdio: 'ignore'});
		return true;
	} catch {
		return false;
	}
})();

describe('elegirMomento', () => {
	const titular = {texto: 'Монтаж\nза хвилину', desde: 0.5, hasta: 2.5, caja: {x: 540, y: 400, h: 200}};
	it('--t manda, luego el titular, luego la cara, luego 1 s', () => {
		expect(elegirMomento({titular, cara: null, duracion: 30, t: 7})).toMatchObject({t: 7, motivo: '--t'});
		expect(elegirMomento({titular, cara: null, duracion: 30}).t).toBe(1.5);
		const cara = {fps: 30, cuadros: [{t: 0.2, cara: {x: 100, y: 300, w: 200, h: 300}, barbilla_y: 0, coronilla_y: 0}, {t: 0.8, cara: {x: 440, y: 610, w: 200, h: 300}, barbilla_y: 0, coronilla_y: 0}]};
		expect(elegirMomento({titular: null, cara: cara as never, duracion: 30}).t).toBe(0.8);
		expect(elegirMomento({titular: null, cara: null, duracion: 30}).t).toBe(1);
		expect(elegirMomento({titular: null, cara: null, duracion: 0.5}).t).toBe(0.45);
	});
	it('detecta un titular que la cuadrícula 3:4 corta', () => {
		expect(CUADRICULA).toEqual({y0: 240, y1: 1680});
		expect(titularFueraDeCuadricula(titular)).toBe(false);
		expect(titularFueraDeCuadricula({...titular, caja: {x: 540, y: 250, h: 120}})).toBe(true);
		expect(titularFueraDeCuadricula({...titular, caja: undefined})).toBeNull();
	});
});

describe.skipIf(!HAY_FFMPEG)('hacerPortada (ffmpeg)', () => {
	it('escribe la portada 1080×1920 y la vista 3:4', async () => {
		const raiz = mkdtempSync(join(tmpdir(), 'portada-'));
		const dir = join(raiz, 'prueba-portada');
		mkdirSync(join(dir, 'output'), {recursive: true});
		execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=1440x2560:rate=30:duration=2', '-pix_fmt', 'yuv420p', join(dir, 'output', 'final-v1.mp4')]);
		writeFileSync(join(dir, 'edit-v1.json'), JSON.stringify({titular: {texto: 'Hola', desde: 0.2, hasta: 1.2, caja: {x: 540, y: 200, h: 150}}}));
		const r = await hacerPortada({slug: 'prueba-portada', version: 1, proyectos: raiz});
		expect(r.t).toBe(0.7);
		expect(existsSync(r.portada) && existsSync(r.cuadricula)).toBe(true);
		const dims = (f: string): string => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], {encoding: 'utf8'}).trim();
		expect(dims(r.portada)).toBe('1080,1920');
		expect(dims(r.cuadricula)).toBe('1080,1440');
		expect(r.avisos).toHaveLength(1);
	});
});
