// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * build-edl.ts <slug> — junta lo que ya calcularon las etapas en una edición nueva (edit-vN.json).
 *
 *   npx tsx tools/build-edl.ts <slug> [--desde-cero]
 *
 * - Base: projects/<slug>/base.mp4 (sus cuadros salen de la verificación de la etapa "base" del manifest).
 * - Subtítulos: projects/<slug>/subtitles.json (los subtítulos y el estilo con que se midió su ancho).
 * - Dirección: si existe projects/<slug>/direction.json (lo escribe el director: titular, tarjetas,
 *   stickers, inserts, zooms, efectos, sfx_extra, resaltar_palabras), se copia tal cual.
 * Nunca sobrescribe: escribe la versión siguiente a la más alta que exista y la valida con validate.ts.
 * Sale con 0, 1 o 2 (ver tools/lib/failure.ts).
 */
import {existsSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {EdicionBase, edicionVacia, type Edicion} from '../src/schema/edl';
import {correr, esPrincipal, fallo} from './lib/failure';
import {RAIZ} from './lib/manifest';
import {esSlugValido, REGLA_SLUG} from './lib/slug';
import {anotarOrigen} from './lib/version-origin';
import {huellaArchivo, mismaHuella, type HuellaBase} from './lib/base-archive';
import {validarEdicion} from './validate';

const USO = 'npx tsx tools/build-edl.ts <slug>';

/** Campos que puede traer direction.json; lo demás se ignora. */
const CAMPOS_DIRECCION = ['titular', 'tarjetas', 'stickers', 'inserts', 'zooms', 'efectos', 'sfx_extra', 'resaltar_palabras', 'musica'] as const;

export function versionesExistentes(dir: string): number[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.map((n) => /^edit-v(\d+)\.json$/.exec(n)?.[1])
		.filter((v): v is string => v !== undefined)
		.map(Number)
		.sort((a, b) => a - b);
}

function leerJson(ruta: string, que: string): unknown {
	try {
		return JSON.parse(readFileSync(ruta, 'utf8'));
	} catch (error) {
		throw fallo(que, `${ruta} — некорректный JSON`, 'снова запустите этап, который его создаёт', 2, error);
	}
}

/** Arma la edición a partir de los archivos del proyecto (sin escribir nada). */
export function armarEdicion(slug: string, dirProyecto: string): Edicion {
	const rutaManifest = join(dirProyecto, 'manifest.json');
	if (!existsSync(join(dirProyecto, 'base.mp4')) || !existsSync(rutaManifest)) {
		throw fallo('собрать монтаж', `нет projects/${slug}/base.mp4`, 'сначала запустите cuts.ts и base.ts', 2);
	}
	const manifest = leerJson(rutaManifest, 'прочитать manifest') as {etapas?: {base?: {estado?: string; verificacion?: {cuadros?: number}}}};
	// base.ts marca la etapa "en-curso" antes de codificar: si sigue así, la base nueva no terminó (la cortaron,
	// p. ej. al reiniciar MG-Studio a mitad) y el base.mp4 que queda es de los cortes anteriores.
	if (manifest.etapas?.base?.estado === 'en-curso') {
		throw fallo(
			'собрать монтаж',
			'сборка базы по новому тексту не закончилась: её прервали (например, MG-Studio перезапустили во время монтажа), а base.mp4 остался от прежней нарезки',
			`снова утвердите текст в MG-Studio (или запустите base.ts ${slug}): база пересоберётся за несколько минут`,
			2,
		);
	}
	const cuadros = manifest.etapas?.base?.verificacion?.cuadros;
	if (typeof cuadros !== 'number' || cuadros <= 0) {
		throw fallo('собрать монтаж', 'в manifest нет проверенных кадров базы', `снова запустите base.ts ${slug}`, 2);
	}
	const edicion: Record<string, unknown> = {
		...edicionVacia,
		estilo_version: '0.1.0',
		estilo_hash: 'mini-estilo',
		base: `p/${slug}/base.mp4`,
		// Si la base se rehace después, esta versión se queda con la suya (bases/bN) y la huella lo comprueba.
		base_huella: huellaArchivo(join(dirProyecto, 'base.mp4')),
		duracion_s: Math.round((cuadros / 30) * 1e6) / 1e6,
	};
	const rutaSubs = join(dirProyecto, 'subtitles.json');
	if (existsSync(rutaSubs)) {
		const subs = leerJson(rutaSubs, 'прочитать субтитры') as {subtitulos?: unknown; estilo?: Record<string, unknown>};
		edicion.subtitulos = subs.subtitulos ?? [];
		if (subs.estilo) edicion.estilos = {subtitulos: subs.estilo};
	}
	const rutaDireccion = join(dirProyecto, 'direction.json');
	if (existsSync(rutaDireccion)) {
		const direccion = leerJson(rutaDireccion, 'прочитать режиссуру') as Record<string, unknown>;
		// Una dirección medida sobre otra base (el texto cambió y el director no llegó a correr) pondría cada capa a
		// destiempo: mejor no armar nada. Una dirección de antes, sin huella, cuenta como de otra base si es más vieja
		// que base.mp4 (el director siempre corre después de rehacer la base).
		const deBase = direccion.base_huella as HuellaBase | undefined;
		const otraBase =
			deBase && typeof deBase === 'object'
				? !mismaHuella(deBase, edicion.base_huella as HuellaBase)
				: statSync(rutaDireccion).mtimeMs + 1000 < statSync(join(dirProyecto, 'base.mp4')).mtimeMs;
		if (otraBase) {
			throw fallo(
				'собрать монтаж',
				`режиссура (direction.json) собрана на прежней базе: после смены текста её тайминги не совпадут с видео`,
				`сначала запустите режиссёра заново: npx tsx tools/director.ts ${slug} (в MG-Studio — «Утвердить текст» ещё раз)`,
				2,
			);
		}
		for (const campo of CAMPOS_DIRECCION) if (direccion[campo] !== undefined) edicion[campo] = direccion[campo];
		if (typeof direccion.estilo_version === 'string') edicion.estilo_version = direccion.estilo_version;
		if (typeof direccion.estilo_hash === 'string') edicion.estilo_hash = direccion.estilo_hash;
		if (direccion.estilos && typeof direccion.estilos === 'object') {
			edicion.estilos = {...(edicion.estilos as object), ...(direccion.estilos as object)};
		}
	}
	const r = EdicionBase.safeParse(edicion);
	if (!r.success) {
		const detalle = r.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`).join('; ');
		throw fallo('собрать монтаж', `то, что собрали этапы, не соответствует контракту (${detalle})`, 'проверьте subtitles.json и direction.json', 2);
	}
	return r.data;
}

async function main(): Promise<void> {
	const slug = process.argv.slice(2).find((a) => !a.startsWith('--'));
	if (!slug) throw fallo('собрать монтаж', 'не указан slug', `запустите ${USO}`, 2);
	if (!esSlugValido(slug)) throw fallo('собрать монтаж', `"${slug}" — некорректный slug`, `используйте ${REGLA_SLUG}`, 2);
	const dir = join(RAIZ, 'projects', slug);
	const edicion = armarEdicion(slug, dir);
	const {hallazgos} = validarEdicion(edicion);
	if (hallazgos.length > 0) {
		for (const h of hallazgos) console.log(`  - [${h.regla}] ${h.donde}: ${h.detalle}`);
		throw fallo('собрать монтаж', `не выполнено правил: ${hallazgos.length}`, 'исправьте пункты выше и соберите снова', 2);
	}
	const version = (versionesExistentes(dir).at(-1) ?? 0) + 1;
	const ruta = join(dir, `edit-v${version}.json`);
	writeFileSync(ruta, `${JSON.stringify(edicion, null, '\t')}\n`, {flag: 'wx'});
	anotarOrigen(dir, version, {tipo: 'director'});
	console.log(
		`Монтаж готов: projects/${slug}/edit-v${version}.json · ${edicion.duracion_s.toFixed(2)} с · субтитров: ${edicion.subtitulos.length} · карточек: ${edicion.tarjetas.length} · стикеров: ${edicion.stickers.length} · вставок: ${edicion.inserts.length}`,
	);
}

if (esPrincipal(import.meta.url)) void correr(main);
