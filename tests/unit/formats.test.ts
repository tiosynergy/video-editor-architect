// SPDX-License-Identifier: MIT
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {capasFuera, exportarFormatos, filtro, leerFormatos, ventana} from '../../tools/formats.ts';

const HAY_FFMPEG = (() => {
	try {
		execFileSync('ffmpeg', ['-version'], {stdio: 'ignore'});
		return true;
	} catch {
		return false;
	}
})();

describe('formatos (puro)', () => {
	it('ventanas en la base 1080×1920', () => {
		expect(ventana('4x5')).toEqual({y0: 285, y1: 1635});
		expect(ventana('1x1')).toEqual({y0: 420, y1: 1500});
		expect(ventana('16x9')).toEqual({y0: 0, y1: 1920});
	});
	it('filtros', () => {
		expect(filtro('4x5')).toContain('crop=1440:1800:0:380');
		expect(filtro('1x1')).toContain('crop=1440:1440:0:560');
		expect(filtro('16x9')).toContain('overlay=(W-w)/2:0');
	});
	it('capas que se cortan', () => {
		const ed = {titular: {texto: 'Монтаж\nза хвилину', caja: {y: 330, h: 160}}, tarjetas: [{id: 't1', texto: 'Ок', caja: {y: 1000, h: 100}}], subtitulos: [{caja: {y: 1550}}, {caja: {y: 900}}]};
		expect(capasFuera(ed, '4x5')).toEqual(['titular «Монтаж / за хвилину»']);
		expect(capasFuera(ed, '1x1')).toEqual(['titular «Монтаж / за хвилину»', '1 subtítulo(s)']);
		expect(capasFuera(ed, '16x9')).toEqual([]);
	});
	it('lista de formatos', () => {
		expect(leerFormatos(undefined)).toEqual(['4x5', '1x1', '16x9']);
		expect(leerFormatos('1x1,1x1')).toEqual(['1x1']);
		expect(() => leerFormatos('3x2')).toThrow();
	});
});

describe.skipIf(!HAY_FFMPEG)('exportarFormatos (ffmpeg)', () => {
	it('escribe cada formato con su tamaño y su audio', async () => {
		const raiz = mkdtempSync(join(tmpdir(), 'formatos-'));
		const dir = join(raiz, 'prueba-formatos');
		mkdirSync(join(dir, 'output'), {recursive: true});
		execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=1440x2560:rate=30:duration=1', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'output', 'final-v1.mp4')]);
		writeFileSync(join(dir, 'edit-v1.json'), JSON.stringify({titular: {texto: 'Hola', caja: {y: 300, h: 120}}}));
		const r = await exportarFormatos({slug: 'prueba-formatos', version: 1, formatos: ['4x5', '16x9'], proyectos: raiz});
		const dims = (f: string): string => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], {encoding: 'utf8'}).trim();
		const audio = (f: string): string => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', f], {encoding: 'utf8'}).trim();
		expect(dims(r[0].ruta)).toBe('1080,1350');
		expect(dims(r[1].ruta)).toBe('1920,1080');
		expect(audio(r[1].ruta)).toBe('aac');
		expect(r[0].avisos[0]).toContain('titular');
		expect(r[1].avisos).toEqual([]);
	}, 60000);
});
