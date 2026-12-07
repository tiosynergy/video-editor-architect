// SPDX-License-Identifier: MIT
/**
 * Correcciones de la base (como «улучшение» en los editores móviles, pero deterministas y medidas): voz, luz y color,
 * y ruido de la imagen. Las decide el estilo: `profile.json → motor.correccion` (sin el campo, ninguna: la base sale
 * igual que siempre). Cada una tiene un nivel: "suave", "media" o "fuerte"; null o ausente = apagada.
 *
 * - voz: highpass 80 Hz (gul, golpes de micro) → afftdn (ruido de fondo constante, siguiéndolo) → deesser (las «с/ш»)
 *   → acompressor suave (voz pareja). Va ANTES del loudnorm del render, que sigue poniendo el nivel final.
 *   Ningún filtro cambia el número de muestras, así audio = video sigue exacto.
 * - imagen: se mide el original (signalstats a 2 cuadros/s, mediana) y se corrigen niveles (negros lavados, blancos
 *   apagados), exposición (gamma hacia una media de 0.45) y dominante de color. Protección de piel: la dominante solo
 *   se corrige en lo que pasa de una banda de tolerancia (la piel en cuadro empuja U/V un poco hacia lo cálido, y eso
 *   se deja) y con tope; la saturación nunca sube más de ×1.08.
 * - estabilizacion: vid.stab en dos pasadas, solo si la cámara tiembla de verdad (lib/stabilize.ts).
 * - ruido: hqdn3d (ruido de sensor en cuartos oscuros) antes de escalar, y cas (nitidez adaptativa) después, para
 *   compensar el suavizado y el recorte del encuadre.
 *
 * Todo lo de aquí es puro salvo `medirImagen` (corre ffmpeg). Pruebas: tests/unit/correction.test.ts.
 */
import {spawnSync} from 'node:child_process';
import {z} from 'zod';
import {fallo} from './failure.ts';

export const NIVELES = ['suave', 'media', 'fuerte'] as const;
export type Nivel = (typeof NIVELES)[number];
const NivelEsquema = z.enum(NIVELES).nullable().optional();

/** `profile.json → motor.correccion`. */
export const CorreccionMotorEsquema = z.looseObject({
	voz: NivelEsquema,
	imagen: NivelEsquema,
	ruido: NivelEsquema,
	/** vid.stab en dos pasadas, solo si la temblequera medida pasa del umbral (lib/stabilize.ts). */
	estabilizacion: NivelEsquema,
	decision: z.string().min(1).optional(),
});
export type CorreccionMotor = z.infer<typeof CorreccionMotorEsquema>;

/** Lo que de verdad se aplica (sin las apagadas). null = nada. */
export type CorreccionActiva = {voz?: Nivel; imagen?: Nivel; ruido?: Nivel; estabilizacion?: Nivel};

export function correccionActiva(c: CorreccionMotor | null | undefined): CorreccionActiva | null {
	if (!c) return null;
	const activa: CorreccionActiva = {};
	for (const k of ['voz', 'imagen', 'ruido', 'estabilizacion'] as const) {
		const n = c[k];
		if (n) activa[k] = n;
	}
	return Object.keys(activa).length > 0 ? activa : null;
}

const idx = (n: Nivel): 0 | 1 | 2 => NIVELES.indexOf(n) as 0 | 1 | 2;
const r3 = (x: number): number => Math.round(x * 1000) / 1000 || 0; // sin -0

// ---------- voz ----------

const VOZ = {
	/** afftdn: reducción en dB y piso de ruido inicial (tn=1 lo sigue). */
	nr: [8, 12, 18],
	nf: [-45, -40, -35],
	deesser: [0.25, 0.4, 0.55],
	ratio: [1.8, 2.5, 3.5],
	umbral_db: [-22, -20, -18],
} as const;

/** Cadena de ffmpeg para la voz (sin etiquetas): va después del concat de los tramos. */
export function filtroVoz(nivel: Nivel): string {
	const i = idx(nivel);
	return [
		'highpass=f=80:poles=2',
		`afftdn=nr=${VOZ.nr[i]}:nf=${VOZ.nf[i]}:tn=1`,
		`deesser=i=${VOZ.deesser[i]}:m=0.5:f=0.5`,
		`acompressor=threshold=${VOZ.umbral_db[i]}dB:ratio=${VOZ.ratio[i]}:attack=15:release=200:makeup=1`,
	].join(',');
}

// ---------- imagen ----------

/** Mediana de signalstats (8 bits, rango limitado de video): Y 16–235, U/V centrados en 128. */
export type MedicionImagen = {
	/** Mediana de YMIN y YMAX por cuadro (negros y blancos de la escena). */
	y_min: number;
	y_max: number;
	/** Mediana de YAVG, UAVG, VAVG. */
	y_media: number;
	u_media: number;
	v_media: number;
	/** Cuadros medidos. */
	n: number;
};

/** Parámetros de la corrección de imagen ya calculados (para el manifest y el filtro). */
export type AjusteImagen = {
	/** colorlevels: negro y blanco de entrada (0–1, iguales en R, G y B). */
	negro: number;
	blanco: number;
	gamma: number;
	saturacion: number;
	/** colorbalance de medios tonos (−1…1): rojo y azul. */
	rojo: number;
	azul: number;
};

const IMAGEN = {
	/** Cuánto se acerca a lo ideal (0–1). */
	fuerza: [0.5, 0.75, 1],
	/** Topes de niveles: el negro de entrada nunca pasa de esto, el blanco nunca baja de esto. */
	negro_max: [0.04, 0.06, 0.08],
	blanco_min: [0.94, 0.9, 0.86],
	/** Tope de gamma (≥1 aclara). */
	gamma_max: [1.12, 1.22, 1.32],
	gamma_min: [0.94, 0.9, 0.86],
	saturacion: [1.0, 1.04, 1.08],
	/** Tope de la dominante corregida (colorbalance). */
	color_max: [0.04, 0.07, 0.1],
} as const;

/** Media de luma que buscamos (0–1 sobre 16–235): una cara bien expuesta en un cuarto. */
export const MEDIA_OBJETIVO = 0.45;
/** Tolerancia de la dominante (en unidades de U/V de 8 bits): lo que pone la piel en cuadro se deja. */
export const TOLERANCIA_U = 4;
export const TOLERANCIA_V = 7;

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

/** Ajuste a partir de lo medido (puro). Con un cuadro ya correcto da la identidad (o casi). */
export function ajusteImagen(m: MedicionImagen, nivel: Nivel): AjusteImagen {
	const i = idx(nivel);
	const f = IMAGEN.fuerza[i];
	const norm = (y: number) => (y - 16) / 219;
	const negro = clamp(norm(m.y_min) * f, 0, IMAGEN.negro_max[i]);
	const blanco = clamp(1 - (1 - norm(m.y_max)) * f, IMAGEN.blanco_min[i], 1);
	// La media después de niveles; gamma para llevarla (en parte) a MEDIA_OBJETIVO: out = in^(1/gamma).
	const media = clamp((norm(m.y_media) - negro) / (blanco - negro), 0.02, 0.98);
	const ideal = Math.log(media) / Math.log(MEDIA_OBJETIVO);
	const gamma = clamp(1 + (ideal - 1) * f, IMAGEN.gamma_min[i], IMAGEN.gamma_max[i]);
	// Dominante: solo lo que pasa de la tolerancia. R−Y ≈ 1.402·V', B−Y ≈ 1.772·U' (en 0–1); se corrige en contra.
	const exceso = (d: number, tol: number) => Math.sign(d) * Math.max(0, Math.abs(d) - tol);
	const dv = exceso(m.v_media - 128, TOLERANCIA_V);
	const du = exceso(m.u_media - 128, TOLERANCIA_U);
	const tope = IMAGEN.color_max[i];
	const rojo = clamp((-1.402 * dv * f) / 255, -tope, tope);
	const azul = clamp((-1.772 * du * f) / 255, -tope, tope);
	return {negro: r3(negro), blanco: r3(blanco), gamma: r3(gamma), saturacion: IMAGEN.saturacion[i], rojo: r3(rojo), azul: r3(azul)};
}

/** Cadena de ffmpeg para la imagen (en RGB/YUV del original, antes de escalar). Vacía si no cambia nada. */
export function filtroImagen(a: AjusteImagen): string {
	const partes: string[] = [];
	if (a.negro > 0 || a.blanco < 1) partes.push(`colorlevels=rimin=${a.negro}:gimin=${a.negro}:bimin=${a.negro}:rimax=${a.blanco}:gimax=${a.blanco}:bimax=${a.blanco}`);
	if (a.gamma !== 1 || a.saturacion !== 1) partes.push(`eq=gamma=${a.gamma}:saturation=${a.saturacion}`);
	if (a.rojo !== 0 || a.azul !== 0) partes.push(`colorbalance=rm=${a.rojo}:bm=${a.azul}:pl=1`);
	return partes.join(',');
}

const mediana = (xs: number[]): number => {
	const s = [...xs].sort((a, b) => a - b);
	const k = Math.floor(s.length / 2);
	return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};

/** Lee la salida de `metadata=print` de signalstats (puro). */
export function leerSignalstats(texto: string): MedicionImagen | null {
	const campos = {YMIN: [] as number[], YMAX: [] as number[], YAVG: [] as number[], UAVG: [] as number[], VAVG: [] as number[]};
	for (const linea of texto.split(/\r?\n/)) {
		const m = /lavfi\.signalstats\.(YMIN|YMAX|YAVG|UAVG|VAVG)=([\d.]+)/.exec(linea);
		if (m) campos[m[1] as keyof typeof campos].push(Number(m[2]));
	}
	const n = Math.min(...Object.values(campos).map((v) => v.length));
	if (!(n > 0)) return null;
	return {
		y_min: mediana(campos.YMIN),
		y_max: mediana(campos.YMAX),
		y_media: r3(mediana(campos.YAVG)),
		u_media: r3(mediana(campos.UAVG)),
		v_media: r3(mediana(campos.VAVG)),
		n,
	};
}

/**
 * Mide el original (lo que se ve después del encuadre, si hay) a 2 cuadros/s y a 270 px de ancho: signalstats por
 * cuadro y la mediana. `filtroPrevio` = el crop del encuadre (o vacío).
 */
export function medirImagen(original: string, indiceVideo: number, filtroPrevio: string, que: string): MedicionImagen {
	const vf = `${filtroPrevio ? `${filtroPrevio},` : ''}fps=2,scale=270:-2,format=yuv420p,signalstats,metadata=mode=print:file='pipe\\:1'`;
	const r = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-i', original, '-map', `0:${indiceVideo}`, '-vf', vf, '-an', '-f', 'null', '-'], {
		encoding: 'utf8',
		maxBuffer: 256 * 1024 * 1024,
		windowsHide: true,
	});
	if (r.error && (r.error as NodeJS.ErrnoException).code === 'ENOENT') throw fallo(que, 'ffmpeg не найден в PATH', 'установите ffmpeg (npx tsx tools/install.ts) и попробуйте снова', 2);
	if (r.status !== 0) throw fallo(que, `ffmpeg завершился с кодом ${r.status ?? r.signal}`, 'посмотрите projects/_logs/failures.log и напишите мне', 1, {stderr: r.stderr?.slice(-3000)});
	const m = leerSignalstats(r.stdout);
	if (!m) throw fallo(que, 'ffmpeg не выдал ни одного измерения кадра (signalstats)', 'проверьте, что в исходнике есть видео, или выключите коррекцию изображения в стиле', 1);
	return m;
}

// ---------- ruido ----------

const RUIDO = {
	hqdn3d: ['1.5:1.5:3:3', '2.5:2:4.5:4', '4:3:6:5'],
	cas: [0.2, 0.35, 0.5],
} as const;

/** Antes de escalar (sobre el original). */
export function filtroRuido(nivel: Nivel): string {
	return `hqdn3d=${RUIDO.hqdn3d[idx(nivel)]}`;
}

/** Después de escalar (sobre el lienzo). */
export function filtroNitidez(nivel: Nivel): string {
	return `cas=strength=${RUIDO.cas[idx(nivel)]}`;
}

// ---------- todo junto ----------

/** Lo que construirFiltro de base.ts mete en cada cadena. Campos vacíos = nada. */
export type FiltrosCorreccion = {
	/** Video del original, primero de todo (antes del encuadre y de fps): la estabilización. */
	original: string;
	/** Audio, después del concat de los tramos (antes de atempo). */
	audio: string;
	/** Video, después del concat de los tramos y antes de escalar al lienzo. */
	video: string;
	/** Video ya escalado al lienzo, antes de format. */
	lienzo: string;
};

export const SIN_FILTROS: FiltrosCorreccion = Object.freeze({original: '', audio: '', video: '', lienzo: ''});

/** `estabilizar`: el filtro de lib/stabilize.ts si la medición dijo que hace falta (si no, vacío). */
export function filtrosCorreccion(c: CorreccionActiva | null, ajuste: AjusteImagen | null, estabilizar = ''): FiltrosCorreccion {
	if (!c) return SIN_FILTROS;
	const video = [c.ruido ? filtroRuido(c.ruido) : '', c.imagen && ajuste ? filtroImagen(ajuste) : ''].filter(Boolean).join(',');
	return {original: c.estabilizacion ? estabilizar : '', audio: c.voz ? filtroVoz(c.voz) : '', video, lienzo: c.ruido ? filtroNitidez(c.ruido) : ''};
}

/** Una línea en ruso para el resumen de base.ts. */
export function resumenCorreccion(c: CorreccionActiva | null, ajuste: AjusteImagen | null, temblor: {temblor_px: number; estabilizar: boolean} | null = null): string | null {
	if (!c) return null;
	const nombre: Record<Nivel, string> = {suave: 'мягко', media: 'средне', fuerte: 'сильно'};
	const partes: string[] = [];
	if (c.voz) partes.push(`голос ${nombre[c.voz]}`);
	if (c.imagen) {
		partes.push(
			`свет и цвет ${nombre[c.imagen]}${ajuste ? ` (уровни ${ajuste.negro}–${ajuste.blanco}, гамма ${ajuste.gamma}, баланс R ${ajuste.rojo} B ${ajuste.azul})` : ''}`,
		);
	}
	if (c.ruido) partes.push(`шум и резкость ${nombre[c.ruido]}`);
	if (c.estabilizacion) {
		partes.push(
			temblor
				? temblor.estabilizar
					? `стабилизация ${nombre[c.estabilizacion]} (тряска ${temblor.temblor_px} px)`
					: `стабилизация не понадобилась (тряска ${temblor.temblor_px} px)`
				: `стабилизация ${nombre[c.estabilizacion]}`,
		);
	}
	return `коррекция: ${partes.join(', ')}`;
}
