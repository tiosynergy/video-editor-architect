/**
 * version-origin.ts — de dónde salió cada edit-vN.json, en projects/<slug>/versions-origin.json:
 *   {"1": {"tipo": "director", "en": "…"}, "2": {"tipo": "ajuste", "desde": 1, "en": "…"}}
 *
 * build-edl.ts arma una versión desde direction.json + subtítulos ("director"); adjust.ts copia la anterior para
 * corregirla a mano o con /adjust ("ajuste"). MG-Studio lo lee para avisar que reconstruir desde la dirección perdería
 * las correcciones de una versión "ajuste" (no están en director-notes.json). La EDL no cambia: va aparte para que la
 * copia de adjust.ts siga siendo exacta.
 *
 * Una versión sin entrada (hecha antes de este archivo) es de origen desconocido.
 */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {renombrarSeguro} from './rename.ts';

export const ARCHIVO_ORIGENES = 'versions-origin.json';

export type OrigenVersion = {tipo: 'director'; en: string} | {tipo: 'ajuste'; desde: number; en: string};
export type Origenes = Record<string, OrigenVersion>;

export function leerOrigenes(dir: string): Origenes {
	const ruta = join(dir, ARCHIVO_ORIGENES);
	if (!existsSync(ruta)) return {};
	try {
		const v = JSON.parse(readFileSync(ruta, 'utf8')) as unknown;
		return v && typeof v === 'object' && !Array.isArray(v) ? (v as Origenes) : {};
	} catch {
		// Solo es un aviso para la interfaz: un archivo roto equivale a "origen desconocido".
		return {};
	}
}

/** Anota el origen de una versión (escritura atómica). Nunca hace fallar la etapa: es información de apoyo. */
export function anotarOrigen(dir: string, version: number, origen: {tipo: 'director'} | {tipo: 'ajuste'; desde: number}): void {
	try {
		const todos = {...leerOrigenes(dir), [String(version)]: {...origen, en: new Date().toISOString()}};
		const ruta = join(dir, ARCHIVO_ORIGENES);
		const tmp = `${ruta}.tmp`;
		writeFileSync(tmp, `${JSON.stringify(todos, null, '\t')}\n`);
		renombrarSeguro(tmp, ruta);
	} catch (error) {
		console.error(`Предупреждение: не удалось записать ${ARCHIVO_ORIGENES} (${(error as Error).message}); MG-Studio не будет знать, откуда версия v${version}.`);
	}
}
