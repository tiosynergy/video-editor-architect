// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * Quién es el creador: `creator.json` en la raíz del repo (en la plantilla viene `creator.example.json` para copiarlo).
 * Es lo único personal que necesita el motor: nombre, handle, idioma, estilo activo, de dónde sale el corpus de sus
 * reels publicados y qué fuentes de SFX acepta.
 *
 * Si no existe, el motor usa valores neutros y no falla: nombre y handle vacíos, español, ningún estilo activo
 * (style-profile.ts usa MOTOR_NEUTRO), corpus vacío y todas las fuentes de SFX. Lo que de verdad necesita el handle
 * (armar el corpus, emparejar crudos con reels) lo pide con `requerirHandle` (código 2: "llena creator.json").
 * Si existe pero está mal, sale con código 2.
 *
 * Las rutas se guardan tal cual (con `~`); `expandirRuta` las vuelve absolutas con os.homedir().
 */
import {existsSync, readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {fallo} from './failure.ts';

/** Raíz del repo (dos carpetas arriba de este archivo). */
export const RAIZ_CREADOR = fileURLToPath(new URL('../../', import.meta.url));
export const ARCHIVO_CREADOR = 'creator.json';

/** Idiomas de voz que acepta whisper en este editor (código ISO 639-1, o "auto" para que lo detecte). */
export const IDIOMAS_VOZ = ['es', 'en', 'uk', 'ru', 'auto'] as const;
export type IdiomaVoz = (typeof IDIOMAS_VOZ)[number];

const Rutas = z.array(z.string().min(1)).default([]);

export const CorpusCreadorEsquema = z.looseObject({
	/** Id numérico de la cuenta (Apify: ownerId; yt-dlp: uploader_id). null = solo se compara el handle. */
	instagram_id: z.string().min(1).nullable().default(null),
	/** Carpetas con JSON de Apify de la cuenta (perfil con latestPosts, reels-*.json…). */
	carpetas_apify: Rutas,
	/**
	 * Carpetas de un descargador con yt-dlp. Cada una con `data/videos/<shortCode>.mp4` + `.info.json`, y opcionales
	 * `data/raw/*.json` (JSON crudos de Apify) y `data/state.db` (solo para explicar por qué falta un mp4).
	 */
	carpetas_ytdlp: Rutas,
	/** Carpetas extra con `fonts/instagram-reels-<handle>-*.json` y `videos/ig_0*_<shortCode>.mp4`. */
	carpetas_extra: Rutas,
	/** Carpetas donde están los crudos (videos sin editar) para emparejarlos con sus reels publicados. */
	crudos: Rutas,
});

export const SfxCreadorEsquema = z.looseObject({
	/** Fuentes de SFX que se pueden usar (library/sfx/catalog.json → fuente). Vacío = todas. */
	solo_fuentes: z.array(z.string().min(1)).default([]),
	/** Carpeta de SFX de Pixabay para sfx/catalog.ts (opcional; --pixabay manda). */
	pixabay: z.string().min(1).nullable().default(null),
});

export const CreadorEsquema = z.looseObject({
	version: z.literal(1).default(1),
	nombre: z.string().default(''),
	/** Handle sin @ (se compara sin mayúsculas). */
	handle: z
		.string()
		.default('')
		.transform((h) => h.trim().replace(/^@/, '')),
	plataforma: z.string().min(1).default('instagram'),
	idioma: z.enum(['es', 'en', 'ru']).default('es'),
	/**
	 * Idioma en el que hablas en tus crudos (lo que whisper transcribe). null = el mismo de `idioma`.
	 * "uk" (ucraniano), "ru" (ruso) o "auto" (whisper lo detecta en cada tramo; mejor fijarlo si siempre hablas igual).
	 * `idioma` sigue siendo el de los mensajes de las herramientas y de Claude (es/en/ru).
	 */
	idioma_voz: z.enum(IDIOMAS_VOZ).nullable().default(null),
	/** Id del estilo (style/styles/<id>/profile.json) que usa el motor. null = MOTOR_NEUTRO. */
	estilo_activo: z.string().min(1).nullable().default(null),
	corpus: CorpusCreadorEsquema.default({instagram_id: null, carpetas_apify: [], carpetas_ytdlp: [], carpetas_extra: [], crudos: []}),
	sfx: SfxCreadorEsquema.default({solo_fuentes: [], pixabay: null}),
	/** Opcional: archivo de la voz del creador (lista "Prohibido" para revisar el titular). */
	voz: z.string().min(1).nullable().default(null),
	/** Opcional: modelo de whisper para match.ts (EDITOR_WHISPER_MODELO manda). */
	whisper_modelo: z.string().min(1).nullable().default(null),
	/**
	 * Opcional: dónde se transcribe. "local" (whisper.cpp en esta PC, gratis), "grok" (xAI) o "groq" (en la nube, de pago).
	 * `tope_usd` es tu "sí" fijo al gasto POR VIDEO: transcribe.ts no pasa de ese monto sin --si-gasto.
	 * Lo escribes tú (regla 2); sin este campo todo sigue local.
	 */
	transcripcion: z
		.object({
			motor: z.enum(['local', 'grok', 'groq']).default('local'),
			tope_usd: z.number().positive().max(5).nullable().default(null),
			/**
			 * Modelo del whisper local: "small" (~0.5 GB, el que instala install.ts; varias veces más rápido en CPU) o
			 * "large-v3" (~3 GB, más preciso; se instala aparte: install.ts --solo modelo-whisper).
			 */
			modelo_local: z.enum(['large-v3', 'small']).default('small'),
		})
		.nullable()
		.default(null),
});

export type Creador = z.infer<typeof CreadorEsquema>;

/** El creador neutro: lo que usa el motor si no hay creator.json. */
export const CREADOR_NEUTRO: Creador = CreadorEsquema.parse({});

/** `~` y `~/x` → ruta absoluta en el home; lo relativo se resuelve contra `base` (la raíz por defecto). */
export function expandirRuta(p: string, base: string = RAIZ_CREADOR): string {
	if (p === '~') return homedir();
	if (p.startsWith('~/')) return join(homedir(), p.slice(2));
	return isAbsolute(p) ? p : resolve(base, p);
}

export const rutaCreador = (raiz: string = RAIZ_CREADOR): string => join(raiz, ARCHIVO_CREADOR);

/**
 * Lee creator.json de la raíz (o de `opciones.raiz`). Sin archivo: CREADOR_NEUTRO. Con un archivo que no es JSON o no
 * cumple la forma: código 2.
 */
export function leerCreador(opciones: {raiz?: string} = {}): Creador {
	const ruta = rutaCreador(opciones.raiz);
	if (!existsSync(ruta)) return structuredClone(CREADOR_NEUTRO);
	let datos: unknown;
	try {
		datos = JSON.parse(readFileSync(ruta, 'utf8'));
	} catch {
		throw fallo('прочитать creator.json', `${ARCHIVO_CREADOR} — некорректный JSON`, 'исправьте его (при необходимости скопируйте creator.example.json)', 2);
	}
	const r = CreadorEsquema.safeParse(datos);
	if (!r.success) {
		const detalle = r.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`).join('; ');
		throw fallo('прочитать creator.json', `${ARCHIVO_CREADOR} не соответствует форме (${detalle})`, 'исправьте его по образцу creator.example.json', 2, r.error.issues);
	}
	return r.data;
}

/** ¿Hay creator.json en la raíz? */
export const hayCreador = (opciones: {raiz?: string} = {}): boolean => existsSync(rutaCreador(opciones.raiz));

/** El handle del creador o un fallo con código 2 que pide llenar creator.json (para `que` se hace). */
export function requerirHandle(creador: Creador, que: string): string {
	if (!creador.handle) {
		throw fallo(que, 'в creator.json не сказано, чьи это рилсы (нет "handle")', 'скопируйте creator.example.json в creator.json и заполните свой handle и папки корпуса', 2);
	}
	return creador.handle;
}

/** Fuentes de SFX permitidas: null = todas (lista vacía o sin creator.json). */
export const fuentesSfxDe = (creador: Creador): string[] | null => (creador.sfx.solo_fuentes.length > 0 ? [...creador.sfx.solo_fuentes] : null);

/** Idioma en el que habla el creador (para whisper): `idioma_voz` y, si no está, `idioma`. */
export const idiomaVozDe = (creador: Creador): IdiomaVoz => creador.idioma_voz ?? creador.idioma;

/** ¿`valor` es un idioma de voz aceptado (para validar --idioma de los CLI)? */
export const esIdiomaVoz = (valor: unknown): valor is IdiomaVoz => typeof valor === 'string' && (IDIOMAS_VOZ as readonly string[]).includes(valor);
