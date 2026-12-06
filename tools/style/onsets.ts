// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * onsets.ts: encuentra los momentos en que arranca un SFX (clic, pop, ping, glitch…) encima de tu voz.
 *
 *   npx tsx tools/style/onsets.ts <reel.mp4|audio.wav> [--salida references/reels/<id>/onsets.json]
 *
 * Cómo (ver tools/lib/onsets.ts): banco de detectores con umbral adaptable a lo que hizo tu voz en ±1.5 s:
 * clic impulsivo de agudos, flujo espectral de 4–16 kHz, tonos nuevos de 2–14 kHz, golpes graves (30–90 Hz y
 * 90–600 Hz) y, si el audio es estéreo con la voz al centro, el canal lateral (L − R).
 * Solo usa ffmpeg: corre dentro del sandbox. No gasta nada.
 * Salida por defecto: references/reels/<nombre del archivo sin extensión>/onsets.json.
 * Códigos: 0 bien · 1 fallo interno · 2 entrada inválida (no existe, no trae audio, falta ffmpeg).
 */
import {mkdirSync, writeFileSync} from 'node:fs';
import {basename, dirname, extname, join, relative, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {correr, esPrincipal, fallo} from '../lib/failure.ts';
import {RAIZ} from '../lib/manifest.ts';
import {detectarOnsets, FS_ONSETS, leerAudio, PARAMETROS_ONSETS, type FuenteOnset, type Onset, type ParametrosOnsets} from '../lib/onsets.ts';

export type ReporteOnsets = {
	version: 1;
	generado_por: string;
	fuente: string;
	fs: number;
	canales: number;
	duracion_s: number;
	metodo: string;
	parametros: ParametrosOnsets;
	lateral: {usado: boolean; diferencia_db: number | null; nota: string};
	n_onsets: number;
	onsets_por_min: number;
	por_fuente: Partial<Record<FuenteOnset, number>>;
	onsets: Onset[];
	segundos: number;
};

export const METODO_ONSETS =
	'набор детекторов с порогом, подстроенным под голос в ±1.5 с (без самого события): импульсный клик 4–16 кГц (нарастает за 2 мс, гаснет за 4–12 мс), спектральный поток 4 полос между 4 и 16 кГц выше локального p90, новые устойчивые обертоны 2–14 кГц, низкие удары 30–90 и 90–600 Гц выше локального p95, и боковой канал (L−R), если голос в центре; слияние в 60 мс (остаётся самый ранний)';

/** Analiza un archivo y arma el reporte (sin escribirlo). */
export async function analizarOnsets(ruta: string, p: ParametrosOnsets = PARAMETROS_ONSETS): Promise<ReporteOnsets> {
	const t0 = performance.now();
	const audio = await leerAudio(ruta, FS_ONSETS);
	if (audio.duracionS < 0.5) {
		throw fallo(`найти SFX в ${basename(ruta)}`, `длина аудио ${audio.duracionS.toFixed(2)} с`, 'возьмите аудио длиной хотя бы полсекунды', 2);
	}
	const r = detectarOnsets(audio.central, audio.fs, p, audio.lateral ?? undefined);
	const porFuente: Partial<Record<FuenteOnset, number>> = {};
	for (const o of r.onsets) for (const f of o.fuentes) porFuente[f] = (porFuente[f] ?? 0) + 1;
	const nota = audio.lateral
		? r.lateral.usado
			? `боковой канал на ${r.lateral.diferenciaDb} дБ тише центрального, когда вы говорите: голос в центре, канал использован`
			: `боковой канал тише центрального всего на ${r.lateral.diferenciaDb} дБ: в нём голос или музыка, не использован`
		: 'моно-аудио (L = R): бокового канала нет';
	return {
		version: 1,
		generado_por: 'tools/style/onsets.ts',
		fuente: ruta,
		fs: audio.fs,
		canales: audio.canales,
		duracion_s: Number(audio.duracionS.toFixed(3)),
		metodo: METODO_ONSETS,
		parametros: p,
		lateral: {usado: r.lateral.usado, diferencia_db: r.lateral.diferenciaDb, nota},
		n_onsets: r.onsets.length,
		onsets_por_min: Number(((r.onsets.length / audio.duracionS) * 60).toFixed(1)),
		por_fuente: porFuente,
		onsets: r.onsets,
		segundos: Number(((performance.now() - t0) / 1000).toFixed(2)),
	};
}

/** Ruta de salida por defecto: references/reels/<id>/onsets.json. */
export function salidaPorDefecto(ruta: string, archivo = 'onsets.json'): string {
	return join(RAIZ, 'references', 'reels', basename(ruta, extname(ruta)), archivo);
}

async function main(): Promise<void> {
	const {values, positionals} = parseArgs({allowPositionals: true, options: {salida: {type: 'string'}}});
	if (positionals.length !== 1) {
		throw fallo('найти SFX', 'не указан файл (или лишние аргументы)', 'использование: npx tsx tools/style/onsets.ts <reel.mp4|audio.wav> [--salida x.json]', 2);
	}
	const ruta = resolve(positionals[0]);
	const salida = resolve(values.salida ?? salidaPorDefecto(ruta));
	const reporte = await analizarOnsets(ruta);
	mkdirSync(dirname(salida), {recursive: true});
	writeFileSync(salida, `${JSON.stringify(reporte, null, '\t')}\n`);
	const fuentes = Object.entries(reporte.por_fuente).map(([f, n]) => `${f} ${n}`).join(', ') || 'ninguna';
	console.log(`${basename(ruta)}: онсетов ${reporte.n_onsets} за ${reporte.duracion_s} с (${reporte.onsets_por_min}/мин; ${fuentes}).`);
	console.log(`  ${reporte.lateral.nota}.`);
	console.log(`Tiempo: ${reporte.segundos} s. Detalle: ${relative(RAIZ, salida)}`);
}

if (esPrincipal(import.meta.url)) void correr(main);
