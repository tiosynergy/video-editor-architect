/**
 * notes-anchor.ts — director-notes.json sigue a las palabras cuando cambia el texto aprobado.
 *
 * Las notas fijan momentos en la línea de tiempo de la base: `desde`/`hasta` en segundos o `desde_palabra`
 * ("Apple#2", la 2.ª vez que se dice). Si vuelves al texto y recuperas o quitas una frase, la base se rehace y esos
 * segundos ya caen en otro lado; también "#2" puede volverse otra palabra si la frase recuperada la repite antes.
 *
 * anclarNotas() toma cada momento de tarjetas_forzadas, stickers_forzados e inserts, busca la palabra en la que
 * empezaba en el texto VIEJO (transcript-base.json antes de cuts.ts) y la misma palabra (mismo índice `i` del
 * transcript original) en el NUEVO:
 *  - `desde` en segundos justo al inicio de una palabra pasa a `desde_palabra` ("palabra#n" contado en el texto nuevo):
 *    ya no se mueve con los cortes;
 *  - `desde` en segundos ANTES de su palabra (en una pausa) se queda en segundos y se corre lo mismo que la palabra
 *    siguiente: conserva su distancia a ella (volver a aprobar el mismo texto no la mueve);
 *  - un `desde_palabra` de texto se recuenta ("#n" del texto nuevo);
 *  - `hasta` se corre lo mismo que se corrió su palabra (la duración se queda igual).
 * Si la palabra ya no está (la quitaste del texto) o no se encuentra, el momento se queda como estaba y va a `avisos`.
 */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {resolverDesde} from './director/plan.ts';
import {renombrarSeguro} from './rename.ts';
import {limpiar, normalizar, type Palabra} from './director/text.ts';

type Momento = {desde?: number; hasta?: number; desde_palabra?: number | string; texto?: string; asset?: string; id_catalogo?: string};
const LISTAS = ['tarjetas_forzadas', 'stickers_forzados', 'inserts'] as const;
const NOMBRE: Record<(typeof LISTAS)[number], string> = {tarjetas_forzadas: 'карточка', stickers_forzados: 'стикер', inserts: 'вставка'};

const r3 = (x: number): number => Math.round(x * 1000) / 1000;
/** Un `desde` a menos de esto del inicio de su palabra empieza CON ella. */
const EN_LA_PALABRA_S = 0.02;
const clave = (t: string): string => normalizar(limpiar(t));

/** "palabra#n": la n-ésima vez que se dice esa palabra en `palabras`, contando hasta la posición k. */
export function palabraConVez(palabras: readonly Palabra[], k: number): string {
	const c = clave(palabras[k].t);
	let n = 0;
	for (let j = 0; j <= k; j++) if (clave(palabras[j].t) === c) n++;
	return `${limpiar(palabras[k].t)}#${n}`;
}

export type ResultadoAnclaje = {notas: Record<string, unknown>; cambios: string[]; avisos: string[]};

export function anclarNotas(notas: Record<string, unknown>, viejas: readonly Palabra[], nuevas: readonly Palabra[]): ResultadoAnclaje {
	const cambios: string[] = [];
	const avisos: string[] = [];
	const salida: Record<string, unknown> = {...notas};
	for (const lista of LISTAS) {
		const items = notas[lista];
		if (!Array.isArray(items)) continue;
		salida[lista] = items.map((item: unknown) => {
			if (!item || typeof item !== 'object') return item;
			const m = item as Momento;
			const tieneTiempo = typeof m.desde === 'number' || typeof m.hasta === 'number' || typeof m.desde_palabra === 'string';
			if (!tieneTiempo) return item; // sin tiempo, o con el índice `i` del transcript original, que no cambia
			const nombre = `${NOMBRE[lista]} «${(m.texto ?? m.asset ?? m.id_catalogo ?? '?').slice(0, 40)}»`;
			const viejo = resolverDesde(viejas, m);
			if (!viejo || viejo.i0 === null || viejo.i0 < 0 || !viejas[viejo.i0]) {
				avisos.push(`${nombre}: не нашёл, с какого слова она начиналась; время оставил как было — проверьте её`);
				return item;
			}
			const palabra = viejas[viejo.i0];
			const k = nuevas.findIndex((p) => p.i === palabra.i);
			if (k < 0) {
				avisos.push(`${nombre}: слово «${palabra.t}», с которого она начиналась, убрано из текста; время оставил как было — поправьте её`);
				return item;
			}
			// Lo que se corrió la palabra (no el momento: un `desde` en una pausa está antes de su palabra).
			const corrimiento = nuevas[k].d - palabra.d;
			const res: Momento = {...m};
			const antes = typeof m.desde === 'number' ? `${m.desde} с` : String(m.desde_palabra);
			const enPausa = typeof m.desde === 'number' && Math.abs(m.desde - palabra.d) > EN_LA_PALABRA_S;
			if (enPausa) {
				res.desde = r3(Math.max(0, m.desde! + corrimiento));
			} else if (typeof m.desde === 'number' || typeof m.desde_palabra === 'string') {
				delete res.desde;
				res.desde_palabra = palabraConVez(nuevas, k);
			}
			if (typeof m.hasta === 'number') res.hasta = r3(m.hasta + corrimiento);
			const nuevoInicio = typeof res.desde === 'number' ? res.desde : nuevas[k].d;
			if (typeof res.hasta === 'number' && res.hasta <= nuevoInicio + 1e-6) {
				avisos.push(`${nombre}: после смены текста конец (${res.hasta} с) раньше начала; время оставил как было — поправьте её`);
				return item;
			}
			const igual = res.desde_palabra === m.desde_palabra && res.hasta === m.hasta && res.desde === m.desde;
			const ahora = typeof res.desde === 'number' ? `${res.desde} с` : `«${res.desde_palabra}»`;
			if (!igual) cambios.push(`${nombre}: ${antes} → ${ahora}${typeof res.hasta === 'number' ? `, до ${res.hasta} с` : ''}`);
			return res;
		});
	}
	return {notas: salida, cambios, avisos};
}

/** Las palabras de projects/<slug>/transcript-base.json (null si no hay o no se lee). */
export function leerPalabrasBase(ruta: string): Palabra[] | null {
	if (!existsSync(ruta)) return null;
	try {
		const p = (JSON.parse(readFileSync(ruta, 'utf8')) as {palabras?: unknown}).palabras;
		return Array.isArray(p) ? (p as Palabra[]) : null;
	} catch {
		return null;
	}
}

/**
 * Después de aplicar un texto nuevo: re-ancla director-notes.json (si existe) a las palabras nuevas y lo reescribe
 * (tmp + rename). Devuelve qué cambió y qué no se pudo; nunca hace fallar el paso (el director avisará igual).
 */
export function anclarNotasEnDisco(dir: string, viejas: readonly Palabra[]): {cambios: string[]; avisos: string[]} {
	const rutaNotas = join(dir, 'director-notes.json');
	const nuevas = leerPalabrasBase(join(dir, 'transcript-base.json'));
	if (!existsSync(rutaNotas) || !nuevas) return {cambios: [], avisos: []};
	let notas: unknown;
	try {
		notas = JSON.parse(readFileSync(rutaNotas, 'utf8'));
	} catch {
		return {cambios: [], avisos: ['director-notes.json не читается как JSON: время карточек не пересчитано']};
	}
	if (!notas || typeof notas !== 'object' || Array.isArray(notas)) return {cambios: [], avisos: []};
	const r = anclarNotas(notas as Record<string, unknown>, viejas, nuevas);
	if (r.cambios.length > 0) {
		const tmp = `${rutaNotas}.tmp`;
		writeFileSync(tmp, `${JSON.stringify(r.notas, null, '\t')}\n`);
		renombrarSeguro(tmp, rutaNotas);
	}
	return {cambios: r.cambios, avisos: r.avisos};
}
