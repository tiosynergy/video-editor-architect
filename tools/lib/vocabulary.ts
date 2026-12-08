/**
 * Словарь терминов и исправлений: library/vocabulary.json (общий, в git) + library/vocabulary.local.json (личный
 * словарь автора, в .gitignore; его пишет MG-Studio → «Исправить слово» и Настройки → «Словарь»).
 * Вокабуляр читается из обоих: термины складываются без повторов, исправления личного файла главнее общих.
 *
 * Diccionario: el compartido (en git) + el local del creador (fuera de git). Los términos se suman; las correcciones
 * del local mandan sobre las compartidas.
 */
import {existsSync, readFileSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import {fallo} from './failure.ts';
import {RAIZ} from './manifest.ts';

const sinBom = (s: string): string => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

export interface Vocabulario {
	terminos: string[];
	correcciones: Record<string, string>;
}

export const rutaVocabularioComun = (raiz: string = RAIZ): string => join(raiz, 'library', 'vocabulary.json');
export const rutaVocabularioLocal = (raiz: string = RAIZ): string => join(raiz, 'library', 'vocabulary.local.json');
/** Los dos archivos, en orden de prioridad creciente (el último manda en las correcciones). */
export const rutasVocabulario = (raiz: string = RAIZ): string[] => [rutaVocabularioComun(raiz), rutaVocabularioLocal(raiz)];

/** Un archivo de vocabulario que existe pero no es JSON válido (o no tiene la forma esperada). */
export class VocabularioInvalido extends Error {
	constructor(readonly ruta: string) {
		super(`${ruta}: некорректный JSON`);
	}
}

/** Lee un archivo; si no existe, vacío. Lanza VocabularioInvalido si no se puede leer como JSON. */
export function leerUnVocabulario(ruta: string): Vocabulario {
	if (!existsSync(ruta)) return {terminos: [], correcciones: {}};
	let datos: unknown;
	try {
		datos = JSON.parse(sinBom(readFileSync(ruta, 'utf8')));
	} catch {
		throw new VocabularioInvalido(ruta);
	}
	if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new VocabularioInvalido(ruta);
	const d = datos as {terminos?: unknown; correcciones?: unknown};
	const terminos = Array.isArray(d.terminos) ? d.terminos.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.trim()) : [];
	const correcciones: Record<string, string> = {};
	if (d.correcciones && typeof d.correcciones === 'object' && !Array.isArray(d.correcciones)) {
		for (const [de, a] of Object.entries(d.correcciones as Record<string, unknown>)) {
			if (typeof a === 'string' && de.trim() !== '' && a.trim() !== '') correcciones[de.trim()] = a.trim();
		}
	}
	return {terminos, correcciones};
}

/** Une varios archivos: términos sin repetir (sin distinguir mayúsculas), correcciones del último que la defina. */
export function leerVocabulario(rutas: string | readonly string[] = rutasVocabulario()): Vocabulario {
	const lista = typeof rutas === 'string' ? [rutas] : rutas;
	const terminos: string[] = [];
	const vistos = new Set<string>();
	const correcciones: Record<string, string> = {};
	for (const ruta of lista) {
		const v = leerUnVocabulario(ruta);
		for (const t of v.terminos) {
			const clave = t.toLocaleLowerCase();
			if (vistos.has(clave)) continue;
			vistos.add(clave);
			terminos.push(t);
		}
		for (const [de, a] of Object.entries(v.correcciones)) {
			// Misma clave con otras mayúsculas: la del archivo posterior la reemplaza.
			for (const k of Object.keys(correcciones)) if (k.toLocaleLowerCase() === de.toLocaleLowerCase()) delete correcciones[k];
			correcciones[de] = a;
		}
	}
	return {terminos, correcciones};
}

/** leerVocabulario con el error de la casa (código 2) si un archivo no es JSON válido. */
export function vocabularioOFallo(rutas: string | readonly string[] = rutasVocabulario()): Vocabulario {
	try {
		return leerVocabulario(rutas);
	} catch (e) {
		if (e instanceof VocabularioInvalido) {
			throw fallo('прочитать словарь', `${relative(RAIZ, e.ruta).split(sep).join('/')} — некорректный JSON`, 'исправьте файл (должно быть {"terminos": [...], "correcciones": {...}}) или словарь в MG-Studio → Настройки', 2);
		}
		throw e;
	}
}

/** Términos de los dos archivos (para el director y el pie). */
export const terminosDelVocabulario = (rutas: string | readonly string[] = rutasVocabulario()): string[] => vocabularioOFallo(rutas).terminos;
