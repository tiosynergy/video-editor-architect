// SPDX-License-Identifier: MIT
/**
 * Estabilización de la base (motor.correccion.estabilizacion): vid.stab de ffmpeg en dos pasadas, solo si hace falta.
 *
 * 1. `vidstabdetect` sobre el original entero (rotado, sin encuadre) → `projects/<slug>/stab.trf`.
 * 2. Medición: `vidstabtransform` con debug=1 escribe el movimiento global de cada cuadro (global_motions.trf). La
 *    trayectoria de la cámara es la suma de esos movimientos; la temblequera es lo que se separa de su media móvil de
 *    medio segundo (RMS, en px de un cuadro de 1080 de ancho). Un plano de trípode da ~0.1–0.3 px; en mano, 1–5 px.
 * 3. Si la temblequera pasa del umbral del nivel, base.ts pone `vidstabtransform` al principio de la cadena de video
 *    (antes del encuadre y de fps: así cada cuadro del original coincide con su línea del .trf). optzoom=1 acerca lo
 *    justo para que no se vean bordes; el acercamiento queda en el manifest.
 *
 * Pruebas: tests/unit/stabilize.test.ts.
 */
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import type {Nivel} from './correction.ts';
import {fallo} from './failure.ts';

export const NOMBRE_TRF = 'stab.trf';

const ESTAB = {
	/** vidstabdetect: cuánto temblor espera (1–10). */
	shakiness: [5, 6, 8],
	/** vidstabtransform: cuadros a cada lado para suavizar la trayectoria (más = más «steadicam»). */
	smoothing: [10, 20, 30],
	/** Temblequera mínima (px a 1080 de ancho) para estabilizar. */
	umbral_px: [1.2, 0.8, 0.5],
} as const;

const idx = (n: Nivel): number => ['suave', 'media', 'fuerte'].indexOf(n);

/** Movimiento global por cuadro [dx, dy] de un global_motions.trf (puro). */
export function leerMovimientos(texto: string): Array<[number, number]> {
	const out: Array<[number, number]> = [];
	for (const linea of texto.split(/\r?\n/)) {
		if (!linea.trim() || linea.startsWith('#')) continue;
		const c = linea.trim().split(/\s+/).map(Number);
		if (c.length >= 3 && Number.isFinite(c[1]) && Number.isFinite(c[2])) out.push([c[1], c[2]]);
	}
	return out;
}

/** Temblequera (RMS de la trayectoria menos su media móvil de ±ventana cuadros), escalada a 1080 de ancho (puro). */
export function temblor(movs: Array<[number, number]>, ancho: number, ventana = 7): number {
	if (movs.length < 3 || !(ancho > 0)) return 0;
	const x: number[] = [];
	const y: number[] = [];
	let ax = 0;
	let ay = 0;
	for (const [dx, dy] of movs) {
		ax += dx;
		ay += dy;
		x.push(ax);
		y.push(ay);
	}
	let suma = 0;
	for (let i = 0; i < x.length; i++) {
		// Ventana simétrica (más corta en los bordes): un paneo uniforme queda en 0.
		const w = Math.min(ventana, i, x.length - 1 - i);
		const a = i - w;
		const b = i + w;
		let mx = 0;
		let my = 0;
		for (let k = a; k <= b; k++) {
			mx += x[k];
			my += y[k];
		}
		const n = b - a + 1;
		suma += (x[i] - mx / n) ** 2 + (y[i] - my / n) ** 2;
	}
	return Math.round(Math.sqrt(suma / x.length) * (1080 / ancho) * 100) / 100;
}

/** ¿Se estabiliza con este nivel? */
export const hayQueEstabilizar = (temblorPx: number, nivel: Nivel): boolean => temblorPx >= ESTAB.umbral_px[idx(nivel)];

/** Ruta dentro de un filtro de ffmpeg: entre comillas simples, con «:» escapado y barras normales. */
export function rutaEnFiltro(ruta: string): string {
	if (ruta.includes("'")) throw fallo('стабилизировать', `в пути ${ruta} есть апостроф, ffmpeg его не примет`, 'переименуйте папку проекта без апострофа', 2);
	return `'${ruta.replace(/\\/g, '/').replace(/:/g, '\\:')}'`;
}

/** El filtro de la pasada final (va primero en la cadena de video del original). */
export function filtroEstabilizar(trf: string, nivel: Nivel): string {
	return `vidstabtransform=input=${rutaEnFiltro(trf)}:smoothing=${ESTAB.smoothing[idx(nivel)]}:optzoom=1:interpol=bicubic`;
}

export type MedicionTemblor = {temblor_px: number; cuadros: number; trf: string; estabilizar: boolean; umbral_px: number};

function ffmpeg(args: string[], cwd: string, que: string): void {
	const r = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', ...args], {cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024});
	if (r.error && (r.error as NodeJS.ErrnoException).code === 'ENOENT') throw fallo(que, 'ffmpeg не найден в PATH', 'установите ffmpeg (npx tsx tools/install.ts) и попробуйте снова', 2);
	if (r.status !== 0) {
		const ultima = r.stderr?.trim().split('\n').pop() ?? `код ${r.status}`;
		const sinVidstab = /No such filter: 'vidstab/.test(r.stderr ?? '');
		throw fallo(que, sinVidstab ? 'этот ffmpeg собран без vid.stab' : `ffmpeg завершился с ошибкой (${ultima})`, sinVidstab ? 'поставьте полную сборку ffmpeg (npx tsx tools/install.ts) или выключите стабилизацию в стиле' : 'посмотрите projects/_logs/failures.log и напишите мне', sinVidstab ? 2 : 1, {args, stderr: r.stderr?.slice(-3000)});
	}
}

/**
 * Pasadas 1 y 2: detecta el movimiento del original (deja `trf`) y mide la temblequera. Corre en la carpeta del .trf
 * (rutas relativas: así no hay que escapar «D:» en el filtro) y la medición en una carpeta temporal.
 */
export function medirTemblor(original: string, indiceVideo: number, ancho: number, trf: string, nivel: Nivel, que: string): MedicionTemblor {
	const i = idx(nivel);
	ffmpeg(['-y', '-i', original, '-map', `0:${indiceVideo}`, '-an', '-vf', `vidstabdetect=shakiness=${ESTAB.shakiness[i]}:accuracy=9:result=${basename(trf)}`, '-f', 'null', '-'], dirname(trf), que);
	const tmp = mkdtempSync(join(tmpdir(), 'vea-stab-'));
	try {
		ffmpeg(['-y', '-i', original, '-map', `0:${indiceVideo}`, '-an', '-vf', `vidstabtransform=input=${rutaEnFiltro(trf)}:debug=1`, '-f', 'null', '-'], tmp, que);
		const movs = leerMovimientos(readFileSync(join(tmp, 'global_motions.trf'), 'utf8'));
		const t = temblor(movs, ancho);
		return {temblor_px: t, cuadros: movs.length, trf, estabilizar: hayQueEstabilizar(t, nivel), umbral_px: ESTAB.umbral_px[i]};
	} finally {
		rmSync(tmp, {recursive: true, force: true});
	}
}
