import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {transcribirTramo, transcribirTramos, type Herramientas, type Tramo} from '../../tools/transcribe';
import type {Wav} from '../../tools/lib/energy';

/** whisper-cli falso: anota cada llamada y escribe un JSON por cada -of (palabra = nombre del tramo). */
function whisperFalso(dir: string): {cli: string; llamadas: () => string[][]} {
	const registro = join(dir, 'llamadas.jsonl');
	const cli = join(dir, 'whisper-falso.mjs');
	writeFileSync(
		cli,
		`#!${process.execPath}
import {appendFileSync, writeFileSync} from 'node:fs';
import {basename} from 'node:path';
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(registro)}, JSON.stringify(args) + '\\n');
for (let i = 0; i < args.length; i++) {
	if (args[i] !== '-of') continue;
	const base = args[i + 1];
	const token = {text: ' ' + basename(base), offsets: {from: 0, to: 200}, p: 0.9, t_dtw: -1};
	writeFileSync(base + '.json', JSON.stringify({transcription: [{tokens: [token]}]}));
}
`,
	);
	chmodSync(cli, 0o755);
	return {
		cli,
		llamadas: () => (existsSync(registro) ? readFileSync(registro, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []),
	};
}

function wavDePrueba(segundos: number): Wav {
	const frecuencia = 16000;
	const muestras = new Int16Array(frecuencia * segundos);
	for (let i = 0; i < muestras.length; i++) muestras[i] = Math.round(Math.sin(i / 7) * 8000);
	return {frecuencia, muestras, duracionS: segundos};
}

// El binario falso es un script con shebang: en Windows spawnSync no lo ejecuta sin shell.
describe.skipIf(process.platform === 'win32')('transcribirTramos (whisper en lote)', () => {
	const tramos: Tramo[] = Array.from({length: 12}, (_, i) => ({i, inicio: i, fin: i + 0.8}));

	function preparar() {
		const dir = mkdtempSync(join(tmpdir(), 'whisper-lote-'));
		const falso = whisperFalso(dir);
		const h: Herramientas = {whisperCli: falso.cli, vadCli: 'vad', modelo: 'ggml-large-v3.bin', modeloVad: 'vad.bin', version: '1.8.4'};
		const dirTramos = join(dir, 'segments');
		mkdirSync(dirTramos, {recursive: true});
		return {falso, h, dirTramos};
	}

	it('carga el modelo una vez por lote de 10 y devuelve las palabras de cada tramo desplazadas', () => {
		const {falso, h, dirTramos} = preparar();
		const wav = wavDePrueba(13);
		const avisos: string[] = [];
		const r = transcribirTramos(wav, tramos, dirTramos, h, 'Claude', false, 'uk', (m) => avisos.push(m));

		const llamadas = falso.llamadas();
		expect(llamadas).toHaveLength(2);
		expect(llamadas[0].filter((a) => a === '-f')).toHaveLength(10);
		expect(llamadas[1].filter((a) => a === '-f')).toHaveLength(2);
		expect(llamadas[0]).toEqual(expect.arrayContaining(['-l', 'uk', '--prompt', 'Claude']));
		expect(r).toHaveLength(12);
		expect(r[3][0].texto).toBe('segment-003');
		expect(r[3][0].inicioOffsetsMs).toBeCloseTo(3000, 0);
		expect(avisos.at(-1)).toContain('12/12');
	});

	it('usa la misma caché que transcribirTramo: lo ya transcrito no se vuelve a pasar a whisper', () => {
		const {falso, h, dirTramos} = preparar();
		const wav = wavDePrueba(13);
		transcribirTramo(wav, tramos[0], dirTramos, h, '', false, undefined, 'uk');
		expect(falso.llamadas()).toHaveLength(1);

		transcribirTramos(wav, tramos.slice(0, 3), dirTramos, h, '', false, 'uk');
		const llamadas = falso.llamadas();
		expect(llamadas).toHaveLength(2);
		expect(llamadas[1].filter((a) => a === '-f')).toHaveLength(2);

		transcribirTramos(wav, tramos.slice(0, 3), dirTramos, h, '', false, 'uk');
		expect(falso.llamadas()).toHaveLength(2);
		transcribirTramos(wav, tramos.slice(0, 3), dirTramos, h, '', true, 'uk');
		expect(falso.llamadas()).toHaveLength(3);
	});
});
