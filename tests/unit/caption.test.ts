// SPDX-License-Identifier: MIT
import {describe, expect, it} from 'vitest';
import {aHashtag, armarPie, CIERRES, MAX_HASHTAGS, PieCreadorEsquema} from '../../tools/caption.ts';
import type {Palabra} from '../../tools/lib/director/text.ts';

const hablar = (texto: string): Palabra[] => texto.split(/\s+/).map((t, i) => ({i, t, d: i * 0.3, h: i * 0.3 + 0.25}));
const config = PieCreadorEsquema.parse({});

describe('aHashtag', () => {
	it('une palabras y deja solo letras y cifras', () => {
		expect(aHashtag('Claude Code')).toBe('#ClaudeCode');
		expect(aHashtag('#монтаж')).toBe('#монтаж');
		expect(aHashtag('ai-tools')).toBe('#AiTools');
		expect(aHashtag('2026')).toBeNull();
	});
});

describe('armarPie', () => {
	const uk = hablar('Монтаж рилсів забирає години. Claude робить монтаж за хвилину. Монтаж, субтитри і зуми готові. Дивись, як це працює.');
	it('ucraniano: gancho, cuerpo, cierre y hashtags', () => {
		const p = armarPie({palabras: uk, titular: null, idioma: 'uk', config, terminos: ['Claude']});
		expect(p.gancho).toBe('Монтаж рилсів забирає години.');
		expect(p.cuerpo.startsWith('Claude робить')).toBe(true);
		expect(p.cierre).toBe(CIERRES.uk);
		expect(p.hashtags[0]).toBe('#Claude');
		expect(p.hashtags).toContain('#монтаж');
		expect(p.hashtags.length).toBeLessThanOrEqual(MAX_HASHTAGS);
		expect(p.texto.split('\n\n')).toHaveLength(4);
	});
	it('fijos primero, sin duplicados y como máximo 5', () => {
		const c = PieCreadorEsquema.parse({hashtags_fijos: ['#ІІ', 'монтаж', 'a', 'b', 'c', 'd'], cierre: 'Підписуйся'});
		const p = armarPie({palabras: uk, titular: 'Монтаж\nза хвилину', idioma: 'uk', config: c, terminos: []});
		expect(p.hashtags).toEqual(['#ІІ', '#монтаж', '#a', '#b', '#c']);
		expect(p.gancho).toBe('Монтаж за хвилину');
		expect(p.cierre).toBe('Підписуйся');
	});
	it('no usa muletillas ni palabras de función como hashtag', () => {
		const es = hablar('Bueno entonces para editar reels necesitas plantillas. Las plantillas son para reels.');
		const p = armarPie({palabras: es, titular: null, idioma: 'es', config, terminos: []});
		expect(p.hashtags.slice(0, 2)).toEqual(['#reels', '#plantillas']);
		for (const h of p.hashtags) expect(['#bueno', '#entonces', '#para']).not.toContain(h);
	});
});
