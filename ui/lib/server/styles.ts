import 'server-only';
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {formFromProfile, historyLine, profileFromForm, sourcesFromForm, STYLE_ID, validateStyleForm, type StyleForm} from '@/lib/shared/style';
import {insideRepo} from './root';

/**
 * style/styles/: one folder per style (profile.md, profile.json, learnings.md, sources.json) and the registry
 * styles.json. See style/styles/README.md. The wizard only creates styles "en-prueba" and edits their numbers;
 * the training itself (/learn-style, /train-style) stays in Claude Code.
 */

type Json = Record<string, unknown>;
type Entry = {id: string; nombre?: string; carpeta?: string; estado?: string; desde?: string | null; referencia?: unknown; resumen?: string | null; version?: number};
type Registry = Json & {estilos: Entry[]};

export const STATES = ['en-prueba', 'aprobado', 'descartado'] as const;
export type StyleState = (typeof STATES)[number];

const stylesDir = () => insideRepo('style', 'styles');
const registryPath = () => join(stylesDir(), 'styles.json');

function styleDir(id: string): string {
	if (!STYLE_ID.test(id) && id !== '_template') throw new Error(`«${id}» не похоже на id стиля`);
	return join(stylesDir(), id);
}

const readJson = (path: string): Json => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Json) : {});

/** Writes through a temporary file so a crash never leaves half a JSON. Tabs, like the files in the repository. */
function writeJson(path: string, data: unknown): void {
	const tmp = `${path}.tmp-ui`;
	writeFileSync(tmp, `${JSON.stringify(data, null, '\t')}\n`);
	renameSync(tmp, path);
}

function readRegistry(): Registry {
	const r = readJson(registryPath()) as Registry;
	if (!Array.isArray(r.estilos)) r.estilos = [];
	return r;
}

/** Local date of the creator's machine (UTC would put a late-evening change on the wrong day). */
const today = () => {
	const d = new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function readStyleForm(id: string): {form: StyleForm; estado: string; editable: boolean} {
	const entry = readRegistry().estilos.find((e) => e.id === id);
	if (!entry) throw new Error(`стиль «${id}» не найден в styles.json`);
	const dir = styleDir(id);
	const form = formFromProfile(id, entry, readJson(join(dir, 'profile.json')), readJson(join(dir, 'sources.json')));
	const estado = entry.estado ?? 'en-prueba';
	return {form, estado, editable: estado !== 'base'};
}

function fillTemplate(text: string, f: StyleForm): string {
	const origin = f.origen === 'propios' ? 'свои опубликованные рилсы автора' : 'профили и видео-образцы, которые назвал автор';
	// Старый испанский шаблон тоже понимается (стили, созданные до перевода).
	return text
		.replace(/<nombre>/g, f.nombre)
		.replace('<свои опубликованные рилсы | профили и видео-образцы, которые назвал автор>', origin)
		.replace('<sus reels publicados | perfiles y videos de referencia que nombró>', origin);
}

function appendHistory(dir: string, line: string): void {
	const path = join(dir, 'profile.md');
	const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
	// The template ends its history with an empty "-" bullet: replace it with the first real line.
	const next = /\n-\s*\n?$/.test(text) ? text.replace(/\n-\s*\n?$/, `\n${line}\n`) : `${text.replace(/\n*$/, '\n')}${line}\n`;
	writeFileSync(path, next);
}

export function createStyle(form: StyleForm): {id: string} {
	const errors = validateStyleForm(form, true);
	if (errors.length) throw new Error(errors.join('; '));
	const registry = readRegistry();
	if (registry.estilos.some((e) => e.id === form.id) || existsSync(join(stylesDir(), form.id))) throw new Error(`стиль «${form.id}» уже есть`);
	const from = form.base === '_template' || registry.estilos.some((e) => e.id === form.base) ? form.base : '_template';
	const template = styleDir('_template');
	const source = styleDir(from);
	const dir = join(stylesDir(), form.id);
	const date = today();
	mkdirSync(dir, {recursive: true});
	// Rules text always starts from the template (copying another style's profile.md would describe that style);
	// the numbers start from the chosen style's profile.json.
	writeFileSync(join(dir, 'profile.md'), fillTemplate(readFileSync(join(template, 'profile.md'), 'utf8'), form));
	writeFileSync(join(dir, 'learnings.md'), fillTemplate(readFileSync(join(template, 'learnings.md'), 'utf8'), form));
	const baseProfile = {...readJson(join(source, 'profile.json')), estado: 'en-prueba', version: 1, fecha: date, base: from === '_template' ? 'ninguna' : from, referencia: {proyecto: null, edicion: null, final: null, veredicto: null}, referencias: []};
	writeJson(join(dir, 'profile.json'), profileFromForm(baseProfile, {...form, base: from}, date));
	writeJson(join(dir, 'sources.json'), sourcesFromForm(readJson(join(template, 'sources.json')), {...form, base: from}, date));
	appendHistory(dir, historyLine({...form, base: from}, date, true));
	registry.estilos.push({
		id: form.id,
		nombre: form.nombre.trim(),
		carpeta: `style/styles/${form.id}`,
		estado: 'en-prueba',
		desde: date,
		referencia: null,
		resumen: form.resumen.trim() || null,
		version: 1,
	});
	writeJson(registryPath(), registry);
	return {id: form.id};
}

export function updateStyle(id: string, form: StyleForm): {id: string} {
	const registry = readRegistry();
	const entry = registry.estilos.find((e) => e.id === id);
	if (!entry) throw new Error(`стиль «${id}» не найден`);
	if (entry.estado === 'base') throw new Error('базовый стиль не меняется: создай новый на его основе');
	const f = {...form, id, base: id};
	const errors = validateStyleForm(f, false);
	if (errors.length) throw new Error(errors.join('; '));
	const dir = styleDir(id);
	const date = today();
	const prev = readStyleForm(id).form;
	writeJson(join(dir, 'profile.json'), profileFromForm(readJson(join(dir, 'profile.json')), f, date));
	writeJson(join(dir, 'sources.json'), sourcesFromForm(readJson(join(dir, 'sources.json')), f, date));
	appendHistory(dir, historyLine(f, date, false, prev));
	entry.nombre = f.nombre.trim();
	entry.resumen = f.resumen.trim() || null;
	writeJson(registryPath(), registry);
	return {id};
}

/** en-prueba → aprobado / descartado (and back). The base style keeps its state. */
export function setStyleState(id: string, estado: StyleState): void {
	if (!(STATES as readonly string[]).includes(estado)) throw new Error(`статус «${estado}» не поддерживается`);
	const registry = readRegistry();
	const entry = registry.estilos.find((e) => e.id === id);
	if (!entry) throw new Error(`стиль «${id}» не найден`);
	if (entry.estado === 'base') throw new Error('у базового стиля статус не меняется');
	entry.estado = estado;
	writeJson(registryPath(), registry);
	const perfilPath = join(styleDir(id), 'profile.json');
	if (existsSync(perfilPath)) writeJson(perfilPath, {...readJson(perfilPath), estado});
	appendHistory(styleDir(id), `- ${today()}: статус → ${estado} (MG-Studio).`);
}
