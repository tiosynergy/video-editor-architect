// SPDX-License-Identifier: MIT
/**
 * caption.ts — el BORRADOR del texto de la publicación (caption) con sus hashtags. Claude lo revisa con tu voz.
 *
 *   npx tsx tools/caption.ts <slug> [--json]
 *
 * Lee de projects/<slug>/: transcript-base.json (lo que dices en el reel) y, si existe, direction.json (el titular).
 * Además: creator.json (idioma_voz y `pie`: hashtags_fijos, cierre) y library/vocabulary.json (tus términos).
 * Escribe projects/<slug>/caption.json y caption.md.
 *
 * Reglas (puras y deterministas, en armarPie):
 *  - Gancho: el titular de direction.json o, sin titular, la primera frase.
 *  - Cuerpo: las frases siguientes hasta ~220 caracteres.
 *  - Cierre: creator.json → pie.cierre o, sin él, una llamada a guardar y comentar en el idioma de tu voz.
 *  - Hashtags: como máximo 5 (el límite de Instagram desde diciembre de 2025): primero los fijos de creator.json, luego
 *    tus términos del vocabulario que dices en el reel y después los sustantivos que más repites (sin palabras de
 *    función, muletillas, verbos ni genéricos). Funciona en español, inglés, ucraniano y ruso.
 *  - Todo el texto cabe en 2200 caracteres (el límite del caption de Instagram).
 */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {parseArgs} from 'node:util';
import {z} from 'zod';
import {leerCreador, idiomaVozDe} from './lib/creator.ts';
import {esCirilico, esVerboCirilico} from './lib/director/cyrillic.ts';
import {RELLENO} from './lib/director/moments.ts';
import {DETERMINANTES, GENERICOS, limpiar, normalizar, PARADAS, terminaFrase, type Palabra} from './lib/director/text.ts';
import {correr, esPrincipal, fallo} from './lib/failure.ts';
import {DIR_PROYECTOS, RAIZ} from './lib/manifest.ts';
import {esSlugValido, REGLA_SLUG} from './lib/slug.ts';

const USO = 'npx tsx tools/caption.ts <slug> [--json]';

export const MAX_HASHTAGS = 5;
export const MAX_CARACTERES_PIE = 2200;
export const MAX_CUERPO = 220;

export const PieCreadorEsquema = z.looseObject({
	/** Hashtags que van siempre (con o sin #), en orden. */
	hashtags_fijos: z.array(z.string().min(1)).default([]),
	/** La última línea del texto (tu llamada a la acción). null: la de por defecto en el idioma de tu voz. */
	cierre: z.string().min(1).nullable().default(null),
});
export type PieCreador = z.infer<typeof PieCreadorEsquema>;

export const CIERRES: Record<string, string> = {
	uk: 'Збережи, щоб не загубити, і напиши в коментарях, що спробуєш першим.',
	ru: 'Сохрани, чтобы не потерять, и напиши в комментариях, что попробуешь первым.',
	en: "Save this for later and tell me in the comments what you'll try first.",
	es: 'Guárdalo para no perderlo y cuéntame en comentarios qué vas a probar primero.',
};

export type Pie = {texto: string; gancho: string; cuerpo: string; cierre: string; hashtags: string[]; razones: Record<string, string>};

/** "#ClaudeCode" a partir de "Claude Code" / "#claude-code": solo letras, cifras y _. */
export function aHashtag(x: string): string | null {
	const partes = x.replace(/^#+/, '').split(/[^\p{L}\p{N}_]+/u).filter(Boolean);
	if (!partes.length) return null;
	const tag = partes.length === 1 ? partes[0] : partes.map((p) => p[0].toUpperCase() + p.slice(1)).join('');
	return /\p{L}/u.test(tag) ? `#${tag}` : null;
}

function frasesDe(palabras: readonly Palabra[]): string[] {
	const salida: string[] = [];
	let actual: string[] = [];
	for (const p of palabras) {
		actual.push(p.t);
		if (terminaFrase(p.t)) {
			salida.push(actual.join(' '));
			actual = [];
		}
	}
	if (actual.length) salida.push(actual.join(' '));
	return salida.map((f) => f.trim()).filter(Boolean);
}

/** ¿Sirve como hashtag? Sustantivo o nombre: ni función, ni muletilla, ni verbo, ni genérico, ni muy corto. */
function candidata(t: string): boolean {
	const w = normalizar(limpiar(t));
	if (!/^[\p{L}][\p{L}\p{N}'-]*$/u.test(w)) return false;
	if ([...w].length < 4) return false;
	if (PARADAS.has(w) || DETERMINANTES.has(w) || GENERICOS.has(w) || RELLENO.has(w)) return false;
	// Verbos: en cirílico por la terminación; en español, infinitivos y gerundios (el plural -as/-es es ambiguo).
	if (esCirilico(w)) return !esVerboCirilico(w);
	return !/(ar|er|ir|ando|iendo)$/.test(w);
}

export function armarPie(e: {palabras: readonly Palabra[]; titular: string | null; idioma: string; config: PieCreador; terminos: readonly string[]}): Pie {
	const frases = frasesDe(e.palabras);
	const razones: Record<string, string> = {};
	const gancho = (e.titular?.replace(/\s*\n\s*/g, ' ').trim() || frases[0] || '').trim();
	razones.gancho = e.titular ? 'el titular de direction.json' : 'la primera frase';
	const resto = e.titular ? frases : frases.slice(1);
	const cuerpoFrases: string[] = [];
	for (const f of resto) {
		if (normalizar(f) === normalizar(gancho)) continue;
		if (cuerpoFrases.length && cuerpoFrases.join(' ').length + f.length + 1 > MAX_CUERPO) break;
		cuerpoFrases.push(f);
		if (cuerpoFrases.join(' ').length >= MAX_CUERPO) break;
	}
	const cuerpo = cuerpoFrases.join(' ');
	const cierre = e.config.cierre ?? CIERRES[e.idioma] ?? CIERRES.es;
	razones.cierre = e.config.cierre ? 'creator.json → pie.cierre' : `el de por defecto (${CIERRES[e.idioma] ? e.idioma : 'es'})`;

	const hashtags: string[] = [];
	const vistos = new Set<string>();
	const meter = (tag: string | null, razon: string): void => {
		if (!tag || hashtags.length >= MAX_HASHTAGS) return;
		const k = normalizar(tag);
		if (vistos.has(k)) return;
		vistos.add(k);
		hashtags.push(tag);
		razones[tag] = razon;
	};
	for (const f of e.config.hashtags_fijos) meter(aHashtag(f), 'fijo (creator.json → pie.hashtags_fijos)');
	const dicho = ` ${e.palabras.map((p) => normalizar(limpiar(p.t))).join(' ')} `;
	for (const t of e.terminos) if (dicho.includes(` ${normalizar(t)} `)) meter(aHashtag(t), 'término de tu vocabulario que dices en el reel');
	const cuenta = new Map<string, {n: number; primera: number; forma: string}>();
	e.palabras.forEach((p, k) => {
		if (!candidata(p.t)) return;
		const w = normalizar(limpiar(p.t));
		const c = cuenta.get(w);
		if (c) c.n++;
		else cuenta.set(w, {n: 1, primera: k, forma: w});
	});
	const orden = [...cuenta.values()].sort((a, b) => b.n - a.n || a.primera - b.primera);
	for (const c of orden) meter(aHashtag(c.forma), `la dices ${c.n} ${c.n === 1 ? 'vez' : 'veces'}`);

	const partes = [gancho, cuerpo, cierre, hashtags.join(' ')].filter(Boolean);
	let texto = partes.join('\n\n');
	if (texto.length > MAX_CARACTERES_PIE) texto = texto.slice(0, MAX_CARACTERES_PIE - 1) + '…';
	return {texto, gancho, cuerpo, cierre, hashtags, razones};
}

function leerJson(ruta: string, que: string, siguiente: string): unknown {
	try {
		return JSON.parse(readFileSync(ruta, 'utf8'));
	} catch (error) {
		throw fallo(que, `${relative(RAIZ, ruta)} — некорректный JSON`, siguiente, 2, error);
	}
}

export function escribirPie(slug: string, proyectos: string = DIR_PROYECTOS): {pie: Pie; rutaJson: string; rutaMd: string} {
	if (!esSlugValido(slug)) throw fallo('собрать подпись', `"${slug}" — некорректный slug`, REGLA_SLUG, 2);
	const dir = join(proyectos, slug);
	const rutaTb = join(dir, 'transcript-base.json');
	if (!existsSync(rutaTb)) throw fallo('собрать подпись', `нет projects/${slug}/transcript-base.json`, `сначала запустите npx tsx tools/cuts.ts ${slug}`, 2);
	const palabras = ((leerJson(rutaTb, 'прочитать транскрипцию', `vuelve a correr cuts.ts ${slug}`) as {palabras?: Palabra[]}).palabras ?? []).filter((p) => typeof p?.t === 'string');
	if (!palabras.length) throw fallo('собрать подпись', 'в транскрипции нет слов', `проверьте projects/${slug}/transcript-base.json`, 2);
	const rutaDir = join(dir, 'direction.json');
	const titular = existsSync(rutaDir) ? ((leerJson(rutaDir, 'прочитать direction.json', `vuelve a correr director.ts ${slug}`) as {titular?: {texto?: string} | null}).titular?.texto ?? null) : null;
	const creador = leerCreador();
	const crudo = (creador as Record<string, unknown>).pie;
	const r = PieCreadorEsquema.safeParse(crudo ?? {});
	if (!r.success) throw fallo('прочитать creator.json', `у "pie" неправильная форма (${r.error.issues.map((i) => `pie.${i.path.join('.')}: ${i.message}`).join('; ')})`, 'используйте {"pie": {"hashtags_fijos": ["#ia"], "cierre": "…"}}', 2);
	const rutaVoc = join(RAIZ, 'library', 'vocabulary.json');
	const terminos = existsSync(rutaVoc) ? (((leerJson(rutaVoc, 'прочитать словарь', 'проверьте library/vocabulary.json') as {terminos?: unknown}).terminos as unknown[] | undefined) ?? []).filter((x): x is string => typeof x === 'string') : [];
	const idioma = idiomaVozDe(creador);
	const pie = armarPie({palabras, titular, idioma: idioma === 'auto' ? creador.idioma : idioma, config: r.data, terminos});
	const rutaJson = join(dir, 'caption.json');
	const rutaMd = join(dir, 'caption.md');
	writeFileSync(rutaJson, `${JSON.stringify({version: 1, generado_por: 'tools/caption.ts', slug, ...pie}, null, '\t')}\n`);
	const md = [
		`# Pie de ${slug} (borrador)`,
		'',
		'Revísalo con tu voz (voice.md) antes de publicar: es un borrador hecho con reglas, no con IA.',
		'',
		'```text',
		pie.texto,
		'```',
		'',
		`- ${pie.texto.length} de ${MAX_CARACTERES_PIE} caracteres · ${pie.hashtags.length} de ${MAX_HASHTAGS} hashtags (límite de Instagram).`,
		`- Gancho: ${pie.razones.gancho}. Cierre: ${pie.razones.cierre}.`,
		...pie.hashtags.map((h) => `- ${h}: ${pie.razones[h]}`),
		'',
	].join('\n');
	writeFileSync(rutaMd, md);
	return {pie, rutaJson, rutaMd};
}

async function main(): Promise<void> {
	const {values, positionals} = parseArgs({allowPositionals: true, options: {json: {type: 'boolean', default: false}}});
	const slug = positionals[0];
	if (!slug) throw fallo('собрать подпись', 'не указан slug', `используйте ${USO}`, 2);
	const r = escribirPie(slug);
	if (values.json) console.log(JSON.stringify(r.pie, null, '\t'));
	else console.log(`${r.pie.texto}\n\n${relative(RAIZ, r.rutaJson)} и ${relative(RAIZ, r.rutaMd)}`);
}

if (esPrincipal(import.meta.url)) void correr(main);
