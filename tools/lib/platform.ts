// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * Capa multiplataforma (macOS, Windows y Linux): qué sistema es, dónde están los programas y los modelos, y con
 * qué motor se hace la visión (OCR, cara y silueta).
 *
 * - `sistema()`: 'mac' | 'windows' | 'linux'.
 * - `ejecutable(nombre)`: ruta del programa en el PATH (en Windows agrega `.exe`/PATHEXT). Busca con `which`/`where`
 *   sin shell y, si no están, recorre el PATH a mano. null si no está.
 * - `rutaModelos()`: carpeta de modelos locales (whisper, MediaPipe…). `EDITOR_MODELOS` manda; si no,
 *   `~/.cache/video-editor/models`. Nunca dentro del repo.
 * - `pythonVenv()`: el Python del `.venv` del proyecto (`EDITOR_PYTHON` manda; `.venv/bin/python` o
 *   `.venv\Scripts\python.exe` en Windows).
 * - `motorVision(herramienta)`: 'vision' (binarios Swift de Apple Vision en tools/bin/, solo macOS) o
 *   'python' (tools/py/*.py: RapidOCR y MediaPipe en el .venv). En macOS gana Vision si su binario está
 *   compilado; en Windows y Linux siempre Python. `EDITOR_VISION=python|vision` lo fuerza.
 * - `comandoVision(herramienta)`: programa y argumentos para lanzarla (los dos motores leen y escriben lo mismo:
 *   cuadros RGBA por stdin y una línea JSON por cuadro, o la máscara gris en el caso de `mascara`).
 *
 * Nada aquí usa `bash -c` ni `zsh -c`: todo va con spawn/execFile y un arreglo de argumentos.
 */
import {spawnSync} from 'node:child_process';
import {accessSync, constants, existsSync, readdirSync, statSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

/** Raíz del proyecto (sin importar manifest.ts, para que esto no arrastre dependencias). */
export const RAIZ_PROYECTO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Entorno para todo Python que corremos: E/S en UTF-8. En Windows, sin esto, Python escribe stdout/stderr y abre
 * archivos con la página de códigos del sistema (cp1251 en ruso, cp1252 en español) y los acentos y el cirílico
 * llegan rotos o tronan con UnicodeEncodeError. En macOS y Linux (ya en UTF-8) no cambia nada.
 */
export const ENV_PYTHON_UTF8 = {PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1'} as const;

export type Sistema = 'mac' | 'windows' | 'linux';
type Entorno = Record<string, string | undefined>;

/** Sistema operativo (cualquier Unix que no sea macOS cuenta como linux). */
export function sistema(plataforma: string = process.platform): Sistema {
	if (plataforma === 'darwin') return 'mac';
	if (plataforma === 'win32') return 'windows';
	return 'linux';
}

/** Nombre del archivo del programa: en Windows con `.exe` (si no trae ya una extensión). */
export function nombreEjecutable(nombre: string, s: Sistema = sistema()): string {
	if (s !== 'windows') return nombre;
	return /\.[A-Za-z0-9]{2,4}$/.test(nombre) ? nombre : `${nombre}.exe`;
}

/** ¿Se puede ejecutar ese archivo? (en Windows basta con que exista y sea archivo). */
function esEjecutable(ruta: string, s: Sistema): boolean {
	try {
		if (!statSync(ruta).isFile()) return false;
		if (s === 'windows') return true;
		accessSync(ruta, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

/**
 * Busca un programa recorriendo el PATH (puro salvo por el disco). En Windows prueba las extensiones de PATHEXT.
 * Exportada para las pruebas (con `env` y `sistema` inyectados).
 */
export function buscarEnPath(nombre: string, op: {env?: Entorno; sistema?: Sistema} = {}): string | null {
	const s = op.sistema ?? sistema();
	const env = op.env ?? process.env;
	const ruta = env.PATH ?? env.Path ?? '';
	const sep = s === 'windows' ? ';' : ':';
	const extensiones =
		s === 'windows' && !/\.[A-Za-z0-9]{2,4}$/.test(nombre)
			? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean).map((e) => e.toLowerCase())
			: [''];
	for (const dir of ruta.split(sep)) {
		if (!dir) continue;
		for (const ext of extensiones) {
			const candidato = join(dir, `${nombre}${ext}`);
			if (esEjecutable(candidato, s)) return candidato;
		}
	}
	return null;
}

/**
 * Ruta del programa `nombre` o null. Primero `which` (mac/linux) o `where` (Windows), sin shell; si no responden,
 * recorre el PATH a mano. Si `nombre` ya es una ruta (trae / o \), solo revisa que exista.
 */
export function ejecutable(nombre: string, op: {env?: Entorno; sistema?: Sistema} = {}): string | null {
	const s = op.sistema ?? sistema();
	if (/[\\/]/.test(nombre)) return esEjecutable(nombre, s) ? nombre : null;
	if (!op.env && s === sistema()) {
		const buscador = s === 'windows' ? 'where' : 'which';
		const r = spawnSync(buscador, [nombreEjecutable(nombre, s)], {encoding: 'utf8', timeout: 10_000, windowsHide: true});
		const primera = r.status === 0 ? (r.stdout ?? '').split(/\r?\n/).map((l) => l.trim()).find(Boolean) : undefined;
		if (primera && existsSync(primera)) return primera;
	}
	return buscarEnPath(nombre, {env: op.env, sistema: s});
}

/**
 * Carpeta de modelos locales: `EDITOR_MODELOS` o `~/.cache/video-editor/models`. Si `models/` no existe y sí la
 * carpeta de antes del renombrado (`modelos/`, ~3 GB de whisper), se usa esa: no se mueve nada fuera del proyecto.
 */
export function rutaModelos(env: Entorno = process.env, home: string = homedir(), existe: (ruta: string) => boolean = existsSync): string {
	const propia = env.EDITOR_MODELOS?.trim();
	if (propia) return resolve(propia);
	const nueva = join(home, '.cache', 'video-editor', 'models');
	const vieja = join(home, '.cache', 'video-editor', 'modelos');
	return !existe(nueva) && existe(vieja) ? vieja : nueva;
}

/** Python del `.venv` del proyecto (o `EDITOR_PYTHON`). */
export function pythonVenv(op: {env?: Entorno; sistema?: Sistema; raiz?: string} = {}): string {
	const env = op.env ?? process.env;
	if (env.EDITOR_PYTHON?.trim()) return env.EDITOR_PYTHON.trim();
	const raiz = op.raiz ?? RAIZ_PROYECTO;
	return (op.sistema ?? sistema()) === 'windows' ? join(raiz, '.venv', 'Scripts', 'python.exe') : join(raiz, '.venv', 'bin', 'python');
}

/** Comando para crear el .venv e instalar los paquetes de visión (para mensajes de "siguiente paso"). */
export const INSTALAR_PY_VISION = 'uv venv .venv --python 3.12 и uv pip install --python <python из .venv> -r tools/py/requirements.txt';

// ───────────────────────────── visión ─────────────────────────────

export type MotorVision = 'vision' | 'python';
export type HerramientaVision = 'ocr' | 'face' | 'mask';

/** Binario Swift compilado (tools/bin/<nombre>, solo macOS). */
export function binarioVision(nombre: HerramientaVision | 'crop', raiz = RAIZ_PROYECTO): string {
	return join(raiz, 'tools', 'bin', nombre);
}

/** Script de Python equivalente (tools/py/<nombre>.py). */
export function scriptVision(nombre: HerramientaVision, raiz = RAIZ_PROYECTO): string {
	return join(raiz, 'tools', 'py', `${nombre}.py`);
}

/** Cómo se compila cada binario de Vision (para los mensajes). */
export const COMPILAR_VISION: Record<HerramientaVision | 'crop', string> = {
	ocr: 'sh tools/vision/build.sh ocr',
	face: 'sh tools/vision/build-face.sh',
	mask: 'sh tools/vision/build.sh mask',
	crop: 'sh tools/vision/build-crop.sh',
};

/**
 * Motor de visión para una herramienta. `EDITOR_VISION=python|vision` manda. Si no: en macOS 'vision' si su
 * binario está compilado; en lo demás (o sin binario) 'python'.
 */
export function motorVision(
	herramienta: HerramientaVision = 'ocr',
	op: {env?: Entorno; sistema?: Sistema; existe?: (ruta: string) => boolean; raiz?: string} = {},
): MotorVision {
	const env = op.env ?? process.env;
	const forzado = env.EDITOR_VISION?.trim().toLowerCase();
	if (forzado === 'python' || forzado === 'vision') return forzado;
	const s = op.sistema ?? sistema();
	const existe = op.existe ?? existsSync;
	return s === 'mac' && existe(binarioVision(herramienta, op.raiz)) ? 'vision' : 'python';
}

export type ComandoVision = {
	motor: MotorVision;
	/** Programa a lanzar (binario de Vision o el Python del .venv). */
	programa: string;
	/** Argumentos que van antes de los de la herramienta (la ruta del script con Python). */
	prefijo: string[];
	/** Lo que tiene que existir para poder correrla (binario o script + python). */
	requisitos: string[];
	/** Nombre corto para los mensajes ("tools/bin/ocr" o "tools/py/ocr.py"). */
	nombre: string;
	/** Qué hacer si falta. */
	comoInstalar: string;
	/** Variables de entorno extra para el proceso (la carpeta de modelos para Python). */
	env: Record<string, string>;
};

/** Programa, prefijo y requisitos para correr una herramienta de visión con el motor que toque. */
export function comandoVision(
	herramienta: HerramientaVision,
	op: {env?: Entorno; sistema?: Sistema; existe?: (ruta: string) => boolean; raiz?: string} = {},
): ComandoVision {
	const motor = motorVision(herramienta, op);
	const raiz = op.raiz ?? RAIZ_PROYECTO;
	if (motor === 'vision') {
		const bin = binarioVision(herramienta, raiz);
		return {
			motor,
			programa: bin,
			prefijo: [],
			requisitos: [bin],
			nombre: `tools/bin/${herramienta}`,
			comoInstalar: `соберите его через ${COMPILAR_VISION[herramienta]} (или используйте движок Python: EDITOR_VISION=python)`,
			env: {},
		};
	}
	const python = pythonVenv({env: op.env, sistema: op.sistema, raiz});
	const script = scriptVision(herramienta, raiz);
	return {
		motor,
		programa: python,
		prefijo: [script],
		requisitos: [python, script],
		nombre: `tools/py/${herramienta}.py`,
		comoInstalar: `подготовьте .venv: ${INSTALAR_PY_VISION}`,
		env: {EDITOR_MODELOS: rutaModelos(op.env ?? process.env), ...ENV_PYTHON_UTF8, PYTHONDONTWRITEBYTECODE: '1'},
	};
}

/** Lo primero que falta para correr el comando (null si está todo). */
export function faltaParaVision(c: ComandoVision, existe: (ruta: string) => boolean = existsSync): string | null {
	return c.requisitos.find((r) => !existe(r)) ?? null;
}

// ───────────────────────────── cómo instalar cada cosa (datos, no ifs regados) ─────────────────────────────

export type Dependencia = 'node' | 'ffmpeg' | 'uv' | 'yt-dlp' | 'whisper-cpp' | 'chrome' | 'swift' | 'modelo-whisper' | 'modelo-whisper-small' | 'modelo-vad';

/** Comando o instrucción para instalar cada dependencia en cada sistema (null = no aplica en ese sistema). */
export const INSTALACION: Record<Dependencia, Record<Sistema, string | null>> = {
	node: {mac: 'brew install node', windows: 'winget install OpenJS.NodeJS', linux: 'установите Node 24 менеджером пакетов или с https://nodejs.org'},
	ffmpeg: {mac: 'brew install ffmpeg', windows: 'winget install Gyan.FFmpeg', linux: 'sudo apt install ffmpeg (или пакет вашего дистрибутива)'},
	uv: {mac: 'brew install uv', windows: 'winget install astral-sh.uv', linux: 'curl -LsSf https://astral.sh/uv/install.sh | sh'},
	'yt-dlp': {mac: 'brew install yt-dlp', windows: 'winget install yt-dlp.yt-dlp', linux: 'uv tool install yt-dlp'},
	'whisper-cpp': {
		mac: 'brew install whisper-cpp',
		windows: 'скачайте whisper-bin-x64.zip с https://github.com/ggml-org/whisper.cpp/releases, распакуйте и добавьте папку в PATH (или укажите путь в EDITOR_WHISPER_CLI); проще: npx tsx tools/install.ts --solo whisper-cpp --si',
		linux: 'соберите whisper.cpp (https://github.com/ggml-org/whisper.cpp, cmake -B build && cmake --build build) и добавьте build/bin в PATH',
	},
	chrome: {mac: 'установите с https://www.google.com/chrome', windows: 'winget install Google.Chrome', linux: 'установите Google Chrome с https://www.google.com/chrome'},
	swift: {mac: 'xcode-select --install', windows: null, linux: null},
	'modelo-whisper': {
		mac: 'npx tsx tools/install.ts --solo modelo-whisper --si (дополнительно, ~3,1 ГБ; или скачайте https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin в папку моделей, или укажите путь в EDITOR_WHISPER_MODELO)',
		windows: 'npx tsx tools/install.ts --solo modelo-whisper --si (дополнительно, ~3,1 ГБ; или скачайте https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin в папку моделей, или укажите путь в EDITOR_WHISPER_MODELO)',
		linux: 'npx tsx tools/install.ts --solo modelo-whisper --si (дополнительно, ~3,1 ГБ; или скачайте https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin в папку моделей, или укажите путь в EDITOR_WHISPER_MODELO)',
	},
	'modelo-whisper-small': {
		mac: 'npx tsx tools/install.ts --solo modelo-whisper-small --si (или скачайте https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin в папку моделей)',
		windows: 'npx tsx tools/install.ts --solo modelo-whisper-small --si (или скачайте https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin в папку моделей)',
		linux: 'npx tsx tools/install.ts --solo modelo-whisper-small --si (или скачайте https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin в папку моделей)',
	},
	'modelo-vad': {
		mac: 'скачайте https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin в папку моделей (или укажите путь в EDITOR_VAD_MODELO)',
		windows: 'скачайте https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin в папку моделей (или укажите путь в EDITOR_VAD_MODELO)',
		linux: 'скачайте https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin в папку моделей (или укажите путь в EDITOR_VAD_MODELO)',
	},
};

/** Cómo instalar una dependencia en este sistema (o en el que digas). */
export function comoInstalar(dep: Dependencia, s: Sistema = sistema()): string {
	return INSTALACION[dep][s] ?? `не нужен в ${s}`;
}

// ───────────────────────────── modelos de whisper ─────────────────────────────

export const MODELO_WHISPER = 'ggml-large-v3.bin';
export const MODELO_VAD = 'ggml-silero-v5.1.2.bin';
/** Modelo que instala install.ts por defecto (~0.5 GB); large-v3 (~3 GB) es opcional. */
export const MODELO_WHISPER_SMALL = 'ggml-small.bin';

export type CualModelo = 'whisper' | 'whisper-small' | 'vad';
const ARCHIVO_MODELO: Record<CualModelo, string> = {whisper: MODELO_WHISPER, 'whisper-small': MODELO_WHISPER_SMALL, vad: MODELO_VAD};
/** La variable de entorno de cada modelo (small no tiene: EDITOR_WHISPER_MODELO es "el modelo de whisper", y manda sobre los dos). */
function variableModelo(cual: CualModelo, env: Entorno): string | undefined {
	return cual === 'whisper' ? env.EDITOR_WHISPER_MODELO : cual === 'vad' ? env.EDITOR_VAD_MODELO : undefined;
}

/**
 * Respaldo heredado: carpetas `models/` de instalaciones viejas en el escritorio (`~/Desktop/<x>/models/` y
 * `~/Desktop/<x>/<y>/models/`). Solo las que ya traen el archivo; nunca se crean.
 */
export function modelosHeredados(archivo: string, home: string = homedir(), existe: (ruta: string) => boolean = existsSync): string[] {
	const escritorio = join(home, 'Desktop');
	const hijos = (dir: string): string[] => {
		try {
			return readdirSync(dir, {withFileTypes: true})
				.filter((d) => d.isDirectory() && !d.name.startsWith('.'))
				.map((d) => join(dir, d.name));
		} catch {
			return [];
		}
	};
	const encontrados: string[] = [];
	for (const nivel1 of hijos(escritorio)) {
		for (const dir of [nivel1, ...hijos(nivel1)]) {
			const ruta = join(dir, 'models', archivo);
			if (existe(ruta)) encontrados.push(ruta);
		}
	}
	return encontrados.sort();
}

/**
 * Rutas candidatas de un modelo de whisper, en orden: variable de entorno → carpeta de modelos → (respaldo
 * heredado) `modelosHeredados`. Ver `rutaModeloWhisper`.
 */
export function candidatosModelo(cual: CualModelo, op: {env?: Entorno; home?: string; existe?: (ruta: string) => boolean} = {}): string[] {
	const env = op.env ?? process.env;
	const home = op.home ?? homedir();
	const variable = variableModelo(cual, env);
	const archivo = ARCHIVO_MODELO[cual];
	return [...(variable?.trim() ? [variable.trim()] : []), join(rutaModelos(env, home), archivo), ...modelosHeredados(archivo, home, op.existe)];
}

/**
 * Ruta del modelo de whisper (`whisper`) o del VAD silero (`vad`). La variable de entorno manda aunque no exista
 * (el error dirá esa ruta); si no, la primera candidata que exista; si ninguna, la de la carpeta de modelos.
 */
export function rutaModeloWhisper(cual: CualModelo, op: {env?: Entorno; home?: string; existe?: (ruta: string) => boolean} = {}): string {
	const env = op.env ?? process.env;
	const existe = op.existe ?? existsSync;
	const candidatos = candidatosModelo(cual, op);
	if (variableModelo(cual, env)?.trim()) return candidatos[0];
	return candidatos.find((c) => existe(c)) ?? candidatos[0];
}

/**
 * El modelo de reconocimiento que hay en esta PC cuando nadie eligió uno: EDITOR_WHISPER_MODELO manda; si no,
 * large-v3 si está (el más preciso), si no small (el que instala install.ts por defecto). Si no hay ninguno,
 * la ruta de small, para que el error diga cómo instalarlo.
 */
export function rutaModeloWhisperDisponible(op: {env?: Entorno; home?: string; existe?: (ruta: string) => boolean} = {}): string {
	const env = op.env ?? process.env;
	const existe = op.existe ?? existsSync;
	const large = rutaModeloWhisper('whisper', op);
	if (env.EDITOR_WHISPER_MODELO?.trim() || existe(large)) return large;
	return rutaModeloWhisper('whisper-small', op);
}

// ───────────────────────── whisper.cpp ─────────────────────────

/**
 * Variable de entorno del usuario de Windows (HKCU\Environment), la que deja `setx`. Un proceso que arrancó antes
 * del `setx` (la terminal, el servidor de la UI, Claude Code) no la ve en `process.env`: se lee del registro.
 * null fuera de Windows o si no existe. `%VAR%` se expande con el entorno actual.
 */
export function variableUsuarioWindows(nombre: string, op: {sistema?: Sistema; env?: Entorno} = {}): string | null {
	if ((op.sistema ?? sistema()) !== 'windows') return null;
	const r = spawnSync('reg', ['query', 'HKCU\Environment', '/v', nombre], {encoding: 'utf8', timeout: 10_000, windowsHide: true});
	if (r.status !== 0) return null;
	const linea = (r.stdout ?? '').split(/\r?\n/).find((l) => new RegExp(`^\s*${nombre}\s+REG_`, 'i').test(l));
	const valor = linea ? /REG_(?:EXPAND_)?SZ\s+(.*)$/i.exec(linea)?.[1]?.trim() : undefined;
	if (!valor) return null;
	const env = op.env ?? process.env;
	return valor.replace(/%([^%]+)%/g, (todo, v: string) => env[v] ?? todo);
}

/** Carpeta donde `install.ts` deja los builds de whisper.cpp: `<carpeta de modelos>/../whisper`. */
export function carpetaWhisperInstalada(env: Entorno = process.env, home: string = homedir()): string {
	return join(dirname(rutaModelos(env, home)), 'whisper');
}

/** Busca `archivo` dentro de `dir` hasta `profundidad` niveles; prefiere las carpetas más nuevas (orden inverso). */
function buscarDentro(dir: string, archivo: string, profundidad: number): string | null {
	let entradas: string[];
	try {
		entradas = readdirSync(dir);
	} catch {
		return null;
	}
	const directo = entradas.find((e) => e.toLowerCase() === archivo.toLowerCase());
	if (directo && statSync(join(dir, directo)).isFile()) return join(dir, directo);
	if (profundidad <= 0) return null;
	for (const e of entradas.sort().reverse()) {
		const ruta = join(dir, e);
		try {
			if (!statSync(ruta).isDirectory()) continue;
		} catch {
			continue;
		}
		const hallado = buscarDentro(ruta, archivo, profundidad - 1);
		if (hallado) return hallado;
	}
	return null;
}

export type BinarioWhisper = 'whisper-cli' | 'whisper-vad-speech-segments';
const VARIABLE_WHISPER: Record<BinarioWhisper, string> = {
	'whisper-cli': 'EDITOR_WHISPER_CLI',
	'whisper-vad-speech-segments': 'EDITOR_VAD_CLI',
};

/**
 * Ruta de un binario de whisper.cpp, en este orden (gana el primero que exista en disco):
 * 1. `EDITOR_WHISPER_CLI` / `EDITOR_VAD_CLI` del proceso;
 * 2. en Windows, esa misma variable del usuario (registro), por si el proceso arrancó antes del `setx`;
 * 3. para el VAD, el vecino de whisper-cli;
 * 4. el PATH;
 * 5. la carpeta donde lo deja `install.ts` (`~/.cache/video-editor/whisper/<tag>/…`).
 * null si no está en ningún lado.
 */
export function binarioWhisper(nombre: BinarioWhisper, op: {env?: Entorno; sistema?: Sistema; home?: string} = {}): string | null {
	const s = op.sistema ?? sistema();
	const env = op.env ?? process.env;
	const archivo = nombreEjecutable(nombre, s);
	const variable = VARIABLE_WHISPER[nombre];
	const candidatos: Array<string | null | undefined> = [env[variable]?.trim(), variableUsuarioWindows(variable, {sistema: s, env})];
	for (const c of candidatos) if (c && esEjecutable(c, s)) return c;
	if (nombre === 'whisper-vad-speech-segments') {
		const cli = binarioWhisper('whisper-cli', op);
		const vecino = cli ? join(dirname(cli), archivo) : null;
		if (vecino && esEjecutable(vecino, s)) return vecino;
	}
	const enPath = op.env ? buscarEnPath(nombre, {env, sistema: s}) : ejecutable(nombre, {sistema: s});
	if (enPath) return enPath;
	const instalado = buscarDentro(carpetaWhisperInstalada(env, op.home ?? homedir()), archivo, 4);
	return instalado && esEjecutable(instalado, s) ? instalado : null;
}
