/**
 * base-archive.ts — las versiones viejas no se rompen cuando cambia la base.
 *
 * Cada edit-vN.json dibuja sus capas sobre projects/<slug>/base.mp4 con los tiempos de ESA base. Si la base se rehace
 * (otro texto aprobado, otro encuadre), sus tiempos cambian y una versión vieja se vería mal sin avisar. Por eso, justo
 * antes de reemplazar base.mp4, base.ts llama a archivarBase():
 *
 *  1. Si ninguna edit-vN.json usa la base actual (p/<slug>/base.mp4, ni su person.webm), no hace nada.
 *  2. Crea projects/<slug>/bases/bN/ y pone ahí base.mp4 (y base-4k.mp4 / person.webm si existen) como ENLACE DURO:
 *     no se copia ni un byte y el archivo original sigue en su sitio. Si el disco no admite enlaces, se copia.
 *  3. Reescribe cada edit-vN.json que la usaba para que apunte a bases/bN/… (tmp + rename, una por una).
 *  4. Escribe bases/bN/archive.json (qué hay, para qué versiones y cuándo).
 *
 * Después base.ts reemplaza base.mp4 con rename: el enlace de bases/bN conserva la base vieja.
 *
 * Seguro ante cortes: en cualquier momento cada versión apunta a un archivo que existe (la base vieja sigue en
 * base.mp4 hasta el rename final, y bases/bN ya la tiene antes de reescribir la primera versión). Si algo falla en
 * 2–4, se deshace: las versiones reescritas vuelven a su texto original y se borra bases/bN.
 *
 * huellaArchivo(): tamaño + sha256 del primer y del último MB. build-edl.ts la guarda en edit-vN.json → base_huella, y
 * validate.ts / render.ts se niegan a usar una versión cuya base ya no es la misma.
 */
import {createHash} from 'node:crypto';
import {chmodSync, closeSync, copyFileSync, existsSync, linkSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {renombrarSeguro} from './rename.ts';

export const DIR_BASES = 'bases';
export const ARCHIVO_ARCHIVO_BASE = 'archive.json';
/** Lo que depende de los tiempos de la base: la base, su versión 4K (render --4k la busca junto a base.mp4) y la silueta. */
export const ARCHIVOS_DE_BASE = ['base.mp4', 'base-4k.mp4', 'person.webm'] as const;

const MB = 1024 * 1024;

export type HuellaBase = {bytes: number; sha256: string};

/** Huella barata de un video: tamaño y sha256 del primer y del último MB (no lee el archivo entero). */
export function huellaArchivo(ruta: string): HuellaBase {
	const bytes = statSync(ruta).size;
	const h = createHash('sha256');
	const fd = openSync(ruta, 'r');
	try {
		const leer = (desde: number, n: number) => {
			const buf = Buffer.alloc(n);
			const leidos = readSync(fd, buf, 0, n, desde);
			h.update(buf.subarray(0, leidos));
		};
		leer(0, Math.min(MB, bytes));
		if (bytes > MB) leer(Math.max(MB, bytes - MB), Math.min(MB, bytes - MB));
	} finally {
		closeSync(fd);
	}
	return {bytes, sha256: h.digest('hex')};
}

export const mismaHuella = (a: HuellaBase, b: HuellaBase): boolean => a.bytes === b.bytes && a.sha256 === b.sha256;

/** Para pruebas: permite simular fallos de enlace o de escritura. */
export type FsArchivo = {enlazar: (desde: string, hacia: string) => void; renombrar: (desde: string, hacia: string) => void};
const FS_REAL: FsArchivo = {
	enlazar: (desde, hacia) => {
		try {
			linkSync(desde, hacia);
		} catch {
			// FAT/exFAT o una unidad de red sin enlaces duros: copia (más lento, igual de seguro).
			copyFileSync(desde, hacia);
		}
	},
	renombrar: renombrarSeguro,
};

type EdlConBase = {base?: unknown; texto_vivo?: {persona?: unknown} | null};

export type ResultadoArchivo = {carpeta: string; archivos: string[]; versiones: number[]};

const versionesDe = (dir: string): number[] =>
	readdirSync(dir)
		.map((n) => /^edit-v(\d+)\.json$/.exec(n)?.[1])
		.filter((v): v is string => v !== undefined)
		.map(Number)
		.sort((a, b) => a - b);

const numerosEn = (carpeta: string): number[] =>
	existsSync(carpeta) ? readdirSync(carpeta).map((x) => Number(/^b(\d+)$/.exec(x)?.[1] ?? 0)) : [];

/**
 * Los bN ya usados: los de bases/ y los que MG-Studio llevó a la papelera con su última versión
 * (projects/_trash/<slug>__vN__…/bases/bK). Un número nuevo nunca choca con uno que se puede restaurar.
 */
function numerosUsados(dir: string, slug: string): number[] {
	const usados = numerosEn(join(dir, DIR_BASES));
	const papelera = join(dirname(dir), '_trash');
	if (existsSync(papelera)) {
		for (const e of readdirSync(papelera)) if (e.startsWith(`${slug}__v`)) usados.push(...numerosEn(join(papelera, e, DIR_BASES)));
	}
	return usados;
}

/** Escribe un JSON encima de otro (tmp + rename). Una versión de solo lectura (adjust.ts la deja 444) vuelve a quedarlo. */
function reescribir(ruta: string, contenido: string, fsa: FsArchivo): void {
	const soloLectura = (statSync(ruta).mode & 0o222) === 0;
	const tmp = `${ruta}.tmp`;
	writeFileSync(tmp, contenido);
	try {
		if (soloLectura) chmodSync(ruta, 0o644);
		fsa.renombrar(tmp, ruta);
	} catch (error) {
		rmSync(tmp, {force: true});
		if (soloLectura) chmodSync(ruta, 0o444);
		throw error;
	}
	if (soloLectura) chmodSync(ruta, 0o444);
}

/**
 * Guarda la base actual en bases/bN si alguna versión la usa, y hace que esas versiones apunten ahí.
 * null si ninguna versión la usa (no hay nada que proteger). Lanza (y deja todo como estaba) si no lo logra.
 */
export function archivarBase(dir: string, slug: string, op: {ahora?: Date; fs?: FsArchivo} = {}): ResultadoArchivo | null {
	const fsa = op.fs ?? FS_REAL;
	const actual = (nombre: string) => `p/${slug}/${nombre}`;
	const usan: Array<{v: number; ruta: string; texto: string; edl: EdlConBase}> = [];
	for (const v of versionesDe(dir)) {
		const ruta = join(dir, `edit-v${v}.json`);
		const texto = readFileSync(ruta, 'utf8');
		let edl: EdlConBase;
		try {
			edl = JSON.parse(texto) as EdlConBase;
		} catch {
			continue; // una versión rota no se toca: validate.ts ya la reporta
		}
		if (edl.base === actual('base.mp4') || edl.texto_vivo?.persona === actual('person.webm')) usan.push({v, ruta, texto, edl});
	}
	if (usan.length === 0) return null;

	const raiz = join(dir, DIR_BASES);
	mkdirSync(raiz, {recursive: true});
	const n = 1 + Math.max(0, ...numerosUsados(dir, slug));
	const nombreCarpeta = `b${n}`;
	const carpeta = join(raiz, nombreCarpeta);
	const archivada = (nombre: string) => `p/${slug}/${DIR_BASES}/${nombreCarpeta}/${nombre}`;
	const archivos = ARCHIVOS_DE_BASE.filter((a) => existsSync(join(dir, a)));
	const hechas: typeof usan = [];
	try {
		mkdirSync(carpeta);
		for (const a of archivos) fsa.enlazar(join(dir, a), join(carpeta, a));
		for (const u of usan) {
			const nuevo: EdlConBase = {...u.edl};
			if (nuevo.base === actual('base.mp4')) nuevo.base = archivada('base.mp4');
			if (nuevo.texto_vivo?.persona === actual('person.webm')) nuevo.texto_vivo = {...nuevo.texto_vivo, persona: archivada('person.webm')};
			reescribir(u.ruta, `${JSON.stringify(nuevo, null, '\t')}\n`, fsa);
			hechas.push(u);
		}
		const registro = {creado_en: (op.ahora ?? new Date()).toISOString(), archivos, versiones: usan.map((u) => u.v), motivo: 'la base se rehízo (texto o encuadre nuevo)'};
		writeFileSync(join(carpeta, ARCHIVO_ARCHIVO_BASE), `${JSON.stringify(registro, null, '\t')}\n`);
	} catch (error) {
		// Deshacer: primero las versiones (que vuelvan a la base de siempre), después la carpeta.
		const sinDeshacer: number[] = [];
		for (const u of [...hechas].reverse()) {
			try {
				reescribir(u.ruta, u.texto, fsa);
			} catch {
				sinDeshacer.push(u.v);
			}
		}
		// Si alguna versión no volvió, bases/bN se queda: es lo que esa versión usa ahora.
		if (sinDeshacer.length === 0) rmSync(carpeta, {recursive: true, force: true});
		throw error;
	}
	return {carpeta: `${DIR_BASES}/${nombreCarpeta}`, archivos: [...archivos], versiones: usan.map((u) => u.v)};
}
