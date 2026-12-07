import {describe, expect, it} from 'vitest';
import {checkCommand} from '@/lib/server/commands';
import {isInside} from '@/lib/server/root';
import {layersOf} from '@/lib/server/projects';
import {localDate, suggestSlug, topicFromFile} from '@/lib/shared/slug';
import {esSlugValido} from '../../tools/lib/slug.ts';
import {onlyDeletions, parseProposedText, replaceScript} from '@/lib/shared/text';
import {findingTime, parseValidation, rulesLine, secondsIn} from '@/lib/shared/validation';

const PROPUESTO = `# Texto propuesto · demo

<!--
comentario
-->

- Crudo: 60.00 s → base: 40.00 s (-33 %), 5 tramos.

## Guion

Привіт, сьогодні покажу три інструменти.

Перший це Claude.

## Frases descartadas

1. «Привіт, сьогодні покажу» (0.50 s–1.80 s) — toma repetida.
2. «ну це» (10.00 s–10.40 s) — arranque en falso.

## Para revisar

- nada
`;

describe('proposed-text.md', () => {
	it('reads the script and the discarded phrases', () => {
		const t = parseProposedText(PROPUESTO);
		expect(t.script).toBe('Привіт, сьогодні покажу три інструменти.\n\nПерший це Claude.');
		expect(t.discarded).toHaveLength(2);
		expect(t.discarded[0]).toMatchObject({n: 1, text: 'Привіт, сьогодні покажу', from: '0.50 s', to: '1.80 s', reason: 'toma repetida'});
	});

	it('reads the Russian titles that cuts.ts writes now', () => {
		const ru = PROPUESTO.replace('## Guion', '## Текст').replace('## Frases descartadas', '## Отброшенные фразы').replace('toma repetida', 'повторный дубль');
		const t = parseProposedText(ru);
		expect(t.script).toBe('Привіт, сьогодні покажу три інструменти.\n\nПерший це Claude.');
		expect(t.discarded[0]).toMatchObject({n: 1, reason: 'повторный дубль'});
		expect(parseProposedText(replaceScript(ru, 'Перший це Claude.')).script).toBe('Перший це Claude.');
	});

	it('replaces only the Guion section', () => {
		const out = replaceScript(PROPUESTO, 'Перший це Claude.');
		const t = parseProposedText(out);
		expect(t.script).toBe('Перший це Claude.');
		expect(t.discarded).toHaveLength(2);
		expect(out).toContain('## Para revisar');
	});

	it('accepts deletions and refuses added or reordered words', () => {
		const original = 'Привіт, сьогодні покажу три інструменти. Перший це Claude.';
		expect(onlyDeletions(original, 'Привіт, покажу три інструменти.')).toBe(true);
		expect(onlyDeletions(original, 'Привіт, покажу чотири інструменти.')).toBe(false);
		expect(onlyDeletions(original, 'Claude перший.')).toBe(false);
		expect(onlyDeletions("м’ята і пам'ять", "м'ята пам’ять")).toBe(true);
		expect(onlyDeletions('старі тілі не надихають', 'старі цілі не надихають')).toBe(true);
	});
});

describe('commands allowed from the UI', () => {
	it('passes allowed flags and finds the slug', () => {
		expect(checkCommand('edit', ['D:\\Videos\\IMG_1.MOV', '--slug', '2026-12-05-test', '--all'])).toMatchObject({slug: '2026-12-05-test', heavy: true});
		expect(checkCommand('validate', ['projects/demo/edit-v2.json', '--json']).slug).toBe('demo');
		expect(checkCommand('render', ['demo', '--version', '2', '--4k']).args).toEqual(['demo', '--version', '2', '--4k']);
		// Folder names in any language, and raw videos with letters of any language in their path.
		expect(checkCommand('edit', ['media/2026-12-07-Відео.mov', '--slug', '2026-12-07-тест-кирилиці']).slug).toBe('2026-12-07-тест-кирилиці');
		expect(checkCommand('render', ['2026-12-07-тест-кирилиці', '--draft']).slug).toBe('2026-12-07-тест-кирилиці');
		expect(checkCommand('validate', ['projects\\2026-12-07-tomá\\edit-v1.json']).slug).toBe('2026-12-07-tomá');
		expect(() => checkCommand('edit', ['x.mov', '--slug', 'Тест'])).toThrow();
		expect(() => checkCommand('edit', ['x.mov', '--slug', 'con'])).toThrow();
	});

	it('refuses unknown commands, unknown flags, spend flags and path tricks', () => {
		expect(() => checkCommand('style-corpus', [])).toThrow();
		expect(() => checkCommand('edit', ['x.mov', '--yes-spend=5'])).toThrow();
		expect(() => checkCommand('render', ['demo', '--version', '2; rm -rf /'])).toThrow();
		expect(() => checkCommand('validate', ['../../etc/passwd'])).toThrow();
		expect(() => checkCommand('edit', ['--slug', 'Bad Slug'])).toThrow();
		expect(() => checkCommand('doctor', ['extra'])).toThrow();
	});
});

describe('paths', () => {
	it('keeps paths inside the repository', () => {
		expect(isInside('/repo', '/repo/projects/x/output/a.mp4')).toBe(true);
		expect(isInside('/repo', '/repo/../etc')).toBe(false);
		expect(isInside('/repo/projects', '/repo/creator.json')).toBe(false);
	});
});

describe('validation output', () => {
	const stdout = JSON.stringify({
		hallazgos: [
			{regla: 'R1', donde: 'k3', detalle: 'tapa la boca 24 px'},
			{regla: 'R2', donde: 's1', detalle: 'fuera de la zona segura en 12,5 s'},
		],
		reglas: [
			{regla: 'R1', nombre: 'cara', estado: 'FALLA', detalle: '1 falla(s)'},
			{regla: 'R2', nombre: 'zona', estado: 'FALLA', detalle: '1 falla(s)'},
			{regla: 'R3', nombre: 'sfx', estado: 'PASA', detalle: 'ok'},
			{regla: 'R9', nombre: 'demo', estado: 'N/A', detalle: 'sin demos'},
		],
		avisos: [],
	});

	it('parses findings and the rules line', () => {
		const r = parseValidation(2, 2, `${stdout}\n`, 'fallo');
		expect(r.ok).toBe(false);
		expect(r.findings[1].seconds).toBe(12.5);
		expect(rulesLine(r.rules)).toEqual({passed: 1, total: 3, na: 1});
		const layers = layersOf({tarjetas: [{id: 'k3', desde: 4, hasta: 6, texto: 'Claude'}]});
		expect(findingTime(r.findings[0], layers)).toBe(4);
	});

	it('reports when the CLI printed no JSON', () => {
		expect(parseValidation(1, 2, '', 'no existe').error).toContain('no existe');
	});

	it('reads seconds', () => {
		expect(secondsIn('en 3.2 s')).toBe(3.2);
		expect(secondsIn('sin tiempo')).toBeNull();
		expect(secondsIn('лицо закрыто при t=4.5 с')).toBe(4.5);
		expect(secondsIn('в 2,5 с')).toBe(2.5);
		expect(secondsIn('без времени')).toBeNull();
	});
});

describe('layers', () => {
	it('flattens an EDL by start time with removal keys by text', () => {
		const l = layersOf({
			titular: {texto: 'Три\nінструменти', desde: 0, hasta: 30},
			tarjetas: [{id: 'k1', desde: 5, hasta: 7, texto: 'Claude'}],
			stickers: [{id: 'st1', desde: 2, hasta: 4, asset: 'library/stickers/money.png'}],
			zooms: [],
			sfx_extra: [{en: 1, sfx: {asset: 'library/sfx/pop.wav'}}],
		});
		expect(l.map((x) => x.kind)).toEqual(['titular', 'sfx', 'sticker', 'tarjeta']);
		expect(l.find((x) => x.kind === 'tarjeta')?.removeKey).toBe('Claude');
		expect(l[0].label).toBe('Три інструменти');
	});

	it('a sticker from the draft is removed by its concept, which survives renumbering; an old one by its id', () => {
		const l = layersOf({
			stickers: [
				{id: 'k1', desde: 2, hasta: 4, asset: 'library/stickers/money.png', concepto: 'dinero'},
				{id: 'k2', desde: 5, hasta: 6, asset: 'library/stickers/old.png'},
			],
		});
		expect(l.map((x) => x.removeKey)).toEqual(['sticker:dinero', 'k2']);
		const withCatalog = layersOf({stickers: [{id: 'k3', desde: 1, hasta: 2, asset: 'library/stickers/logos/apple.png', catalogo: 'logo-apple'}]});
		expect(withCatalog[0].catalog).toBe('logo-apple');
	});
});

describe('slug', () => {
	it('suggests a valid slug from a Cyrillic file name', () => {
		const s = suggestSlug('D:\\Videos\\IMG_4874 Мій рілс.MOV', new Date('2026-12-05T10:00:00Z'));
		expect(s).toBe('2026-12-05-img-4874-мій-рілс');
		expect(esSlugValido(s)).toBe(true);
	});

	it('keeps the topic in the language of the file name and never yields an invalid name', () => {
		const d = new Date(2026, 11, 7, 12);
		expect(suggestSlug('Цілі без бажання 🎯.mp4', d)).toBe('2026-12-07-цілі-без-бажання');
		expect(suggestSlug('🎯.mov', d)).toBe('2026-12-07-reel');
		expect(topicFromFile('C:\\x\\IMG_4874  Мій_рілс.MOV')).toBe('IMG 4874 Мій рілс');
		expect(localDate(new Date(2026, 0, 2, 23, 59))).toBe('2026-01-02');
	});
});

describe('stage names', () => {
	it('shows the Spanish stage names of older records in Russian', async () => {
		const {stageName} = await import('@/lib/shared/stages');
		expect(stageName('cortes (texto aprobado)')).toBe('нарезка (утверждённый текст)');
		expect(stageName('нарезка (предложение)')).toBe('нарезка (предложение)');
	});
});
