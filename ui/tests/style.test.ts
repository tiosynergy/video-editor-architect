import {mkdtempSync, cpSync, readFileSync, existsSync, writeFileSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {PerfilMotorParcialEsquema} from '../../herramientas/lib/perfil-estilo.ts';
import {styleIdFrom} from '@/lib/shared/slug';
import {DEFAULT_FORM, formFromProfile, historyLine, profileFromForm, validateStyleForm, type StyleForm} from '@/lib/shared/style';

const REPO = resolve(__dirname, '..', '..');
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>;
const neutra = read(join(REPO, 'estilo', 'estilos', 'base-neutra', 'perfil.json'));

const form: StyleForm = {...DEFAULT_FORM, id: 'dinamico', nombre: 'Динамичный', velocidad: 1.15, zooms_por_min: 4, tarjetas_por_min: 14, no_va: ['memes']};

describe('style wizard ↔ perfil.json', () => {
	it('writes a motor that herramientas/lib/perfil-estilo.ts accepts', () => {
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

	it('reads back what it wrote', () => {
		const p = profileFromForm(neutra, form, '2026-12-06');
		const back = formFromProfile('dinamico', {nombre: 'Динамичный'}, p, {origen: 'referencias'});
		expect(back).toMatchObject({velocidad: 1.15, zooms_por_min: 4, tarjetas_por_min: 14, no_va: ['memes'], subs_min: 2, subs_max: 3});
	});

	it('validates ranges and ids', () => {
		expect(validateStyleForm(form, true)).toEqual([]);
		expect(validateStyleForm({...form, id: 'Bad Id'}, true).length).toBe(1);
		expect(validateStyleForm({...form, id: '_plantilla'}, true).length).toBeGreaterThan(0);
		expect(validateStyleForm({...form, subs_min: 5, subs_max: 2}, true)).toContain('субтитры: минимум слов больше максимума');
		expect(validateStyleForm({...form, velocidad: 3}, true).length).toBe(1);
	});

	it('history line is dated and quotes the creator', () => {
		expect(historyLine({...form, lo_que_le_gusta: 'швидкий\nтемп'}, '2026-12-06', true)).toMatch(/^- 2026-12-06: creado .*le gusta: «швидкий темп»\.$/);
	});

	it('style ids from names', () => {
		expect(styleIdFrom('Мій стиль Reels!')).toBe('mii-styl-reels');
	});
});

describe('lib/server/styles on a copy of estilo/estilos', () => {
	let root = '';
	beforeAll(() => {
		root = mkdtempSync(join(tmpdir(), 'rf-styles-'));
		mkdirSync(join(root, 'estilo'), {recursive: true});
		cpSync(join(REPO, 'estilo', 'estilos'), join(root, 'estilo', 'estilos'), {recursive: true});
		writeFileSync(join(root, 'creador.json'), '{"estilo_activo": "base-neutra"}\n');
		process.env.REEL_ROOT = root;
	});
	afterAll(() => {
		delete process.env.REEL_ROOT;
	});

	it('creates, edits and approves a style', async () => {
		const {createStyle, readStyleForm, setStyleState, updateStyle} = await import('@/lib/server/styles');
		createStyle({...form, base: 'base-neutra', lo_que_le_gusta: 'карточки'});
		const dir = join(root, 'estilo', 'estilos', 'dinamico');
		expect(existsSync(join(dir, 'perfil.md'))).toBe(true);
		expect(readFileSync(join(dir, 'perfil.md'), 'utf8')).toContain('# Estilo Динамичный');
		const reg = read(join(root, 'estilo', 'estilos', 'estilos.json')) as {estilos: {id: string; estado: string}[]};
		expect(reg.estilos.find((e) => e.id === 'dinamico')?.estado).toBe('en-prueba');
		expect(() => createStyle({...form})).toThrow(/уже есть/);

		updateStyle('dinamico', {...readStyleForm('dinamico').form, velocidad: 1.2});
		expect(readStyleForm('dinamico').form.velocidad).toBe(1.2);
		const md = readFileSync(join(dir, 'perfil.md'), 'utf8');
		expect(md.match(/^- 20\d\d-\d\d-\d\d: /gm)?.length).toBe(2);

		setStyleState('dinamico', 'aprobado');
		expect(read(join(dir, 'perfil.json')).estado).toBe('aprobado');
		expect(() => setStyleState('base-neutra', 'descartado')).toThrow();
		expect(() => updateStyle('base-neutra', form)).toThrow();
	});
});
