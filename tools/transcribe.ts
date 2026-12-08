// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * transcribe.ts <slug> — Etapa 2 de /edit: transcripción por palabra con tiempos confiables.
 *
 * Uso (desde la raíz):  npx tsx tools/transcribe.ts <slug> [--forzar] [--idioma es|en|uk|ru|auto] [--motor local|grok|groq] [--si-gasto=US$]
 *
 * Idioma de la voz: --idioma, o creator.json → idioma_voz, o creator.json → idioma (español por defecto).
 *
 * (a) Tramos de voz: whisper-vad-speech-segments (silero) sobre projects/<slug>/audio16k.wav.
 *     Se unen los tramos separados por < 0.3 s y se les agrega 0.2 s de margen → segments.json.
 *     Luego los tramos vecinos se juntan en ventanas contiguas del WAV (hueco ≤ 3 s, ventana ≤ 28 s):
 *     whisper codifica SIEMPRE 30 s de audio por llamada, así que 31 frases de 2 s costaban 31 pasadas
 *     del encoder y en una ventana caben varias (3 min de crudo: 31 → ~6 pasadas). La ventana es un trozo
 *     continuo del original, así que los tiempos siguen exactos; el silencio que queda dentro lo filtra (d).
 * (b) Cada tramo se recorta del WAV (exacto a la muestra) y se transcribe aparte con whisper-cli
 *     (large-v3, DTW, -sns, el vocabulario como prompt), SIN --vad: con --vad, -ojf deja los
 *     tiempos por palabra en una línea de tiempo sin silencios.
 * (c) Se parsea el -ojf como bytes (ver lib/whisper-json.ts) y se suma el inicio del tramo.
 * (d) Se descartan las palabras cuya energía queda > 30 dB bajo la mediana de la voz (alucinación).
 * (e) Se escribe transcript.json con el método y la k de style/calibration-timing.json
 *     (si no existe: offsets, k = 0).
 * (f) Segunda opinión: las zonas dudosas (p < 0.2, o palabras que whisper apretó a < 45 ms) se
 *     vuelven a transcribir solas y SIN prompt; si la alternativa es más confiable, se empalma
 *     entre palabras ancla que coinciden en las dos versiones.
 * (g) Correcciones de vocabulary.json ("cloud" → "Claude"); la palabra original queda en t_whisper.
 *
 * Por defecto todo es local y gratis (whisper.cpp + ffmpeg); no usa llaves ni red.
 * Con `--motor grok` (xAI, lib/xai.ts, llave XAI_API_KEY) o `--motor groq` (lib/groq.ts, llave GROQ_API_KEY), o
 * creator.json → transcripcion.motor, las ventanas van a la nube: de pago, pide --si-gasto=<US$> o
 * creator.json → transcripcion.tope_usd.
 * El VAD sigue local; no hay segunda opinión (usaría el whisper local, que es justo lo lento).
 */
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {energiaEnIntervalo, energiaPorVentana, escribirWav, leerWav, mediana, muestraEn, type Wav} from './lib/energy';
import {correr, esPrincipal, fallo} from './lib/failure';
import {parsearWhisperJson, type PalabraWhisper} from './lib/whisper-json';
import {ajustarInicios} from './lib/voice-onset';
import {esSlugValido, REGLA_SLUG} from './lib/slug';
import {binarioWhisper, carpetaWhisperInstalada, comoInstalar, MODELO_WHISPER_SMALL, rutaModeloWhisper, rutaModeloWhisperDisponible} from './lib/platform';
import {esIdiomaVoz, IDIOMAS_VOZ, idiomaVozDe, leerCreador, type Creador, type IdiomaVoz} from './lib/creator';
import {GROQ, palabrasDeGroq, pedirGroq, type Fetch} from './lib/groq';
import {palabrasDeXai, pedirXai, XAI} from './lib/xai';
import {obtenerLlave} from './lib/keys';
import {exigirSiGasto} from './lib/spending';

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Parámetros fijos del pipeline (la compuerta de tiempos mide exactamente esto). */
export const PARAMETROS = {
	/** Idioma por defecto de whisper (sin creator.json ni --idioma). El real va en transcript.json → idioma. */
	idioma: 'es' as IdiomaVoz,
	hilos: 8,
	unirMenosDeS: 0.3,
	margenS: 0.2,
	/** Ventanas de whisper: tramos vecinos con hueco ≤ ventanaHuecoMaxS se juntan hasta ventanaMaxS. */
	ventanaMaxS: 28,
	ventanaHuecoMaxS: 3,
	descartarBajoMedianaDb: 30,
	/** Ancho de ventana para la mediana de energía de la voz. */
	ventanaEnergiaS: 0.02,
	/** Máximo de términos del vocabulario en el prompt (whisper acepta hasta n_text_ctx/2 tokens). */
	maxTerminosPrompt: 60,
} as const;

export type Metodo = 'offsets' | 't_dtw';

export interface Herramientas {
	whisperCli: string;
	vadCli: string;
	modelo: string;
	modeloVad: string;
	/** Versión de whisper.cpp leída de la ruta real del binario (Homebrew) o de su carpeta, o "desconocida". */
	version: string;
	/** Preset de --dtw que corresponde al modelo (large.v3, small…); sin él, large.v3. */
	dtw?: string;
}

/** Archivo de cada modelo local de whisper (creator.json → transcripcion.modelo_local). */
export const MODELOS_LOCALES = {'large-v3': 'ggml-large-v3.bin', small: 'ggml-small.bin'} as const;
export type ModeloLocal = keyof typeof MODELOS_LOCALES;

/** Preset de --dtw de whisper.cpp según el archivo del modelo (los pesos de atención del DTW son por modelo). */
export function presetDtw(rutaModelo: string): string {
	const n = basename(rutaModelo).toLowerCase();
	if (n.includes('large-v3-turbo')) return 'large.v3.turbo';
	if (n.includes('large-v3')) return 'large.v3';
	if (n.includes('large-v2')) return 'large.v2';
	for (const m of ['medium', 'small', 'base', 'tiny']) {
		if (n.includes(`${m}.en`)) return `${m}.en`;
		if (n.includes(m)) return m;
	}
	return 'large.v3';
}

export interface TramoVad {
	inicio: number;
	fin: number;
}

export interface Tramo {
	i: number;
	/** Inicio en s, ya con margen y alineado a muestra. */
	inicio: number;
	/** Fin en s, ya con margen y alineado a muestra. */
	fin: number;
}

/** Palabra con los dos métodos de inicio, ya en la línea de tiempo del audio completo. */
export interface PalabraCruda extends PalabraWhisper {
	tramo: number;
	/** RMS (dBFS) del intervalo que cubren sus dos estimaciones de tiempo (offsets y t_dtw). */
	energiaDbfs: number;
}

export interface PalabraFinal {
	i: number;
	t: string;
	d: number;
	h: number;
	p: number;
	/** Texto que escribió whisper, si una corrección de vocabulario lo cambió. */
	t_whisper?: string;
	/** "segunda-opinion" si la palabra salió de volver a transcribir una zona dudosa. */
	fuente?: 'segunda-opinion';
}

export interface ResultadoTranscripcion {
	tramosVad: TramoVad[];
	tramos: Tramo[];
	palabras: PalabraCruda[];
	descartadas: PalabraCruda[];
	medianaVozDbfs: number;
	umbralDbfs: number;
	duracionS: number;
	prompt: string;
}

export interface Calibracion {
	metodo: Metodo;
	k_ms: number;
	fuente: string;
}

// ───────────────────────── herramientas locales ─────────────────────────

/**
 * Ubica whisper-cli, whisper-vad-speech-segments (junto a whisper-cli, o en el PATH) y los dos modelos.
 * Binarios: `binarioWhisper` (EDITOR_WHISPER_CLI / EDITOR_VAD_CLI, también del registro de Windows; PATH; carpeta de install.ts).
 * Modelos: EDITOR_WHISPER_MODELO / EDITOR_VAD_MODELO → carpeta de modelos (EDITOR_MODELOS o
 * ~/.cache/video-editor/models) → respaldo heredado (ver lib/platform.ts → rutaModeloWhisper).
 */
/**
 * `soloVad`: para la nube basta con el VAD (whisper-vad-speech-segments + silero); no se exigen whisper-cli ni el
 * modelo de reconocimiento local (~3 GB) que ese camino no usa.
 */
/**
 * `modeloLocal`: el que eligió el autor (creator.json → transcripcion.modelo_local); sin elección, el que haya
 * (large-v3 si está, si no small: install.ts instala small por defecto y large-v3 solo si se pide).
 */
export function ubicarHerramientas(modeloLocal?: ModeloLocal, soloVad = false): Herramientas {
	const whisperCli = binarioWhisper('whisper-cli') ?? (soloVad ? '' : null);
	if (whisperCli === null) {
		throw fallo('транскрибировать', `не нашёл whisper-cli (whisper.cpp): ни в EDITOR_WHISPER_CLI, ни в PATH, ни в ${carpetaWhisperInstalada()}`, `установите его (${comoInstalar('whisper-cpp')}) или укажите путь в EDITOR_WHISPER_CLI`, 2);
	}
	const vadCli = binarioWhisper('whisper-vad-speech-segments');
	if (!vadCli) {
		throw fallo(
			'найти отрезки речи',
			`не нашёл whisper-vad-speech-segments${whisperCli ? ` рядом с ${whisperCli}` : ''}`,
			'проверьте, что в вашем whisper.cpp есть этот бинарник (он есть в официальных сборках), или укажите путь в EDITOR_VAD_CLI',
			2,
		);
	}
	// EDITOR_WHISPER_MODELO manda; si no, el modelo elegido, o el que haya.
	const modelo = process.env.EDITOR_WHISPER_MODELO?.trim()
		? rutaModeloWhisper('whisper')
		: modeloLocal === undefined
			? rutaModeloWhisperDisponible()
			: rutaModeloWhisper(modeloLocal === 'large-v3' ? 'whisper' : 'whisper-small');
	const modeloVad = rutaModeloWhisper('vad');
	const depModelo = basename(modelo) === MODELO_WHISPER_SMALL ? 'modelo-whisper-small' : 'modelo-whisper';
	const requeridos = [
		...(soloVad ? [] : [[`модель whisper ${basename(modelo)}`, modelo, depModelo] as const]),
		['модель VAD silero', modeloVad, 'modelo-vad'] as const,
	];
	for (const [que, ruta, dep] of requeridos) {
		if (!existsSync(ruta)) {
			throw fallo('транскрибировать', `не нашёл ${que} в ${ruta}`, comoInstalar(dep), 2);
		}
	}
	let version = 'desconocida';
	try {
		version = /whisper[.-]cpp[\\/]([^\\/]+)[\\/]/.exec(realpathSync(whisperCli || vadCli))?.[1] ?? version;
	} catch {
		// Sin versión no pasa nada: solo se anota.
	}
	return {whisperCli, vadCli, modelo, modeloVad, version, dtw: presetDtw(modelo)};
}

// ───────────────────────── (a) tramos de voz ─────────────────────────

/**
 * Corre silero sobre el WAV y devuelve los tramos crudos en segundos.
 * whisper-vad-speech-segments 1.8.4 imprime "Speech segment N: start = X, end = Y" en CENTÉSIMAS de segundo.
 */
export function detectarVoz(rutaWav: string, h: Herramientas, duracionS: number): TramoVad[] {
	const r = spawnSync(h.vadCli, ['-vm', h.modeloVad, '-f', rutaWav, '-np'], {
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
		timeout: 10 * 60 * 1000,
	});
	if (r.status !== 0) {
		throw fallo('найти отрезки речи', `whisper-vad-speech-segments завершился с кодом ${r.status ?? r.signal}`, 'посмотрите projects/_logs/failures.log и запустите снова', 1, {
			stderr: r.stderr?.slice(-4000),
		});
	}
	const tramos: TramoVad[] = [];
	for (const linea of r.stdout.split('\n')) {
		const m = /Speech segment \d+: start = ([\d.]+), end = ([\d.]+)/.exec(linea);
		if (m) tramos.push({inicio: Number(m[1]) / 100, fin: Number(m[2]) / 100});
	}
	const ultimo = tramos.at(-1);
	if (ultimo && ultimo.fin > duracionS + 1) {
		throw fallo('найти отрезки речи', `VAD сообщает о речи до ${ultimo.fin} с в аудио длиной ${duracionS.toFixed(2)} с (изменилась единица его вывода)`, 'проверьте версию whisper-vad-speech-segments и поправьте detectarVoz()', 1);
	}
	return tramos;
}

/** Une los tramos separados por menos de `unirMenosDeS` y les da `margenS` sin que se encimen. */
export function armarTramos(
	crudos: TramoVad[],
	duracionS: number,
	frecuencia: number,
	unirMenosDeS: number = PARAMETROS.unirMenosDeS,
	margenS: number = PARAMETROS.margenS,
): Tramo[] {
	const orden = [...crudos].filter((t) => t.fin > t.inicio).sort((a, b) => a.inicio - b.inicio);
	const unidos: TramoVad[] = [];
	for (const t of orden) {
		const ultimo = unidos.at(-1);
		if (ultimo && t.inicio - ultimo.fin < unirMenosDeS) ultimo.fin = Math.max(ultimo.fin, t.fin);
		else unidos.push({...t});
	}
	const alinear = (s: number) => Math.round(s * frecuencia) / frecuencia;
	return unidos.map((t, i) => {
		const huecoAntes = i === 0 ? Infinity : t.inicio - unidos[i - 1].fin;
		const huecoDespues = i === unidos.length - 1 ? Infinity : unidos[i + 1].inicio - t.fin;
		return {
			i,
			inicio: alinear(Math.max(0, t.inicio - Math.min(margenS, huecoAntes / 2))),
			fin: alinear(Math.min(duracionS, t.fin + Math.min(margenS, huecoDespues / 2))),
		};
	});
}

/**
 * Junta tramos vecinos en ventanas contiguas para whisper: hueco entre ellos ≤ `huecoMaxS` y la ventana
 * entera ≤ `ventanaMaxS`. Cada ventana va del inicio del primer tramo al fin del último (el audio de en medio
 * se queda tal cual, así los tiempos de whisper siguen en la línea del original). Un tramo más largo que
 * `ventanaMaxS` queda solo. Los índices se renumeran desde 0.
 */
export function agruparEnVentanas(
	tramos: Tramo[],
	ventanaMaxS: number = PARAMETROS.ventanaMaxS,
	huecoMaxS: number = PARAMETROS.ventanaHuecoMaxS,
): Tramo[] {
	const ventanas: Tramo[] = [];
	for (const t of [...tramos].sort((a, b) => a.inicio - b.inicio)) {
		const ultima = ventanas.at(-1);
		if (ultima && t.inicio - ultima.fin <= huecoMaxS && Math.max(ultima.fin, t.fin) - ultima.inicio <= ventanaMaxS) {
			ultima.fin = Math.max(ultima.fin, t.fin);
		} else {
			ventanas.push({i: ventanas.length, inicio: t.inicio, fin: t.fin});
		}
	}
	return ventanas;
}

// ───────────────────────── (b) whisper por tramo ─────────────────────────

/** Prompt con los términos de library/vocabulary.json (los primeros N). */
export function promptVocabulario(rutaVocabulario = join(RAIZ, 'library', 'vocabulary.json')): string {
	if (!existsSync(rutaVocabulario)) return '';
	try {
		const vocabulario = JSON.parse(readFileSync(rutaVocabulario, 'utf8')) as {terminos?: unknown};
		const terminos = Array.isArray(vocabulario.terminos)
			? vocabulario.terminos.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
			: [];
		return terminos.slice(0, PARAMETROS.maxTerminosPrompt).join(', ');
	} catch {
		throw fallo('прочитать словарь', 'library/vocabulary.json — некорректный JSON', 'исправьте файл (должно быть {"terminos": [...], "correcciones": {...}})', 2);
	}
}

export function argumentosWhisper(h: Herramientas, rutaTramo: string, baseSalida: string, prompt: string, idioma: IdiomaVoz = PARAMETROS.idioma): string[] {
	const args = ['-m', h.modelo, '-f', rutaTramo, '-of', baseSalida, '-l', idioma, '-nfa', '--dtw', h.dtw ?? 'large.v3', '-ojf', '-sns'];
	if (prompt) args.push('--prompt', prompt, '--carry-initial-prompt');
	args.push('-t', String(PARAMETROS.hilos));
	return args;
}

interface TramoPreparado {
	nombre: string;
	rutaTramo: string;
	base: string;
	rutaJson: string;
	a: number;
	b: number;
	muestras: Int16Array;
	clave: string;
	reusable: boolean;
}

function prepararTramo(wav: Wav, tramo: Tramo, dirTramos: string, h: Herramientas, prompt: string, forzar: boolean, nombreArchivo: string | undefined, idioma: IdiomaVoz): TramoPreparado {
	const nombre = nombreArchivo ?? `segment-${String(tramo.i).padStart(3, '0')}`;
	const rutaTramo = join(dirTramos, `${nombre}.wav`);
	const base = join(dirTramos, nombre);
	const rutaJson = `${base}.json`;
	const a = muestraEn(wav, tramo.inicio);
	const b = muestraEn(wav, tramo.fin);
	const muestras = wav.muestras.subarray(a, b);
	// La clave usa los argumentos de una llamada por tramo, también en lote: así la caché sirve igual.
	const args = argumentosWhisper(h, rutaTramo, base, prompt, idioma);
	const clave = createHash('sha256')
		.update(Buffer.from(muestras.buffer, muestras.byteOffset, muestras.byteLength))
		.update(`\u0000${wav.frecuencia}\u0000${h.version}\u0000${args.join('\u0000')}`)
		.digest('hex');
	const rutaClave = `${base}.key`;
	const reusable = !forzar && existsSync(rutaJson) && existsSync(rutaClave) && readFileSync(rutaClave, 'utf8').trim() === clave;
	return {nombre, rutaTramo, base, rutaJson, a, b, muestras, clave, reusable};
}

function leerPalabrasTramo(wav: Wav, t: TramoPreparado): PalabraWhisper[] {
	// El inicio exacto del tramo es su primera muestra. Whisper rellena con silencio hasta 30 s y a veces
	// da a la última palabra un fin después del tramo (IMG_4874: 73.73 s en un audio de 73.53 s): se recorta.
	const finTramoMs = (t.b / wav.frecuencia) * 1000;
	const recortar = (ms: number | null) => (ms === null ? null : Math.min(ms, finTramoMs));
	return parsearWhisperJson(readFileSync(t.rutaJson), {desplazamientoS: t.a / wav.frecuencia}).map((p) => ({
		...p,
		inicioOffsetsMs: recortar(p.inicioOffsetsMs),
		inicioDtwMs: recortar(p.inicioDtwMs),
		finMs: recortar(p.finMs),
	}));
}

function salidaLog(r: ReturnType<typeof spawnSync>): Buffer {
	const aBuffer = (x: unknown) => (Buffer.isBuffer(x) ? x : Buffer.from(typeof x === 'string' ? x : ''));
	return Buffer.concat([aBuffer(r.stdout), Buffer.from('\n--- stderr ---\n'), aBuffer(r.stderr)]);
}

/** Corre whisper-cli UNA vez para varios tramos (el modelo se carga una sola vez). Devuelve los que no salieron. */
function correrWhisperLote(h: Herramientas, pendientes: TramoPreparado[], frecuencia: number, prompt: string, idioma: IdiomaVoz): TramoPreparado[] {
	for (const t of pendientes) {
		escribirWav(t.rutaTramo, t.muestras, frecuencia);
		rmSync(t.rutaJson, {force: true});
	}
	const args = ['-m', h.modelo];
	for (const t of pendientes) args.push('-f', t.rutaTramo, '-of', t.base);
	args.push('-l', idioma, '-nfa', '--dtw', h.dtw ?? 'large.v3', '-ojf', '-sns');
	if (prompt) args.push('--prompt', prompt, '--carry-initial-prompt');
	args.push('-t', String(PARAMETROS.hilos));
	const r = spawnSync(h.whisperCli, args, {maxBuffer: 256 * 1024 * 1024, timeout: (10 + 5 * pendientes.length) * 60 * 1000});
	const log = salidaLog(r);
	const fallidos: TramoPreparado[] = [];
	for (const t of pendientes) {
		writeFileSync(`${t.base}.log`, log);
		if (existsSync(t.rutaJson)) writeFileSync(`${t.base}.key`, `${t.clave}\n`);
		else fallidos.push(t);
	}
	return fallidos;
}

function correrWhisperUno(h: Herramientas, t: TramoPreparado, frecuencia: number, prompt: string, idioma: IdiomaVoz): void {
	escribirWav(t.rutaTramo, t.muestras, frecuencia);
	rmSync(t.rutaJson, {force: true});
	const r = spawnSync(h.whisperCli, argumentosWhisper(h, t.rutaTramo, t.base, prompt, idioma), {maxBuffer: 256 * 1024 * 1024, timeout: 15 * 60 * 1000});
	writeFileSync(`${t.base}.log`, salidaLog(r));
	if (r.status !== 0 || !existsSync(t.rutaJson)) {
		throw fallo(
			`транскрибировать ${t.nombre}`,
			`whisper-cli завершился с кодом ${r.status ?? r.signal}`,
			`посмотрите ${t.base}.log и запустите снова с --forzar`,
			1,
		);
	}
	writeFileSync(`${t.base}.key`, `${t.clave}\n`);
}

/**
 * Recorta el tramo del WAV, corre whisper-cli y devuelve sus palabras ya desplazadas al audio completo.
 * Si el mismo tramo (mismas muestras y mismos argumentos) ya se transcribió, reusa su JSON.
 */
export function transcribirTramo(
	wav: Wav,
	tramo: Tramo,
	dirTramos: string,
	h: Herramientas,
	prompt: string,
	forzar = false,
	nombreArchivo?: string,
	idioma: IdiomaVoz = PARAMETROS.idioma,
): PalabraWhisper[] {
	const t = prepararTramo(wav, tramo, dirTramos, h, prompt, forzar, nombreArchivo, idioma);
	if (!t.reusable) correrWhisperUno(h, t, wav.frecuencia, prompt, idioma);
	return leerPalabrasTramo(wav, t);
}

/** Tramos por llamada a whisper-cli: el modelo se carga una vez por lote y el progreso sigue visible. */
export const TRAMOS_POR_LOTE = 10;

/**
 * Como transcribirTramo, pero para todos los tramos: los que no están en caché van a whisper-cli por
 * lotes (varios -f/-of en una llamada), así large-v3 no se carga de nuevo para cada tramo.
 * La caché (.json + .key por tramo) es la misma que la de transcribirTramo.
 */
export function transcribirTramos(
	wav: Wav,
	tramos: Tramo[],
	dirTramos: string,
	h: Herramientas,
	prompt: string,
	forzar = false,
	idioma: IdiomaVoz = PARAMETROS.idioma,
	avisar: (mensaje: string) => void = () => {},
): PalabraWhisper[][] {
	const preparados = tramos.map((t) => prepararTramo(wav, t, dirTramos, h, prompt, forzar, undefined, idioma));
	const pendientes = preparados.filter((t) => !t.reusable);
	if (pendientes.length > 0 && pendientes.length < preparados.length) {
		avisar(`  whisper: ${preparados.length - pendientes.length} из ${preparados.length} отрезков уже в кэше`);
	}
	let hechos = 0;
	for (let i = 0; i < pendientes.length; i += TRAMOS_POR_LOTE) {
		const lote = pendientes.slice(i, i + TRAMOS_POR_LOTE);
		const fallidos = correrWhisperLote(h, lote, wav.frecuencia, prompt, idioma);
		// Si el lote se cortó (un archivo roto, timeout), los que faltan van uno por uno para ver cuál falla.
		for (const t of fallidos) correrWhisperUno(h, t, wav.frecuencia, prompt, idioma);
		hechos += lote.length;
		avisar(`  whisper: ${hechos}/${pendientes.length} отрезков`);
	}
	return preparados.map((t) => leerPalabrasTramo(wav, t));
}

// ───────────────────────── (c)+(d) pipeline completo ─────────────────────────

/** Mediana de la energía (dBFS, ventanas de 20 ms) dentro de los tramos de voz crudos del VAD. */
export function medianaDeVoz(wav: Wav, tramosVad: TramoVad[]): number {
	const {dbfs, saltoS} = energiaPorVentana(wav, PARAMETROS.ventanaEnergiaS);
	const valores: number[] = [];
	for (const t of tramosVad) {
		const desde = Math.max(0, Math.floor(t.inicio / saltoS));
		const hasta = Math.min(dbfs.length, Math.ceil(t.fin / saltoS));
		for (let k = desde; k < hasta; k++) valores.push(dbfs[k]);
	}
	return mediana(valores);
}

/** Intervalo (s) que cubre las dos estimaciones de la palabra; así el filtro no depende del método. */
function intervaloAmplio(p: PalabraWhisper): [number, number] | null {
	const inicios = [p.inicioOffsetsMs, p.inicioDtwMs].filter((x): x is number => x !== null);
	if (inicios.length === 0) return null;
	const a = Math.min(...inicios) / 1000;
	const b = Math.max(p.finMs ?? -Infinity, Math.max(...inicios) + 50) / 1000;
	return [a, Math.max(b, a + 0.05)];
}

export interface OpcionesTranscripcion {
	/** Carpeta donde van los WAV/JSON/logs por tramo. */
	dirTramos: string;
	forzar?: boolean;
	/** Avisos de progreso (por defecto, a stderr). */
	avisar?: (mensaje: string) => void;
	herramientas?: Herramientas;
	/** Idioma de la voz para whisper (por defecto PARAMETROS.idioma). */
	idioma?: IdiomaVoz;
}

/** Audio, voz del VAD y ventanas de whisper de un WAV (a): lo comparten el motor local y Groq. */
export interface VentanasAudio {
	wav: Wav;
	tramosVad: TramoVad[];
	frases: Tramo[];
	tramos: Tramo[];
}

export function ventanasDeAudio(rutaWav: string, h: Herramientas): VentanasAudio {
	const wav = leerWav(rutaWav, 16000);
	const tramosVad = detectarVoz(rutaWav, h, wav.duracionS);
	if (tramosVad.length === 0) {
		throw fallo('транскрибировать', `VAD не нашёл речь в ${basename(rutaWav)}`, 'проверьте, что в исходнике есть ваш голос (послушайте его или проверьте дорожку через ffprobe), и запустите снова', 2);
	}
	const frases = armarTramos(tramosVad, wav.duracionS, wav.frecuencia);
	return {wav, tramosVad, frases, tramos: agruparEnVentanas(frases)};
}

/** (c)+(d): palabras por ventana → energía y filtro de alucinaciones. */
export function resultadoDePalabras(v: VentanasAudio, porTramo: PalabraWhisper[][], prompt: string): ResultadoTranscripcion {
	const {wav, tramosVad, tramos} = v;
	const todas: PalabraCruda[] = [];
	tramos.forEach((tramo, k) => {
		for (const p of porTramo[k] ?? []) {
			const intervalo = intervaloAmplio(p);
			const energiaDbfs = intervalo ? energiaEnIntervalo(wav, intervalo[0], intervalo[1]) : -Infinity;
			todas.push({...p, tramo: tramo.i, energiaDbfs: Math.round(energiaDbfs * 100) / 100});
		}
	});
	const medianaVozDbfs = medianaDeVoz(wav, tramosVad);
	const umbralDbfs = medianaVozDbfs - PARAMETROS.descartarBajoMedianaDb;
	return {
		tramosVad,
		tramos,
		palabras: todas.filter((p) => p.energiaDbfs >= umbralDbfs),
		descartadas: todas.filter((p) => !(p.energiaDbfs >= umbralDbfs)),
		medianaVozDbfs: Math.round(medianaVozDbfs * 100) / 100,
		umbralDbfs: Math.round(umbralDbfs * 100) / 100,
		duracionS: wav.duracionS,
		prompt,
	};
}

/** (a)–(d): tramos, whisper por tramo, desplazamiento y filtro de energía. */
export function transcribirAudio(rutaWav: string, opciones: OpcionesTranscripcion): ResultadoTranscripcion {
	const avisar = opciones.avisar ?? ((m: string) => console.error(m));
	const h = opciones.herramientas ?? ubicarHerramientas();
	mkdirSync(opciones.dirTramos, {recursive: true});
	const v = ventanasDeAudio(rutaWav, h);
	const prompt = promptVocabulario();
	avisar(`Отрезки речи: ${v.tramosVad.length} от VAD → ${v.frases.length} фраз → ${v.tramos.length} окон whisper (${basename(rutaWav)}, ${v.wav.duracionS.toFixed(1)} с).`);
	const porTramo = transcribirTramos(v.wav, v.tramos, opciones.dirTramos, h, prompt, opciones.forzar ?? false, opciones.idioma, avisar);
	return resultadoDePalabras(v, porTramo, prompt);
}

export type MotorTranscripcion = 'local' | 'grok' | 'groq';
export type MotorNube = Exclude<MotorTranscripcion, 'local'>;

/** Lo que cambia entre los servicios de la nube; el resto (ventanas, caché, energía) es común. */
export interface ProveedorNube {
	nombre: string;
	modelo: string;
	llave: 'XAI_API_KEY' | 'GROQ_API_KEY';
	usdPorHora: number;
	/** Segundos mínimos que cobra por pedido. */
	minimoS: number;
	pedir(wav: Uint8Array, o: {llave: string; idioma: IdiomaVoz; prompt: string; nombre: string}, hacerFetch?: Fetch): Promise<unknown>;
	palabras(respuesta: unknown, desdeS: number, hastaS: number): PalabraWhisper[];
}

export const PROVEEDORES: Record<MotorNube, ProveedorNube> = {
	grok: {
		nombre: 'Grok (xAI)',
		modelo: XAI.modelo,
		llave: 'XAI_API_KEY',
		usdPorHora: XAI.usdPorHora,
		minimoS: XAI.minimoS,
		pedir: (wav, o, f) => pedirXai(wav, {llave: o.llave, idioma: o.idioma, nombre: o.nombre}, f),
		palabras: (r, a, b) => palabrasDeXai(r as Parameters<typeof palabrasDeXai>[0], a, b),
	},
	groq: {
		nombre: 'Groq',
		modelo: GROQ.modelo,
		llave: 'GROQ_API_KEY',
		usdPorHora: GROQ.usdPorHora,
		minimoS: GROQ.minimoS,
		pedir: (wav, o, f) => pedirGroq(wav, o, f),
		palabras: (r, a, b) => palabrasDeGroq(r as Parameters<typeof palabrasDeGroq>[0], a, b),
	},
};

/** Costo estimado (US$) de mandar estas ventanas al proveedor, con su mínimo por pedido. */
export function estimarCostoNube(p: Pick<ProveedorNube, 'usdPorHora' | 'minimoS'>, ventanas: ReadonlyArray<{inicio: number; fin: number}>): number {
	const segundos = ventanas.reduce((s, v) => s + Math.max(p.minimoS, v.fin - v.inicio), 0);
	return (segundos / 3600) * p.usdPorHora;
}

/**
 * (b) en la nube: cada ventana va como WAV al proveedor. Caché por ventana (`<motor>-NNN.json` + `.key` con el hash
 * de las muestras y los parámetros), así repetir la etapa no vuelve a cobrar.
 */
export async function transcribirVentanasNube(
	motor: MotorNube,
	v: VentanasAudio,
	opciones: {dirTramos: string; llave: string; idioma: IdiomaVoz; prompt: string; forzar?: boolean; avisar?: (m: string) => void},
	hacerFetch?: Fetch,
): Promise<PalabraWhisper[][]> {
	const p = PROVEEDORES[motor];
	const avisar = opciones.avisar ?? (() => {});
	mkdirSync(opciones.dirTramos, {recursive: true});
	const salida: PalabraWhisper[][] = [];
	let hechos = 0;
	for (const t of v.tramos) {
		const nombre = `${motor}-${String(t.i).padStart(3, '0')}`;
		const a = muestraEn(v.wav, t.inicio);
		const b = muestraEn(v.wav, t.fin);
		const muestras = v.wav.muestras.subarray(a, b);
		const clave = createHash('sha256')
			.update(Buffer.from(muestras.buffer, muestras.byteOffset, muestras.byteLength))
			.update(`\u0000${v.wav.frecuencia}\u0000${p.modelo}\u0000${opciones.idioma}\u0000${opciones.prompt}`)
			.digest('hex');
		const rutaJson = join(opciones.dirTramos, `${nombre}.json`);
		const rutaClave = join(opciones.dirTramos, `${nombre}.key`);
		let respuesta: unknown;
		if (!opciones.forzar && existsSync(rutaJson) && existsSync(rutaClave) && readFileSync(rutaClave, 'utf8').trim() === clave) {
			respuesta = JSON.parse(readFileSync(rutaJson, 'utf8'));
		} else {
			const rutaTramo = join(opciones.dirTramos, `${nombre}.wav`);
			escribirWav(rutaTramo, muestras, v.wav.frecuencia);
			respuesta = await p.pedir(new Uint8Array(readFileSync(rutaTramo)), {llave: opciones.llave, idioma: opciones.idioma, prompt: opciones.prompt, nombre}, hacerFetch);
			writeFileSync(rutaJson, `${JSON.stringify(respuesta)}\n`);
			writeFileSync(rutaClave, `${clave}\n`);
		}
		salida.push(p.palabras(respuesta, a / v.wav.frecuencia, b / v.wav.frecuencia));
		hechos++;
		avisar(`  ${p.nombre}: ${hechos}/${v.tramos.length} окон`);
	}
	return salida;
}

/** Motor de transcripción: `--motor local|grok|groq` manda; si no, creator.json → transcripcion.motor; si no, local. */
export function motorDe(args: readonly string[], creador: Pick<Creador, 'transcripcion'>): MotorTranscripcion {
	const i = args.indexOf('--motor');
	if (i !== -1) {
		const valor = args[i + 1];
		if (valor !== 'local' && valor !== 'groq' && valor !== 'grok') {
			throw fallo('транскрибировать', `--motor ${valor ?? '(пусто)'} — неизвестный способ`, 'используйте --motor local, --motor grok или --motor groq', 2);
		}
		return valor;
	}
	return creador.transcripcion?.motor ?? 'local';
}

/**
 * Argumentos para el candado de gasto: --si-gasto de la línea de comandos manda; si no viene, el tope fijo
 * que escribió el creador (creator.json → transcripcion.tope_usd) cuenta como su "sí" para este video.
 */
export function argsGasto(args: readonly string[], creador: Pick<Creador, 'transcripcion'>): string[] {
	if (args.some((a) => a.startsWith('--si-gasto'))) return [...args];
	const tope = creador.transcripcion?.tope_usd;
	return tope ? [...args, `--si-gasto=${tope}`] : [...args];
}

// ───────────────────────── (e) método de la compuerta ─────────────────────────

/** Calibración del ajuste por energía (style/calibration-energy.json); null si no existe. */
export function leerCalibracionEnergia(ruta = join(RAIZ, 'style', 'calibration-energy.json')): {umbralDb: number; desplazamientoMs: number} | null {
	if (!existsSync(ruta)) return null;
	try {
		const datos = JSON.parse(readFileSync(ruta, 'utf8'));
		if (typeof datos.umbral_db !== 'number' || typeof datos.desplazamiento_ms !== 'number') return null;
		return {umbralDb: datos.umbral_db, desplazamientoMs: datos.desplazamiento_ms};
	} catch {
		return null;
	}
}

/**
 * Ajusta al arranque real de la voz el inicio de cada palabra que viene después de una pausa
 * (tools/lib/voice-onset.ts). En validación cruzada bajó el p50 de 47 ms a 1.2 ms
 * contra la verdad de la compuerta; las palabras en medio del habla se quedan con t_dtw − k.
 */
export function ajustarPorEnergia(rutaWav: string, palabras: PalabraFinal[], cal: {umbralDb: number; desplazamientoMs: number}): {palabras: PalabraFinal[]; ajustadas: number} {
	const wav = leerWav(rutaWav, 16000);
	const res = ajustarInicios(wav, palabras.map((p) => ({inicioMs: p.d * 1000})), {umbralDb: cal.umbralDb, desplazamientoMs: cal.desplazamientoMs});
	let ajustadas = 0;
	const salida = palabras.map((p, i) => {
		const r = res[i];
		if (!r || !r.ajustada || r.inicioMs === null) return p;
		ajustadas++;
		const d = Math.round(r.inicioMs) / 1000;
		return {...p, d, h: Math.max(p.h, Math.round((d + 0.02) * 1000) / 1000)};
	});
	return {palabras: salida, ajustadas};
}

/** Lee el método y la k de style/calibration-timing.json; si no existe: offsets, k = 0. */
/**
 * La calibración que toca al whisper local: la k de style/calibration-timing.json se midió con large-v3; con otro
 * modelo (small) se usa su t_dtw sin k. La usan transcribe.ts y quien transcriba por su cuenta (measure-layers).
 */
export function calibracionLocal(h: Pick<Herramientas, 'modelo'>, leer: () => Calibracion = () => leerCalibracion()): Calibracion {
	return basename(h.modelo) === MODELOS_LOCALES['large-v3'] ? leer() : {metodo: 't_dtw', k_ms: 0, fuente: `${basename(h.modelo)}: t_dtw без калибровки k (калибровка снята для large-v3)`};
}

export function leerCalibracion(ruta = join(RAIZ, 'style', 'calibration-timing.json')): Calibracion {
	if (!existsSync(ruta)) return {metodo: 'offsets', k_ms: 0, fuente: 'по умолчанию (нет style/calibration-timing.json)'};
	let datos: {metodo?: unknown; k_ms?: unknown};
	try {
		datos = JSON.parse(readFileSync(ruta, 'utf8'));
	} catch {
		throw fallo('прочитать калибровку таймингов', 'style/calibration-timing.json — некорректный JSON', 'приведите его к виду {"metodo": "offsets" | "t_dtw", "k_ms": число} (в шаблоне значения по умолчанию) и проверьте через npx tsx tools/doctor.ts', 2);
	}
	if ((datos.metodo !== 'offsets' && datos.metodo !== 't_dtw') || typeof datos.k_ms !== 'number' || !Number.isFinite(datos.k_ms)) {
		throw fallo('прочитать калибровку таймингов', 'в style/calibration-timing.json нет metodo ("offsets" или "t_dtw") и числового k_ms', 'приведите его к виду {"metodo": "offsets" | "t_dtw", "k_ms": число} (в шаблоне значения по умолчанию) и проверьте через npx tsx tools/doctor.ts', 2);
	}
	return {metodo: datos.metodo, k_ms: datos.k_ms, fuente: 'style/calibration-timing.json'};
}

/** Inicio (ms) de una palabra según el método; si falta ese dato, usa el otro método. */
export function inicioSegun(p: PalabraWhisper, metodo: Metodo, kMs: number): number | null {
	if (metodo === 't_dtw') {
		if (p.inicioDtwMs !== null) return p.inicioDtwMs - kMs;
		return p.inicioOffsetsMs;
	}
	if (p.inicioOffsetsMs !== null) return p.inicioOffsetsMs - kMs;
	return p.inicioDtwMs;
}

/**
 * Palabras finales {i, t, d, h, p} en segundos.
 * - d: inicio por el método elegido (t_dtw×10 − k u offsets.from).
 * - h: offsets.to del último token. Si los offsets quedaron corridos respecto a d (pasa con t_dtw en
 *   tramos largos), se usa la duración de los offsets anclada en d. Nunca baja de d + 20 ms ni pasa
 *   del inicio de la palabra siguiente ni del fin de su tramo (`finMaxMs`, si se da).
 */
export function palabrasFinales(
	palabras: PalabraWhisper[],
	metodo: Metodo,
	kMs: number,
	finMaxMs: (p: PalabraWhisper) => number = () => Infinity,
): PalabraFinal[] {
	const conInicio = palabras
		.map((p) => ({p, d: inicioSegun(p, metodo, kMs)}))
		.filter((x): x is {p: PalabraWhisper; d: number} => x.d !== null);
	// Los inicios no pueden retroceder (el DTW y los offsets son monótonos dentro de un tramo; esto cubre bordes).
	for (let j = 1; j < conInicio.length; j++) conInicio[j].d = Math.max(conInicio[j].d, conInicio[j - 1].d);
	return conInicio.map(({p, d}, j) => {
		const siguiente = Math.min(conInicio[j + 1]?.d ?? Infinity, Math.max(d, finMaxMs(p)));
		const duracionOffsets =
			p.finMs !== null && p.inicioOffsetsMs !== null ? Math.max(0, p.finMs - p.inicioOffsetsMs) : 0;
		let h = Math.max(p.finMs ?? d, d + duracionOffsets, d + 20);
		if (h > siguiente) h = Math.max(d, siguiente);
		return {
			i: j,
			t: p.texto,
			d: Math.round(Math.max(0, d)) / 1000,
			h: Math.round(Math.max(0, h)) / 1000,
			p: Math.round(p.p * 1000) / 1000,
		};
	});
}

// ───────────────────────── (f) segunda opinión en zonas dudosas ─────────────────────────

/**
 * Con el prompt de vocabulario, whisper a veces repite una frase reciente en vez de la real
 * (IMG_4874, 30.2 s: "de esta liga" con p = 0.06, donde se dice "de este agente llamado WebKit").
 * Esas zonas se vuelven a transcribir solas y sin prompt.
 */
export const SEGUNDA_OPINION = {
	/** Una palabra con probabilidad menor a esto es dudosa. */
	pMin: 0.2,
	/** Dos palabras seguidas más cortas que esto (y una con ≥ 3 letras) son dudosas: whisper las apretó. */
	duracionMinS: 0.045,
	/** Palabras de contexto a cada lado de la zona; sirven de anclas para empalmar. */
	contexto: 4,
	/** Audio extra (s) antes y después de la ventana. */
	margenS: 0.3,
	/** La alternativa entra si su probabilidad media supera a la original por al menos esto. */
	ventajaMinP: 0.05,
} as const;

export interface Zona {
	i0: number;
	i1: number;
}

export interface Revision {
	desde_s: number;
	hasta_s: number;
	original: string;
	alternativa: string;
	p_original: number;
	p_alternativa: number;
	aplicada: boolean;
	motivo: string;
}

/** Minúsculas, sin acentos ni puntuación: para comparar palabras entre dos transcripciones. */
export function normalizarPalabra(t: string): string {
	return t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

const letras = (t: string) => t.replace(/[^\p{L}\p{N}]/gu, '').length;
const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Zonas con palabras dudosas; las que quedan a ≤ 2×contexto palabras se unen. */
export function zonasDudosas(palabras: PalabraFinal[], par: typeof SEGUNDA_OPINION = SEGUNDA_OPINION): Zona[] {
	const dudosa = palabras.map((p) => p.p < par.pMin);
	const corta = palabras.map((p) => p.h - p.d < par.duracionMinS);
	for (let j = 0; j + 1 < palabras.length; j++) {
		if (corta[j] && corta[j + 1] && Math.max(letras(palabras[j].t), letras(palabras[j + 1].t)) >= 3) {
			dudosa[j] = true;
			dudosa[j + 1] = true;
		}
	}
	const zonas: Zona[] = [];
	dudosa.forEach((es, j) => {
		if (!es) return;
		const ultima = zonas.at(-1);
		if (ultima && j - ultima.i1 <= 2 * par.contexto) ultima.i1 = j;
		else zonas.push({i0: j, i1: j});
	});
	return zonas;
}

/** Subsecuencia común más larga entre dos listas: pares [índice en a, índice en b], en orden. */
export function alinearPalabras(a: string[], b: string[]): Array<[number, number]> {
	const t = Array.from({length: a.length + 1}, () => new Array<number>(b.length + 1).fill(0));
	for (let x = a.length - 1; x >= 0; x--) {
		for (let y = b.length - 1; y >= 0; y--) {
			t[x][y] = a[x] === b[y] && a[x] !== '' ? t[x + 1][y + 1] + 1 : Math.max(t[x + 1][y], t[x][y + 1]);
		}
	}
	const pares: Array<[number, number]> = [];
	let x = 0;
	let y = 0;
	while (x < a.length && y < b.length) {
		if (a[x] === b[y] && a[x] !== '') {
			pares.push([x, y]);
			x++;
			y++;
		} else if (t[x + 1][y] >= t[x][y + 1]) x++;
		else y++;
	}
	return pares;
}

/**
 * Empalma la alternativa en la zona: busca la última palabra que coincide ANTES de la zona y la
 * primera DESPUÉS (anclas), y reemplaza lo de en medio si la alternativa es más confiable.
 */
export function empalmar(
	base: PalabraFinal[],
	zona: Zona,
	alternativa: PalabraFinal[],
	par: typeof SEGUNDA_OPINION = SEGUNDA_OPINION,
): {palabras: PalabraFinal[]; revision: Revision} {
	const a = Math.max(0, zona.i0 - par.contexto);
	const b = Math.min(base.length - 1, zona.i1 + par.contexto);
	const ventana = base.slice(a, b + 1);
	const pares = alinearPalabras(ventana.map((p) => normalizarPalabra(p.t)), alternativa.map((p) => normalizarPalabra(p.t)));
	const izq = [...pares].reverse().find(([x]) => x < zona.i0 - a);
	const der = pares.find(([x]) => x > zona.i1 - a);
	const sinCambio = (motivo: string, original: PalabraFinal[], alt: PalabraFinal[]) => ({
		palabras: base,
		revision: {
			desde_s: base[zona.i0].d,
			hasta_s: base[zona.i1].h,
			original: original.map((p) => p.t).join(' '),
			alternativa: alt.map((p) => p.t).join(' '),
			p_original: Math.round(media(original.map((p) => p.p)) * 1000) / 1000,
			p_alternativa: Math.round(media(alt.map((p) => p.p)) * 1000) / 1000,
			aplicada: false,
			motivo,
		},
	});
	const zonaBase = base.slice(zona.i0, zona.i1 + 1);
	if (!izq || !der) return sinCambio('нет опорных слов с обеих сторон', zonaBase, alternativa);
	const tramoBase = ventana.slice(izq[0] + 1, der[0]);
	const tramoAlt = alternativa.slice(izq[1] + 1, der[1]);
	if (tramoAlt.length === 0) return sinCambio('в альтернативе нет слов между опорами', tramoBase, tramoAlt);
	const r = sinCambio('', tramoBase, tramoAlt);
	if (tramoBase.map((p) => normalizarPalabra(p.t)).join(' ') === tramoAlt.map((p) => normalizarPalabra(p.t)).join(' ')) {
		return {...r, revision: {...r.revision, motivo: 'mismo texto'}};
	}
	if (r.revision.p_alternativa < r.revision.p_original + par.ventajaMinP) {
		return {...r, revision: {...r.revision, motivo: 'альтернатива не надёжнее'}};
	}
	const inicio = a + izq[0] + 1;
	const fin = a + der[0];
	const nuevas = tramoAlt.map((p) => ({...p, fuente: 'segunda-opinion' as const}));
	return {
		palabras: [...base.slice(0, inicio), ...nuevas, ...base.slice(fin)],
		revision: {...r.revision, aplicada: true, motivo: `p media ${r.revision.p_original} → ${r.revision.p_alternativa}`},
	};
}

/** Tiempos monótonos tras un empalme: cada inicio ≥ el anterior y cada fin ≤ el inicio siguiente. */
export function ordenarTiempos(palabras: PalabraFinal[]): PalabraFinal[] {
	const salida = palabras.map((p) => ({...p}));
	for (let j = 1; j < salida.length; j++) salida[j].d = Math.max(salida[j].d, salida[j - 1].d);
	for (let j = 0; j < salida.length; j++) {
		const siguiente = salida[j + 1]?.d ?? Infinity;
		salida[j].h = Math.min(Math.max(salida[j].h, salida[j].d), Math.max(siguiente, salida[j].d));
	}
	return salida.map((p, i) => ({...p, i}));
}

/** (f) completa: busca zonas dudosas, las re-transcribe sin prompt y empalma lo que mejore. */
export function segundaOpinion(
	rutaWav: string,
	base: PalabraFinal[],
	opciones: {dirTramos: string; herramientas: Herramientas; metodo: Metodo; kMs: number; forzar?: boolean; idioma?: IdiomaVoz},
): {palabras: PalabraFinal[]; revisiones: Revision[]} {
	const zonas = zonasDudosas(base);
	if (zonas.length === 0) return {palabras: base, revisiones: []};
	const wav = leerWav(rutaWav, 16000);
	let palabras = base;
	const revisiones: Revision[] = [];
	// De la última a la primera: así los índices de las zonas pendientes no se mueven.
	for (const zona of [...zonas].reverse()) {
		const a = Math.max(0, zona.i0 - SEGUNDA_OPINION.contexto);
		const b = Math.min(palabras.length - 1, zona.i1 + SEGUNDA_OPINION.contexto);
		const alinear = (s: number) => Math.round(s * wav.frecuencia) / wav.frecuencia;
		const desde = alinear(Math.max(0, palabras[a].d - SEGUNDA_OPINION.margenS));
		const hasta = alinear(Math.min(wav.duracionS, palabras[b].h + SEGUNDA_OPINION.margenS));
		const nombre = `revision-${Math.round(desde * 1000)}-${Math.round(hasta * 1000)}`;
		const crudas = transcribirTramo(wav, {i: -1, inicio: desde, fin: hasta}, opciones.dirTramos, opciones.herramientas, '', opciones.forzar ?? false, nombre, opciones.idioma);
		const r = empalmar(palabras, zona, palabrasFinales(crudas, opciones.metodo, opciones.kMs, () => hasta * 1000));
		palabras = r.palabras;
		revisiones.unshift(r.revision);
	}
	return {palabras: ordenarTiempos(palabras), revisiones};
}

// ───────────────────────── (g) correcciones de vocabulario ─────────────────────────

/** Correcciones de library/vocabulary.json: {"cloud": "Claude", "cloud code": "Claude Code"}. */
export function leerCorrecciones(rutaVocabulario = join(RAIZ, 'library', 'vocabulary.json')): Record<string, string> {
	if (!existsSync(rutaVocabulario)) return {};
	const datos = JSON.parse(readFileSync(rutaVocabulario, 'utf8')) as {correcciones?: unknown};
	const c = datos.correcciones;
	if (!c || typeof c !== 'object') return {};
	return Object.fromEntries(Object.entries(c).filter((e): e is [string, string] => typeof e[1] === 'string' && e[0].trim() !== '' && e[1].trim() !== ''));
}

/**
 * Aplica las correcciones respetando la puntuación pegada ("Cloud," → "Claude,").
 * Una clave de varias palabras se busca seguida; si el reemplazo trae el mismo número de palabras,
 * cada una conserva sus tiempos, y si trae una sola, se juntan en una ("chat gpt" → "ChatGPT").
 */
export function aplicarCorrecciones(
	palabras: PalabraFinal[],
	correcciones: Record<string, string>,
): {palabras: PalabraFinal[]; cambios: Array<{i: number; de: string; a: string}>} {
	const reglas = Object.entries(correcciones)
		.map(([de, a]) => ({de: de.trim().split(/\s+/).map(normalizarPalabra), a: a.trim().split(/\s+/)}))
		.filter((r) => r.de.every((w) => w !== ''))
		.sort((x, y) => y.de.length - x.de.length);
	for (const r of reglas) {
		if (r.a.length !== 1 && r.a.length !== r.de.length && r.de.length !== 1) {
			throw fallo('применить исправления словаря', `"${r.de.join(' ')}" → "${r.a.join(' ')}" меняет число слов`, 'используйте замену одним словом, с теми же словами, что в ключе, или ключ из одного слова, который делится на несколько', 2);
		}
	}
	const pre = (t: string) => /^[^\p{L}\p{N}]*/u.exec(t)?.[0] ?? '';
	const suf = (t: string) => /[^\p{L}\p{N}]*$/u.exec(t)?.[0] ?? '';
	const salida: PalabraFinal[] = [];
	const cambios: Array<{i: number; de: string; a: string}> = [];
	for (let j = 0; j < palabras.length; ) {
		const regla = reglas.find((r) => j + r.de.length <= palabras.length && r.de.every((w, k) => normalizarPalabra(palabras[j + k].t) === w));
		if (!regla) {
			salida.push(palabras[j]);
			j++;
			continue;
		}
		const grupo = palabras.slice(j, j + regla.de.length);
		const original = (p: PalabraFinal) => p.t_whisper ?? p.t;
		let nuevas: PalabraFinal[];
		if (regla.a.length === grupo.length) {
			nuevas = grupo.map((p, k) => {
				const t = pre(p.t) + regla.a[k] + suf(p.t);
				return t === p.t ? p : {...p, t, t_whisper: original(p)};
			});
		} else if (grupo.length === 1) {
			// Una palabra que whisper juntó ("Claudelanada" → "Claude de la nada"): se parte y el tiempo se reparte por letras.
			const p = grupo[0];
			const pesos = regla.a.map((w) => Math.max(1, letras(w)));
			const total = pesos.reduce((x, y) => x + y, 0);
			let d = p.d;
			nuevas = regla.a.map((w, k) => {
				const h = k === regla.a.length - 1 ? p.h : Math.round((d + ((p.h - p.d) * pesos[k]) / total) * 1000) / 1000;
				const t = (k === 0 ? pre(p.t) : '') + w + (k === regla.a.length - 1 ? suf(p.t) : '');
				const nueva = {...p, t, d, h, t_whisper: original(p)};
				d = h;
				return nueva;
			});
		} else {
			nuevas = [{...grupo[0], t: pre(grupo[0].t) + regla.a[0] + suf(grupo.at(-1)!.t), h: grupo.at(-1)!.h, p: Math.min(...grupo.map((p) => p.p)), t_whisper: grupo.map(original).join(' ')}];
		}
		const de = grupo.map((p) => p.t).join(' ');
		const a = nuevas.map((p) => p.t).join(' ');
		if (de !== a) cambios.push({i: grupo[0].i, de, a});
		salida.push(...nuevas);
		j += grupo.length;
	}
	return {palabras: salida.map((p, i) => ({...p, i})), cambios};
}

// ───────────────────────── CLI ─────────────────────────

/** Idioma de la voz: `--idioma X` manda; si no, creator.json (idioma_voz → idioma); sin creator.json, PARAMETROS.idioma. */
export function idiomaDeVoz(args: readonly string[], leer: () => IdiomaVoz = () => idiomaVozDe(leerCreador())): IdiomaVoz {
	const i = args.indexOf('--idioma');
	if (i === -1) return leer();
	const valor = args[i + 1];
	if (!esIdiomaVoz(valor)) {
		throw fallo('транскрибировать', `--idioma ${valor ?? '(пусто)'} — некорректный язык речи`, `используйте один из: ${IDIOMAS_VOZ.join(', ')}`, 2);
	}
	return valor;
}


async function main(): Promise<void> {
	const args = process.argv.slice(2);
	const forzar = args.includes('--forzar');
	const valoresDe = new Set(['--idioma', '--motor'].map((f) => args.indexOf(f)).filter((i) => i !== -1).map((i) => i + 1));
	const slug = args.find((a, i) => !a.startsWith('--') && !valoresDe.has(i));
	if (!slug) {
		throw fallo('транскрибировать', 'не указан slug проекта', 'запустите `npx tsx tools/transcribe.ts <slug>` (папка в projects/)', 2);
	}
	if (!esSlugValido(slug)) {
		throw fallo('транскрибировать', `"${slug}" — некорректный slug`, `используйте ${REGLA_SLUG}`, 2);
	}
	const dirProyecto = join(RAIZ, 'projects', slug);
	const rutaWav = join(dirProyecto, 'audio16k.wav');
	if (!existsSync(rutaWav)) {
		throw fallo('транскрибировать', `нет projects/${slug}/audio16k.wav`, `сначала запустите ингест этого исходника, чтобы получить аудио`, 2);
	}

	const idioma = idiomaDeVoz(args);
	const creador = leerCreador();
	const motor = motorDe(args, creador);
	// La nube solo necesita el VAD local: sin whisper-cli ni el modelo de 3 GB también funciona.
	const h = ubicarHerramientas(creador.transcripcion?.modelo_local, motor !== 'local');
	const dirTramos = join(dirProyecto, 'segments');
	const nube = motor === 'local' ? null : PROVEEDORES[motor];
	console.error(`Язык речи: ${idioma}; распознавание: ${nube ? `${nube.nombre} (${nube.modelo}, в облаке)` : `локально (${basename(h.modelo)})`}`);
	let r: ResultadoTranscripcion;
	if (motor !== 'local' && nube) {
		const v = ventanasDeAudio(rutaWav, h);
		const estimado = estimarCostoNube(nube, v.tramos);
		// Candado ANTES de la red (regla 2): --si-gasto o el tope fijo de creator.json.
		exigirSiGasto(argsGasto(args, creador), {servicio: nube.nombre, estimadoUsd: estimado});
		const llave = obtenerLlave(nube.llave);
		const prompt = promptVocabulario();
		console.error(`Отрезки речи: ${v.tramosVad.length} от VAD → ${v.frases.length} фраз → ${v.tramos.length} окон для ${nube.nombre} (≈US$${estimado.toFixed(4)})`);
		const porTramo = await transcribirVentanasNube(motor, v, {dirTramos, llave, idioma, prompt, forzar, avisar: (m) => console.error(m)});
		r = resultadoDePalabras(v, porTramo, prompt);
	} else {
		r = transcribirAudio(rutaWav, {dirTramos, forzar, herramientas: h, idioma});
	}
	// La nube no da t_dtw: su inicio es el de la palabra, sin la k calibrada para el whisper local.
	// La k de style/calibration-timing.json se midió con large-v3: con otro modelo local se usa su t_dtw sin k.
	const calibracion: Calibracion =
		nube
			? {metodo: 'offsets', k_ms: 0, fuente: `${nube.nombre}: start по словам, без калибровки k`}
			: calibracionLocal(h);

	writeFileSync(
		join(dirProyecto, 'segments.json'),
		`${JSON.stringify(
			{
				fuente: 'audio16k.wav',
				duracion_s: Math.round(r.duracionS * 1000) / 1000,
				vad: {modelo: basename(h.modeloVad), herramienta: `whisper-vad-speech-segments (whisper.cpp ${h.version})`},
				unir_menos_de_s: PARAMETROS.unirMenosDeS,
				margen_s: PARAMETROS.margenS,
				voz: r.tramosVad.map((t) => ({inicio: Math.round(t.inicio * 1000) / 1000, fin: Math.round(t.fin * 1000) / 1000})),
				tramos: r.tramos.map((t) => ({i: t.i, inicio: Math.round(t.inicio * 1e6) / 1e6, fin: Math.round(t.fin * 1e6) / 1e6})),
			},
			null,
			'\t',
		)}\n`,
	);

	const calEnergia = leerCalibracionEnergia();
	const finTramoMs = (p: PalabraWhisper) => (r.tramos[(p as PalabraCruda).tramo]?.fin ?? r.duracionS) * 1000;
	const base = palabrasFinales(r.palabras, calibracion.metodo, calibracion.k_ms, finTramoMs);
	const {palabras: revisadas, revisiones} =
		nube
			? {palabras: base, revisiones: [] as ReturnType<typeof segundaOpinion>['revisiones']}
			: segundaOpinion(rutaWav, base, {dirTramos, herramientas: h, metodo: calibracion.metodo, kMs: calibracion.k_ms, forzar, idioma});
	for (const rev of revisiones) {
		console.error(`  второе мнение ${rev.desde_s.toFixed(2)} с: "${rev.original}" → "${rev.alternativa}" (${rev.aplicada ? 'применено' : 'не применено'}: ${rev.motivo})`);
	}
	const {palabras: conEnergia, ajustadas} = calEnergia ? ajustarPorEnergia(rutaWav, revisadas, calEnergia) : {palabras: revisadas, ajustadas: 0};
	const {palabras, cambios} = aplicarCorrecciones(conEnergia, leerCorrecciones());
	writeFileSync(
		join(dirProyecto, 'transcript.json'),
		`${JSON.stringify(
			{
				metodo: calibracion.metodo,
				k_ms: calibracion.k_ms,
				motor,
				modelo: nube ? `${nube.modelo} (${nube.nombre})` : `${basename(h.modelo)} (whisper.cpp ${h.version})`,
				calibracion: calibracion.fuente,
				ajuste_energia: calEnergia ? {umbral_db: calEnergia.umbralDb, desplazamiento_ms: calEnergia.desplazamientoMs, palabras_ajustadas: ajustadas} : null,
				idioma,
				prompt: r.prompt,
				tramos: r.tramos.length,
				energia: {mediana_voz_dbfs: r.medianaVozDbfs, umbral_dbfs: r.umbralDbfs, descartadas: r.descartadas.length},
				segunda_opinion: {parametros: SEGUNDA_OPINION, zonas: revisiones.length, aplicadas: revisiones.filter((x) => x.aplicada).length, revisiones},
				correcciones: cambios,
				generado: new Date().toISOString(),
				palabras,
				descartadas: r.descartadas.map((p) => ({
					t: p.texto,
					d: (inicioSegun(p, calibracion.metodo, calibracion.k_ms) ?? 0) / 1000,
					energia_dbfs: p.energiaDbfs,
				})),
			},
			null,
			'\t',
		)}\n`,
	);
	console.log(
		`Готово: слов ${palabras.length} в ${r.tramos.length} отрезках (метод ${calibracion.metodo}, k = ${calibracion.k_ms} мс; начал скорректировано по энергии: ${ajustadas}; отброшено: ${r.descartadas.length}; второе мнение ${revisiones.filter((x) => x.aplicada).length}/${revisiones.length} зон; исправлений словаря: ${cambios.length}) → projects/${slug}/transcript.json`,
	);
}

if (esPrincipal(import.meta.url)) void correr(main);
