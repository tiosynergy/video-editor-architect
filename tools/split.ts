// SPDX-License-Identifier: MIT
/**
 * split.ts — un video largo (directo, podcast, clase) en varios reels.
 *
 *   npx tsx tools/ingest.ts <video-largo> --slug <slug>      (como siempre)
 *   npx tsx tools/transcribe.ts <slug>
 *   npx tsx tools/split.ts <slug> [--min 30] [--max 90] [--cantidad 5] [--cortar]
 *   npx tsx tools/batch.ts projects/<slug>/chunks               (cada trozo como un reel)
 *
 * Lee projects/<slug>/transcript.json y propone trozos (proponerTrozos, puro y determinista):
 *  - Empiezan al inicio de una frase tras una pausa (o al inicio del video) y terminan al final de una frase.
 *  - Duran entre --min y --max segundos y no se pisan.
 *  - Pesan más los que abren con gancho (cifra, pregunta, "cómo / як / как / how", frase corta) y los que cierran en
 *    una pausa clara.
 * Escribe projects/<slug>/chunks.json y chunks.md (cada trozo con su primera frase y por qué). Con --cortar, además
 * corta cada trozo del original (sin tocarlo; recodifica para que el corte sea exacto) en
 * projects/<slug>/chunks/parte-NN.mov, listos para batch.ts.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {parseArgs} from 'node:util';
import {correr, esPrincipal, fallo} from './lib/failure.ts';
import {correrFfmpeg} from './lib/ffprobe.ts';
import {DIR_PROYECTOS, RAIZ, leerManifest} from './lib/manifest.ts';
import {esSlugValido, REGLA_SLUG} from './lib/slug.ts';

const USO = 'npx tsx tools/split.ts <slug> [--min 30] [--max 90] [--cantidad 5] [--cortar]';

type P = {t: string; d: number; h: number};
export type Trozo = {n: number; desde: number; hasta: number; duracion: number; primera_frase: string; puntaje: number; motivo: string};
export type OpcionesTrozos = {min_s: number; max_s: number; cantidad: number; pausa_s: number; margen_s: number};
export const OPCIONES_TROZOS: OpcionesTrozos = {min_s: 30, max_s: 90, cantidad: 5, pausa_s: 0.6, margen_s: 0.25};

const finFrase = (t: string): boolean => /[.!?…]["'”’»)]*$/u.test(t);
const GANCHO = /^(c[oó]mo|por\s*qu[eé]|qu[eé]|how|why|what|як|чому|що|как|почему|что)$/iu;

type Frase = {i0: number; i1: number; d: number; h: number; texto: string; pausaAntes: number; pausaDespues: number};

function frases(p: readonly P[]): Frase[] {
	const salida: Frase[] = [];
	let a = 0;
	for (let k = 0; k < p.length; k++) {
		if (k === p.length - 1 || finFrase(p[k].t)) {
			salida.push({i0: a, i1: k, d: p[a].d, h: p[k].h, texto: p.slice(a, k + 1).map((x) => x.t).join(' '), pausaAntes: a === 0 ? Infinity : p[a].d - p[a - 1].h, pausaDespues: k === p.length - 1 ? Infinity : p[k + 1].d - p[k].h});
			a = k + 1;
		}
	}
	return salida;
}

function gancho(f: Frase): {puntos: number; razones: string[]} {
	const palabras = f.texto.split(/\s+/);
	const razones: string[] = [];
	let puntos = 0;
	if (/\d/.test(f.texto)) {
		puntos += 1;
		razones.push('cifra');
	}
	if (/\?["'”’»)]*$/u.test(f.texto) || GANCHO.test((palabras[0] ?? '').replace(/^[¿¡"«]+/u, ''))) {
		puntos += 1;
		razones.push('pregunta o "cómo"');
	}
	if (palabras.length <= 12) {
		puntos += 0.5;
		razones.push('frase corta');
	}
	return {puntos, razones};
}

export function proponerTrozos(p: readonly P[], o: Partial<OpcionesTrozos> = {}): Trozo[] {
	const op = {...OPCIONES_TROZOS, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))} as OpcionesTrozos;
	const fs = frases(p);
	type Cand = {desde: number; hasta: number; puntaje: number; motivo: string; primera: string};
	const cands: Cand[] = [];
	fs.forEach((a, ia) => {
		if (!(a.pausaAntes >= op.pausa_s)) return;
		const g = gancho(a);
		for (let ib = ia; ib < fs.length; ib++) {
			const b = fs[ib];
			const dur = b.h - a.d;
			if (dur > op.max_s) break;
			if (dur < op.min_s) continue;
			const cierre = b.pausaDespues >= op.pausa_s ? 0.5 : 0;
			// Más cerca del centro del rango pesa un poco más (ni al límite corto ni al largo).
			const centro = 0.3 * (1 - Math.abs(dur - (op.min_s + op.max_s) / 2) / ((op.max_s - op.min_s) / 2 || 1));
			const razones = [...g.razones, ...(cierre ? ['cierra en una pausa'] : [])];
			cands.push({desde: a.d, hasta: b.h, puntaje: Math.round((1 + g.puntos + cierre + centro) * 1000) / 1000, motivo: razones.join(', ') || 'frases completas', primera: a.texto});
		}
	});
	const elegidos: Cand[] = [];
	for (const c of cands.sort((x, y) => y.puntaje - x.puntaje || x.desde - y.desde || x.hasta - y.hasta)) {
		if (elegidos.length >= op.cantidad) break;
		if (elegidos.some((e) => c.desde < e.hasta && e.desde < c.hasta)) continue;
		elegidos.push(c);
	}
	const fin = p.at(-1)?.h ?? 0;
	return elegidos
		.sort((x, y) => x.desde - y.desde)
		.map((c, k) => {
			const desde = Math.max(0, Math.round((c.desde - op.margen_s) * 1000) / 1000);
			const hasta = Math.min(fin + op.margen_s, Math.round((c.hasta + op.margen_s) * 1000) / 1000);
			return {n: k + 1, desde, hasta, duracion: Math.round((hasta - desde) * 1000) / 1000, primera_frase: c.primera, puntaje: c.puntaje, motivo: c.motivo};
		});
}

/** .mov con PCM: el audio del trozo queda sin pérdida para whisper y el loudness del render. */
export const nombreTrozo = (n: number): string => `parte-${String(n).padStart(2, '0')}.mov`;

export async function trocear(o: {slug: string; cortar?: boolean; opciones?: Partial<OpcionesTrozos>; proyectos?: string}): Promise<{trozos: Trozo[]; rutaJson: string; rutaMd: string; cortados: string[]}> {
	if (!esSlugValido(o.slug)) throw fallo('нарезать', `"${o.slug}" — некорректный slug`, REGLA_SLUG, 2);
	const proyectos = o.proyectos ?? DIR_PROYECTOS;
	const dir = join(proyectos, o.slug);
	const rutaTr = join(dir, 'transcript.json');
	if (!existsSync(rutaTr)) throw fallo('нарезать', `нет projects/${o.slug}/transcript.json`, `запустите npx tsx tools/transcribe.ts ${o.slug}`, 2);
	const palabras = ((JSON.parse(readFileSync(rutaTr, 'utf8')) as {palabras?: P[]}).palabras ?? []).filter((x) => typeof x?.t === 'string' && Number.isFinite(x.d) && Number.isFinite(x.h));
	const op = {...OPCIONES_TROZOS, ...Object.fromEntries(Object.entries(o.opciones ?? {}).filter(([, v]) => v !== undefined))} as OpcionesTrozos;
	if (!(op.min_s > 0 && op.max_s > op.min_s && op.cantidad >= 1)) throw fallo('нарезать', `некорректные опции (min ${op.min_s}, max ${op.max_s}, количество ${op.cantidad})`, 'используйте --min < --max и --cantidad ≥ 1', 2);
	const trozos = proponerTrozos(palabras, op);
	const rutaJson = join(dir, 'chunks.json');
	const rutaMd = join(dir, 'chunks.md');
	writeFileSync(rutaJson, `${JSON.stringify({version: 1, generado_por: 'tools/split.ts', slug: o.slug, opciones: op, trozos}, null, '\t')}\n`);
	const md = [`# Trozos de ${o.slug}`, '', `${trozos.length} trozo(s) de ${op.min_s}–${op.max_s} s (pediste hasta ${op.cantidad}).`, '', '| # | Desde | Hasta | Dura | Abre con | Por qué |', '|---|---|---|---|---|---|', ...trozos.map((t) => `| ${t.n} | ${t.desde.toFixed(2)} | ${t.hasta.toFixed(2)} | ${t.duracion.toFixed(1)} s | ${t.primera_frase.replace(/\|/g, '\\|').slice(0, 90)} | ${t.motivo} |`), ''].join('\n');
	writeFileSync(rutaMd, md);
	const cortados: string[] = [];
	if (o.cortar && trozos.length) {
		const original = (leerManifest(o.slug, proyectos) as {original?: {ruta?: string}} | null)?.original?.ruta;
		if (!original || !existsSync(original)) throw fallo('нарезать фрагменты', 'в manifest.json нет оригинала', `снова запустите ингест: npx tsx tools/ingest.ts <видео> --slug ${o.slug}`, 2);
		const dirTrozos = join(dir, 'chunks');
		mkdirSync(dirTrozos, {recursive: true});
		for (const t of trozos) {
			const ruta = join(dirTrozos, nombreTrozo(t.n));
			await correrFfmpeg(['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-ss', String(t.desde), '-i', original, '-t', String(t.duracion), '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'libx264', '-crf', '12', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', '-movflags', '+faststart', ruta], {que: `cortar el trozo ${t.n}`});
			cortados.push(ruta);
		}
	}
	return {trozos, rutaJson, rutaMd, cortados};
}

async function main(): Promise<void> {
	const {values, positionals} = parseArgs({allowPositionals: true, options: {min: {type: 'string'}, max: {type: 'string'}, cantidad: {type: 'string'}, cortar: {type: 'boolean', default: false}}});
	const slug = positionals[0];
	if (!slug) throw fallo('нарезать', 'не указан slug', `используйте ${USO}`, 2);
	const num = (x: string | undefined): number | undefined => (x === undefined ? undefined : Number(x));
	const r = await trocear({slug, cortar: values.cortar, opciones: {min_s: num(values.min), max_s: num(values.max), cantidad: num(values.cantidad)} as Partial<OpcionesTrozos>});
	for (const t of r.trozos) console.log(`${t.n}. ${t.desde.toFixed(1)}–${t.hasta.toFixed(1)} s (${t.duracion.toFixed(0)} s): «${t.primera_frase.slice(0, 70)}» · ${t.motivo}`);
	console.log(`${relative(RAIZ, r.rutaMd)}${r.cortados.length ? ` · фрагментов: ${r.cortados.length} в ${relative(RAIZ, join(DIR_PROYECTOS, slug, 'chunks'))}: npx tsx tools/batch.ts ${relative(RAIZ, join(DIR_PROYECTOS, slug, 'chunks'))}` : ' · чтобы нарезать: --cortar'}`);
}

if (esPrincipal(import.meta.url)) void correr(main);
