// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
/**
 * director-notes.json: su forma y su lectura. Va aparte de plan.ts para que MG-Studio (ui/) valide las notas igual que
 * el director sin cargar el layout ni el resto del plan.
 */
import {z} from 'zod';
import {MotionEsquema} from '../../../src/style/motion.ts';
import {contarPalabras, MAX_PALABRAS_TARJETA} from './text.ts';

// ───────────────────────── director-notes.json ─────────────────────────

const Desde = z.union([z.number().int().nonnegative(), z.string().min(1)]);
const Momento = {desde_palabra: Desde.optional(), desde: z.number().nonnegative().optional(), hasta: z.number().positive().optional()};

export const NotasEsquema = z.object({
	titular: z.union([z.string().min(1), z.object({texto: z.string().min(1), caja: z.object({x: z.number(), y: z.number(), escala: z.number().positive().optional()}).optional()})]).nullable().optional(),
	tarjetas_forzadas: z
		.array(
			z
				.object({
					/** Un prompt largo (> ~120 caracteres) se parte solo en tarjetas seguidas de ≤ 4 renglones (typing.ts). */
					texto: z.string().min(1).max(480),
					grupo: z.string().min(1).optional(),
					variante: z.enum(['normal', 'grande', 'prompt']).optional(),
					entrada: z.enum(['corte', 'pop', 'escritura']).optional(),
					...Momento,
				})
				.refine((t) => t.variante === 'prompt' || t.texto.length <= 48, {message: 'длиннее 48 символов бывают только карточки "prompt"'})
				.refine((t) => t.variante !== 'prompt' || !t.grupo, {message: 'prompt не идёт в grupo (списки — из обычных карточек); если он длинный, сам делится на карточки подряд'}),
		)
		.default([]),
	stickers_forzados: z.array(z.object({asset: z.string().min(1).optional(), id_catalogo: z.string().min(1).optional(), ancho: z.number().positive().optional(), ...Momento})).default([]),
	inserts: z
		.array(
			z.object({
				asset: z.string().min(1),
				tipo: z.enum(['video', 'imagen', 'demo', 'brag', 'motion']).optional(),
				/** "flotante": solo motion graphics; flotan encima de ti con tu toma desenfocada (src/style/floating.ts). */
				layout: z.enum(['tarjeta', 'pantalla-completa', 'flotante']),
				/** Solo motion graphics (asset "motion:<nombre>"): cuál y con qué textos (src/style/motion.ts). */
				motion: MotionEsquema.optional(),
				duracion: z.number().positive().optional(),
				trim_desde: z.number().nonnegative().optional(),
				texto: z.string().min(1).nullable().optional(),
				encuadre: z.enum(['horizontal', 'vertical']).optional(),
				eventos: z.string().min(1).nullable().optional(),
				audio: z.object({modo: z.enum(['mute', 'duck']), ganancia_db: z.number().max(0)}).optional(),
				ancho: z.number().positive().optional(),
				...Momento,
			}),
		)
		.default([]),
	quitar: z.array(z.string().min(1)).default([]),
	sin_tarjetas: z.boolean().optional(),
	sin_stickers: z.boolean().optional(),
	/** Fuente de SFX que se prefiere (p. ej. la de tus Foleys propios, library/sfx/selection.json → fuente); las reglas del selector no cambian. */
	sfx_preferir_fuente: z.string().min(1).optional(),
	/**
	 * Música de fondo: {"asset": "p/<slug>/music/x.mp3", "ganancia_db": -18, "duck_db": 10, …} (src/schema/edl.ts →
	 * Musica) o false para ninguna. Sin la clave: la única pista de projects/<slug>/music/, si hay una.
	 */
	musica: z.union([z.literal(false), z.looseObject({asset: z.string().min(1)})]).optional(),
	/** Zooms por minuto para este reel (manda sobre el estilo); 0 = ninguno. */
	zooms_por_min: z.number().min(0).max(20).optional(),
	/** Sin zooms en este reel (manda sobre todo lo demás). */
	sin_zooms: z.boolean().optional(),
});
export type Notas = z.infer<typeof NotasEsquema>;

/** Valida director-notes.json. Devuelve las notas o la lista de problemas en español. */
export function leerNotas(datos: unknown): {notas: Notas | null; problemas: string[]; avisos: string[]} {
	const r = NotasEsquema.safeParse(datos);
	if (!r.success) return {notas: null, problemas: r.error.issues.map((i) => `${i.path.join('.') || '(корень)'}: ${i.message}`), avisos: []};
	const conocidas = new Set(Object.keys(NotasEsquema.shape));
	const avisos =
		typeof datos === 'object' && datos !== null
			? Object.keys(datos)
					.filter((k) => !conocidas.has(k) && !k.startsWith('_'))
					.map((k) => `в director-notes.json есть "${k}", такого ключа я не знаю: пропускаю (комментарии пишут в ключах, начинающихся с "_")`)
			: [];
	for (const f of r.data.tarjetas_forzadas) {
		const aviso = avisoPalabrasForzada(f);
		if (aviso) avisos.push(aviso);
	}
	return {notas: r.data, problemas: [], avisos};
}

/**
 * Una tarjeta forzada de más de MAX_PALABRAS_TARJETA palabras que no es "prompt": entra igual (las notas mandan), pero
 * con aviso, porque tus tarjetas de palabra clave van de 2–3 palabras (decisión del estilo, 2026-10-04: que no sean muchas palabras).
 */
export function avisoPalabrasForzada(f: {texto: string; variante?: string}): string | null {
	if (f.variante === 'prompt') return null;
	const n = contarPalabras(f.texto);
	if (n <= MAX_PALABRAS_TARJETA) return null;
	return `принудительная карточка "${f.texto.replace(/\n/g, ' ')}": в ней ${n} слов, а ваши карточки — от 2 до ${MAX_PALABRAS_TARJETA} (больше ${MAX_PALABRAS_TARJETA} бывает только у "prompt"); сократите её в director-notes.json или поставьте "variante": "prompt", если это промпт`;
}
