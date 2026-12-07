import {mkdtempSync, cpSync, readFileSync, existsSync, writeFileSync, mkdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {PerfilMotorParcialEsquema} from '../../tools/lib/style-profile.ts';
import {styleIdFrom} from '@/lib/shared/slug';
import {DEFAULT_FORM, formFromProfile, historyLine, profileFromForm, validateStyleForm, type StyleForm} from '@/lib/shared/style';

const REPO = resolve(__dirname, '..', '..');
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>;
const neutra = read(join(REPO, 'style', 'styles', 'neutral-base', 'profile.json'));

const form: StyleForm = {...DEFAULT_FORM, id: 'dinamico', nombre: 'Динамичный', velocidad: 1.15, zooms_por_min: 4, tarjetas_por_min: 14, no_va: ['memes']};

describe('style wizard ↔ profile.json', () => {
	it('writes a motor that tools/lib/style-profile.ts accepts', () => {
		const p = profileFromForm(neutra, form, '2026-12-06');
		const r = PerfilMotorParcialEsquema.safeParse(p.motor);
		expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
		expect((p.motor as {zooms: {por_min: number}}).zooms.por_min).toBe(4);
		expect(p.referencias).toEqual(neutra.referencias); // keys the form does not own stay
	});

	it('zooms at 0 → null (the director places none)', () => {
		const p = profileFromForm(neutra, {...form, zooms_por_min: 0}, '2026-12-06');
		expect((p.motor as {zooms: unknown}).zooms).toBeNull();
		expect(PerfilMotorParcialEsquema.safeParse(p.motor).success).toBe(true);
	});

	it('corrections: all off → null, otherwise levels the base accepts and reads back', () => {
		expect((profileFromForm(neutra, form, '2026-12-07').motor as {correccion: unknown}).correccion).toBeNull();
		const p = profileFromForm(neutra, {...form, corr_voz: 'media', corr_imagen: 'suave'}, '2026-12-07');
		const r = PerfilMotorParcialEsquema.safeParse(p.motor);
		expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
		expect((p.motor as {correccion: unknown}).correccion).toMatchObject({voz: 'media', imagen: 'suave', ruido: null});
		expect(formFromProfile('x', {}, p, {})).toMatchObject({corr_voz: 'media', corr_imagen: 'suave', corr_ruido: 'off'});
		expect(validateStyleForm({...form, corr_ruido: 'max' as never}, false).join()).toContain('коррекция');
	});

	it('reads back what it wrote', () => {
		const p = profileFromForm(neutra, form, '2026-12-06');
		const back = formFromProfile('dinamico', {nombre: 'Динамичный'}, p, {origen: 'referencias'});
		expect(back).toMatchObject({velocidad: 1.15, zooms_por_min: 4, tarjetas_por_min: 14, no_va: ['memes'], subs_min: 2, subs_max: 3});
	});

	it('validates ranges and ids', () => {
		expect(validateStyleForm(form, true)).toEqual([]);
		expect(validateStyleForm({...form, id: 'Bad Id'}, true).length).toBe(1);
		expect(validateStyleForm({...form, id: '_template'}, true).length).toBeGreaterThan(0);
		expect(validateStyleForm({...form, subs_min: 5, subs_max: 2}, true)).toContain('субтитры: минимум слов больше максимума');
		expect(validateStyleForm({...form, velocidad: 3}, true).length).toBe(1);
	});

	it('history line is dated and quotes the creator', () => {
		expect(historyLine({...form, lo_que_le_gusta: 'швидкий\nтемп'}, '2026-12-06', true)).toMatch(/^- 2026-12-06: создан .*нравится: «швидкий темп»\.$/);
	});

	it('style ids from names', () => {
		expect(styleIdFrom('Мій стиль Reels!')).toBe('mii-styl-reels');
	});
});

describe('lib/server/styles on a copy of style/styles', () => {
	let root = '';
	beforeAll(() => {
		root = mkdtempSync(join(tmpdir(), 'rf-styles-'));
		mkdirSync(join(root, 'style'), {recursive: true});
		cpSync(join(REPO, 'style', 'styles'), join(root, 'style', 'styles'), {recursive: true});
		// Only the shipped registry: the author's own styles on this machine must not leak into the test.
		rmSync(join(root, 'style', 'styles', 'styles.local.json'), {force: true});
		writeFileSync(join(root, 'creator.json'), '{"estilo_activo": "neutral-base"}\n');
		process.env.REEL_ROOT = root;
	});
	afterAll(() => {
		delete process.env.REEL_ROOT;
	});

	it('creates, edits and approves a style', async () => {
		const {createStyle, readStyleForm, setStyleState, updateStyle} = await import('@/lib/server/styles');
		createStyle({...form, base: 'neutral-base', lo_que_le_gusta: 'карточки'});
		const dir = join(root, 'style', 'styles', 'dinamico');
		expect(existsSync(join(dir, 'profile.md'))).toBe(true);
		expect(readFileSync(join(dir, 'profile.md'), 'utf8')).toContain('# Стиль Динамичный');
		const reg = read(join(root, 'style', 'styles', 'styles.local.json')) as {estilos: {id: string; estado: string}[]};
		expect(reg.estilos.map((e) => e.id)).toEqual(['dinamico']);
		const shared = read(join(root, 'style', 'styles', 'styles.json')) as {estilos: {id: string}[]};
		expect(shared.estilos.map((e) => e.id)).toEqual(['neutral-base']);
		expect(reg.estilos.find((e) => e.id === 'dinamico')?.estado).toBe('en-prueba');
		expect(() => createStyle({...form})).toThrow(/уже есть/);

		updateStyle('dinamico', {...readStyleForm('dinamico').form, velocidad: 1.2});
		expect(readStyleForm('dinamico').form.velocidad).toBe(1.2);
		const md = readFileSync(join(dir, 'profile.md'), 'utf8');
		expect(md.match(/^- 20\d\d-\d\d-\d\d: /gm)?.length).toBe(2);

		setStyleState('dinamico', 'aprobado');
		expect(read(join(dir, 'profile.json')).estado).toBe('aprobado');
		expect(() => setStyleState('neutral-base', 'descartado')).toThrow();
		expect(() => updateStyle('neutral-base', form)).toThrow();
	});
});
