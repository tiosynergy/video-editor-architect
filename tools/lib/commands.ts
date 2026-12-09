// SPDX-License-Identifier: MIT
/**
 * English commands and flags for the CLI (tools/reel.ts).
 * Comandos y banderas en inglés: cada uno se traduce al script y a la bandera en español que ya existen.
 * Las banderas en español (y las que ya están en inglés: --json, --slug, --version, --fps…) pasan tal cual.
 */

export type Comando = {
	/** Script relativo a tools/. */
	script: string;
	/** Qué hace, en inglés (para --help). */
	ayuda: string;
	/** Subcomandos en inglés → en español (primer argumento posicional). */
	subcomandos?: Record<string, string>;
	/** Necesita salir del sandbox (Chrome, GPU, Apple Vision, red de instalación): ver .claude/settings.json. */
	fueraDelSandbox?: boolean;
};

export const COMANDOS: Record<string, Comando> = {
	setup: {script: 'install.ts', ayuda: 'install what is missing on this machine (plan first; --yes to install)', fueraDelSandbox: true},
	doctor: {script: 'doctor.ts', ayuda: 'check the install and which keys are present (never their values)', fueraDelSandbox: true},
	'prepare-public': {script: 'prepare-public.ts', ayuda: 'create the public/ links Remotion reads'},
	edit: {script: 'edit.ts', ayuda: 'run every stage and stop at each checkpoint (--approve-text, --draft, --final; --all without stops)', fueraDelSandbox: true},
	ingest: {script: 'ingest.ts', ayuda: 'stage 1: raw video → audio16k.wav (the original is not touched)'},
	transcribe: {script: 'transcribe.ts', ayuda: 'stage 2: whisper transcript (--language uk|ru|es|en|auto)', fueraDelSandbox: true},
	cuts: {script: 'cuts.ts', ayuda: 'stage 3: proposed text without pauses (--apply-text <file>, --speed F)'},
	base: {script: 'base.ts', ayuda: 'stage 4: base.mp4 from cuts.json (--cuts <file>, --no-framing, --4k)'},
	face: {script: 'face.ts', ayuda: 'stage 5: face, chin and top of head per frame', fueraDelSandbox: true},
	frame: {script: 'framing.ts', ayuda: 'stage 6: crop so the face sits like in your reels (--apply)'},
	subtitles: {script: 'subtitles.ts', ayuda: 'stage 7: subtitles.json (--min-words, --max-words, --lead-frames)'},
	direct: {script: 'director.ts', ayuda: "stage 8: the director's draft (--no-sfx, --force)"},
	layout: {script: 'layout.ts', ayuda: 'layout diagnostics (--version N, --every S)'},
	inserts: {script: 'process-inserts.ts', ayuda: 'stage 9: process your own videos and screenshots as inserts'},
	'build-edl': {script: 'build-edl.ts', ayuda: 'stage 10: edit-vN.json (never overwrites)'},
	validate: {script: 'validate.ts', ayuda: 'stage 11: "passes X of Y rules (Z N/A)"'},
	render: {script: 'render.ts', ayuda: 'stage 12: output/final-vN.mp4 (--version N, --draft, --4k)', fueraDelSandbox: true},
	qa: {script: 'qa.ts', ayuda: 'stage 13: contact sheets, sync, A/B and report.md', fueraDelSandbox: true},
	adjust: {script: 'adjust.ts', ayuda: 'stage 14: copy edit-vN.json to N+1 for fixes (--from N)'},
	match: {script: 'match.ts', ayuda: 'pair raw videos with your published reels', fueraDelSandbox: true},
	'live-text': {script: 'live.ts', ayuda: 'new version with the "texto vivo" style'},
	'style-corpus': {script: 'style/corpus.ts', ayuda: 'collect your published reels (--sample, --download)'},
	'style-learn': {script: 'style/learn.ts', ayuda: 'learn your style from your reels (--sample)', fueraDelSandbox: true},
	'style-reference': {script: 'style/reference.ts', ayuda: 'analyse a reference video or URL (--style <id>)'},
	'style-measure': {script: 'style/measure.ts', ayuda: 'measure the subtitles of a video', fueraDelSandbox: true},
	'style-layers': {script: 'style/measure-layers.ts', ayuda: 'measure the title and cards of a video', fueraDelSandbox: true},
	'style-overlays': {script: 'style/overlays.ts', ayuda: 'measure stickers, inserts and pops of a video', fueraDelSandbox: true},
	'sfx-pick': {script: 'sfx/pick.ts', ayuda: 'pick sound effects for an edit without repeats'},
	'sfx-catalog': {script: 'sfx/catalog.ts', ayuda: 'normalise and catalogue your sound library (--offline, --review-only)'},
	'sticker-logo': {script: 'stickers/logo.ts', ayuda: 'brand logo stickers (--brands a,b; --list)'},
	'sticker-process': {script: 'stickers/process.ts', ayuda: 'turn your own PNGs into stickers (--dest, --tags)', fueraDelSandbox: true},
	demo: {
		script: 'recorder/studio.ts',
		ayuda: 'record a web demo: explore | capture | record | review | screens (--login <url>)',
		subcomandos: {explore: 'explorar', capture: 'captura', record: 'grabar', review: 'revision', screens: 'pantallas', window: 'ventana'},
		fueraDelSandbox: true,
	},
	'record-window': {script: 'recorder/window.ts', ayuda: 'record a native window (macOS)', fueraDelSandbox: true},
};

/** Banderas en inglés → en español. */
export const BANDERAS: Record<string, string> = {
	'--yes': '--si',
	'--yes-spend': '--si-gasto',
	'--output': '--salida',
	'--force': '--forzar',
	'--cuts': '--cortes',
	'--from': '--desde',
	'--to': '--hasta',
	'--speed': '--velocidad',
	'--language': '--idioma',
	'--draft': '--borrador',
	'--final': '--final',
	'--all': '--todo',
	'--sample': '--muestra',
	'--approve': '--aprobar',
	'--approve-text': '--aprobar-texto',
	'--apply-text': '--aplicar-texto',
	'--apply': '--aplicar',
	'--approve-pop': '--aprobar-pop',
	'--min-gap': '--hueco-minimo',
	'--threads': '--hilos',
	'--voice-lufs': '--voz-lufs',
	'--title': '--titulo',
	'--offline': '--sin-red',
	'--replace': '--reemplazar',
	'--name': '--nombre',
	'--style': '--estilo',
	'--cap': '--tope',
	'--no-framing': '--sin-encuadre',
	'--no-ui': '--sin-ui',
	'--framing': '--encuadre',
	'--seed': '--semilla',
	'--step': '--paso',
	'--download': '--bajar',
	'--no-download': '--sin-bajar',
	'--only': '--solo',
	'--no-session': '--sin-sesion',
	'--no-calibration': '--sin-calibracion',
	'--dry-run': '--simular',
	'--seconds': '--segundos',
	'--redo': '--rehacer',
	'--redo-stages': '--rehacer-etapas',
	'--own': '--propios',
	'--edl': '--edicion',
	'--lead-frames': '--adelanto-cuadros',
	'--timings': '--tiempos',
	'--theme': '--tema',
	'--overwrite': '--sobrescribir',
	'--root': '--raiz',
	'--published': '--publicado',
	'--min-words': '--min-palabras',
	'--max-words': '--max-palabras',
	'--method': '--metodo',
	'--script': '--guion',
	'--sample-fps': '--fps-muestreo',
	'--format': '--formato',
	'--scan': '--escanear',
	'--chroma': '--croma',
	'--close-after': '--cerrar-tras',
	'--verdict': '--veredicto',
	'--silhouette': '--silueta',
	'--no-silhouette': '--sin-silueta',
	'--no-sfx': '--sin-sfx',
	'--no-secret-check': '--sin-revisar-secretos',
	'--no-speech': '--sin-habla',
	'--permission': '--permiso',
	'--no-ask-permission': '--no-pedir-permiso',
	'--band': '--franja',
	'--events': '--eventos',
	'--min-scale': '--escala-min',
	'--max-scale': '--escala-max',
	'--dest': '--destino',
	'--file': '--archivo',
	'--add-only': '--solo-agregar',
	'--no-add': '--sin-agregar',
	'--no-cursor': '--sin-cursor',
	'--highlight': '--resaltar',
	'--test-profile': '--perfil-prueba',
	'--parallel': '--paralelo',
	'--save-history': '--guardar-historial',
	'--no-history': '--sin-historial',
	'--history': '--historial',
	'--sync-source': '--fuente-sincronia',
	'--photo': '--foto',
	'--background': '--fondo',
	'--tags': '--etiquetas',
	'--raw': '--crudo',
	'--every': '--cada',
	'--width': '--ancho',
	'--height': '--alto',
	'--min-height': '--min-alto',
	'--all-sources': '--todas-las-fuentes',
	'--only-source': '--solo-fuente',
	'--prefer-source': '--preferir-fuente',
	'--review-only': '--solo-revisar',
	'--no-onsets': '--sin-onsets',
	'--no-ocr': '--sin-ocr',
	'--no-vision': '--sin-vision',
	'--no-video': '--sin-video',
	'--no-sync': '--sin-sincronia',
	'--no-preview': '--sin-previa',
	'--no-images': '--sin-imagenes',
	'--no-sheets': '--sin-hojas',
	'--no-ab': '--sin-ab',
	'--no-report': '--sin-informe',
	'--list': '--lista',
	'--sheet': '--hoja',
	'--font': '--fuente',
	'--subtitles': '--subtitulos',
	'--crops': '--recortes',
	'--recipe': '--receta',
	'--request': '--pedido',
	'--pairs': '--pares',
	'--word-boxes': '--palabras-cajas',
	'--target': '--objetivo',
	'--notes': '--notas',
	'--mode': '--modo',
	'--model': '--modelo',
	'--input': '--entrada',
	'--device': '--dispositivo',
	'--detail': '--detalle',
	'--catalog': '--catalogo',
	'--user': '--usuario',
	'--site': '--sitio',
	'--text': '--texto',
	'--romanize': '--romanizar',
	'--normalize': '--normalizar',
	'--engine': '--motor',
	'--mask': '--mascara',
	'--brands': '--marcas',
	'--batch': '--lote',
	'--from-scratch': '--desde-cero',
};

/** Valores en inglés que algunas banderas esperan en español. */
const VALORES: Record<string, Record<string, string>> = {
	'--aprobar-pop': {none: 'ninguno'},
	'--tema': {dark: 'oscuro', 'dark-forced': 'oscuro-forzado', light: 'claro'},
};

/** Traduce una bandera (con o sin =valor). Lo que no está en la tabla pasa tal cual. */
export function traducirBandera(arg: string): string {
	if (!arg.startsWith('--')) return arg;
	const i = arg.indexOf('=');
	const nombre = i === -1 ? arg : arg.slice(0, i);
	const es = BANDERAS[nombre] ?? nombre;
	if (i === -1) return es;
	const valor = arg.slice(i + 1);
	return `${es}=${VALORES[es]?.[valor] ?? valor}`;
}

/** Comando en inglés + argumentos → script y argumentos en español. null si el comando no existe. */
export function traducir(comando: string, args: string[]): {script: string; args: string[]} | null {
	const c = COMANDOS[comando];
	if (!c) return null;
	const salida: string[] = [];
	let posicionales = 0;
	let anterior: string | null = null;
	for (const a of args) {
		if (a.startsWith('--')) {
			const t = traducirBandera(a);
			salida.push(t);
			anterior = t.includes('=') ? null : t;
			continue;
		}
		// Valor de la bandera anterior (--tema dark) o posicional (el subcomando va primero).
		if (anterior && VALORES[anterior]?.[a]) salida.push(VALORES[anterior][a]!);
		else if (posicionales === 0 && c.subcomandos?.[a]) {
			salida.push(c.subcomandos[a]);
			posicionales++;
			anterior = null;
			continue;
		} else salida.push(a);
		if (!anterior) posicionales++;
		anterior = null;
	}
	return {script: c.script, args: salida};
}

/** Texto de ayuda: un comando por línea. */
export function ayuda(): string {
	const ancho = Math.max(...Object.keys(COMANDOS).map((k) => k.length));
	const lineas = Object.entries(COMANDOS).map(([k, c]) => `  ${k.padEnd(ancho)}  ${c.ayuda}`);
	return [
		'Usage: npx tsx tools/reel.ts <command> [args] [--flags]',
		'',
		'Commands:',
		...lineas,
		'',
		'Flags are in English (--yes, --yes-spend=<amount>, --approve-text, --draft, --output, --language…); the Spanish ones still work.',
		'Each command runs the same script as before (tools/<script>.ts).',
	].join('\n');
}
