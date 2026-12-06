// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * prepare-public.ts — crea los accesos de `public/` que Remotion necesita para servir archivos:
 *   public/p → projects/   public/library → library/   public/demos → demos/   public/fx → tests/fixtures/
 *
 *   npx tsx tools/prepare-public.ts
 *
 * En macOS y Linux son symlinks; en Windows son "junctions" (no piden permisos de administrador).
 * Crea las carpetas de destino si faltan y no toca un acceso que ya apunta bien. `input/` nunca va en public/.
 */
import {existsSync, lstatSync, mkdirSync, readlinkSync, symlinkSync, unlinkSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {correr, esPrincipal, fallo} from './lib/failure.ts';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const ACCESOS: ReadonlyArray<{nombre: string; destino: string}> = [
	{nombre: 'p', destino: 'projects'},
	{nombre: 'library', destino: 'library'},
	{nombre: 'demos', destino: 'demos'},
	{nombre: 'fx', destino: 'tests/fixtures'},
];

export type ResultadoAcceso = {nombre: string; estado: 'creado' | 'ya-estaba'};

export function prepararPublic(raiz = RAIZ, plataforma: NodeJS.Platform = process.platform): ResultadoAcceso[] {
	const publico = join(raiz, 'public');
	mkdirSync(publico, {recursive: true});
	return ACCESOS.map(({nombre, destino}) => {
		const absoluto = join(raiz, destino);
		mkdirSync(absoluto, {recursive: true});
		const enlace = join(publico, nombre);
		if (existsSync(enlace) || esEnlace(enlace)) {
			if (esEnlace(enlace) && resolve(publico, readlinkSync(enlace)) === resolve(absoluto)) return {nombre, estado: 'ya-estaba'};
			// Старая ссылка (на proyectos/ или biblioteca/ до переименования): заменяем, это только ссылка.
			if (esEnlace(enlace) && esLegado(resolve(publico, readlinkSync(enlace)))) unlinkSync(enlace);
			else throw fallo(`подготовить public/${nombre}`, 'там уже есть что-то, что не указывает на' + destino, `проверьте public/${nombre} и удалите, если это старая ссылка`, 2);
		}
		// Windows: junction con ruta absoluta (sin admin). Mac/Linux: symlink relativo, como en git.
		if (plataforma === 'win32') symlinkSync(absoluto, enlace, 'junction');
		else symlinkSync(join('..', destino), enlace, 'dir');
		return {nombre, estado: 'creado'};
	});
}

/** Старые имена папок, на которые могли указывать ссылки в public/ до переименования. */
const LEGADO = new Set(['proyectos', 'biblioteca', 'pruebas']);

function esLegado(destino: string): boolean {
	return destino.split(/[\\/]/).some((s) => LEGADO.has(s)) || !existsSync(destino);
}

/** Убирает старую ссылку public/biblioteca (теперь public/library). Только ссылку, не папку. */
export function quitarEnlacesViejos(raiz = RAIZ): void {
	const viejo = join(raiz, 'public', 'biblioteca');
	if (esEnlace(viejo)) unlinkSync(viejo);
}

function esEnlace(ruta: string): boolean {
	try {
		return lstatSync(ruta).isSymbolicLink();
	} catch {
		return false;
	}
}

if (esPrincipal(import.meta.url)) {
	void correr(() => {
		quitarEnlacesViejos();
		for (const r of prepararPublic()) console.log(`public/${r.nombre}: ${r.estado === 'creado' ? 'создано' : 'уже было'}`);
	});
}
