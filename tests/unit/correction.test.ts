// SPDX-License-Identifier: MIT
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {construirFiltro} from '../../tools/base.ts';
import {
	ajusteImagen,
	correccionActiva,
	filtroImagen,
	filtrosCorreccion,
	filtroVoz,
	leerSignalstats,
	resumenCorreccion,
	SIN_FILTROS,
	type MedicionImagen,
} from '../../tools/lib/correction.ts';
import {leerPerfilMotor} from '../../tools/lib/style-profile.ts';

const bien: MedicionImagen = {y_min: 16, y_max: 235, y_media: 16 + 0.45 * 219, u_media: 126, v_media: 133, n: 50};

describe('correccionActiva', () => {
	it('sin campo o todo apagado: nada', () => {
		expect(correccionActiva(undefined)).toBeNull();
		expect(correccionActiva(null)).toBeNull();
		expect(correccionActiva({voz: null, imagen: null})).toBeNull();
	});
	it('solo las encendidas', () => {
		expect(correccionActiva({voz: 'media', imagen: null, ruido: 'suave', decision: 'x'})).toEqual({voz: 'media', ruido: 'suave'});
	});
});

describe('ajusteImagen', () => {
	it('un cuadro ya bien expuesto y neutro queda casi igual', () => {
		const a = ajusteImagen(bien, 'fuerte');
		expect(a.negro).toBe(0);
		expect(a.blanco).toBe(1);
		expect(a.gamma).toBeCloseTo(1, 2);
		expect(a.rojo).toBe(0);
		expect(a.azul).toBe(0);
		expect(filtroImagen({...a, saturacion: 1})).toBe('');
	});
	it('oscuro y con negros lavados: baja el negro y aclara con gamma > 1, con topes por nivel', () => {
		const oscuro: MedicionImagen = {...bien, y_min: 40, y_max: 200, y_media: 70};
		const suave = ajusteImagen(oscuro, 'suave');
		const fuerte = ajusteImagen(oscuro, 'fuerte');
		expect(suave.negro).toBeGreaterThan(0);
		expect(suave.negro).toBeLessThanOrEqual(0.04);
		expect(fuerte.negro).toBeLessThanOrEqual(0.08);
		expect(suave.blanco).toBeGreaterThanOrEqual(0.94);
		expect(fuerte.blanco).toBeGreaterThanOrEqual(0.86);
		expect(suave.gamma).toBeGreaterThan(1);
		expect(suave.gamma).toBeLessThanOrEqual(1.12);
		expect(fuerte.gamma).toBeGreaterThan(suave.gamma);
		expect(fuerte.gamma).toBeLessThanOrEqual(1.32);
	});
	it('sobreexpuesto: gamma < 1 con tope', () => {
		const a = ajusteImagen({...bien, y_media: 190}, 'fuerte');
		expect(a.gamma).toBeLessThan(1);
		expect(a.gamma).toBeGreaterThanOrEqual(0.86);
	});
	it('protege la piel: un tono cálido dentro de la tolerancia no se corrige', () => {
		const piel = ajusteImagen({...bien, u_media: 128 - 4, v_media: 128 + 7}, 'fuerte');
		expect(piel.rojo).toBe(0);
		expect(piel.azul).toBe(0);
	});
	it('dominante amarilla de bombilla: enfría solo el exceso, con tope', () => {
		const a = ajusteImagen({...bien, u_media: 110, v_media: 150}, 'media');
		expect(a.rojo).toBeLessThan(0);
		expect(a.azul).toBeGreaterThan(0);
		const extremo = ajusteImagen({...bien, u_media: 60, v_media: 220}, 'media');
		expect(extremo.rojo).toBe(-0.07);
		expect(extremo.azul).toBe(0.07);
	});
	it('la saturación nunca pasa de ×1.08', () => {
		expect(ajusteImagen(bien, 'fuerte').saturacion).toBeLessThanOrEqual(1.08);
	});
});

describe('filtros', () => {
	it('voz: highpass → afftdn → deesser → acompressor, más fuerte con el nivel', () => {
		const f = filtroVoz('media');
		expect(f.split(',').map((p) => p.split('=')[0])).toEqual(['highpass', 'afftdn', 'deesser', 'acompressor']);
		const nr = (s: string) => Number(/afftdn=nr=(\d+)/.exec(s)![1]);
		expect(nr(filtroVoz('suave'))).toBeLessThan(nr(filtroVoz('fuerte')));
	});
	it('filtrosCorreccion reparte por cadena y sin correcciones no hay nada', () => {
		expect(filtrosCorreccion(null, null)).toEqual(SIN_FILTROS);
		const a = ajusteImagen({...bien, y_media: 70}, 'media');
		const f = filtrosCorreccion({voz: 'suave', imagen: 'media', ruido: 'media'}, a);
		expect(f.audio).toContain('afftdn');
		expect(f.video.startsWith('hqdn3d=')).toBe(true);
		expect(f.video).toContain('eq=gamma=');
		expect(f.lienzo).toBe('cas=strength=0.35');
		expect(filtrosCorreccion({imagen: 'media'}, null).video).toBe('');
	});
	it('construirFiltro: sin correcciones idéntico, con ellas solo sobre lo que se queda', () => {
		const tramos = [{inicio: 30, fin: 90}, {inicio: 120, fin: 200}];
		const f = filtrosCorreccion({voz: 'media', ruido: 'suave'}, null);
		for (const velocidad of [1, 1.1]) {
			expect(construirFiltro(tramos, {video: 0, audio: 1}, null, velocidad, [1440, 2560], SIN_FILTROS)).toBe(construirFiltro(tramos, {video: 0, audio: 1}, null, velocidad));
			const con = construirFiltro(tramos, {video: 0, audio: 1}, null, velocidad, [1440, 2560], f);
			expect(con).toContain('aresample=48000:async=1:first_pts=0,asplit=2');
			expect(con).toContain(`[vc]${f.video},scale=`);
			expect(con).toContain(`setsar=1,${f.lienzo},format=yuv420p[vout]`);
			expect(con).toMatch(velocidad === 1 ? /\[acc\]highpass[^;]*\[ac\];/ : /\[acc\]highpass[^;]*atempo=1\.1/);
		}
	});
	it('resumen en ruso', () => {
		expect(resumenCorreccion(null, null)).toBeNull();
		expect(resumenCorreccion({voz: 'suave', ruido: 'fuerte'}, null)).toBe('коррекция: голос мягко, шум и резкость сильно');
	});
});

describe('leerSignalstats', () => {
	it('mediana por campo', () => {
		const texto = [
			'frame:0 pts:0',
			'lavfi.signalstats.YMIN=20',
			'lavfi.signalstats.YMAX=230',
			'lavfi.signalstats.YAVG=100.5',
			'lavfi.signalstats.UAVG=120',
			'lavfi.signalstats.VAVG=140',
			'frame:1 pts:1',
			'lavfi.signalstats.YMIN=30',
			'lavfi.signalstats.YMAX=240',
			'lavfi.signalstats.YAVG=110.5',
			'lavfi.signalstats.UAVG=124',
			'lavfi.signalstats.VAVG=136',
		].join('\r\n');
		expect(leerSignalstats(texto)).toEqual({y_min: 25, y_max: 235, y_media: 105.5, u_media: 122, v_media: 138, n: 2});
		expect(leerSignalstats('nada')).toBeNull();
	});
});

describe('perfil: motor.correccion', () => {
	let raiz: string | null = null;
	afterEach(() => {
		if (raiz) rmSync(raiz, {recursive: true, force: true});
		raiz = null;
	});
	const conPerfil = (motor: unknown) => {
		raiz = mkdtempSync(join(tmpdir(), 'correccion-'));
		mkdirSync(join(raiz, 'style', 'styles', 'mio'), {recursive: true});
		writeFileSync(join(raiz, 'creator.json'), JSON.stringify({version: 1, idioma: 'ru', estilo_activo: 'mio'}));
		writeFileSync(join(raiz, 'style', 'styles', 'mio', 'profile.json'), JSON.stringify({id: 'mio', motor}));
		return raiz;
	};
	it('sin el campo: null (la base sale como siempre)', () => {
		expect(leerPerfilMotor({raiz: conPerfil({version: 1})}).correccion).toBeNull();
	});
	it('lo trae del perfil', () => {
		const m = leerPerfilMotor({raiz: conPerfil({correccion: {voz: 'media', imagen: 'suave', ruido: null, decision: 'x'}})});
		expect(correccionActiva(m.correccion)).toEqual({voz: 'media', imagen: 'suave'});
		expect(m.origen.claves).toContain('correccion');
	});
	it('un nivel que no existe: código 2', () => {
		expect(() => leerPerfilMotor({raiz: conPerfil({correccion: {voz: 'maxima'}})})).toThrow(/correccion\.voz/);
	});
});
