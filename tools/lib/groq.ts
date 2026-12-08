// SPDX-License-Identifier: MIT
/**
 * Transcripción en la nube con Groq (whisper-large-v3, el mismo modelo que el local), opcional y de pago.
 *
 * Por qué: en una PC con 4 núcleos y disco mecánico, whisper local tarda ~20 min por 3 min de crudo
 * (cargar 3 GB del disco + 30 s de encoder por ventana). Groq lo hace en segundos por ~US$0.11 la hora.
 *
 * - Se manda cada ventana de whisper (lib de transcribe.ts: tramos de voz juntados, ≤ 28 s) como WAV 16 kHz:
 *   los tiempos vuelven relativos a la ventana y se les suma su inicio, igual que con el whisper local.
 * - Groq cobra mínimo 10 s por pedido: el estimado lo tiene en cuenta (`estimarCostoGroq`).
 * - La llave GROQ_API_KEY la lee SOLO lib/keys.ts (regla 3); este módulo nunca la imprime.
 * - Respuesta `verbose_json` con `timestamp_granularities[]=word` y `segment`: las palabras traen inicio y fin;
 *   la confianza `p` de cada palabra es exp(avg_logprob) del segmento donde empieza (Groq no da p por palabra).
 * - No hay t_dtw: el inicio sale de `start` de Groq (inicioOffsetsMs), sin la calibración k del local.
 */
import type {PalabraWhisper} from './whisper-json';
import {fallo} from './failure';

export const GROQ = {
	url: 'https://api.groq.com/openai/v1/audio/transcriptions',
	modelo: 'whisper-large-v3',
	/** US$ por hora de audio (https://groq.com/pricing, 2026-12). */
	usdPorHora: 0.111,
	/** Groq cobra al menos 10 s por pedido. */
	minimoS: 10,
	/** Tope de tamaño por archivo subido (plan gratuito). */
	maxBytes: 25 * 1024 * 1024,
	/** Reintentos ante 429/5xx. */
	reintentos: 3,
} as const;

/** Costo estimado (US$) de mandar estas ventanas, con el mínimo de 10 s por pedido. */
export function estimarCostoGroq(ventanas: ReadonlyArray<{inicio: number; fin: number}>): number {
	const segundos = ventanas.reduce((s, v) => s + Math.max(GROQ.minimoS, v.fin - v.inicio), 0);
	return (segundos / 3600) * GROQ.usdPorHora;
}

interface PalabraGroq {
	word?: unknown;
	start?: unknown;
	end?: unknown;
}
interface SegmentoGroq {
	start?: unknown;
	end?: unknown;
	avg_logprob?: unknown;
}
export interface RespuestaGroq {
	text?: unknown;
	words?: PalabraGroq[];
	segments?: SegmentoGroq[];
}

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/**
 * Respuesta de Groq → palabras en la línea de tiempo del audio completo (ms).
 * `desplazamientoS`: inicio de la ventana; `finVentanaS`: su fin (ningún tiempo lo pasa).
 */
export function palabrasDeGroq(r: RespuestaGroq, desplazamientoS: number, finVentanaS: number): PalabraWhisper[] {
	const segmentos = (r.segments ?? []).map((s) => ({inicio: num(s.start) ?? 0, fin: num(s.end) ?? 0, p: Math.exp(Math.min(0, num(s.avg_logprob) ?? 0))}));
	const tope = Math.max(0, finVentanaS - desplazamientoS);
	const palabras: PalabraWhisper[] = [];
	for (const w of r.words ?? []) {
		const texto = typeof w.word === 'string' ? w.word.trim() : '';
		const inicio = num(w.start);
		const fin = num(w.end);
		if (!texto || inicio === null) continue;
		let k = segmentos.findIndex((s) => inicio >= s.inicio - 1e-6 && inicio < s.fin + 1e-6);
		if (k === -1) k = Math.max(0, segmentos.length - 1);
		const a = Math.min(inicio, tope);
		const b = Math.min(Math.max(fin ?? inicio, a), tope);
		palabras.push({
			texto,
			inicioOffsetsMs: Math.round((desplazamientoS + a) * 1000),
			inicioDtwMs: null,
			finMs: Math.round((desplazamientoS + b) * 1000),
			p: Math.round((segmentos[k]?.p ?? 1) * 1000) / 1000,
			segmento: k,
			tokens: 1,
		});
	}
	return palabras;
}

export type Fetch = (url: string, init: {method: string; headers: Record<string, string>; body: FormData}) => Promise<{ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string>}>;

/** Un pedido a Groq con el WAV de una ventana. Reintenta 429/5xx con espera creciente. */
export async function pedirGroq(
	wav: Uint8Array,
	opciones: {llave: string; idioma: string; prompt: string; nombre: string},
	hacerFetch: Fetch = fetch as unknown as Fetch,
	esperar: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<RespuestaGroq> {
	if (wav.byteLength > GROQ.maxBytes) {
		throw fallo('транскрибировать через Groq', `${opciones.nombre} больше 25 МБ`, 'запустите локальное распознавание (без --motor groq)', 2);
	}
	let ultimo = '';
	for (let intento = 0; intento <= GROQ.reintentos; intento++) {
		const form = new FormData();
		form.append('file', new Blob([wav], {type: 'audio/wav'}), `${opciones.nombre}.wav`);
		form.append('model', GROQ.modelo);
		form.append('response_format', 'verbose_json');
		form.append('timestamp_granularities[]', 'word');
		form.append('timestamp_granularities[]', 'segment');
		form.append('temperature', '0');
		if (opciones.idioma && opciones.idioma !== 'auto') form.append('language', opciones.idioma);
		if (opciones.prompt) form.append('prompt', opciones.prompt.slice(0, 600));
		let r;
		try {
			r = await hacerFetch(GROQ.url, {method: 'POST', headers: {Authorization: `Bearer ${opciones.llave}`}, body: form});
		} catch (e) {
			ultimo = `сеть: ${(e as Error).message}`;
			await esperar(1000 * 2 ** intento);
			continue;
		}
		if (r.ok) return (await r.json()) as RespuestaGroq;
		ultimo = `HTTP ${r.status}`;
		if (r.status === 401 || r.status === 403) {
			throw fallo('транскрибировать через Groq', 'Groq не принял ключ (HTTP ' + r.status + ')', 'проверьте GROQ_API_KEY в ~/.config/claude-editor/.env', 3);
		}
		if (r.status !== 429 && r.status < 500) {
			const cuerpo = (await r.text().catch(() => '')).slice(0, 300);
			throw fallo('транскрибировать через Groq', `HTTP ${r.status}`, 'посмотрите projects/_logs/failures.log или запустите локальное распознавание', 3, {cuerpo});
		}
		await esperar(1000 * 2 ** intento);
	}
	throw fallo('транскрибировать через Groq', `сервис не ответил (${ultimo})`, 'попробуйте позже или запустите локальное распознавание (без --motor groq)', 3);
}
