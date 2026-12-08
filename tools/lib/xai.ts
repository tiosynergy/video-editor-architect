// SPDX-License-Identifier: MIT
/**
 * Transcripción en la nube con Grok (xAI Speech-to-Text, `grok-voice-transcribe-2.0`), opcional y de pago.
 *
 * - POST https://api.x.ai/v1/stt (multipart): `model`, `language` y al final `file` (la doc pide el archivo al
 *   último). La respuesta trae `words: [{text, start, end}]` en segundos, sin confianza por palabra.
 * - Ucraniano ("uk") y ruso están en la lista de idiomas del modelo.
 * - US$0.10 por hora en lote (https://x.ai/news/grok-stt-and-tts-apis, 2026-12); no hay mínimo por pedido publicado.
 * - La llave XAI_API_KEY la lee SOLO lib/keys.ts (regla 3); este módulo nunca la imprime.
 */
import type {PalabraWhisper} from './whisper-json';
import {fallo} from './failure';
import type {Fetch} from './groq';

export const XAI = {
	url: 'https://api.x.ai/v1/stt',
	modelo: 'grok-voice-transcribe-2.0',
	usdPorHora: 0.1,
	minimoS: 0,
	maxBytes: 500 * 1024 * 1024,
	reintentos: 3,
} as const;

export interface RespuestaXai {
	text?: unknown;
	language?: unknown;
	words?: Array<{text?: unknown; start?: unknown; end?: unknown}>;
}

const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** Respuesta de xAI → palabras en la línea de tiempo del audio completo (ms). Sin confianza: p = 1. */
export function palabrasDeXai(r: RespuestaXai, desplazamientoS: number, finVentanaS: number): PalabraWhisper[] {
	const tope = Math.max(0, finVentanaS - desplazamientoS);
	const palabras: PalabraWhisper[] = [];
	for (const w of r.words ?? []) {
		const texto = typeof w.text === 'string' ? w.text.trim() : '';
		const inicio = num(w.start);
		if (!texto || inicio === null) continue;
		const a = Math.min(inicio, tope);
		const b = Math.min(Math.max(num(w.end) ?? inicio, a), tope);
		palabras.push({texto, inicioOffsetsMs: Math.round((desplazamientoS + a) * 1000), inicioDtwMs: null, finMs: Math.round((desplazamientoS + b) * 1000), p: 1, segmento: 0, tokens: 1});
	}
	return palabras;
}

/** Un pedido a xAI con el WAV de una ventana. Reintenta 429/5xx con espera creciente. */
export async function pedirXai(
	wav: Uint8Array,
	opciones: {llave: string; idioma: string; nombre: string},
	hacerFetch: Fetch = fetch as unknown as Fetch,
	esperar: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<RespuestaXai> {
	if (wav.byteLength > XAI.maxBytes) {
		throw fallo('транскрибировать через Grok', `${opciones.nombre} больше 500 МБ`, 'запустите локальное распознавание (--motor local)', 2);
	}
	let ultimo = '';
	for (let intento = 0; intento <= XAI.reintentos; intento++) {
		const form = new FormData();
		form.append('model', XAI.modelo);
		if (opciones.idioma && opciones.idioma !== 'auto') form.append('language', opciones.idioma);
		form.append('file', new Blob([wav], {type: 'audio/wav'}), `${opciones.nombre}.wav`);
		let r;
		try {
			r = await hacerFetch(XAI.url, {method: 'POST', headers: {Authorization: `Bearer ${opciones.llave}`}, body: form});
		} catch (e) {
			ultimo = `сеть: ${(e as Error).message}`;
			await esperar(1000 * 2 ** intento);
			continue;
		}
		if (r.ok) return (await r.json()) as RespuestaXai;
		ultimo = `HTTP ${r.status}`;
		if (r.status === 401 || r.status === 403) {
			throw fallo('транскрибировать через Grok', `xAI не принял ключ (HTTP ${r.status})`, 'проверьте ключ Grok в MG-Studio → Настройки (или XAI_API_KEY в ~/.config/claude-editor/.env)', 3);
		}
		if (r.status !== 429 && r.status < 500) {
			const cuerpo = (await r.text().catch(() => '')).slice(0, 300);
			throw fallo('транскрибировать через Grok', `HTTP ${r.status}`, 'посмотрите projects/_logs/failures.log или запустите локальное распознавание', 3, {cuerpo});
		}
		await esperar(1000 * 2 ** intento);
	}
	throw fallo('транскрибировать через Grok', `сервис не ответил (${ultimo})`, 'попробуйте позже или запустите локальное распознавание (--motor local)', 3);
}
