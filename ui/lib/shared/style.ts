/**
 * Style wizard: the form the UI edits and how it maps onto style/styles/<id>/profile.json and sources.json.
 * Pure functions (no fs): the server (lib/server/styles.ts) reads and writes the files.
 * The `motor` section must stay valid for tools/lib/style-profile.ts (tests/style.test.ts checks it).
 */

export const STYLE_ID = /^[a-z0-9][a-z0-9_-]{0,47}$/;

export const NO_VA_OPTIONS = ['stickers', 'memes', 'zooms de edición', 'motion graphics', 'emoji en tarjetas', 'música de fondo'] as const;

/** Correction levels of the base (tools/lib/correction.ts); 'off' = not applied. */
export const CORRECTION_LEVELS = ['off', 'suave', 'media', 'fuerte'] as const;
export type CorrectionLevel = (typeof CORRECTION_LEVELS)[number];

export type StyleForm = {
	id: string;
	nombre: string;
	resumen: string;
	/** Style whose files are the starting point ("_template" = empty template). Only used when creating. */
	base: string;
	origen: 'propios' | 'referencias';
	perfiles: string[];
	reels: string[];
	lo_que_le_gusta: string;
	lo_que_no: string;
	velocidad: number;
	hueco_minimo_s: number;
	quitar_sueltos_s: number;
	quitar_repeticiones: boolean;
	subs_min: number;
	subs_max: number;
	subs_color: string;
	subs_borde: string;
	tarjetas_por_min: number;
	tarjetas_con_emoji: number;
	prompt_tecleado: boolean;
	stickers_por_min: number;
	zooms_por_min: number;
	zoom_escala: number;
	zoom_transicion: 'corte' | 'suave';
	puede_tapar_cara: boolean;
	no_va: string[];
	/** Voice cleanup, auto light and color, video noise + sharpness (motor.correccion). */
	corr_voz: CorrectionLevel;
	corr_imagen: CorrectionLevel;
	corr_ruido: CorrectionLevel;
	corr_estab: CorrectionLevel;
};

export const DEFAULT_FORM: StyleForm = {
	id: '',
	nombre: '',
	resumen: '',
	base: 'neutral-base',
	origen: 'referencias',
	perfiles: [],
	reels: [],
	lo_que_le_gusta: '',
	lo_que_no: '',
	velocidad: 1,
	hueco_minimo_s: 0.3,
	quitar_sueltos_s: 0,
	quitar_repeticiones: true,
	subs_min: 2,
	subs_max: 3,
	subs_color: '#FFFFFF',
	subs_borde: '#000000',
	tarjetas_por_min: 10,
	tarjetas_con_emoji: 0,
	prompt_tecleado: true,
	stickers_por_min: 0,
	zooms_por_min: 0,
	zoom_escala: 1.15,
	zoom_transicion: 'suave',
	puede_tapar_cara: false,
	no_va: [],
	corr_voz: 'off',
	corr_imagen: 'off',
	corr_ruido: 'off',
	corr_estab: 'off',
};

const HEX = /^#[0-9a-fA-F]{6}$/;

const range = (errors: string[], label: string, v: number, min: number, max: number) => {
	if (!Number.isFinite(v) || v < min || v > max) errors.push(`${label}: от ${min} до ${max}`);
};

/** Problems in the form, in Russian, empty when it can be saved. */
export function validateStyleForm(f: StyleForm, creating: boolean): string[] {
	const e: string[] = [];
	if (creating && !STYLE_ID.test(f.id)) e.push('id: латиница в нижнем регистре, цифры, «-» и «_» (до 48 символов)');
	if (creating && f.id.startsWith('_')) e.push('id не может начинаться с «_»');
	if (f.nombre.trim().length === 0) e.push('название обязательно');
	if (f.nombre.length > 80) e.push('название: до 80 символов');
	if (f.resumen.length > 400) e.push('описание: до 400 символов');
	range(e, 'скорость', f.velocidad, 0.5, 2);
	range(e, 'минимальная пауза', f.hueco_minimo_s, 0.1, 1);
	range(e, 'короткие обрывки', f.quitar_sueltos_s, 0, 2);
	range(e, 'слов в субтитре (мин.)', f.subs_min, 1, 8);
	range(e, 'слов в субтитре (макс.)', f.subs_max, 1, 8);
	if (f.subs_min > f.subs_max) e.push('субтитры: минимум слов больше максимума');
	if (!HEX.test(f.subs_color) || !HEX.test(f.subs_borde)) e.push('цвета субтитров: формат #RRGGBB');
	range(e, 'карточек в минуту', f.tarjetas_por_min, 0, 30);
	range(e, 'доля карточек с эмодзи', f.tarjetas_con_emoji, 0, 1);
	range(e, 'стикеров в минуту', f.stickers_por_min, 0, 20);
	range(e, 'зумов в минуту', f.zooms_por_min, 0, 20);
	range(e, 'сила зума', f.zoom_escala, 1.05, 1.5);
	for (const k of ['corr_voz', 'corr_imagen', 'corr_ruido', 'corr_estab'] as const) {
		if (!CORRECTION_LEVELS.includes(f[k])) e.push('коррекция: уровень «выкл», «мягко», «средне» или «сильно»');
	}
	if (f.perfiles.length > 20 || f.reels.length > 50) e.push('слишком много ссылок');
	if ([...f.perfiles, ...f.reels].some((s) => s.length > 300)) e.push('ссылка длиннее 300 символов');
	if (f.lo_que_le_gusta.length > 4000 || f.lo_que_no.length > 4000) e.push('текст «нравится / не нравится»: до 4000 символов');
	return e;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const valor = (v: unknown, d: number): number => num(obj(v).valor, d);
const level = (v: unknown): CorrectionLevel => (v === 'suave' || v === 'media' || v === 'fuerte' ? v : 'off');

/** The form as it stands in an existing profile.json + sources.json (missing values take the defaults). */
export function formFromProfile(id: string, entry: {nombre?: string; resumen?: string | null}, perfil: Json, fuentes: Json): StyleForm {
	const motor = obj(perfil.motor);
	const subs = obj(perfil.subtitulos);
	const tarjetas = obj(perfil.tarjetas);
	const zooms = motor.zooms === null ? null : obj(motor.zooms);
	const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
	return {
		...DEFAULT_FORM,
		id,
		nombre: entry.nombre ?? id,
		resumen: entry.resumen ?? '',
		base: id,
		origen: fuentes.origen === 'propios' ? 'propios' : 'referencias',
		perfiles: strs(fuentes.perfiles),
		reels: strs(fuentes.reels),
		lo_que_le_gusta: typeof fuentes.lo_que_le_gusta === 'string' ? fuentes.lo_que_le_gusta : '',
		lo_que_no: typeof fuentes.lo_que_no === 'string' ? fuentes.lo_que_no : '',
		velocidad: num(obj(motor.velocidad).factor, num(obj(perfil.velocidad).factor, DEFAULT_FORM.velocidad)),
		hueco_minimo_s: num(obj(motor.aires).hueco_minimo_s, DEFAULT_FORM.hueco_minimo_s),
		quitar_sueltos_s: num(obj(motor.aires).quitar_sueltos_s, DEFAULT_FORM.quitar_sueltos_s),
		quitar_repeticiones: obj(perfil.cortes).quitar_repeticiones_y_autocorrecciones !== false,
		subs_min: num(subs.min_palabras, DEFAULT_FORM.subs_min),
		subs_max: num(subs.max_palabras, DEFAULT_FORM.subs_max),
		subs_color: typeof subs.color === 'string' && HEX.test(subs.color) ? subs.color : DEFAULT_FORM.subs_color,
		subs_borde: typeof subs.borde === 'string' && HEX.test(subs.borde) ? subs.borde : DEFAULT_FORM.subs_borde,
		tarjetas_por_min: num(obj(motor.ritmo).tarjetas_por_min, valor(tarjetas.por_minuto, DEFAULT_FORM.tarjetas_por_min)),
		tarjetas_con_emoji: num(obj(motor.ritmo).tarjetas_con_emoji, num(tarjetas.con_emoji, 0)),
		prompt_tecleado: tarjetas.prompt_tecleado !== false,
		stickers_por_min: num(obj(motor.ritmo).stickers_por_min, valor(obj(perfil.stickers).por_minuto, 0)),
		zooms_por_min: zooms ? num(zooms.por_min, 0) : 0,
		zoom_escala: zooms ? num(zooms.escala, DEFAULT_FORM.zoom_escala) : DEFAULT_FORM.zoom_escala,
		zoom_transicion: zooms?.transicion === 'corte' ? 'corte' : 'suave',
		puede_tapar_cara: obj(motor.zona).puede_tapar_cara === true || obj(perfil.zona_segura).puede_tapar_cara === true,
		no_va: strs(perfil.no_va),
		corr_voz: level(obj(motor.correccion).voz),
		corr_imagen: level(obj(motor.correccion).imagen),
		corr_ruido: level(obj(motor.correccion).ruido),
		corr_estab: level(obj(motor.correccion).estabilizacion),
	};
}

/** motor.correccion after the form: null when everything is off (the base comes out as before). */
export function correctionFromForm(f: Pick<StyleForm, 'corr_voz' | 'corr_imagen' | 'corr_ruido' | 'corr_estab'>, decision: string): Json | null {
	const lv = (v: CorrectionLevel) => (v === 'off' ? null : v);
	if (f.corr_voz === 'off' && f.corr_imagen === 'off' && f.corr_ruido === 'off' && f.corr_estab === 'off') return null;
	return {voz: lv(f.corr_voz), imagen: lv(f.corr_imagen), ruido: lv(f.corr_ruido), estabilizacion: lv(f.corr_estab), decision};
}

export const CORRECTION_TEXT: Record<CorrectionLevel, string> = {off: 'выкл', suave: 'мягко', media: 'средне', fuerte: 'сильно'};

const DECISION = 'решение автора в MG-Studio';

/**
 * profile.json after the form: starts from `base` (the style's current profile.json, or the one it is copied from) and
 * changes only what the form owns. Everything else (referencias, demos, sfx, exportar_4k, unknown keys) stays.
 */
export function profileFromForm(base: Json, f: StyleForm, today: string): Json {
	const motor = obj(base.motor);
	const aires = obj(motor.aires);
	const zona = obj(motor.zona);
	const decisiones = Array.isArray(motor.decisiones) ? motor.decisiones : [];
	const fuente = `${DECISION} (${today})`;
	return {
		...base,
		id: f.id,
		estado: base.estado === 'aprobado' || base.estado === 'descartado' ? base.estado : 'en-prueba',
		fecha: typeof base.fecha === 'string' ? base.fecha : today,
		documento: `style/styles/${f.id}/profile.md`,
		velocidad: {...obj(base.velocidad), factor: f.velocidad},
		cortes: {...obj(base.cortes), solo_silencios: true, quitar_repeticiones_y_autocorrecciones: f.quitar_repeticiones},
		subtitulos: {...obj(base.subtitulos), min_palabras: f.subs_min, max_palabras: f.subs_max, color: f.subs_color.toUpperCase(), borde: f.subs_borde.toUpperCase()},
		tarjetas: {...obj(base.tarjetas), por_minuto: {valor: f.tarjetas_por_min, n: 0, fuente}, con_emoji: f.tarjetas_con_emoji, prompt_tecleado: f.prompt_tecleado},
		stickers: {...obj(base.stickers), por_minuto: {valor: f.stickers_por_min, n: 0, fuente}},
		zona_segura: {...obj(base.zona_segura), puede_tapar_cara: f.puede_tapar_cara},
		no_va: [...new Set(f.no_va.map((s) => s.trim()).filter(Boolean))],
		motor: {
			...motor,
			version: 1,
			velocidad: {factor: f.velocidad, decision: `${DECISION}: скорость ×${f.velocidad}`},
			aires: {
				...aires,
				hueco_minimo_s: f.hueco_minimo_s,
				quitar_sueltos_s: f.quitar_sueltos_s,
				decision: `${DECISION}: вырезать паузы длиннее ${f.hueco_minimo_s} с`,
			},
			zona: {
				...zona,
				puede_tapar_cara: f.puede_tapar_cara,
				nota_cara: f.puede_tapar_cara ? `${DECISION}: слои могут закрывать лицо` : `${DECISION}: слои не закрывают рот`,
			},
			ritmo: {tarjetas_por_min: f.tarjetas_por_min, stickers_por_min: f.stickers_por_min, tarjetas_con_emoji: f.tarjetas_con_emoji, fuente},
			correccion: correctionFromForm(f, `${DECISION}: голос ${CORRECTION_TEXT[f.corr_voz]}, свет и цвет ${CORRECTION_TEXT[f.corr_imagen]}, шум ${CORRECTION_TEXT[f.corr_ruido]}, стабилизация ${CORRECTION_TEXT[f.corr_estab]}`),
			zooms: f.zooms_por_min > 0 ? {por_min: f.zooms_por_min, escala: f.zoom_escala, transicion: f.zoom_transicion, decision: `${DECISION}: зумов в минуту: ${f.zooms_por_min}`} : null,
			decisiones: [...decisiones, {fecha: today, tema: 'MG-Studio', nota: 'параметры стиля изменены в мастере'}],
		},
	};
}

/** sources.json after the form. */
export function sourcesFromForm(base: Json, f: StyleForm, today: string): Json {
	return {
		...base,
		estilo: f.id,
		fecha: today,
		origen: f.origen,
		perfiles: f.perfiles,
		reels: f.reels,
		lo_que_le_gusta: f.lo_que_le_gusta,
		lo_que_no: f.lo_que_no,
		base: f.base === f.id ? (typeof base.base === 'string' ? base.base : 'ninguna') : f.base,
	};
}

/** One dated line for the "Historial de entrenamiento" of profile.md (the history is never rewritten). */
export function historyLine(f: StyleForm, today: string, creating: boolean, prev?: Pick<StyleForm, 'lo_que_le_gusta' | 'lo_que_no'>): string {
	const parts = [creating ? `создан в MG-Studio на основе «${f.base}»` : 'параметры изменены в MG-Studio'];
	parts.push(`скорость ×${f.velocidad}, паузы > ${f.hueco_minimo_s} с, субтитры по ${f.subs_min}–${f.subs_max} слова, карточек/мин: ${f.tarjetas_por_min}, стикеров/мин: ${f.stickers_por_min}, зумов/мин: ${f.zooms_por_min}`);
	parts.push(`коррекция: голос ${CORRECTION_TEXT[f.corr_voz]}, свет и цвет ${CORRECTION_TEXT[f.corr_imagen]}, шум ${CORRECTION_TEXT[f.corr_ruido]}, стабилизация ${CORRECTION_TEXT[f.corr_estab]}`);
	const changed = (k: 'lo_que_le_gusta' | 'lo_que_no') => !prev || prev[k].trim() !== f[k].trim();
	if (f.lo_que_le_gusta.trim() && changed('lo_que_le_gusta')) parts.push(`нравится: «${f.lo_que_le_gusta.trim().replace(/\s+/g, ' ')}»`);
	if (f.lo_que_no.trim() && changed('lo_que_no')) parts.push(`не нравится: «${f.lo_que_no.trim().replace(/\s+/g, ' ')}»`);
	return `- ${today}: ${parts.join('; ')}.`;
}

/** Splits a textarea into clean, unique lines (links or @handles). */
export const lines = (text: string): string[] => [...new Set(text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))];
