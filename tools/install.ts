// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * install.ts — deja la computadora lista para el editor (macOS, Windows o Linux).
 *
 *   npx tsx tools/install.ts                 → revisa qué falta e imprime el PLAN (no instala nada)
 *   npx tsx tools/install.ts --si            → ejecuta el plan paso a paso
 *   npx tsx tools/install.ts --solo uv,venv  → solo esas piezas (con o sin --si)
 *   (o: npm run setup -- --si)
 *
 * Qué revisa: las mismas comprobaciones de doctor.ts (`revisarItems`), más las fuentes OFL y, en macOS, los
 * binarios de Apple Vision. El plan solo trae lo que falta. Cada paso:
 *   - es un arreglo de argumentos (spawn sin shell); su salida se ve en vivo;
 *   - se verifica después volviendo a correr su comprobación;
 *   - si falla, los pasos que no dependen de él siguen; al final sale "listo X de Y (Z omitidos)" y el
 *     siguiente paso concreto (lib/failure.ts: 2 = falta algo que corres tú, 3 = instalador o descarga externa).
 *
 * Por sistema:
 *   - macOS: Homebrew (si no está, da el comando oficial y no lo instala), `brew install` de ffmpeg, uv, yt-dlp,
 *     whisper-cpp y Chrome (cask). `xcode-select --install` solo se avisa. Compila Apple Vision si hay swiftc.
 *   - Windows: winget (`--id X -e --accept-source-agreements --accept-package-agreements`) para ffmpeg, uv, yt-dlp
 *     y Chrome. whisper.cpp no está en winget: baja el zip oficial de las releases de ggml-org/whisper.cpp,
 *     lo descomprime en la carpeta del editor y fija EDITOR_WHISPER_CLI y EDITOR_VAD_CLI con `setx` (tu usuario).
 *     Node solo se avisa (es lo que está corriendo esto).
 *   - Linux: lo que pide sudo (ffmpeg, Chrome, librerías de Playwright) se imprime para que lo corras tú.
 *     uv con su instalador oficial (sin sudo), whisper.cpp con el build oficial de Ubuntu de sus releases.
 *   - Todos: .venv de Python 3.12 con uv y tools/py/requirements.txt, el modelo de whisper small (~0.5 GB)
 *     y VAD silero a la carpeta de modelos (descarga reanudable, tamaño y sha256 revisados), fuentes OFL
 *     (lib/ofl-fonts.ts) y el Chromium de Playwright.
 *
 * large-v3 (~3.1 GB, más preciso y mucho más pesado) es OPCIONAL: no entra en el plan por defecto, solo con
 * `--solo modelo-whisper`, y el plan avisa qué computadora hace falta para trabajar cómodo con él.
 *
 * Al final instala las dependencias de MG-Studio (ui/) y, con --si, arranca su servidor en segundo plano
 * (http://127.0.0.1:3000) y abre el navegador; `--sin-ui` (`--no-ui`) no lo arranca.
 *
 * Nunca usa sudo por su cuenta y nunca pide ni escribe llaves.
 */
import {spawn, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {closeSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, renameSync, rmSync, statSync} from 'node:fs';
import * as http from 'node:http';
import {createRequire} from 'node:module';
import {homedir, tmpdir} from 'node:os';
import {dirname, join, resolve, sep} from 'node:path';
import {parseArgs} from 'node:util';
import {contextoDoctor, LLAVES, revisarItems, type Contexto} from './doctor.ts';
import {correr, esPrincipal, fallo, FalloEditor} from './lib/failure.ts';
import {fuentesFaltantes, prepararFuentes} from './lib/ofl-fonts.ts';
import {
	binarioVision,
	ejecutable,
	INSTALACION,
	MODELO_VAD,
	MODELO_WHISPER,
	MODELO_WHISPER_SMALL,
	nombreEjecutable,
	pythonVenv,
	RAIZ_PROYECTO,
	rutaModeloWhisper,
	rutaModelos,
	sistema,
	type Sistema,
} from './lib/platform.ts';

type Entorno = Record<string, string | undefined>;

// ───────────────────────── piezas ─────────────────────────

export type IdComponente =
	| 'gestor'
	| 'node'
	| 'ffmpeg'
	| 'uv'
	| 'venv'
	| 'fuentes'
	| 'whisper-cpp'
	| 'modelo-vad'
	| 'modelo-whisper-small'
	| 'modelo-whisper'
	| 'yt-dlp'
	| 'chrome'
	| 'chromium-playwright'
	| 'mg-studio'
	| 'swift'
	| 'vision-swift';

type Componente = {
	id: IdComponente;
	titulo: string;
	sistemas: readonly Sistema[];
	/** Comprobaciones de doctor.ts (`item` de DEPENDENCIAS) que deben pasar. Sin esto, la revisa install.ts. */
	items?: readonly string[];
	/** No entra en el plan por defecto: solo si se pide con --solo. */
	opcional?: true;
};

const TODOS: readonly Sistema[] = ['mac', 'windows', 'linux'];

/** Lo que el instalador sabe dejar listo, en el orden en que lo instala (lo pesado al final). */
export const COMPONENTES: readonly Componente[] = [
	{id: 'gestor', titulo: 'Менеджер пакетов', sistemas: ['mac', 'windows']},
	{id: 'node', titulo: 'Node ≥ 24', sistemas: TODOS, items: ['Node ≥ 24']},
	{id: 'ffmpeg', titulo: 'ffmpeg и ffprobe', sistemas: TODOS, items: ['ffmpeg', 'ffprobe']},
	{id: 'uv', titulo: 'uv (менеджер Python)', sistemas: TODOS, items: ['uv']},
	{id: 'venv', titulo: '.venv на Python 3.12 (шрифты, OCR и лицо)', sistemas: TODOS, items: ['.venv (fonttools + pathops)', 'Vision (OCR, лицо, силуэт)']},
	{id: 'fuentes', titulo: 'Шрифты OFL (library/fonts)', sistemas: TODOS},
	{id: 'whisper-cpp', titulo: 'whisper.cpp (whisper-cli и whisper-vad-speech-segments)', sistemas: TODOS, items: ['whisper-cli', 'whisper-vad-speech-segments']},
	{id: 'modelo-vad', titulo: `Модель VAD silero (${MODELO_VAD})`, sistemas: TODOS, items: ['VAD silero']},
	{id: 'yt-dlp', titulo: 'yt-dlp (скачивать рилсы-образцы)', sistemas: TODOS, items: ['yt-dlp']},
	{id: 'chrome', titulo: 'Google Chrome', sistemas: TODOS, items: ['Google Chrome']},
	{id: 'chromium-playwright', titulo: 'Chromium для Playwright', sistemas: TODOS, items: ['Chromium для Playwright']},
	{id: 'mg-studio', titulo: 'MG-Studio (интерфейс в браузере, зависимости ui/)', sistemas: TODOS},
	{id: 'swift', titulo: 'Swift (Command Line Tools из Xcode)', sistemas: ['mac'], items: ['swiftc']},
	{id: 'vision-swift', titulo: 'Apple Vision (Swift-бинарники OCR, лица, силуэта и обрезки)', sistemas: ['mac']},
	{id: 'modelo-whisper-small', titulo: `Модель whisper small (${MODELO_WHISPER_SMALL})`, sistemas: TODOS, items: ['Модель small']},
	{id: 'modelo-whisper', titulo: `Модель whisper large-v3, дополнительно (${MODELO_WHISPER})`, sistemas: TODOS, items: ['Модель large-v3'], opcional: true},
];

/** Lo que entra en el plan sin --solo (todo menos lo opcional). */
export function componentesPorDefecto(s: Sistema): IdComponente[] {
	return componentesDe(s)
		.filter((c) => !c.opcional)
		.map((c) => c.id);
}

/**
 * Qué computadora hace falta para large-v3 sin sufrir (medido 2026-12: i5-7500 de 4 núcleos con HDD tarda ~20 min
 * en 3 min de video, y la carga del modelo de 3 GB desde HDD 1–4 min con poca RAM libre).
 */
export const AVISO_LARGE_V3 =
	'large-v3 точнее small, но тяжёлая: ~3,1 ГБ на диске и ~4 ГБ оперативной памяти во время работы. Для комфортной работы нужен процессор от 8 ядер (или видеокарта NVIDIA от 6 ГБ со сборкой whisper.cpp под CUDA), SSD и от 16 ГБ памяти. На 4 ядрах с HDD 3 минуты видео распознаются ~20 минут; на слабом ПК лучше small или облако (Grok/Groq).';

export const IDS_COMPONENTES: readonly IdComponente[] = COMPONENTES.map((c) => c.id);

export function componentesDe(s: Sistema): Componente[] {
	return COMPONENTES.filter((c) => c.sistemas.includes(s));
}

export function tituloDe(id: IdComponente, s?: Sistema): string {
	if (id === 'gestor' && s) return s === 'mac' ? 'Homebrew' : s === 'windows' ? 'winget' : 'Менеджер пакетов';
	return COMPONENTES.find((c) => c.id === id)?.titulo ?? id;
}

// ───────────────────────── comandos (puros) ─────────────────────────

/** `winget install` con aceptación de acuerdos (sin preguntas a mitad). */
export function argvWinget(id: string): string[] {
	return ['winget', 'install', '--id', id, '-e', '--accept-source-agreements', '--accept-package-agreements'];
}

/** `brew install` (o `--cask` para apps como Chrome). */
export function argvBrew(paquete: string, cask = false): string[] {
	return ['brew', 'install', ...(cask ? ['--cask'] : []), paquete];
}

/** Paquetes de winget por pieza (Windows). */
export const WINGET: Partial<Record<IdComponente, string>> = {
	ffmpeg: 'Gyan.FFmpeg',
	uv: 'astral-sh.uv',
	'yt-dlp': 'yt-dlp.yt-dlp',
	chrome: 'Google.Chrome',
};

/** Paquetes de Homebrew por pieza (macOS). */
export const BREW: Partial<Record<IdComponente, {paquete: string; cask?: boolean}>> = {
	ffmpeg: {paquete: 'ffmpeg'},
	uv: {paquete: 'uv'},
	'yt-dlp': {paquete: 'yt-dlp'},
	// La fórmula se llama whisper.cpp desde 1.9 (whisper-cpp queda como nombre viejo).
	'whisper-cpp': {paquete: 'whisper.cpp'},
	chrome: {paquete: 'google-chrome', cask: true},
};

/** Qué sigue después de instalar (el orden de las guías: doctor → MG-Studio → Claude Code). */
export const SIGUIENTES_PASOS = [
	'Дальше:',
	'  1. npx tsx tools/doctor.ts — проверка, что всё на месте.',
	'  2. MG-Studio: с --si установщик запускает его сам; вручную — npm run ui и откройте http://127.0.0.1:3000.',
	'  3. Claude Code: запустите claude в папке проекта и войдите в аккаунт (откроется браузер; сменить аккаунт — /login), затем /start.',
].join('\n');

export const INSTALAR_HOMEBREW = '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"';
export const INSTALAR_WINGET = 'установите "App Installer" из Microsoft Store (в нём winget): https://apps.microsoft.com/detail/9NBLGGH4NNS1';
export const URL_UV_LINUX = 'https://astral.sh/uv/install.sh';

export const URL_MODELO_WHISPER = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${MODELO_WHISPER}`;
export const URL_MODELO_VAD = `https://huggingface.co/ggml-org/whisper-vad/resolve/main/${MODELO_VAD}`;
/** Tamaños publicados en Hugging Face (x-linked-size, 2026-10-11). Al bajar se vuelven a pedir con su sha256. */
export const BYTES_MODELO_WHISPER = 3_095_033_483;
export const URL_MODELO_WHISPER_SMALL = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${MODELO_WHISPER_SMALL}`;
export const BYTES_MODELO_WHISPER_SMALL = 487_601_967;
export const BYTES_MODELO_VAD = 885_098;
/** Lo mínimo para darlos por completos (lo mismo que pide doctor.ts). */
const MINIMO_WHISPER = 2_900_000_000;
const MINIMO_WHISPER_SMALL = 450_000_000;
const MINIMO_VAD = 100_000;

export const API_RELEASES_WHISPER = 'https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=30';

/** Nombre del build oficial de whisper.cpp en sus releases para este sistema y arquitectura (null = no hay). */
export function assetWhisper(s: Sistema, arch: string): string | null {
	if (s === 'windows') return arch === 'x64' ? 'whisper-bin-x64.zip' : arch === 'arm64' ? 'whisper-bin-win-cpu-arm64.zip' : null;
	if (s === 'linux') return arch === 'x64' ? 'whisper-bin-ubuntu-x64.tar.gz' : arch === 'arm64' ? 'whisper-bin-ubuntu-arm64.tar.gz' : null;
	return null;
}

export type AssetElegido = {tag: string; nombre: string; url: string; bytes: number; sha256?: string};

/**
 * Del JSON de `GET /repos/ggml-org/whisper.cpp/releases` (la más nueva primero), la primera release publicada
 * que trae ese asset. Desde v1.9.3 las releases con etiqueta `v…` salen vacías y los zips viven en las numeradas
 * (`b5454`…), que a veces no traen todos los builds: por eso se recorre hasta encontrarlo.
 */
export function elegirAssetWhisper(releases: unknown, nombre: string): AssetElegido | null {
	if (!Array.isArray(releases)) return null;
	for (const r of releases) {
		if (!r || typeof r !== 'object') continue;
		const rel = r as {tag_name?: unknown; draft?: unknown; assets?: unknown};
		if (rel.draft === true || typeof rel.tag_name !== 'string' || !Array.isArray(rel.assets)) continue;
		for (const a of rel.assets) {
			const asset = a as {name?: unknown; browser_download_url?: unknown; size?: unknown; digest?: unknown; state?: unknown};
			if (asset.name !== nombre || typeof asset.browser_download_url !== 'string') continue;
			if (asset.state !== undefined && asset.state !== 'uploaded') continue;
			if (!asset.browser_download_url.startsWith('https://github.com/ggml-org/whisper.cpp/')) continue;
			const sha = typeof asset.digest === 'string' ? /^sha256:([0-9a-f]{64})$/i.exec(asset.digest)?.[1]?.toLowerCase() : undefined;
			return {tag: rel.tag_name, nombre, url: asset.browser_download_url, bytes: typeof asset.size === 'number' ? asset.size : 0, ...(sha ? {sha256: sha} : {})};
		}
	}
	return null;
}

// ───────────────────────── plan (puro) ─────────────────────────

export type Accion =
	| {tipo: 'comandos'; argvs: string[][]}
	| {tipo: 'modelo'; cual: 'whisper' | 'whisper-small' | 'vad'; url: string; destino: string}
	| {tipo: 'whisper-release'; asset: string; carpeta: string}
	| {tipo: 'script-remoto'; url: string; interprete: string}
	| {tipo: 'fuentes'}
	| {tipo: 'manual'; instruccion: string};

export type Paso = {
	componente: IdComponente;
	titulo: string;
	accion: Accion;
	/** Piezas que deben estar listas antes. */
	dependeDe: IdComponente[];
	/** Lo que baja, aproximado (para el plan). */
	bytesAprox?: number;
	nota?: string;
};

export type EntradaPlan = {
	s: Sistema;
	arch: string;
	/** ok de cada pieza revisada (las que no aparecen no se planean). */
	estado: Partial<Record<IdComponente, boolean>>;
	raiz: string;
	python: string;
	hayVenv: boolean;
	modeloWhisper: string;
	modeloWhisperSmall: string;
	modeloVad: string;
	carpetaWhisper: string;
	/** cli.js de playwright (null si falta npm ci). */
	playwrightCli: string | null;
	/** Programa de Node (process.execPath). */
	node: string;
	/** npm-cli.js con el que correr npm sin shell (null = no se encontró). */
	npmCli: string | null;
};

/** El paso que deja lista una pieza en un sistema (puro). */
export function pasoPara(id: IdComponente, e: EntradaPlan): Paso {
	const {s} = e;
	const base = {componente: id, titulo: tituloDe(id, s)};
	const manual = (instruccion: string, nota?: string): Paso => ({...base, accion: {tipo: 'manual', instruccion}, dependeDe: [], ...(nota ? {nota} : {})});
	const gestor: IdComponente[] = s === 'linux' ? [] : ['gestor'];
	const conGestor = (argv: string[], extra: Partial<Paso> = {}): Paso => ({...base, accion: {tipo: 'comandos', argvs: [argv]}, dependeDe: gestor, ...extra});

	switch (id) {
		case 'gestor':
			return manual(s === 'mac' ? INSTALAR_HOMEBREW : INSTALAR_WINGET, s === 'mac' ? 'Homebrew просит пароль: запустите это сами в Терминале и снова запустите установщик.' : 'Потом откройте новый терминал и снова запустите установщик.');
		case 'node':
			return manual(s === 'windows' ? formatearArgv(argvWinget('OpenJS.NodeJS.LTS')) : (INSTALACION.node[s] ?? 'установите Node 24 с https://nodejs.org'), 'Этот установщик работает на Node: обновите его сами, откройте новый терминал и запустите снова.');
		case 'swift':
			return manual('xcode-select --install', 'Откроется окно macOS для принятия лицензии. Без Swift OCR и лицо работают на движке Python из .venv.');
		case 'ffmpeg':
		case 'uv':
		case 'yt-dlp':
		case 'chrome':
		case 'whisper-cpp':
			if (s === 'mac') {
				const b = BREW[id]!;
				return conGestor(argvBrew(b.paquete, b.cask), id === 'whisper-cpp' ? {nota: 'Homebrew ставит самую новую версию; тайминги калибровались на whisper.cpp 1.8.4 (doctor.ts об этом предупредит).'} : {});
			}
			if (s === 'windows' && WINGET[id]) return conGestor(argvWinget(WINGET[id]!));
			if (id === 'whisper-cpp') {
				const asset = assetWhisper(s, e.arch);
				if (!asset) return manual(INSTALACION['whisper-cpp'][s] ?? 'compila whisper.cpp');
				return {
					...base,
					accion: {tipo: 'whisper-release', asset, carpeta: e.carpetaWhisper},
					dependeDe: [],
					bytesAprox: s === 'windows' ? 9_000_000 : 11_000_000,
					nota: `Официальная сборка с github.com/ggml-org/whisper.cpp/releases; ${s === 'windows' ? 'задаёт EDITOR_WHISPER_CLI и EDITOR_VAD_CLI через setx (только для вашего пользователя)' : 'оставляет строку export с EDITOR_WHISPER_CLI и EDITOR_VAD_CLI для вашего профиля'}. Тайминги калибровались на 1.8.4.`,
				};
			}
			if (s === 'linux' && id === 'uv') return {...base, accion: {tipo: 'script-remoto', url: URL_UV_LINUX, interprete: 'sh'}, dependeDe: [], nota: 'Официальный установщик uv (в папку пользователя, без sudo).'};
			if (s === 'linux' && id === 'yt-dlp') return {...base, accion: {tipo: 'comandos', argvs: [['uv', 'tool', 'install', 'yt-dlp']]}, dependeDe: ['uv']};
			return manual(INSTALACION[id === 'chrome' ? 'chrome' : 'ffmpeg'][s] ?? '', 'Нужны права администратора: запустите это сами и снова запустите установщик.');
		case 'venv': {
			const req = join(e.raiz, 'tools', 'py', 'requirements.txt');
			const argvs = [...(e.hayVenv ? [] : [['uv', 'venv', join(e.raiz, '.venv'), '--python', '3.12']]), ['uv', 'pip', 'install', '--python', e.python, '-r', req]];
			return {...base, accion: {tipo: 'comandos', argvs}, dependeDe: ['uv'], bytesAprox: 250_000_000, nota: 'Python 3.12 (если его нет, uv скачает) + fonttools, skia-pathops, numpy, onnxruntime, RapidOCR и MediaPipe.'};
		}
		case 'fuentes':
			return {...base, accion: {tipo: 'fuentes'}, dependeDe: ['venv'], bytesAprox: 3_000_000, nota: 'OFL-1.1 из google/fonts на фиксированном коммите, с sha256.'};
		case 'modelo-whisper':
			return {
				...base,
				accion: {tipo: 'modelo', cual: 'whisper', url: URL_MODELO_WHISPER, destino: e.modeloWhisper},
				dependeDe: [],
				bytesAprox: BYTES_MODELO_WHISPER,
				nota: `⚠ ${AVISO_LARGE_V3} Можно прервать и продолжить: снова запустите установщик, он продолжит с места остановки.`,
			};
		case 'modelo-whisper-small':
			return {...base, accion: {tipo: 'modelo', cual: 'whisper-small', url: URL_MODELO_WHISPER_SMALL, destino: e.modeloWhisperSmall}, dependeDe: [], bytesAprox: BYTES_MODELO_WHISPER_SMALL, nota: 'Понимает русский и украинский; можно прервать и продолжить.'};
		case 'modelo-vad':
			return {...base, accion: {tipo: 'modelo', cual: 'vad', url: URL_MODELO_VAD, destino: e.modeloVad}, dependeDe: [], bytesAprox: BYTES_MODELO_VAD};
		case 'chromium-playwright':
			if (!e.playwrightCli) return manual('npm ci && npx playwright install chromium', 'Сначала установите Node-зависимости проекта (npm ci).');
			return {
				...base,
				accion: {tipo: 'comandos', argvs: [[e.node, e.playwrightCli, 'install', 'chromium']]},
				dependeDe: [],
				bytesAprox: 170_000_000,
				...(s === 'linux' ? {nota: 'Если при запуске не хватает системных библиотек: sudo npx playwright install-deps chromium (запускаете вы).'} : {}),
			};
		case 'mg-studio':
			if (!e.npmCli) return manual('npm run ui:install', 'Не нашёл npm рядом с Node: выполните это сами в папке проекта.');
			return {
				...base,
				accion: {tipo: 'comandos', argvs: [[e.node, e.npmCli, 'install', '--prefix', join(e.raiz, 'ui')]]},
				dependeDe: [],
				bytesAprox: 400_000_000,
				nota: 'То же, что npm run ui:install. После установки сервер MG-Studio запустится сам (--sin-ui — не запускать).',
			};
		case 'vision-swift': {
			const v = (script: string, ...args: string[]) => ['bash', join(e.raiz, 'tools', 'vision', script), ...args];
			return {...base, accion: {tipo: 'comandos', argvs: [v('build.sh', 'ocr', 'mask'), v('build-face.sh'), v('build-crop.sh')]}, dependeDe: ['swift']};
		}
	}
}

/** El plan: un paso por pieza que falta, en el orden de COMPONENTES. Las que ya están van en `listos`. */
export function armarPlan(e: EntradaPlan): {pasos: Paso[]; listos: IdComponente[]} {
	const pasos: Paso[] = [];
	const listos: IdComponente[] = [];
	for (const c of componentesDe(e.s)) {
		const ok = e.estado[c.id];
		if (ok === undefined) continue;
		if (ok) listos.push(c.id);
		else pasos.push(pasoPara(c.id, e));
	}
	return {pasos, listos};
}

/** Lista de `--solo` validada (null = todas). */
export function leerSolo(valor: string | undefined, s: Sistema): IdComponente[] | null {
	if (!valor?.trim()) return null;
	const pedidos = valor.split(',').map((x) => x.trim()).filter(Boolean);
	const validos = componentesDe(s).map((c) => c.id as string);
	const malos = pedidos.filter((p) => !validos.includes(p));
	if (malos.length) {
		throw fallo('прочитать --solo', `неизвестно для ${s}: ${malos.join(', ')}`, `используйте одно или несколько из: ${validos.join(', ')}`, 2);
	}
	return pedidos as IdComponente[];
}

// ───────────────────────── mostrar (puro) ─────────────────────────

/** Un argumento como se escribiría en la terminal (comillas si trae espacios). Solo para mostrar. */
export function formatearArgv(argv: string[]): string {
	return argv.map((a) => (/[\s"'$&|<>;()]/.test(a) || a === '' ? `"${a.replace(/"/g, '\\"')}"` : a)).join(' ');
}

export function tamano(bytes: number): string {
	if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
	if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
	return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

function corta(ruta: string, home = homedir()): string {
	const base = resolve(home);
	return ruta === base ? '~' : ruta.startsWith(base + sep) ? '~' + ruta.slice(base.length) : ruta;
}

/** Cómo se ve la acción de un paso en el plan. */
export function describirAccion(a: Accion, op: {node?: string; home?: string} = {}): string {
	const c = (r: string) => corta(r, op.home);
	switch (a.tipo) {
		case 'comandos':
			return a.argvs
				.map((argv) =>
					op.node && argv[0] === op.node && /playwright/.test(argv[1] ?? '')
						? `npx playwright ${argv.slice(2).join(' ')}`
						: op.node && argv[0] === op.node && /npm-cli\.js$/.test(argv[1] ?? '')
							? `npm ${argv.slice(2).map(c).join(' ')}`
							: formatearArgv(argv.map(c)),
				)
				.join(' ; ');
		case 'modelo':
			return `скачать ${a.url} → ${c(a.destino)}`;
		case 'whisper-release':
			return `скачать ${a.asset} (последний релиз ggml-org/whisper.cpp) → ${c(a.carpeta)}`;
		case 'script-remoto':
			return `скачать ${a.url} и запустить через ${a.interprete}`;
		case 'fuentes':
			return 'скачать из google/fonts и извлечь начертания через fonttools из .venv';
		case 'manual':
			return a.instruccion;
	}
}

/** Barra de progreso de texto: `[#####-----]  50%  1.5 GB de 3.1 GB`. */
export function barra(hechos: number, total: number | undefined, ancho = 24): string {
	if (!total || total <= 0) return `${tamano(hechos)}`;
	const f = Math.min(1, Math.max(0, hechos / total));
	const llenos = Math.round(f * ancho);
	return `[${'#'.repeat(llenos)}${'-'.repeat(ancho - llenos)}] ${String(Math.floor(f * 100)).padStart(3)}%  ${tamano(hechos)} из ${tamano(total)}`;
}

/** «1 шаг», «2 шага», «5 шагов». Pura. */
export function palabraPasos(n: number): string {
	const d = n % 10;
	const c = n % 100;
	if (d === 1 && c !== 11) return 'шаг';
	if (d >= 2 && d <= 4 && (c < 12 || c > 14)) return 'шага';
	return 'шагов';
}

export function textoPlan(plan: {pasos: Paso[]; listos: IdComponente[]}, op: {s: Sistema; arch: string; node?: string; home?: string; solo?: readonly string[] | null}): string {
	const lineas: string[] = [`Установщик · Claude Video Editor (${op.s}, ${op.arch})`, ''];
	if (plan.listos.length) lineas.push(`Уже есть (${plan.listos.length}): ${plan.listos.map((id) => tituloDe(id, op.s)).join(' · ')}`, '');
	if (!plan.pasos.length) {
		lineas.push('Ничего не нужно.', '', SIGUIENTES_PASOS);
		return lineas.join('\n');
	}
	lineas.push(`Не хватает (${plan.pasos.length} ${palabraPasos(plan.pasos.length)}):`);
	plan.pasos.forEach((p, i) => {
		const peso = p.bytesAprox ? ` · скачает ~${tamano(p.bytesAprox)}` : '';
		const aMano = p.accion.tipo === 'manual' ? ' · ЗАПУСКАЕТЕ ВЫ' : '';
		const pendientes = p.dependeDe.filter((d) => !plan.listos.includes(d));
		const dep = pendientes.length ? ` · после: ${pendientes.map((d) => tituloDe(d, op.s)).join(', ')}` : '';
		lineas.push(`  ${i + 1}. ${p.titulo}${peso}${aMano}${dep}`, `     ${describirAccion(p.accion, op)}`);
		if (p.nota) lineas.push(`     ${p.nota}`);
	});
	const total = plan.pasos.reduce((a, p) => a + (p.accion.tipo === 'manual' ? 0 : (p.bytesAprox ?? 0)), 0);
	const automaticos = plan.pasos.filter((p) => p.accion.tipo !== 'manual').length;
	const gestor = op.s === 'mac' ? 'Homebrew' : op.s === 'windows' ? 'winget' : null;
	const usaGestor = gestor !== null && plan.pasos.some((p) => p.accion.tipo === 'comandos' && p.bytesAprox === undefined);
	const descargas = total > 0 ? `Всего скачается ~${tamano(total)}${usaGestor ? ` плюс то, что скачает ${gestor}` : ''}` : usaGestor ? `Объём загрузки покажет ${gestor} при установке` : 'Ничего не скачивается';
	lineas.push('', `${descargas} · автоматических шагов: ${automaticos}, вручную: ${plan.pasos.length - automaticos}.`);
	lineas.push(`Пока ничего не установлено. Чтобы установить: npx tsx tools/install.ts${op.solo?.length ? ` --solo ${op.solo.join(',')}` : ''} --si`);
	return lineas.join('\n');
}

// ───────────────────────── descargas ─────────────────────────

export type Esperado = {bytes?: number; sha256?: string; minimo?: number};

/** ¿La descarga cuadra? Tamaño exacto si se conoce (si no, el mínimo) y sha256 si se publicó. Pura. */
export function verificarDescarga(real: {bytes: number; sha256?: string}, esperado: Esperado): {ok: boolean; motivo?: string} {
	if (esperado.bytes !== undefined && real.bytes !== esperado.bytes) return {ok: false, motivo: `весит ${real.bytes} байт, а должен ${esperado.bytes}`};
	if (esperado.minimo !== undefined && real.bytes < esperado.minimo) return {ok: false, motivo: `весит ${real.bytes} байт, меньше минимума (${esperado.minimo})`};
	if (esperado.sha256 && real.sha256 !== undefined && real.sha256.toLowerCase() !== esperado.sha256.toLowerCase()) {
		return {ok: false, motivo: `его sha256 (${real.sha256.slice(0, 12)}…) не совпадает с опубликованным (${esperado.sha256.slice(0, 12)}…)`};
	}
	return {ok: true};
}

/** Desde dónde retomar: null = empezar de cero (no hay parcial, o es más grande de lo esperado). Pura. */
export function desdeDonde(bytesParcial: number, esperadoBytes?: number): number | null {
	if (bytesParcial <= 0) return null;
	if (esperadoBytes !== undefined && bytesParcial > esperadoBytes) return null;
	return bytesParcial;
}

/** Tamaño y sha256 que publica Hugging Face en los encabezados de `resolve/` (x-linked-size, x-linked-etag). Pura. */
export function leerInfoHuggingFace(encabezados: {get(nombre: string): string | null}): {bytes?: number; sha256?: string} {
	const bytes = Number(encabezados.get('x-linked-size'));
	const etag = (encabezados.get('x-linked-etag') ?? '').replace(/^W\//, '').replace(/"/g, '');
	return {...(Number.isFinite(bytes) && bytes > 0 ? {bytes} : {}), ...(/^[0-9a-f]{64}$/i.test(etag) ? {sha256: etag.toLowerCase()} : {})};
}

async function infoHuggingFace(url: string): Promise<{bytes?: number; sha256?: string}> {
	try {
		const r = await fetch(url, {method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(30_000)});
		return leerInfoHuggingFace(r.headers);
	} catch {
		return {};
	}
}

async function sha256Archivo(ruta: string): Promise<string> {
	const hash = createHash('sha256');
	for await (const trozo of createReadStream(ruta)) hash.update(trozo as Buffer);
	return hash.digest('hex');
}

/** Baja `url` a `destino` con reanudación (`destino.parcial` + Range), barra de progreso y verificación. */
export async function descargar(url: string, destino: string, esperado: Esperado, que: string): Promise<void> {
	mkdirSync(dirname(destino), {recursive: true});
	const parcial = `${destino}.parcial`;
	const enDisco = existsSync(parcial) ? statSync(parcial).size : 0;
	let desde = desdeDonde(enDisco, esperado.bytes);
	if (desde === null && enDisco > 0) rmSync(parcial, {force: true});
	const yaCompleto = desde !== null && esperado.bytes !== undefined && desde === esperado.bytes;

	if (!yaCompleto) {
		let respuesta: Response;
		try {
			respuesta = await fetch(url, {headers: desde ? {Range: `bytes=${desde}-`} : {}, redirect: 'follow'});
		} catch (error) {
			throw fallo(`скачать ${que}`, `${url} не ответил (${error instanceof Error ? error.message : String(error)})`, 'проверьте подключение и снова запустите установщик: он продолжит с места остановки', 3);
		}
		if (respuesta.status === 200 && desde) desde = null; // el servidor no aceptó el rango: de cero
		if (!(respuesta.status === 200 || respuesta.status === 206) || !respuesta.body) {
			throw fallo(`скачать ${que}`, `${url} ответил ${respuesta.status}`, 'попробуйте позже; если повторится, скачайте вручную (doctor.ts покажет URL)', 3);
		}
		const largo = Number(respuesta.headers.get('content-length'));
		const total = esperado.bytes ?? (Number.isFinite(largo) && largo > 0 ? largo + (desde ?? 0) : undefined);
		const salida = createWriteStream(parcial, {flags: desde ? 'a' : 'w'});
		let hechos = desde ?? 0;
		let ultimo = 0;
		const tty = process.stderr.isTTY;
		const pintar = (final = false) => {
			const ahora = Date.now();
			if (!final && ahora - ultimo < (tty ? 250 : 15_000)) return;
			ultimo = ahora;
			process.stderr.write(tty ? `\r     ${barra(hechos, total)}   ` : `     ${barra(hechos, total)}\n`);
		};
		try {
			for await (const trozo of respuesta.body as unknown as AsyncIterable<Uint8Array>) {
				hechos += trozo.byteLength;
				if (!salida.write(trozo)) await once(salida, 'drain');
				pintar();
			}
		} catch (error) {
			salida.end();
			throw fallo(`скачать ${que}`, `соединение оборвалось на ${tamano(hechos)} (${error instanceof Error ? error.message : String(error)})`, 'снова запустите установщик: он продолжит с места остановки', 3);
		}
		salida.end();
		await once(salida, 'close');
		pintar(true);
		if (tty) process.stderr.write('\n');
	}

	const real = {bytes: statSync(parcial).size, ...(esperado.sha256 ? {sha256: await sha256Archivo(parcial)} : {})};
	const v = verificarDescarga(real, esperado);
	if (!v.ok) {
		rmSync(parcial, {force: true});
		throw fallo(`скачать ${que}`, `файл ${v.motivo}`, 'снова запустите установщик, чтобы скачать заново; если повторится, напишите мне', 3);
	}
	renameSync(parcial, destino);
}

// ───────────────────────── revisar el equipo ─────────────────────────

/** ¿Responde este programa? (para brew y winget: el alias de winget no siempre se deja ver con stat). */
function responde(programa: string, args: string[]): boolean {
	const r = spawnSync(programa, args, {encoding: 'utf8', timeout: 30_000, windowsHide: true});
	return !r.error && r.status === 0;
}

const BINARIOS_VISION = ['ocr', 'face', 'mask', 'crop'] as const;

export type Revision = {ok: boolean; detalle: string};

/** Revisa una pieza con las comprobaciones de doctor.ts (o las propias del instalador). */
export function revisarComponente(id: IdComponente, ctx: Contexto): Revision {
	const c = COMPONENTES.find((x) => x.id === id)!;
	if (c.items) {
		const chequeos = revisarItems(c.items, ctx);
		const malos = chequeos.filter((x) => !x.ok);
		return {ok: chequeos.length > 0 && malos.length === 0, detalle: (malos.length ? malos : chequeos).map((x) => `${x.item}: ${x.detalle}`).join(' · ')};
	}
	if (id === 'gestor') {
		const [prog, args] = ctx.s === 'mac' ? ['brew', ['--version']] : ['winget', ['--version']];
		const ok = responde(prog as string, args as string[]);
		return {ok, detalle: ok ? `${prog} responde` : `не нашёл ${prog}`};
	}
	if (id === 'fuentes') {
		const faltan = fuentesFaltantes(ctx.raiz);
		return {ok: faltan.length === 0, detalle: faltan.length ? `не хватает ${faltan.length}: ${faltan.join(', ')}` : 'все в library/fonts'};
	}
	if (id === 'mg-studio') {
		const ok = existsSync(join(ctx.raiz, 'ui', 'node_modules', 'next', 'package.json'));
		return {ok, detalle: ok ? 'зависимости ui/ установлены' : 'нет ui/node_modules (npm run ui:install)'};
	}
	if (id === 'vision-swift') {
		const faltan = BINARIOS_VISION.filter((b) => !existsSync(binarioVision(b, ctx.raiz)));
		return {ok: faltan.length === 0, detalle: faltan.length ? `не собрано: ${faltan.join(', ')}` : 'ocr, cara, mascara и recortar собраны'};
	}
	return {ok: false, detalle: 'без проверки'};
}

/** PATH con las carpetas donde los instaladores dejan programas (para verlos sin abrir otra terminal). Pura. */
export function pathAmpliado(env: Entorno, s: Sistema, home: string, existe: (r: string) => boolean = existsSync): string {
	const sepPath = s === 'windows' ? ';' : ':';
	const actual = env.PATH ?? env.Path ?? '';
	const partes = actual.split(sepPath).filter(Boolean);
	const extra =
		s === 'windows'
			? [join(env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'Microsoft', 'WinGet', 'Links')]
			: [...(s === 'mac' ? ['/opt/homebrew/bin', '/usr/local/bin'] : []), join(home, '.local', 'bin'), join(home, '.cargo', 'bin')];
	for (const dir of extra) if (!partes.includes(dir) && existe(dir)) partes.push(dir);
	return partes.join(sepPath);
}

function refrescarPath(s: Sistema): void {
	const nuevo = pathAmpliado(process.env, s, homedir());
	if (s === 'windows' && process.env.Path !== undefined && process.env.PATH === undefined) process.env.Path = nuevo;
	else process.env.PATH = nuevo;
}

function rutaPlaywrightCli(raiz: string): string | null {
	try {
		const cli = join(dirname(createRequire(join(raiz, 'package.json')).resolve('playwright/package.json')), 'cli.js');
		return existsSync(cli) ? cli : null;
	} catch {
		return null;
	}
}

/**
 * npm-cli.js para correr npm con Node sin shell (en Windows `npm` es un .cmd que spawn no abre sin shell).
 * Primero el que dejó `npm run` (npm_execpath); si no, junto a Node (Windows) o en ../lib (macOS/Linux, Homebrew).
 */
export function rutaNpmCli(env: Entorno, node: string, existe: (r: string) => boolean = existsSync): string | null {
	const candidatos = [
		...(env.npm_execpath && /npm-cli\.js$/.test(env.npm_execpath) ? [env.npm_execpath] : []),
		join(dirname(node), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
		join(dirname(node), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
	];
	return candidatos.find((c) => existe(c)) ?? null;
}

export const URL_MG_STUDIO = 'http://127.0.0.1:3000';

/** Cómo parar el servidor de MG-Studio que dejó corriendo el instalador. Pura. */
export function comoPararMgStudio(s: Sistema, pid: number): string {
	return s === 'windows' ? `taskkill /PID ${pid} /T /F` : `kill ${pid}`;
}

/** Comando para abrir una URL en el navegador del sistema. Pura. */
export function argvAbrirUrl(s: Sistema, url: string): string[] {
	return s === 'windows' ? ['cmd', '/c', 'start', '""', url] : s === 'mac' ? ['open', url] : ['xdg-open', url];
}

/** Código HTTP de MG-Studio (null = no contesta). */
async function estadoMgStudio(timeoutMs = 3_000): Promise<number | null> {
	try {
		return (await fetch(URL_MG_STUDIO, {redirect: 'manual', signal: AbortSignal.timeout(timeoutMs)})).status;
	} catch {
		return null;
	}
}

/**
 * Arranca MG-Studio (`next dev` de ui/, lo mismo que `npm run ui`) en segundo plano, espera a que conteste y
 * abre el navegador. Si ya hay algo en :3000, no arranca otro. Devuelve líneas para el resumen.
 */
export async function arrancarMgStudio(raiz: string, s: Sistema): Promise<string[]> {
	if ((await estadoMgStudio()) !== null) {
		abrirNavegador(s);
		return [`MG-Studio уже работает: ${URL_MG_STUDIO}`];
	}
	const next = join(raiz, 'ui', 'node_modules', 'next', 'dist', 'bin', 'next');
	if (!existsSync(next)) return ['MG-Studio не запущен: нет зависимостей ui/. Выполните npm run ui:install, затем npm run ui.'];
	const log = join(tmpdir(), 'mg-studio.log');
	const salida = openSync(log, 'a');
	const hijo = spawn(process.execPath, [next, 'dev', '-H', '127.0.0.1', '-p', '3000'], {
		cwd: join(raiz, 'ui'),
		detached: true,
		stdio: ['ignore', salida, salida],
		windowsHide: true,
		env: entornoSinLlaves(),
	});
	hijo.unref();
	closeSync(salida);
	console.log(`\n▶ Запускаю MG-Studio (${URL_MG_STUDIO}), первый запуск может занять минуту…`);
	const limite = Date.now() + 180_000;
	while (Date.now() < limite) {
		if (hijo.exitCode !== null) return [`MG-Studio не запустился (код ${hijo.exitCode}); лог: ${corta(log)}. Запустите вручную: npm run ui`];
		// La primera compilación de `next dev` puede dar 500 unos segundos: se espera a una respuesta sana.
		const estado = await estadoMgStudio(10_000);
		if (estado !== null && estado < 500) {
			abrirNavegador(s);
			return [
				`MG-Studio работает: ${URL_MG_STUDIO} (сервер в фоне, лог: ${corta(log)}).`,
				`Остановить: ${comoPararMgStudio(s, hijo.pid ?? 0)}; запустить снова: npm run ui.`,
			];
		}
		await new Promise((r) => setTimeout(r, 2_000));
	}
	return [`MG-Studio ещё не ответил за 3 минуты (pid ${hijo.pid}); подождите и откройте ${URL_MG_STUDIO}, лог: ${corta(log)}.`];
}

function abrirNavegador(s: Sistema): void {
	const [programa, ...args] = argvAbrirUrl(s, URL_MG_STUDIO);
	try {
		const h = spawn(programa, args, {detached: true, stdio: 'ignore', windowsHide: true, ...(s === 'windows' ? {windowsVerbatimArguments: true} : {})});
		h.on('error', () => {});
		h.unref();
	} catch {
		// Sin navegador no pasa nada: la URL ya va en el resumen.
	}
}

// ───────────────────────── ejecutar ─────────────────────────

/** Entorno de los instaladores: el tuyo sin las llaves (ninguno las necesita). */
function entornoSinLlaves(): NodeJS.ProcessEnv {
	const env = {...process.env};
	for (const n of LLAVES) delete env[n];
	return env;
}

async function correrArgv(argv: string[]): Promise<void> {
	const [programa, ...args] = argv;
	const ruta = /[\\/]/.test(programa) ? programa : (ejecutable(programa) ?? programa);
	console.log(`     $ ${formatearArgv(argv.map((a) => corta(a)))}`);
	const hijo = spawn(ruta, args, {stdio: 'inherit', env: entornoSinLlaves(), windowsHide: false});
	const [codigo, error] = await new Promise<[number | null, NodeJS.ErrnoException | undefined]>((res) => {
		hijo.on('error', (e) => res([null, e as NodeJS.ErrnoException]));
		hijo.on('close', (c) => res([c, undefined]));
	});
	if (error) throw fallo(`запустить ${programa}`, error.code === 'ENOENT' ? `не нахожу ${programa}` : error.message, 'откройте новый терминал (чтобы обновился PATH) и снова запустите установщик', 3);
	if (codigo !== 0) throw fallo(`запустить ${programa}`, `завершился с кодом ${codigo} (его вывод выше)`, 'посмотрите сообщение выше и снова запустите установщик', 3);
}

function buscarArchivo(dir: string, nombre: string): string | null {
	for (const e of readdirSync(dir, {withFileTypes: true})) {
		const ruta = join(dir, e.name);
		if (e.isFile() && e.name.toLowerCase() === nombre.toLowerCase()) return ruta;
		if (e.isDirectory()) {
			const hallado = buscarArchivo(ruta, nombre);
			if (hallado) return hallado;
		}
	}
	return null;
}

/** Baja el build oficial de whisper.cpp (Windows/Linux), lo descomprime y deja las variables. */
async function instalarWhisperRelease(asset: string, carpeta: string, s: Sistema): Promise<string[]> {
	let releases: unknown;
	try {
		const r = await fetch(API_RELEASES_WHISPER, {headers: {Accept: 'application/vnd.github+json', 'User-Agent': 'editor-instalador'}, signal: AbortSignal.timeout(30_000)});
		if (!r.ok) throw new Error(`ответил ${r.status}`);
		releases = await r.json();
	} catch (error) {
		throw fallo('найти whisper.cpp', `API GitHub не ответил (${error instanceof Error ? error.message : String(error)})`, `попробуйте позже или ${INSTALACION['whisper-cpp'][s]}`, 3);
	}
	const elegido = elegirAssetWhisper(releases, asset);
	if (!elegido) throw fallo('найти whisper.cpp', `ни в одном из последних релизов нет ${asset}`, INSTALACION['whisper-cpp'][s] ?? 'соберите его из github.com/ggml-org/whisper.cpp', 3);
	console.log(`     ${elegido.nombre} из релиза ${elegido.tag} (${tamano(elegido.bytes)}${elegido.sha256 ? ', с sha256' : ''})`);
	const temporal = mkdtempSync(join(tmpdir(), 'editor-whisper-'));
	try {
		const archivo = join(temporal, elegido.nombre);
		await descargar(elegido.url, archivo, {...(elegido.bytes ? {bytes: elegido.bytes} : {}), ...(elegido.sha256 ? {sha256: elegido.sha256} : {})}, 'whisper.cpp');
		const destino = join(carpeta, elegido.tag);
		rmSync(destino, {recursive: true, force: true});
		mkdirSync(destino, {recursive: true});
		await correrArgv(['tar', '-xf', archivo, '-C', destino]);
		const cli = buscarArchivo(destino, nombreEjecutable('whisper-cli', s));
		if (!cli) throw fallo('установить whisper.cpp', `в ${elegido.nombre} нет whisper-cli`, INSTALACION['whisper-cpp'][s] ?? 'соберите его', 1);
		const vad = join(dirname(cli), nombreEjecutable('whisper-vad-speech-segments', s));
		process.env.EDITOR_WHISPER_CLI = cli;
		process.env.EDITOR_VAD_CLI = vad;
		const avisos = [`whisper.cpp ${elegido.tag} quedó en ${corta(dirname(cli))}.`];
		if (s === 'windows') {
			await correrArgv(['setx', 'EDITOR_WHISPER_CLI', cli]);
			await correrArgv(['setx', 'EDITOR_VAD_CLI', vad]);
			avisos.push('Задал EDITOR_WHISPER_CLI и EDITOR_VAD_CLI для вашего пользователя; инструменты редактора читают их из реестра, так что ничего перезапускать не нужно.');
		} else {
			avisos.push(`Добавьте в профиль оболочки (~/.bashrc или ~/.zshrc): export EDITOR_WHISPER_CLI="${cli}" EDITOR_VAD_CLI="${vad}"`);
		}
		return avisos;
	} finally {
		rmSync(temporal, {recursive: true, force: true});
	}
}

async function correrScriptRemoto(url: string, interprete: string): Promise<void> {
	const temporal = mkdtempSync(join(tmpdir(), 'editor-script-'));
	try {
		const archivo = join(temporal, 'install.sh');
		await descargar(url, archivo, {minimo: 100}, url);
		await correrArgv([interprete, archivo]);
	} finally {
		rmSync(temporal, {recursive: true, force: true});
	}
}

/** Corre un paso (lo que no es manual). Devuelve avisos para el resumen. */
async function ejecutarPaso(p: Paso, s: Sistema, raiz: string): Promise<string[]> {
	const a = p.accion;
	switch (a.tipo) {
		case 'comandos':
			for (const argv of a.argvs) await correrArgv(argv);
			return [];
		case 'modelo': {
			const publicado = await infoHuggingFace(a.url);
			const datos = {
				whisper: {minimo: MINIMO_WHISPER, bytes: BYTES_MODELO_WHISPER, archivo: MODELO_WHISPER},
				'whisper-small': {minimo: MINIMO_WHISPER_SMALL, bytes: BYTES_MODELO_WHISPER_SMALL, archivo: MODELO_WHISPER_SMALL},
				vad: {minimo: MINIMO_VAD, bytes: BYTES_MODELO_VAD, archivo: MODELO_VAD},
			}[a.cual];
			const esperado: Esperado = {...publicado, minimo: datos.minimo};
			if (!publicado.bytes) esperado.bytes = datos.bytes;
			await descargar(a.url, a.destino, esperado, datos.archivo);
			return publicado.sha256 ? [] : [`${datos.archivo}: проверил размер (Hugging Face не дал sha256).`];
		}
		case 'whisper-release':
			return instalarWhisperRelease(a.asset, a.carpeta, s);
		case 'script-remoto':
			await correrScriptRemoto(a.url, a.interprete);
			return [];
		case 'fuentes':
			await prepararFuentes({raiz, log: (l) => console.log(`   ${l}`)});
			return [];
		case 'manual':
			return [];
	}
}

export type EstadoPaso = 'listo' | 'fallo' | 'omitido' | 'a-mano';
export type ResultadoPaso = {paso: Paso; estado: EstadoPaso; motivo?: string; codigo?: 1 | 2 | 3};

/** "listo X de Y (Z omitidos)": omitidos = los que no se corrieron (a mano o por una pieza que falta). Pura. */
export function resumen(resultados: ResultadoPaso[]): string {
	const listos = resultados.filter((r) => r.estado === 'listo').length;
	const omitidos = resultados.filter((r) => r.estado === 'omitido' || r.estado === 'a-mano').length;
	const fallos = resultados.filter((r) => r.estado === 'fallo').length;
	return `готово ${listos} из ${resultados.length} (пропущено ${omitidos}${fallos ? `, с ошибкой ${fallos}` : ''})`;
}

async function ejecutarPlan(pasos: Paso[], listosIniciales: IdComponente[], ctx: Contexto): Promise<{resultados: ResultadoPaso[]; avisos: string[]}> {
	const listos = new Set<IdComponente>(listosIniciales);
	const resultados: ResultadoPaso[] = [];
	const avisos: string[] = [];
	for (const [i, p] of pasos.entries()) {
		console.log(`\n▶ ${i + 1}/${pasos.length} · ${p.titulo}`);
		const faltan = p.dependeDe.filter((d) => !listos.has(d));
		if (faltan.length) {
			const motivo = `сначала нужно: ${faltan.map((d) => tituloDe(d, ctx.s)).join(', ')}`;
			console.log(`   пропущено (${motivo})`);
			resultados.push({paso: p, estado: 'omitido', motivo});
			continue;
		}
		if (p.accion.tipo === 'manual') {
			console.log(`   запускаете вы: ${p.accion.instruccion}`);
			resultados.push({paso: p, estado: 'a-mano', motivo: p.accion.instruccion});
			continue;
		}
		try {
			avisos.push(...(await ejecutarPaso(p, ctx.s, ctx.raiz)));
			refrescarPath(ctx.s);
			const v = revisarComponente(p.componente, ctx);
			if (v.ok) {
				listos.add(p.componente);
				console.log(`   ✔ проверено: ${v.detalle}`);
				resultados.push({paso: p, estado: 'listo'});
			} else {
				const motivo = ctx.s === 'windows' ? `${v.detalle} (если только что установили, откройте новый терминал: PATH обновляется там)` : v.detalle;
				console.log(`   ✖ завершилось, но проверка не проходит: ${motivo}`);
				resultados.push({paso: p, estado: 'fallo', motivo, codigo: 3});
			}
		} catch (error) {
			const motivo = error instanceof Error ? error.message : String(error);
			console.log(`   ✖ ${motivo}`);
			resultados.push({paso: p, estado: 'fallo', motivo, codigo: error instanceof FalloEditor ? error.codigo : 1});
		}
	}
	return {resultados, avisos};
}

// ───────────────────────── main ─────────────────────────

/** Si hay HTTPS_PROXY (redes de empresa, sandbox), que fetch lo use: Node no lo toma solo. */
function usarProxyDelEntorno(): void {
	const hayProxy = ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy'].some((n) => process.env[n]);
	const fijar = (http as unknown as {setGlobalProxyFromEnv?: () => void}).setGlobalProxyFromEnv;
	if (hayProxy && typeof fijar === 'function') fijar();
}

export function entradaPlan(ctx: Contexto, estado: Partial<Record<IdComponente, boolean>>, arch: string = process.arch): EntradaPlan {
	const python = pythonVenv({raiz: ctx.raiz, sistema: ctx.s, env: ctx.env});
	return {
		s: ctx.s,
		arch,
		estado,
		raiz: ctx.raiz,
		python,
		hayVenv: existsSync(python),
		modeloWhisper: rutaModeloWhisper('whisper', {env: ctx.env, home: ctx.home}),
		modeloWhisperSmall: rutaModeloWhisper('whisper-small', {env: ctx.env, home: ctx.home}),
		modeloVad: rutaModeloWhisper('vad', {env: ctx.env, home: ctx.home}),
		carpetaWhisper: join(dirname(rutaModelos(ctx.env, ctx.home)), 'whisper'),
		playwrightCli: rutaPlaywrightCli(ctx.raiz),
		node: process.execPath,
		npmCli: rutaNpmCli(process.env, process.execPath),
	};
}

async function main(): Promise<void> {
	const {values} = parseArgs({options: {si: {type: 'boolean', default: false}, solo: {type: 'string'}, 'sin-ui': {type: 'boolean', default: false}, ayuda: {type: 'boolean', short: 'h'}}, allowPositionals: false});
	if (values.ayuda) {
		console.log('Использование: npx tsx tools/install.ts [--si] [--solo компонент,компонент] [--sin-ui]\nКомпоненты: ' + componentesDe(sistema()).map((c) => c.id).join(', '));
		return;
	}
	const ctx = contextoDoctor({raiz: RAIZ_PROYECTO});
	refrescarPath(ctx.s);
	usarProxyDelEntorno();
	const solo = leerSolo(values.solo, ctx.s);
	const ids = solo ? componentesDe(ctx.s).map((c) => c.id).filter((id) => solo.includes(id)) : componentesPorDefecto(ctx.s);
	console.log('Проверяю, что есть на этом компьютере…');
	const estado: Partial<Record<IdComponente, boolean>> = {};
	for (const id of ids) estado[id] = revisarComponente(id, ctx).ok;
	// Las piezas de las que dependen las pedidas también cuentan como "listas" si ya están.
	const listosFuera = componentesDe(ctx.s)
		.filter((c) => !ids.includes(c.id))
		.filter((c) => ['gestor', 'uv', 'venv', 'swift'].includes(c.id) && revisarComponente(c.id, ctx).ok)
		.map((c) => c.id);

	const plan = armarPlan(entradaPlan(ctx, estado));
	console.log(textoPlan(plan, {s: ctx.s, arch: process.arch, node: process.execPath, solo}));
	if (!ids.includes('modelo-whisper') && !revisarComponente('modelo-whisper', ctx).ok) {
		console.log(`\nДополнительно (не входит в установку по умолчанию): модель large-v3. ${AVISO_LARGE_V3}\nПоставить её отдельно: npx tsx tools/install.ts --solo modelo-whisper --si`);
	}
	const arrancarUi = values.si && !values['sin-ui'] && ids.includes('mg-studio');
	if (!values.si) return;
	if (!plan.pasos.length) {
		if (arrancarUi) for (const l of await arrancarMgStudio(ctx.raiz, ctx.s)) console.log(l);
		return;
	}

	const {resultados, avisos} = await ejecutarPlan(plan.pasos, [...plan.listos, ...listosFuera], ctx);
	console.log(`\nИтог: ${resumen(resultados)}`);
	for (const r of resultados.filter((x) => x.estado !== 'listo')) {
		const etiqueta = r.estado === 'fallo' ? '✖' : r.estado === 'a-mano' ? '→ запускаете вы' : '· пропущено';
		console.log(`  ${etiqueta} ${r.paso.titulo}: ${r.motivo ?? ''}`);
	}
	for (const a of avisos) console.log(`Примечание: ${a}`);
	if (arrancarUi && revisarComponente('mg-studio', ctx).ok) for (const l of await arrancarMgStudio(ctx.raiz, ctx.s)) console.log(l);
	const fallos = resultados.filter((r) => r.estado === 'fallo');
	const pendientes = resultados.filter((r) => r.estado !== 'listo');
	if (fallos.length) {
		throw fallo(
			'подготовить компьютер',
			`${fallos.length === 1 ? 'не удался шаг' : 'не удались шаги'}: ${fallos.length} (${fallos.map((r) => r.paso.componente).join(', ')})`,
			'исправьте отмеченное ✖ (там написано, что случилось) и снова запустите npx tsx tools/install.ts --si; уже сделанное не повторяется',
			fallos[0].codigo ?? 3,
		);
	}
	if (pendientes.length) {
		throw fallo(
			'завершить установку',
			`${pendientes.length === 1 ? 'остался шаг' : 'остались шаги'} для вас: ${pendientes.length} (${pendientes.map((r) => r.paso.componente).join(', ')})`,
			'выполните отмеченное «запускаете вы», откройте новый терминал и снова запустите npx tsx tools/install.ts --si',
			2,
		);
	}
	console.log(`\nВсё готово.\n${SIGUIENTES_PASOS}`);
}

if (esPrincipal(import.meta.url)) void correr(main);
