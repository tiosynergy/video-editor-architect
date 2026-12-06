// SPDX-License-Identifier: MIT
/**
 * cover.ts — la portada (cover) del reel y cómo se ve en la cuadrícula de tu perfil.
 *
 *   npx tsx tools/cover.ts <slug> --version N [--t segundos]
 *
 * Saca un cuadro de projects/<slug>/output/final-vN.mp4 (o draft-vN.mp4) y escribe en projects/<slug>/output/:
 *  - portada-vN.jpg (1080×1920): la portada que subes en Instagram ("Editar portada" → "Añadir desde el carrete").
 *  - portada-vN-cuadricula.jpg (1080×1440): el recorte 3:4 del centro, como se ve en la cuadrícula del perfil.
 *
 * Dónde (elegirMomento, puro): --t manda; si no, el centro del titular (el gancho escrito ya está en pantalla); sin
 * titular, el primer segundo con la cara más centrada de face.json; sin cara, 1 s.
 * Avisa si el titular se sale del recorte 3:4 de la cuadrícula (y < 240 o y > 1680 en la base 1080×1920).
 */
import {existsSync, readFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {parseArgs} from 'node:util';
import {leerCara, type CaraConsultable} from './lib/face.ts';
import {correr, esPrincipal, fallo} from './lib/failure.ts';
import {correrFfmpeg} from './lib/ffprobe.ts';
import {DIR_PROYECTOS, RAIZ} from './lib/manifest.ts';
import {esSlugValido, REGLA_SLUG} from './lib/slug.ts';

const USO = 'npx tsx tools/cover.ts <slug> --version N [--t segundos]';

/** Recorte 3:4 de la cuadrícula del perfil en la base 1080×1920: y de 240 a 1680. */
export const CUADRICULA = {y0: (1920 - 1440) / 2, y1: (1920 + 1440) / 2};

type TitularMin = {texto: string; desde: number; hasta: number; caja?: {x: number; y: number; h?: number}} | null | undefined;

export function elegirMomento(e: {titular: TitularMin; cara: CaraConsultable | null; duracion: number; t?: number | null}): {t: number; motivo: string} {
	const tope = (x: number): number => Math.round(Math.min(Math.max(0, x), Math.max(0, e.duracion - 0.05)) * 1000) / 1000;
	if (typeof e.t === 'number' && Number.isFinite(e.t)) return {t: tope(e.t), motivo: '--t'};
	if (e.titular && e.titular.hasta > e.titular.desde) return {t: tope((e.titular.desde + e.titular.hasta) / 2), motivo: `centro del titular «${e.titular.texto.replace(/\n/g, ' / ')}»`};
	if (e.cara) {
		let mejor: {t: number; d: number} | null = null;
		for (const c of e.cara.cuadros) {
			if (!c.cara || c.t > Math.min(3, e.duracion)) continue;
			const d = Math.abs(c.cara.x + c.cara.w / 2 - 540) + Math.abs(c.cara.y + c.cara.h / 2 - 760) * 0.5;
			if (!mejor || d < mejor.d - 1e-9) mejor = {t: c.t, d};
		}
		if (mejor) return {t: tope(mejor.t), motivo: 'cara más centrada de los primeros 3 s'};
	}
	return {t: tope(1), motivo: 'sin titular ni cara: 1 s'};
}

/** ¿El titular se sale del recorte 3:4 de la cuadrícula? null si no hay caja medida. */
export function titularFueraDeCuadricula(titular: TitularMin): boolean | null {
	if (!titular?.caja) return null;
	const medio = (titular.caja.h ?? 0) / 2;
	return titular.caja.y - medio < CUADRICULA.y0 || titular.caja.y + medio > CUADRICULA.y1;
}

export async function hacerPortada(o: {slug: string; version: number; t?: number | null; proyectos?: string}): Promise<{portada: string; cuadricula: string; t: number; motivo: string; avisos: string[]}> {
	const {slug, version} = o;
	if (!esSlugValido(slug)) throw fallo('сделать обложку', `"${slug}" — некорректный slug`, REGLA_SLUG, 2);
	const dir = join(o.proyectos ?? DIR_PROYECTOS, slug);
	const video = [join(dir, 'output', `final-v${version}.mp4`), join(dir, 'output', `draft-v${version}.mp4`)].find((r) => existsSync(r));
	if (!video) throw fallo('сделать обложку', `нет ни output/final-v${version}.mp4, ни draft-v${version}.mp4`, `сначала отрендерьте: npx tsx tools/render.ts ${slug} --version ${version}`, 2);
	const rutaEd = join(dir, `edit-v${version}.json`);
	let titular: TitularMin = null;
	let duracion = Infinity;
	if (existsSync(rutaEd)) {
		try {
			const ed = JSON.parse(readFileSync(rutaEd, 'utf8')) as {titular?: TitularMin; duracion_s?: number; base?: {duracion_s?: number}};
			titular = ed.titular ?? null;
			duracion = ed.duracion_s ?? ed.base?.duracion_s ?? Infinity;
		} catch {
			throw fallo('сделать обложку', `edit-v${version}.json — некорректный JSON`, 'исправьте его', 2);
		}
	}
	const rutaCara = join(dir, 'face.json');
	const cara = existsSync(rutaCara) ? leerCara(rutaCara) : null;
	if (!Number.isFinite(duracion) && cara) duracion = cara.duracion_s;
	const {t, motivo} = elegirMomento({titular, cara, duracion: Number.isFinite(duracion) ? duracion : 3600, t: o.t});
	const portada = join(dir, 'output', `portada-v${version}.jpg`);
	const cuadricula = join(dir, 'output', `portada-v${version}-cuadricula.jpg`);
	await correrFfmpeg(['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-ss', String(t), '-i', video, '-frames:v', '1', '-vf', 'scale=1080:1920:flags=lanczos', '-q:v', '2', portada], {que: 'сделать обложку'});
	await correrFfmpeg(['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', portada, '-vf', `crop=1080:1440:0:${CUADRICULA.y0}`, '-q:v', '2', cuadricula], {que: 'recortar la vista de cuadrícula'});
	const avisos: string[] = [];
	if (titularFueraDeCuadricula(titular)) avisos.push(`el titular se sale del recorte 3:4 de la cuadrícula (y ${CUADRICULA.y0}–${CUADRICULA.y1}): en tu perfil se verá cortado; súbelo o bájalo hacia el centro o elige otro cuadro con --t`);
	return {portada, cuadricula, t, motivo, avisos};
}

async function main(): Promise<void> {
	const {values, positionals} = parseArgs({allowPositionals: true, options: {version: {type: 'string'}, t: {type: 'string'}}});
	const slug = positionals[0];
	const version = Number(values.version);
	if (!slug || !Number.isInteger(version) || version < 1) throw fallo('сделать обложку', 'не указан slug или --version', `используйте ${USO}`, 2);
	const t = values.t === undefined ? null : Number(values.t);
	if (t !== null && !Number.isFinite(t)) throw fallo('сделать обложку', '--t — не число', `используйте ${USO}`, 2);
	const r = await hacerPortada({slug, version, t});
	console.log(`Обложка на ${r.t} с (${r.motivo}): ${relative(RAIZ, r.portada)} · сетка 3:4: ${relative(RAIZ, r.cuadricula)}`);
	for (const a of r.avisos) console.log(`  aviso: ${a}`);
}

if (esPrincipal(import.meta.url)) void correr(main);
