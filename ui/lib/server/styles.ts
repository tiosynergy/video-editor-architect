import 'server-only';
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {formFromProfile, historyLine, profileFromForm, sourcesFromForm, STYLE_ID, validateStyleForm, type StyleForm} from '@/lib/shared/style';
import {insideRepo} from './root';

/**
 * estilo/estilos/: one folder per style (perfil.md, perfil.json, aprendizajes.md, fuentes.json) and the registry
 * estilos.json. See estilo/estilos/README.md. The wizard only creates styles "en-prueba" and edits their numbers;
 * the training itself (/learn-style, /train-style) stays in Claude Code.
 */

type Json = Record<string, unknown>;
type Entry = {id: string; nombre?: string; carpeta?: string; estado?: string; desde?: string | null; referencia?: unknown; resumen?: string | null; version?: number};
type Registry = Json & {estilos: Entry[]};

export const STATES = ['en-prueba', 'aprobado', 'descartado'] as const;
export type StyleState = (typeof STATES)[number];

const stylesDir = () => insideRepo('estilo', 'estilos');
const registryPath = () => join(stylesDir(), 'estilos.json');

function styleDir(id: string): string {
	if (!STYLE_ID.test(id) && id !== '_plantilla') throw new Error(`«${id}» не похоже на id стиля`);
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
	if (!entry) throw new Error(`стиль «${id}» не найден в estilos.json`);
	const dir = styleDir(id);
	const form = formFromProfile(id, entry, readJson(join(dir, 'perfil.json')), readJson(join(dir, 'fuentes.json')));
	const estado = entry.estado ?? 'en-prueba';
	return {form, estado, editable: estado !== 'base'};
}

function fillTemplate(text: string, f: StyleForm): string {
	const origin = f.origen === 'propios' ? 'sus reels publicados' : 'perfiles y videos de referencia que nombró';
	return text.replace(/<nombre>/g, f.nombre).replace('<sus reels publicados | perfiles y videos de referencia que nombró>', origin);
}

function appendHistory(dir: string, line: string): void {
	const path = join(dir, 'perfil.md');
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
	const from = form.base === '_plantilla' || registry.estilos.some((e) => e.id === form.base) ? form.base : '_plantilla';
	const template = styleDir('_plantilla');
	const source = styleDir(from);
	const dir = join(stylesDir(), form.id);
	const date = today();
	mkdirSync(dir, {recursive: true});
	// Rules text always starts from the template (copying another style's perfil.md would describe that style);
	// the numbers start from the chosen style's perfil.json.
	writeFileSync(join(dir, 'perfil.md'), fillTemplate(readFileSync(join(template, 'perfil.md'), 'utf8'), form));
	writeFileSync(join(dir, 'aprendizajes.md'), fillTemplate(readFileSync(join(template, 'aprendizajes.md'), 'utf8'), form));
	const baseProfile = {...readJson(join(source, 'perfil.json')), estado: 'en-prueba', version: 1, fecha: date, base: from === '_plantilla' ? 'ninguna' : from, referencia: {proyecto: null, edicion: null, final: null, veredicto: null}, referencias: []};
	writeJson(join(dir, 'perfil.json'), profileFromForm(baseProfile, {...form, base: from}, date));
	writeJson(join(dir, 'fuentes.json'), sourcesFromForm(readJson(join(template, 'fuentes.json')), {...form, base: from}, date));
	appendHistory(dir, historyLine({...form, base: from}, date, true));
	registry.estilos.push({
		id: form.id,
		nombre: form.nombre.trim(),
		carpeta: `estilo/estilos/${form.id}`,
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
	writeJson(join(dir, 'perfil.json'), profileFromForm(readJson(join(dir, 'perfil.json')), f, date));
	writeJson(join(dir, 'fuentes.json'), sourcesFromForm(readJson(join(dir, 'fuentes.json')), f, date));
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
	const perfilPath = join(styleDir(id), 'perfil.json');
	if (existsSync(perfilPath)) writeJson(perfilPath, {...readJson(perfilPath), estado});
	appendHistory(styleDir(id), `- ${today()}: estado → ${estado} (RadFlow Studio).`);
}
