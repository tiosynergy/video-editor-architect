// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * Qué escrituras (alfabetos) dibuja cada fuente del editor. Hoy solo importa el cirílico (ucraniano, ruso): si un texto
 * en cirílico va con una fuente que no lo trae, el navegador de Remotion pone otra fuente del sistema letra por letra y
 * el render no se parece al estilo (y las medidas de ancho dejan de valer). validate.ts (R14) lo marca antes del render.
 *
 * Fuente de los datos: `subsets` de METADATA.pb de cada familia en github.com/google/fonts, en el mismo commit del que
 * salen los archivos (src/style/fonts.ts → COMMIT_GOOGLE_FONTS), revisado el 2026-12-05. En los .ttf instalados
 * (TikTok Sans 600/800) se comprobó glifo por glifo el alfabeto ucraniano completo (fontkit); solo falta U+02BC
 * (apóstrofo modificador), que el subtítulo puede escribir como ’ (U+2019).
 *
 * Archivo puro: sin React, sin Remotion y sin Node.
 */
import type {IdFuente} from './fonts';
import type {Voz} from './live-text';

/** Fuentes de subtítulos, tarjetas y titular: ¿traen cirílico? */
export const CIRILICO_POR_FUENTE: Readonly<Record<IdFuente, boolean>> = {
	'tiktok-sans': true,
	'instrument-sans': false,
	inter: true,
};

/** Voces del texto vivo (src/style/live-text.ts → VOCES): Inter, Instrument Serif, Caveat, Anton. */
export const CIRILICO_POR_VOZ: Readonly<Record<Voz, boolean>> = {
	sans: true,
	serif: false,
	mano: true,
	impacto: false,
};

/** ¿El texto trae al menos una letra cirílica? */
export const tieneCirilico = (texto: string): boolean => /\p{Script=Cyrillic}/u.test(texto);

/** Fuentes que sí traen cirílico (para sugerir el cambio en el mensaje de validate.ts). */
export const fuentesConCirilico = (): IdFuente[] => (Object.keys(CIRILICO_POR_FUENTE) as IdFuente[]).filter((id) => CIRILICO_POR_FUENTE[id]);

export const vocesConCirilico = (): Voz[] => (Object.keys(CIRILICO_POR_VOZ) as Voz[]).filter((v) => CIRILICO_POR_VOZ[v]);
