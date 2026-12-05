import 'server-only';
import {copyFileSync, existsSync, readFileSync, writeFileSync} from 'node:fs';
import type {CreatorProfile, StyleEntry} from '@/lib/shared/types';
import {insideRepo} from './root';

export const VOICE_LANGUAGES = ['uk', 'ru', 'es', 'en', 'auto'] as const;
export const UI_LANGUAGES = ['es', 'en', 'ru'] as const;

type Raw = Record<string, unknown>;

function creatorPath(): string {
	return insideRepo('creador.json');
}

/** creador.json, created from creador.example.json when it is missing (US-1.4). */
function readRaw(): Raw {
	const path = creatorPath();
	if (!existsSync(path)) {
		const example = insideRepo('creador.example.json');
		if (existsSync(example)) copyFileSync(example, path);
		else return {};
	}
	return JSON.parse(readFileSync(path, 'utf8')) as Raw;
}

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);

export function readCreator(): CreatorProfile {
	const r = readRaw();
	return {
		nombre: str(r.nombre),
		handle: str(r.handle),
		plataforma: str(r.plataforma, 'instagram'),
		idioma: str(r.idioma, 'es'),
		idioma_voz: typeof r.idioma_voz === 'string' ? r.idioma_voz : null,
		estilo_activo: typeof r.estilo_activo === 'string' ? r.estilo_activo : null,
	};
}

/** Changes only the fields the UI edits; every other key of creador.json stays as it was. */
export function updateCreator(patch: Partial<CreatorProfile>): CreatorProfile {
	const r = readRaw();
	if (patch.nombre !== undefined) r.nombre = String(patch.nombre).slice(0, 80);
	if (patch.handle !== undefined) r.handle = String(patch.handle).slice(0, 80);
	if (patch.plataforma !== undefined) r.plataforma = String(patch.plataforma).slice(0, 40);
	if (patch.idioma !== undefined) {
		if (!(UI_LANGUAGES as readonly string[]).includes(patch.idioma)) throw new Error(`язык интерфейса «${patch.idioma}» не поддерживается`);
		r.idioma = patch.idioma;
	}
	if (patch.idioma_voz !== undefined) {
		if (patch.idioma_voz !== null && !(VOICE_LANGUAGES as readonly string[]).includes(patch.idioma_voz)) throw new Error(`язык голоса «${patch.idioma_voz}» не поддерживается`);
		r.idioma_voz = patch.idioma_voz;
	}
	if (patch.estilo_activo !== undefined) {
		const ids = listStyles().map((s) => s.id);
		if (patch.estilo_activo !== null && !ids.includes(patch.estilo_activo)) throw new Error(`стиль «${patch.estilo_activo}» не найден`);
		r.estilo_activo = patch.estilo_activo;
	}
	writeFileSync(creatorPath(), `${JSON.stringify(r, null, '\t')}\n`);
	return readCreator();
}

type Registry = {estilos?: {id: string; nombre?: string; estado?: string; resumen?: string | null}[]};

export function listStyles(): StyleEntry[] {
	const path = insideRepo('estilo', 'estilos', 'estilos.json');
	if (!existsSync(path)) return [];
	const reg = JSON.parse(readFileSync(path, 'utf8')) as Registry;
	let active: string | null = null;
	try {
		active = readCreator().estilo_activo;
	} catch {
		active = null;
	}
	return (reg.estilos ?? []).map((e) => ({
		id: e.id,
		nombre: e.nombre ?? e.id,
		estado: e.estado ?? 'en-prueba',
		resumen: e.resumen ?? null,
		active: e.id === active,
	}));
}
