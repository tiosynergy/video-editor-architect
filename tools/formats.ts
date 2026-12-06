// SPDX-License-Identifier: MIT
/**
 * formats.ts — el reel terminado en otros formatos además del 9:16.
 *
 *   npx tsx tools/formats.ts <slug> --version N [--formatos 4x5,1x1,16x9]
 *
 * Lee projects/<slug>/output/final-vN.mp4 (1440×2560) y escribe en la misma carpeta final-vN-<formato>.mp4:
 *  - 4x5  (1080×1350): recorte del centro para el feed de Instagram y Facebook.
 *  - 1x1  (1080×1080): recorte del centro (feed cuadrado, LinkedIn).
 *  - 16x9 (1920×1080): el reel centrado sobre un fondo desenfocado de sí mismo (YouTube, presentaciones).
 * El 9:16 (Reels, TikTok, Shorts) es el final tal cual. El audio se copia sin tocar (ya trae su loudness).
 *
 * Antes de recortar avisa qué titular, tarjetas o subtítulos de edit-vN.json quedan fuera del recorte (capasFuera,
 * pura), para que muevas la capa o descartes ese formato.
 */
import {existsSync, readFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {parseArgs} from 'node:util';
import {correr, esPrincipal, fallo} from './lib/failure.ts';
import {correrFfmpeg} from './lib/ffprobe.ts';
import {DIR_PROYECTOS, RAIZ} from './lib/manifest.ts';
import {esSlugValido, REGLA_SLUG} from './lib/slug.ts';

const USO = 'npx tsx tools/formats.ts <slug> --version N [--formatos 4x5,1x1,16x9]';

export const FORMATOS = {
	'4x5': {w: 1080, h: 1350, recorte: true},
	'1x1': {w: 1080, h: 1080, recorte: true},
	'16x9': {w: 1920, h: 1080, recorte: false},
} as const;
export type Formato = keyof typeof FORMATOS;

/** Ventana visible del recorte en la base 1080×1920 (el 16:9 muestra todo el cuadro). */
export function ventana(f: Formato): {y0: number; y1: number} {
	const d = FORMATOS[f];
	if (!d.recorte) return {y0: 0, y1: 1920};
	const alto = (1080 * d.h) / d.w;
	return {y0: (1920 - alto) / 2, y1: (1920 + alto) / 2};
}

/** Filtro de ffmpeg para un final 1440×2560. */
export function filtro(f: Formato): string {
	const d = FORMATOS[f];
	if (d.recorte) {
		const alto = Math.round((1440 * d.h) / d.w);
		return `crop=1440:${alto}:0:${Math.round((2560 - alto) / 2)},scale=${d.w}:${d.h}:flags=lanczos,setsar=1`;
	}
	return `split[a][b];[a]scale=${d.w}:${d.h}:force_original_aspect_ratio=increase,crop=${d.w}:${d.h},boxblur=40:2,eq=brightness=-0.08[fondo];[b]scale=-2:${d.h}:flags=lanczos[frente];[fondo][frente]overlay=(W-w)/2:0,setsar=1`;
}

type ConCaja = {id?: string; texto?: string; caja?: {y: number; h?: number}};

/** Capas con caja medida que se salen (aunque sea en parte) de la ventana del formato. */
export function capasFuera(edicion: {titular?: ConCaja | null; tarjetas?: ConCaja[]; subtitulos?: ConCaja[]}, f: Formato): string[] {
	const v = ventana(f);
	const fuera = (c: ConCaja): boolean => !!c.caja && (c.caja.y - (c.caja.h ?? 0) / 2 < v.y0 || c.caja.y + (c.caja.h ?? 0) / 2 > v.y1);
	const salida: string[] = [];
	if (edicion.titular && fuera(edicion.titular)) salida.push(`titular «${(edicion.titular.texto ?? '').replace(/\n/g, ' / ')}»`);
	for (const t of edicion.tarjetas ?? []) if (fuera(t)) salida.push(`tarjeta ${t.id ?? ''} «${t.texto ?? ''}»`.trim());
	const subs = (edicion.subtitulos ?? []).filter(fuera);
	if (subs.length) salida.push(`субтитров: ${subs.length}`);
	return salida;
}

export function leerFormatos(x: string | undefined): Formato[] {
	const lista = (x ?? '4x5,1x1,16x9').split(',').map((s) => s.trim()).filter(Boolean);
	for (const f of lista) if (!(f in FORMATOS)) throw fallo('экспортировать форматы', `неизвестный формат "${f}"`, `используйте ${Object.keys(FORMATOS).join(', ')}`, 2);
	return [...new Set(lista)] as Formato[];
}

export async function exportarFormatos(o: {slug: string; version: number; formatos: Formato[]; proyectos?: string}): Promise<Array<{formato: Formato; ruta: string; avisos: string[]}>> {
	if (!esSlugValido(o.slug)) throw fallo('экспортировать форматы', `"${o.slug}" — некорректный slug`, REGLA_SLUG, 2);
	const dir = join(o.proyectos ?? DIR_PROYECTOS, o.slug);
	const video = join(dir, 'output', `final-v${o.version}.mp4`);
	if (!existsSync(video)) throw fallo('экспортировать форматы', `нет output/final-v${o.version}.mp4`, `отрендерьте финал: npx tsx tools/render.ts ${o.slug} --version ${o.version}`, 2);
	const rutaEd = join(dir, `edit-v${o.version}.json`);
	const edicion = existsSync(rutaEd) ? (JSON.parse(readFileSync(rutaEd, 'utf8')) as Parameters<typeof capasFuera>[0]) : {};
	const salida: Array<{formato: Formato; ruta: string; avisos: string[]}> = [];
	for (const f of o.formatos) {
		const ruta = join(dir, 'output', `final-v${o.version}-${f}.mp4`);
		const video_ = FORMATOS[f].recorte ? ['-vf', filtro(f), '-map', '0:v:0'] : ['-filter_complex', `${filtro(f)}[v]`, '-map', '[v]'];
		await correrFfmpeg(['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', video, ...video_, '-map', '0:a?', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', ruta], {que: `exportar ${f}`});
		const fuera = capasFuera(edicion, f);
		salida.push({formato: f, ruta, avisos: fuera.length ? [`в ${f} обрезаются: ${fuera.join(', ')}`] : []});
	}
	return salida;
}

async function main(): Promise<void> {
	const {values, positionals} = parseArgs({allowPositionals: true, options: {version: {type: 'string'}, formatos: {type: 'string'}}});
	const slug = positionals[0];
	const version = Number(values.version);
	if (!slug || !Number.isInteger(version) || version < 1) throw fallo('экспортировать форматы', 'не указан slug или --version', `используйте ${USO}`, 2);
	const r = await exportarFormatos({slug, version, formatos: leerFormatos(values.formatos)});
	for (const x of r) {
		console.log(`${x.formato}: ${relative(RAIZ, x.ruta)}`);
		for (const a of x.avisos) console.log(`  внимание: ${a}`);
	}
}

if (esPrincipal(import.meta.url)) void correr(main);
