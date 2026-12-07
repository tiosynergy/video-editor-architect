import {describe, expect, it} from 'vitest';
import {esSlugValido, MAX_SLUG, SLUG_CUERPO, slugDe, slugDeUrl, slugLibre, temaDeSlug} from '../../tools/lib/slug.ts';

describe('slug de proyecto en cualquier idioma', () => {
	it('acepta los slugs ASCII de siempre', () => {
		for (const s of ['test3', '2026-10-03-claude-code', '_demo', 'a', 'reel_2']) expect(esSlugValido(s), s).toBe(true);
	});

	it('acepta cirílico, ucraniano (ї/є/ґ), acentos y otros alfabetos', () => {
		for (const s of ['2026-12-07-тест-кирилиці', '2026-12-07-їжак-єнот-ґанок', '2026-12-07-tomá-ñandú', '2026-12-07-東京', '2026-12-07-नमस्ते', 'ελληνικά'])
			expect(esSlugValido(s), s).toBe(true);
	});

	it('rechaza mayúsculas, espacios, signos, emoji, puntos y separadores de ruta', () => {
		for (const s of ['Тест', 'mi reel', 'reel!', 'reel🎯', 'a.b', 'a/b', 'a\\b', '-reel', '.reel', '', 'reel\u0000', 'reel​'])
			expect(esSlugValido(s), JSON.stringify(s)).toBe(false);
	});

	it('rechaza formas no NFC y marcas sueltas', () => {
		expect(esSlugValido('tomá'.normalize('NFD'))).toBe(false);
		expect(esSlugValido('a-́b')).toBe(false);
	});

	it('rechaza nombres reservados de Windows y de MG-Studio', () => {
		for (const s of ['con', 'nul', 'aux', 'prn', 'com1', 'lpt9', 'com¹', '_logs', '_trash']) expect(esSlugValido(s), s).toBe(false);
		expect(esSlugValido('console')).toBe(true);
	});

	it('limita a 80 unidades', () => {
		expect(esSlugValido('я'.repeat(MAX_SLUG))).toBe(true);
		expect(esSlugValido('я'.repeat(MAX_SLUG + 1))).toBe(false);
	});

	it('temaDeSlug pasa a minúsculas NFC, cambia lo demás por "-" y quita los emoji', () => {
		expect(temaDeSlug('Цілі без бажання! 🎯')).toBe('цілі-без-бажання');
		expect(temaDeSlug('Tomá'.normalize('NFD') + ' Ñandú (2)')).toBe('tomá-ñandú-2');
		expect(temaDeSlug('  ...  ')).toBe('');
		expect(temaDeSlug('🎯🔥')).toBe('');
		expect(temaDeSlug('a/b\\c:d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j');
	});

	it('slugDe arma AAAA-MM-DD-tema y corta en 80 sin partir caracteres', () => {
		expect(slugDe('2026-12-07', 'Тест кирилиці')).toBe('2026-12-07-тест-кирилиці');
		expect(slugDe('2026-13-07', 'x')).toBeNull();
		expect(slugDe('2026-12-07', '!!!')).toBeNull();
		const largo = slugDe('2026-12-07', '😀a'.repeat(60));
		expect(largo).not.toBeNull();
		expect(largo!.length).toBeLessThanOrEqual(MAX_SLUG);
		expect(esSlugValido(largo!)).toBe(true);
		const sustitutos = slugDe('2026-12-07', '𝒜'.repeat(50));
		expect(sustitutos === null || esSlugValido(sustitutos)).toBe(true);
	});

	it('slugLibre propone -2, -3… para carpetas que ya existen, sin pasar de 80', () => {
		const ocupados = new Set(['2026-12-07-тест', '2026-12-07-тест-2']);
		expect(slugLibre('2026-12-07-тест', (s) => ocupados.has(s))).toBe('2026-12-07-тест-3');
		expect(slugLibre('libre', () => false)).toBe('libre');
		const lleno = 'я'.repeat(MAX_SLUG);
		const otro = slugLibre(lleno, (s) => s === lleno);
		expect(otro.length).toBeLessThanOrEqual(MAX_SLUG);
		expect(otro.endsWith('-2')).toBe(true);
		expect(esSlugValido(otro)).toBe(true);
	});

	it('slugDeUrl decodifica el segmento de URL', () => {
		expect(slugDeUrl(encodeURIComponent('2026-12-07-тест'))).toBe('2026-12-07-тест');
		expect(slugDeUrl('test3')).toBe('test3');
		expect(slugDeUrl('%E0%A4%A')).toBe('%E0%A4%A');
	});

	it('SLUG_CUERPO sirve para armar rutas p/<slug>/…', () => {
		const re = new RegExp(`^p/(${SLUG_CUERPO})/base\\.mp4$`, 'u');
		expect(re.exec('p/2026-12-07-тест/base.mp4')?.[1]).toBe('2026-12-07-тест');
		expect(re.test('p/../base.mp4')).toBe(false);
	});
});
