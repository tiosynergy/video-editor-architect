// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * Regla única para el nombre de la carpeta de un proyecto (projects/<slug>/). La usan las herramientas y MG-Studio
 * (ui/, también en el navegador): por eso este archivo es puro, sin node:*.
 *
 * Formato recomendado: AAAA-MM-DD-tema, con la tema en cualquier idioma ("2026-12-07-цілі-без-бажання").
 * - Letras de cualquier alfabeto en minúsculas (con sus marcas: acentos en NFC, matras), cifras, "-" y "_".
 * - Nada de espacios, puntos, emoji ni signos: no valen en todos los sistemas de archivos, en URL ni en la línea de
 *   comandos. `temaDeSlug` los convierte en "-" (los emoji se quitan).
 * - "_" al inicio se permite para proyectos de prueba; "_logs" y "_trash" están reservados (los usan el registro de
 *   tareas y la papelera de MG-Studio). Tampoco valen los nombres reservados de Windows (con, nul, com1…).
 * - Hasta 80 unidades UTF-16.
 */

export const MAX_SLUG = 80;

/** El cuerpo de un slug para armar otras expresiones (con la bandera `u`), p. ej. `p/<slug>/base.mp4`. */
export const SLUG_CUERPO = '[\\p{L}\\p{N}_][\\p{L}\\p{M}\\p{N}_-]{0,79}';

const PATRON_SLUG = new RegExp(`^${SLUG_CUERPO}$`, 'u');
const SLUGS_RESERVADOS = new Set(['_logs', '_trash']);
const RESERVADO_WINDOWS = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i;
/** Una marca (acento suelto, selector de variante) que no sigue a una letra o cifra. */
const MARCA_SUELTA = /(?<![\p{L}\p{N}\p{M}])\p{M}/u;

export function esSlugValido(slug: string): boolean {
	return (
		typeof slug === 'string' &&
		slug.length <= MAX_SLUG &&
		PATRON_SLUG.test(slug) &&
		slug === slug.normalize('NFC') &&
		slug === slug.toLowerCase() &&
		!MARCA_SUELTA.test(slug) &&
		!SLUGS_RESERVADOS.has(slug) &&
		!RESERVADO_WINDOWS.test(slug)
	);
}

export const REGLA_SLUG = 'строчные буквы любого языка, цифры, "-" и "_", без пробелов и знаков (до 80 символов; например, 2026-10-03-тема)';

/** "Цілі без бажання! 🎯" → "цілі-без-бажання": la tema como entra en un slug ("" si no queda ninguna letra ni cifra). */
export function temaDeSlug(texto: string): string {
	return texto
		.normalize('NFC')
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
		.replace(/(?<![\p{L}\p{N}\p{M}])\p{M}+/gu, '')
		.replace(/-{2,}/g, '-')
		.replace(/^-+|-+$/g, '');
}

/** Corta a `max` unidades UTF-16 sin partir un carácter (pares sustitutos) y sin dejar un "-" al final. */
function cortar(s: string, max: number): string {
	if (s.length <= max) return s;
	let out = '';
	for (const c of s) {
		if (out.length + c.length > max) break;
		out += c;
	}
	return out.replace(/-+$/, '');
}

const FECHA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * La fecha (AAAA-MM-DD) y la tema en cualquier idioma → el slug, o null si la fecha no vale o la tema no tiene ni una
 * letra ni una cifra. Se corta a 80 caracteres.
 */
export function slugDe(fecha: string, tema: string): string | null {
	const t = temaDeSlug(tema);
	if (!FECHA.test(fecha) || !t) return null;
	const s = cortar(`${fecha}-${t}`, MAX_SLUG);
	return esSlugValido(s) ? s : null;
}

/** El slug si está libre; si no, el primero libre de "<slug>-2", "<slug>-3"… (cortando la tema para no pasar de 80). */
export function slugLibre(slug: string, ocupado: (s: string) => boolean): string {
	if (!ocupado(slug)) return slug;
	for (let n = 2; n < 10_000; n++) {
		const sufijo = `-${n}`;
		const s = `${cortar(slug, MAX_SLUG - sufijo.length)}${sufijo}`;
		if (!ocupado(s)) return s;
	}
	throw new Error(`нет свободного имени для ${slug}`);
}

/** El slug de un segmento de URL: un parámetro con caracteres no ASCII puede llegar codificado ("%D1%86…"). */
export function slugDeUrl(crudo: string): string {
	if (!crudo.includes('%')) return crudo.normalize('NFC');
	try {
		return decodeURIComponent(crudo).normalize('NFC');
	} catch {
		return crudo;
	}
}
