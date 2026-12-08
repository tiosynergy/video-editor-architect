// SPDX-License-Identifier: MIT
import {describe, expect, it} from 'vitest';
import {FalloEditor} from '../../tools/lib/failure';
import {estimarCostoGroq, GROQ, palabrasDeGroq, pedirGroq, type Fetch} from '../../tools/lib/groq';
import {argsGasto, estimarCostoNube, motorDe, PROVEEDORES} from '../../tools/transcribe';
import {palabrasDeXai, pedirXai, XAI} from '../../tools/lib/xai';

describe('estimarCostoGroq', () => {
	it('cobra al menos 10 s por ventana', () => {
		expect(estimarCostoGroq([{inicio: 0, fin: 2}])).toBeCloseTo((10 / 3600) * GROQ.usdPorHora, 10);
		expect(estimarCostoGroq([{inicio: 0, fin: 28}, {inicio: 30, fin: 33}])).toBeCloseTo((38 / 3600) * GROQ.usdPorHora, 10);
	});

	it('3 min de crudo en 8 ventanas cuestan menos de un centavo', () => {
		const v = Array.from({length: 8}, (_, k) => ({inicio: k * 25, fin: k * 25 + 20}));
		expect(estimarCostoGroq(v)).toBeLessThan(0.01);
	});
});

describe('palabrasDeGroq', () => {
	const respuesta = {
		segments: [
			{start: 0, end: 2, avg_logprob: -0.1},
			{start: 2, end: 5, avg_logprob: -2.5},
		],
		words: [
			{word: ' Привіт', start: 0.2, end: 0.6},
			{word: 'світ', start: 0.7, end: 1.1},
			{word: 'знову', start: 2.4, end: 2.9},
			{word: 'кінець', start: 4.8, end: 6.5},
			{word: '  ', start: 3, end: 3.1},
		],
	};

	it('suma el inicio de la ventana y deja los tiempos en ms', () => {
		const p = palabrasDeGroq(respuesta, 10, 15);
		expect(p.map((x) => x.texto)).toEqual(['Привіт', 'світ', 'знову', 'кінець']);
		expect(p[0]).toMatchObject({inicioOffsetsMs: 10200, finMs: 10600, inicioDtwMs: null, segmento: 0});
	});

	it('la p sale del segmento y ningún tiempo pasa el fin de la ventana', () => {
		const p = palabrasDeGroq(respuesta, 10, 15);
		expect(p[0].p).toBeCloseTo(Math.exp(-0.1), 3);
		expect(p[2].p).toBeCloseTo(Math.exp(-2.5), 3);
		expect(p[3].finMs).toBe(15000);
	});

	it('una respuesta vacía no rompe', () => {
		expect(palabrasDeGroq({}, 0, 5)).toEqual([]);
	});
});

describe('pedirGroq', () => {
	const wav = new Uint8Array(100);
	const opciones = {llave: 'clave-de-prueba', idioma: 'uk', prompt: 'Claude', nombre: 'groq-000'};
	const sinEspera = async () => {};

	it('manda modelo, verbose_json, palabras e idioma con la llave en Authorization', async () => {
		let visto: {url: string; headers: Record<string, string>; body: FormData} | null = null;
		const f: Fetch = async (url, init) => {
			visto = {url, headers: init.headers, body: init.body};
			return {ok: true, status: 200, json: async () => ({words: []}), text: async () => ''};
		};
		await pedirGroq(wav, opciones, f, sinEspera);
		expect(visto!.url).toBe(GROQ.url);
		expect(visto!.headers.Authorization).toBe('Bearer clave-de-prueba');
		expect(visto!.body.get('model')).toBe('whisper-large-v3');
		expect(visto!.body.get('response_format')).toBe('verbose_json');
		expect(visto!.body.getAll('timestamp_granularities[]')).toEqual(['word', 'segment']);
		expect(visto!.body.get('language')).toBe('uk');
	});

	it('reintenta un 429 y luego sigue', async () => {
		let n = 0;
		const f: Fetch = async () => {
			n++;
			return n === 1 ? {ok: false, status: 429, json: async () => ({}), text: async () => ''} : {ok: true, status: 200, json: async () => ({words: []}), text: async () => ''};
		};
		await pedirGroq(wav, opciones, f, sinEspera);
		expect(n).toBe(2);
	});

	it('una llave rechazada es código 3 y el error no lleva la llave', async () => {
		const f: Fetch = async () => ({ok: false, status: 401, json: async () => ({}), text: async () => ''});
		const error = await pedirGroq(wav, opciones, f, sinEspera).catch((e) => e);
		expect(error).toBeInstanceOf(FalloEditor);
		expect((error as FalloEditor).codigo).toBe(3);
		expect(JSON.stringify(error) + String(error)).not.toContain('clave-de-prueba');
	});
});

describe('motorDe y argsGasto', () => {
	it('--motor manda sobre creator.json; sin nada, local', () => {
		expect(motorDe(['x', '--motor', 'groq'], {transcripcion: null})).toBe('groq');
		expect(motorDe(['x', '--motor', 'local'], {transcripcion: {motor: 'groq', tope_usd: 0.05}})).toBe('local');
		expect(motorDe(['x'], {transcripcion: {motor: 'groq', tope_usd: 0.05}})).toBe('groq');
		expect(motorDe(['x'], {transcripcion: null})).toBe('local');
		expect(() => motorDe(['x', '--motor', 'nube'], {transcripcion: null})).toThrow(FalloEditor);
	});

	it('el tope de creator.json es el sí solo si no vino --si-gasto', () => {
		expect(argsGasto(['x'], {transcripcion: {motor: 'groq', tope_usd: 0.05}})).toEqual(['x', '--si-gasto=0.05']);
		expect(argsGasto(['x', '--si-gasto=0.01'], {transcripcion: {motor: 'groq', tope_usd: 0.05}})).toEqual(['x', '--si-gasto=0.01']);
		expect(argsGasto(['x'], {transcripcion: {motor: 'groq', tope_usd: null}})).toEqual(['x']);
	});
});

describe('Grok (xAI)', () => {
	it('palabras: suma el inicio de la ventana y recorta al fin', () => {
		const p = palabrasDeXai({words: [{text: 'Привіт', start: 0.24, end: 0.48}, {text: 'світ', start: 4.9, end: 6}]}, 2, 7);
		expect(p).toEqual([
			{texto: 'Привіт', inicioOffsetsMs: 2240, inicioDtwMs: null, finMs: 2480, p: 1, segmento: 0, tokens: 1},
			{texto: 'світ', inicioOffsetsMs: 6900, inicioDtwMs: null, finMs: 7000, p: 1, segmento: 0, tokens: 1},
		]);
	});

	it('pedido: model y language antes que file, llave en Authorization', async () => {
		let body: FormData | null = null;
		let headers: Record<string, string> = {};
		const f: Fetch = async (url, init) => {
			expect(url).toBe(XAI.url);
			body = init.body;
			headers = init.headers;
			return {ok: true, status: 200, json: async () => ({words: []}), text: async () => ''};
		};
		await pedirXai(new Uint8Array(10), {llave: 'k-prueba', idioma: 'uk', nombre: 'grok-000'}, f, async () => {});
		expect([...body!.keys()]).toEqual(['model', 'language', 'file']);
		expect(body!.get('model')).toBe('grok-voice-transcribe-2.0');
		expect(headers.Authorization).toBe('Bearer k-prueba');
	});

	it('costo: US$0.10 la hora, sin mínimo; motorDe acepta grok', () => {
		expect(estimarCostoNube(PROVEEDORES.grok, [{inicio: 0, fin: 36}])).toBeCloseTo(0.001, 6);
		expect(motorDe(['x', '--motor', 'grok'], {transcripcion: null})).toBe('grok');
	});
});
