// SPDX-License-Identifier: MIT
/**
 * Zooms de edición (punch-in) del director: el esquema de la EDL, Zoom.tsx y validate.ts ya los soportaban, pero el
 * director siempre escribía `zooms: []`. Ahora los propone cuando el estilo los pide (profile.json → motor.zooms, o lo
 * medido en style/style.json → zooms.por_min) o cuando lo pide director-notes.json (zooms_por_min, sin_zooms).
 *
 * Reglas (puras y deterministas):
 *  - Cuántos: round(por_min × duración / 60), al menos 1 si por_min > 0 y el video dura ≥ 10 s.
 *  - Dónde: al inicio de una frase (después de un punto o de una pausa ≥ 0.25 s), hasta el final de esa frase o
 *    cláusula, entre DURACION_MIN y DURACION_MAX segundos. Pesan más el gancho (la primera frase), las frases con
 *    cifras y las que terminan en "!" o "?".
 *  - Nunca con otra capa en pantalla (tarjeta, sticker, insert, titular) ni a menos de MARGEN_CAPAS_S de ella: el
 *    layout de las capas se calculó sin zoom, así que un zoom bajo una capa podría acercar tu cara a ella (R1).
 *  - Separados al menos SEPARACION_S entre sí.
 *  - Origen: el centro de tu cara (mediana de face.json en el tramo, base 1080×1920); sin cara, el centro del cuadro
 *    a la altura típica de la cara.
 */
import type {CaraConsultable} from '../face.ts';
import {terminaClausula, terminaFrase, type Palabra} from './text.ts';

export type ConfigZooms = {
	por_min: number;
	/** 1.05–1.5 (Zoom.tsx admite hasta 2.5; más de 1.5 corta la cabeza en una toma media). */
	escala: number;
	transicion: 'corte' | 'suave';
	/** De dónde salió (perfil, estilo medido o notas), para direction.md. */
	fuente: string;
};

export type ZoomPlaneado = {id: string; desde: number; hasta: number; escala: number; origen: {x: number; y: number}; transicion: 'corte' | 'suave'; motivo: string};

export const DURACION_MIN_S = 1.0;
export const DURACION_MAX_S = 3.2;
export const SEPARACION_S = 4;
export const MARGEN_CAPAS_S = 0.3;
export const PAUSA_FRASE_S = 0.25;
/** Centro por defecto (base 1080×1920) cuando no hay face.json: centro horizontal, altura típica de la cara. */
export const ORIGEN_SIN_CARA = {x: 540, y: 760};

const r3 = (x: number): number => Math.round(x * 1000) / 1000;

function mediana(v: number[]): number | null {
	const s = v.filter(Number.isFinite).sort((a, b) => a - b);
	if (!s.length) return null;
	const m = s.length >> 1;
	return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Centro de la cara en [t0, t1] (mediana), o null si no hay cuadros con cara en el tramo. */
export function centroCara(cara: CaraConsultable | null, t0: number, t1: number): {x: number; y: number} | null {
	if (!cara) return null;
	const xs: number[] = [];
	const ys: number[] = [];
	for (const c of cara.cuadros) {
		if (c.t < t0 || c.t > t1 || !c.cara) continue;
		xs.push(c.cara.x + c.cara.w / 2);
		ys.push(c.cara.y + c.cara.h / 2);
	}
	const x = mediana(xs);
	const y = mediana(ys);
	return x === null || y === null ? null : {x: Math.round(x), y: Math.round(y)};
}

/** Tramos de frase candidatos: [i0, i1] (índices de palabras, i1 incluido). */
function frases(palabras: readonly Palabra[]): Array<[number, number]> {
	const salida: Array<[number, number]> = [];
	let a = 0;
	for (let k = 0; k < palabras.length; k++) {
		const fin = k === palabras.length - 1 || terminaFrase(palabras[k].t) || palabras[k + 1].d - palabras[k].h >= PAUSA_FRASE_S;
		if (fin) {
			salida.push([a, k]);
			a = k + 1;
		}
	}
	return salida;
}

/**
 * Zooms para un reel. `ocupado` son los tramos [desde, hasta] (s) con alguna capa encima. Devuelve los zooms en orden
 * y por qué se eligió cada uno.
 */
export function planearZooms(e: {palabras: readonly Palabra[]; duracion: number; cara: CaraConsultable | null; ocupado: ReadonlyArray<readonly [number, number]>; config: ConfigZooms}): ZoomPlaneado[] {
	const {palabras, duracion, config} = e;
	if (!(config.por_min > 0) || palabras.length === 0 || duracion <= 0) return [];
	const objetivo = Math.max(duracion >= 10 ? 1 : 0, Math.round((config.por_min * duracion) / 60));
	if (objetivo === 0) return [];
	const escala = Math.min(1.5, Math.max(1.05, config.escala));
	const libre = (d: number, h: number): boolean => e.ocupado.every(([a, b]) => h + MARGEN_CAPAS_S <= a || d >= b + MARGEN_CAPAS_S);

	type Cand = {desde: number; hasta: number; puntaje: number; motivo: string};
	const cands: Cand[] = [];
	const lista = frases(palabras);
	lista.forEach(([i0, i1], n) => {
		const desde = palabras[i0].d;
		// Hasta el final de la frase, o de la primera cláusula que ya cumpla la duración mínima, con el tope.
		let fin = i0;
		while (fin < i1 && palabras[fin].h - desde < DURACION_MIN_S) fin++;
		while (fin < i1 && !terminaClausula(palabras[fin].t) && palabras[fin + 1].h - desde <= DURACION_MAX_S) fin++;
		let hasta = Math.min(palabras[fin].h, desde + DURACION_MAX_S, duracion);
		if (hasta - desde < DURACION_MIN_S) return;
		hasta = r3(hasta);
		const texto = palabras.slice(i0, i1 + 1).map((p) => p.t);
		let puntaje = 1;
		const razones: string[] = [];
		if (n === 0) {
			puntaje += 1;
			razones.push('хук');
		}
		if (texto.some((t) => /\d/.test(t))) {
			puntaje += 0.6;
			razones.push('число');
		}
		if (/[!?]["'”’»)]*$/u.test(texto.at(-1) ?? '')) {
			puntaje += 0.5;
			razones.push('заканчивается на ! или ?');
		}
		// Frases cortas y contundentes pesan un poco más que las largas.
		puntaje += Math.max(0, 0.3 - 0.03 * texto.length);
		cands.push({desde: r3(desde), hasta, puntaje, motivo: razones.length ? razones.join(', ') : 'начало фразы'});
	});

	const elegidos: Cand[] = [];
	for (const c of [...cands].sort((a, b) => b.puntaje - a.puntaje || a.desde - b.desde)) {
		if (elegidos.length >= objetivo) break;
		if (!libre(c.desde, c.hasta)) continue;
		if (elegidos.some((x) => c.desde < x.hasta + SEPARACION_S && x.desde < c.hasta + SEPARACION_S)) continue;
		elegidos.push(c);
	}
	return elegidos
		.sort((a, b) => a.desde - b.desde)
		.map((c, k) => ({
			id: `z${k + 1}`,
			desde: c.desde,
			hasta: c.hasta,
			escala,
			origen: centroCara(e.cara, c.desde, c.hasta) ?? {...ORIGEN_SIN_CARA},
			transicion: config.transicion,
			motivo: c.motivo,
		}));
}

/** Escala y transición por defecto cuando el estilo solo dice cuántos (un punch-in discreto). */
export const ESCALA_POR_DEFECTO = 1.12;

/**
 * Qué zooms pide este reel, en orden de mando: director-notes.json (sin_zooms, zooms_por_min) → profile.json →
 * motor.zooms → lo medido en tus reels (style/style.json → zooms.por_min). Sin nada de eso: ninguno (null).
 */
export function configZooms(e: {
	notas: {sin_zooms?: boolean; zooms_por_min?: number} | null;
	motor: {por_min: number; escala?: number; transicion?: 'corte' | 'suave'; decision?: string} | null | undefined;
	medido: {valor: number | null; n: number; fuente: string};
}): {config: ConfigZooms | null; motivo: string} {
	const base = {escala: e.motor?.escala ?? ESCALA_POR_DEFECTO, transicion: e.motor?.transicion ?? ('corte' as const)};
	if (e.notas?.sin_zooms) return {config: null, motivo: 'director-notes.json → sin_zooms'};
	if (typeof e.notas?.zooms_por_min === 'number') {
		if (e.notas.zooms_por_min <= 0) return {config: null, motivo: 'director-notes.json → zooms_por_min = 0'};
		return {config: {...base, por_min: e.notas.zooms_por_min, fuente: 'director-notes.json → zooms_por_min'}, motivo: ''};
	}
	if (e.motor) {
		if (!(e.motor.por_min > 0)) return {config: null, motivo: `profile.json → motor.zooms.por_min = 0${e.motor.decision ? ` (${e.motor.decision})` : ''}`};
		return {config: {...base, por_min: e.motor.por_min, fuente: `profile.json → motor.zooms${e.motor.decision ? ` (${e.motor.decision})` : ''}`}, motivo: ''};
	}
	if (typeof e.medido.valor === 'number' && e.medido.valor > 0) {
		return {config: {...base, por_min: e.medido.valor, fuente: `измерено в ваших рилсах: ${e.medido.valor}/мин (n=${e.medido.n}, ${e.medido.fuente})`}, motivo: ''};
	}
	return {config: null, motivo: typeof e.medido.valor === 'number' ? `в ваших рилсах нет зумов (${e.medido.valor}/мин, n=${e.medido.n})` : 'стиль не измеряет зумы, а ни профиль, ни заметки их не просят'};
}
