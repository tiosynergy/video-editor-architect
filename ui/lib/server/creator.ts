import 'server-only';
import {copyFileSync, existsSync, readFileSync, writeFileSync} from 'node:fs';
import type {CreatorProfile, SpeechSettings, StyleEntry} from '@/lib/shared/types';
import {insideRepo} from './root';
import {readRegistry} from './style-registry';

export const VOICE_LANGUAGES = ['uk', 'ru', 'es', 'en', 'auto'] as const;
export const UI_LANGUAGES = ['es', 'en', 'ru'] as const;

type Raw = Record<string, unknown>;

function creatorPath(): string {
	return insideRepo('creator.json');
}

/** creator.json, created from creator.example.json when it is missing (US-1.4). */
function readRaw(): Raw {
	const path = creatorPath();
	if (!existsSync(path)) {
		const example = insideRepo('creator.example.json');
		if (existsSync(example)) copyFileSync(example, path);
		else return {};
	}
	return JSON.parse(readFileSync(path, 'utf8')) as Raw;
}

const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);

export const SPEECH_ENGINES = ['local', 'grok', 'groq'] as const;
export const LOCAL_MODELS = ['large-v3', 'small'] as const;
/** Highest standing spend per video the UI accepts (tools/lib/creator.ts caps it at 5 too). */
export const MAX_SPEND_USD = 5;

function speech(v: unknown): SpeechSettings {
	const r = (v && typeof v === 'object' ? v : {}) as Raw;
	const motor = (SPEECH_ENGINES as readonly string[]).includes(r.motor as string) ? (r.motor as SpeechSettings['motor']) : 'local';
	const modelo = (LOCAL_MODELS as readonly string[]).includes(r.modelo_local as string) ? (r.modelo_local as SpeechSettings['modelo_local']) : 'large-v3';
	const tope = typeof r.tope_usd === 'number' && r.tope_usd > 0 ? r.tope_usd : null;
	return {motor, modelo_local: modelo, tope_usd: tope};
}

export function readCreator(): CreatorProfile {
	const r = readRaw();
	return {
		nombre: str(r.nombre),
		handle: str(r.handle),
		plataforma: str(r.plataforma, 'instagram'),
		idioma: str(r.idioma, 'es'),
		idioma_voz: typeof r.idioma_voz === 'string' ? r.idioma_voz : null,
		estilo_activo: typeof r.estilo_activo === 'string' ? r.estilo_activo : null,
		transcripcion: speech(r.transcripcion),
	};
}

/** Changes only the fields the UI edits; every other key of creator.json stays as it was. */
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
	if (patch.transcripcion !== undefined) {
		const t = patch.transcripcion;
		if (!(SPEECH_ENGINES as readonly string[]).includes(t.motor)) throw new Error(`способ распознавания «${t.motor}» не поддерживается`);
		if (!(LOCAL_MODELS as readonly string[]).includes(t.modelo_local)) throw new Error(`модель «${t.modelo_local}» не поддерживается`);
		if (t.tope_usd !== null && !(typeof t.tope_usd === 'number' && t.tope_usd > 0 && t.tope_usd <= MAX_SPEND_USD)) {
			throw new Error(`лимит на ролик должен быть от 0 до ${MAX_SPEND_USD} долларов`);
		}
		r.transcripcion = {motor: t.motor, modelo_local: t.modelo_local, tope_usd: t.tope_usd};
	}
	writeFileSync(creatorPath(), `${JSON.stringify(r, null, '\t')}\n`);
	return readCreator();
}

export function listStyles(): StyleEntry[] {
	const reg = readRegistry();
	let active: string | null = null;
	try {
		active = readCreator().estilo_activo;
	} catch {
		active = null;
	}
	return reg.estilos.map((e) => ({
		id: e.id,
		nombre: e.nombre ?? e.id,
		estado: e.estado ?? 'en-prueba',
		resumen: e.resumen ?? null,
		active: e.id === active,
	}));
}
