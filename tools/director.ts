// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * director.ts — el BORRADOR de la dirección de un reel (etapa 7 de /edit). Claude lo revisa y decide.
 *
 *   npx tsx tools/director.ts <slug> [--semilla s] [--sin-sfx] [--forzar] [--json]
 *
 * Lee de projects/<slug>/: transcript-base.json (palabras sobre la base cortada), subtitles.json (dónde van los
 * subtítulos), face.json (tu cabeza y tu boca), manifest.json (duración de la base) y, si existe, director-notes.json (lo
 * que Claude decide a mano; manda sobre el borrador). Además: el estilo (style/style.json o lo medido), los catálogos de
 * stickers y SFX, library/vocabulary.json, voice.md, demos/ (las tomas grabadas con el estudio) y
 * projects/<slug>/inserts/.
 *
 * Director v2: todo va debajo de tu BOCA (no de la barbilla; ver tools/layout.ts), al ritmo medido en tus reels
 * (tarjetas y stickers por minuto de style.json) y, en una toma de cerca (cara más grande que el p90 de tus reels),
 * prioriza las demos grabadas en los momentos de acción.
 *
 * Escribe projects/<slug>/direction.json (lo que lee build-edl.ts: titular, tarjetas, stickers, inserts, zooms, efectos,
 * sfx_extra, resaltar_palabras) y direction.md (el plan en español: cada momento con la palabra que lo dispara, qué se
 * eligió, por qué y alternativas). Nunca toca director-notes.json. Si direction.json se editó a mano (su huella no cuadra),
 * no lo pisa sin --forzar: lo que se decide a mano va en director-notes.json.
 *
 * Determinista: semilla = slug (o --semilla). Al final arma en memoria la edición que haría build-edl.ts y la pasa por
 * validate.ts: "cumple X de Y reglas (Z N/A)". Corre dentro del sandbox (sin Chrome ni Vision; ffmpeg solo para medir tu voz).
 * Códigos: 0 bien · 1 fallo interno · 2 falta algo (transcripción, notas inválidas) o la edición no pasa validate.ts.
 */
import {esMeme} from '../src/style/memes.ts';
import {createHash} from 'node:crypto';
import {existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, relative} from 'node:path';
import {parseArgs} from 'node:util';
import {EdicionBase, Musica, type Edicion} from '../src/schema/edl.ts';
import {ajustesDeDemo, altoNecesarioTerminal, DemoTerminalEsquema, prepararTerminal} from '../src/style/terminal.ts';
import {armarEdicion} from './build-edl.ts';
import {huellaArchivo} from './lib/base-archive.ts';
import {estadoRevision, demoUsable} from './recorder/secrets.ts';
import {bandaLibre, crearContexto, franjaDeEdicion, franjaDeEstilo} from './layout.ts';
import type {DemoDisponible} from './lib/director/moments.ts';
import {leerCara, type Cara} from './lib/face.ts';
import {leerEstiloDirector} from './lib/director/style.ts';
import {esIdiomaVoz, idiomaVozDe, leerCreador, type IdiomaVoz} from './lib/creator.ts';
import {tieneCirilico} from '../src/style/writing-systems.ts';
import {configStickers, configTarjetas, configTitular, leerEstilo as leerEstiloJson, RUTA_ESTILO} from './lib/style.ts';
import {informeDireccion} from './lib/director/report.ts';
import {leerNotas, planear, type Notas, type Plan} from './lib/director/plan.ts';
import {leerCatalogosStickers} from './lib/director/stickers.ts';
import {archivoTecleo, momentosPrompt, tecleoDeTarjetas} from './lib/director/typing.ts';
import type {Palabra} from './lib/director/text.ts';
import {leerVoz, rutaVoz} from './lib/director/voice.ts';
import {leerPerfilMotor} from './lib/style-profile.ts';
import {configZooms, planearZooms, type ZoomPlaneado} from './lib/director/zooms.ts';
import {correr, esPrincipal, fallo} from './lib/failure.ts';
import {DIR_PROYECTOS, RAIZ} from './lib/manifest.ts';
import {leerCatalogo, leerEstiloSfx, leerFuentesPermitidas, leerHistorial} from './lib/sfx.ts';
import {esSlugValido, REGLA_SLUG} from './lib/slug.ts';
import {elegirSfx, medirVozLufs, VOZ_LUFS_REFERENCIA, type Eleccion} from './sfx/pick.ts';
import {dimensionesMedio, fraseReglas, rutaEnPublic, validarEdicion, type ResultadoValidacion} from './validate.ts';

const USO = 'npx tsx tools/director.ts <slug> [--semilla s] [--sin-sfx] [--forzar] [--json]';

/** sha256 del contenido sin la llave "huella" (para saber si alguien editó direction.json a mano). */
/** titular/tarjetas/stickers de style/style.json (config de cada capa), o undefined si no hay style.json válido. */
function estilosDeEstiloJson(idioma: IdiomaVoz | null): Edicion['estilos'] | undefined {
	if (!existsSync(RUTA_ESTILO)) return undefined;
	try {
		const e = leerEstiloJson().estilo;
		return {titular: configTitular(e, idioma), tarjetas: configTarjetas(e), stickers: configStickers(e)};
	} catch {
		return undefined;
	}
}

/**
 * El idioma de la voz de ESTE reel: el de creator.json; con "auto", el de transcript.json si trae uno concreto, y si
 * no (transcribe.ts guarda "auto" tal cual), el que dicen las letras de lo dicho: cirílico con і/ї/є/ґ → uk, otro
 * cirílico → ru. Sin esto, la fuente del titular de la plantilla (sin cirílico) no se cambia por Inter y validate.ts
 * (R14) frena el borrador.
 */
export function idiomaDelReel(dir: string, creador: () => IdiomaVoz | null = () => idiomaVozDe(leerCreador())): IdiomaVoz | null {
	let idioma: IdiomaVoz | null = null;
	try {
		idioma = creador();
	} catch {
		idioma = null;
	}
	if (idioma !== null && idioma !== 'auto') return idioma;
	for (const archivo of ['transcript-base.json', 'transcript.json']) {
		try {
			const t = JSON.parse(readFileSync(join(dir, archivo), 'utf8')) as {idioma?: unknown; palabras?: Array<{t?: unknown}>};
			if (esIdiomaVoz(t.idioma) && t.idioma !== 'auto') return t.idioma;
			const texto = (t.palabras ?? []).map((p) => (typeof p.t === 'string' ? p.t : '')).join(' ');
			if (tieneCirilico(texto)) return /[іїєґ]/iu.test(texto) ? 'uk' : 'ru';
		} catch {
			// Sin ese archivo legible: el siguiente.
		}
	}
	return idioma;
}

export const EXT_MUSICA = /\.(mp3|m4a|aac|wav|ogg|flac)$/i;

/** La música del reel (lo que va en direction.json → musica) o null. */
export function elegirMusica(slug: string, dir: string, notas: Notas | null, avisos: string[]): Edicion['musica'] {
	if (notas?.musica === false) return null;
	if (notas?.musica) {
		const r = Musica.safeParse(notas.musica);
		if (!r.success) {
			avisos.push(`director-notes.json → musica не по форме src/schema/edl.ts → Musica (${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}): идёт без музыки`);
			return null;
		}
		return r.data;
	}
	const carpeta = join(dir, 'music');
	if (!existsSync(carpeta)) return null;
	const pistas = readdirSync(carpeta).filter((n) => !n.startsWith('.') && EXT_MUSICA.test(n)).sort();
	if (pistas.length === 1) return Musica.parse({asset: `p/${slug}/music/${pistas[0]}`});
	if (pistas.length > 1) avisos.push(`в projects/${slug}/music/ треков: ${pistas.length}; выберите один в director-notes.json → musica ({"asset": "p/${slug}/music/${pistas[0]}"})`);
	return null;
}

export function huellaDe(obj: Record<string, unknown>): string {
	const {huella: _sinHuella, ...resto} = obj;
	void _sinHuella;
	return createHash('sha256').update(JSON.stringify(resto)).digest('hex');
}

/** ¿direction.json existe y NO es la salida intacta del director (se editó a mano)? */
export function editadaAMano(ruta: string): boolean {
	if (!existsSync(ruta)) return false;
	try {
		const datos = JSON.parse(readFileSync(ruta, 'utf8')) as Record<string, unknown>;
		return typeof datos.huella !== 'string' || datos.huella !== huellaDe(datos);
	} catch {
		return true;
	}
}

function leerJson(ruta: string, que: string, siguiente: string): unknown {
	try {
		return JSON.parse(readFileSync(ruta, 'utf8'));
	} catch (error) {
		throw fallo(que, `${relative(RAIZ, ruta)} — некорректный JSON`, siguiente, 2, error);
	}
}

export type ResumenBanda = {p10: number | null; p50: number | null; min: number | null; n: number; boca: {p10: number | null; p50: number | null; min: number | null}; boca_estimada: boolean};

/** Zona libre debajo de tu barbilla y debajo de tu boca en ventanas de 1 s (para el resumen). */
export function resumenBanda(ctx: ReturnType<typeof crearContexto>, duracion: number): ResumenBanda {
	const vacio = {p10: null, p50: null, min: null};
	if (!ctx.cara) return {...vacio, n: 0, boca: vacio, boca_estimada: false};
	const altos: number[] = [];
	const bocas: number[] = [];
	let estimada = false;
	for (let t = 0; t < duracion; t += 1) {
		const b = bandaLibre(ctx, t, Math.min(duracion, t + 1));
		if (b.barbilla === null) continue;
		altos.push(b.alto);
		bocas.push(b.alto_boca);
		estimada ||= b.boca_estimada;
	}
	const q = (v: number[], p: number) => {
		const o = [...v].sort((a, b) => a - b);
		return o.length ? o[Math.min(o.length - 1, Math.floor(p * (o.length - 1)))] : null;
	};
	return {p10: q(altos, 0.1), p50: q(altos, 0.5), min: q(altos, 0), n: altos.length, boca: {p10: q(bocas, 0.1), p50: q(bocas, 0.5), min: q(bocas, 0)}, boca_estimada: estimada};
}

/**
 * Demos grabadas con el estudio que el director puede proponer: demos/<nombre>/take.mp4 con su take.json (no las que
 * empiezan con "_", que son de prueba). La descripción sale de script.json y los clics y scrolls de events.json.
 */
export function demosGrabadas(raiz = RAIZ): DemoDisponible[] {
	const dir = join(raiz, 'demos');
	if (!existsSync(dir)) return [];
	const salida: DemoDisponible[] = [];
	for (const nombre of readdirSync(dir).sort()) {
		if (nombre.startsWith('_') || nombre.startsWith('.')) continue;
		const d = join(dir, nombre);
		if (!existsSync(join(d, 'take.mp4')) || !existsSync(join(d, 'take.json'))) continue;
		const leer = (n: string): unknown => {
			try {
				return JSON.parse(readFileSync(join(d, n), 'utf8'));
			} catch {
				return null;
			}
		};
		const toma = leer('take.json') as {duracion_s?: unknown} | null;
		const guion = leer('script.json') as {descripcion?: unknown} | null;
		const eventos = leer('events.json');
		const duracion = typeof toma?.duracion_s === 'number' ? toma.duracion_s : 0;
		if (!(duracion > 0)) continue;
		salida.push({
			asset: `demos/${nombre}/take.mp4`,
			eventos: existsSync(join(d, 'events.json')) ? `demos/${nombre}/events.json` : null,
			duracion,
			usable: demoUsable(d),
			motivo: estadoRevision(d).motivo,
			descripcion: typeof guion?.descripcion === 'string' ? guion.descripcion : nombre,
			acciones: Array.isArray(eventos) ? (eventos as Array<{t?: unknown; tipo?: unknown}>).filter((x) => typeof x.t === 'number' && typeof x.tipo === 'string').map((x) => ({t: x.t as number, tipo: x.tipo as string})) : [],
		});
	}
	return salida;
}

/**
 * Tamaño y duración de lo que un insert de las notas quiere usar: una demo de terminal (lo que pide su guion), una toma
 * del estudio (take.json) o una imagen o video (ffprobe). null si no se pudo leer.
 */
export function medioDe(asset: string): {ancho: number; alto: number; duracion: number | null} | null {
	const ruta = rutaEnPublic(asset);
	if (!existsSync(ruta)) return null;
	try {
		if (asset.endsWith('.terminal.json')) {
			// La ventana mide lo que su guion ocupa (no 1100 px con medio alto vacío encima de tu cara); Reel.tsx la
			// dibuja a ese tamaño natural y la escala a la caja.
			const demo = DemoTerminalEsquema.parse(JSON.parse(readFileSync(ruta, 'utf8')));
			const ajustes = ajustesDeDemo(demo);
			const p = prepararTerminal(ajustes);
			return {ancho: p.geo.ancho, alto: altoNecesarioTerminal(ajustes, p.geo.ancho), duracion: Math.ceil(p.duracion * 30) / 30};
		}
		const rutaToma = join(dirname(ruta), 'take.json');
		if (asset.startsWith('demos/') && asset.endsWith('take.mp4') && existsSync(rutaToma)) {
			const t = JSON.parse(readFileSync(rutaToma, 'utf8')) as {cuadro?: {ancho?: number; alto?: number}; duracion_s?: number};
			return {ancho: t.cuadro?.ancho ?? 2560, alto: t.cuadro?.alto ?? 1600, duracion: typeof t.duracion_s === 'number' ? t.duracion_s : null};
		}
	} catch {
		return null;
	}
	return dimensionesMedio(ruta);
}

export type ResultadoDirector = {plan: Plan; direccion: Record<string, unknown>; md: string; validacion: ResultadoValidacion | null; rutaJson: string; rutaMd: string};

export async function dirigir(op: {slug: string; semilla?: string; sinSfx?: boolean; forzar?: boolean; proyectos?: string; escribir?: boolean}): Promise<ResultadoDirector> {
	const proyectos = op.proyectos ?? DIR_PROYECTOS;
	const slug = op.slug;
	if (!esSlugValido(slug)) throw fallo('подготовить режиссуру', `"${slug}" — некорректный slug`, `используйте ${REGLA_SLUG}`, 2);
	const dir = join(proyectos, slug);
	if (!existsSync(dir)) throw fallo('подготовить режиссуру', `нет папки projects/${slug}`, 'проверьте slug', 2);
	const semilla = op.semilla ?? slug;
	const avisos: string[] = [];

	// Transcript sobre la base cortada.
	const rutaTb = join(dir, 'transcript-base.json');
	if (!existsSync(rutaTb)) throw fallo('подготовить режиссуру', `нет projects/${slug}/transcript-base.json`, `сначала запустите npx tsx tools/cuts.ts ${slug} (и утвердите текст)`, 2);
	const tb = leerJson(rutaTb, 'прочитать транскрипцию', `снова запустите cuts.ts ${slug}`) as {palabras?: Palabra[]; duracion_base_s?: number};
	const palabras = (tb.palabras ?? []).filter((p) => typeof p.t === 'string' && Number.isFinite(p.d) && Number.isFinite(p.h));
	if (palabras.length === 0) throw fallo('подготовить режиссуру', 'в транскрипции нет слов', `снова запустите cuts.ts ${slug}`, 2);

	// Duración: la de la base verificada (como armar-edl) o la de la transcripción.
	let duracion = typeof tb.duracion_base_s === 'number' ? tb.duracion_base_s : palabras.at(-1)!.h;
	const rutaManifest = join(dir, 'manifest.json');
	if (existsSync(rutaManifest)) {
		const m = leerJson(rutaManifest, 'прочитать manifest', `снова запустите base.ts ${slug}`) as {etapas?: {base?: {verificacion?: {cuadros?: number}}}};
		const cuadros = m.etapas?.base?.verificacion?.cuadros;
		if (typeof cuadros === 'number' && cuadros > 0) duracion = Math.round((cuadros / 30) * 1e6) / 1e6;
	}

	const {estilo, avisos: avisosEstilo} = leerEstiloDirector();
	avisos.push(...avisosEstilo);
	const rutaCara = join(dir, 'face.json');
	let cara: Cara | null = null;
	if (existsSync(rutaCara)) {
		const leida = leerCara(rutaCara);
		if (Math.abs(leida.duracion_s - duracion) > 2 / 30) avisos.push(`face.json длится ${leida.duracion_s} с, а база ${duracion} с: он от другой базы; запустите npx tsx tools/face.ts ${slug} --forzar (пока я не знаю, где ваша голова)`);
		else cara = leida;
	} else avisos.push(`нет face.json: я не знаю, где ваша голова; запустите npx tsx tools/face.ts ${slug} перед режиссурой (без него validate.ts оставит R1 и R4 в N/A)`);
	const rutaSubs = join(dir, 'subtitles.json');
	let franja = franjaDeEstilo(estilo);
	if (existsSync(rutaSubs)) {
		const subs = leerJson(rutaSubs, 'прочитать субтитры', `снова запустите subtitles.ts ${slug}`) as {subtitulos?: Array<{id: string; desde: number; hasta: number; palabras: Array<{i: number; t: string; d: number; h: number}>; caja?: {x: number; y: number}}>; estilo?: Record<string, unknown>};
		franja = franjaDeEdicion((subs.subtitulos ?? []) as never, {subtitulos: subs.estilo} as never, estilo.franja.margen.valor) ?? franja;
	} else avisos.push(`нет subtitles.json: беру полосу субтитров из стиля (${franja.y0}–${franja.y1})`);
	// Estilos medidos de cada capa (style/style.json → config): el layout mide las cajas con las MISMAS fuentes y
	// tamaños que dibuja el render (van en direction.json → estilos y armar-edl los pasa a la EDL).
	const estilosMedidos = estilosDeEstiloJson(idiomaDelReel(dir));
	const ctx = crearContexto({cara, estilo, franja, semilla, estilos: estilosMedidos});

	const catalogos = leerCatalogosStickers();
	avisos.push(...catalogos.avisos);
	const rutaVoc = join(RAIZ, 'library', 'vocabulary.json');
	const terminos = existsSync(rutaVoc) ? (((leerJson(rutaVoc, 'прочитать словарь', 'проверьте library/vocabulary.json') as {terminos?: unknown}).terminos as string[] | undefined) ?? []).filter((x) => typeof x === 'string') : [];

	let notas: Notas | null = null;
	const rutaNotas = join(dir, 'director-notes.json');
	if (existsSync(rutaNotas)) {
		const l = leerNotas(leerJson(rutaNotas, 'прочитать director-notes.json', 'исправьте JSON заметок'));
		if (!l.notas) throw fallo('прочитать director-notes.json', l.problemas.join('; '), 'исправьте заметки (форма описана в tools/lib/director/plan.ts → NotasEsquema)', 2, l.problemas);
		notas = l.notas;
		avisos.push(...l.avisos);
	}
	const voz = leerVoz();
	if (!voz) avisos.push(`не нашёл voice.md (${rutaVoz() ?? 'в creator.json → voz не указано, где он'}): заголовок не проверяется по списку «Запрещено»`);

	// Demo grabada para este proyecto.
	const dirDemo = join(RAIZ, 'demos', slug);
	let demo: Parameters<typeof planear>[0]['demo'] = null;
	if (existsSync(join(dirDemo, 'take.mp4'))) {
		let duracionToma = 0;
		try {
			duracionToma = Number((JSON.parse(readFileSync(join(dirDemo, 'take.json'), 'utf8')) as {duracion_s?: number}).duracion_s ?? 0);
		} catch {
			duracionToma = 0;
		}
		demo = {asset: `demos/${slug}/take.mp4`, eventos: existsSync(join(dirDemo, 'events.json')) ? `demos/${slug}/events.json` : null, duracion: duracionToma, usable: demoUsable(dirDemo), motivo: estadoRevision(dirDemo).motivo};
	}
	const dirInserts = join(dir, 'inserts');
	const insertsDisponibles = existsSync(dirInserts) ? readdirSync(dirInserts).filter((n) => !n.startsWith('.')).map((n) => `p/${slug}/inserts/${n}`) : [];

	const motor = leerPerfilMotor();
	const plan = planear({slug, semilla, palabras, duracion, ctx, estilo, catalogos, terminos, notas, voz: voz?.reglas ?? null, medio: (asset) => medioDe(asset), demo, demosDisponibles: demosGrabadas(), ritmo: motor.ritmo ?? undefined});

	// Zooms (punch-in): solo donde no hay ninguna capa encima (lib/director/zooms.ts).
	const ocupado: Array<[number, number]> = [
		...(plan.titular ? [[plan.titular.desde, plan.titular.hasta] as [number, number]] : []),
		...[...plan.tarjetas, ...plan.stickers, ...plan.inserts].map((x) => [x.desde, x.hasta] as [number, number]),
	];
	const elegidosZooms = configZooms({notas, motor: motor.zooms, medido: estilo.zooms_por_min});
	const zoomsPlan: ZoomPlaneado[] = elegidosZooms.config ? planearZooms({palabras, duracion, cara, ocupado, config: elegidosZooms.config}) : [];
	const zoomsInfo = {config: elegidosZooms.config, motivo: elegidosZooms.motivo, zooms: zoomsPlan};

	// SFX: el selector del catálogo (variado, a veces en silencio).
	let sfxResumen: Array<{id: string; tipo: string; t: number; que: string}> | null = null;
	if (!op.sinSfx) {
		const catalogo = leerCatalogo();
		const {estilo: estiloSfx, notas: notasSfx} = leerEstiloSfx();
		for (const n of notasSfx) avisos.push(`SFX: ${n}`);
		const historial = leerHistorial();
		let vozLufs: number = VOZ_LUFS_REFERENCIA.valor;
		try {
			vozLufs = medirVozLufs(`p/${slug}/base.mp4`).lufs;
		} catch {
			avisos.push(`не удалось измерить громкость голоса в базе: беру ${VOZ_LUFS_REFERENCIA.valor} LUFS (${VOZ_LUFS_REFERENCIA.fuente})`);
		}
		const eventos = [
			...plan.stickers.map((s) => ({id: s.id, tipo: 'sticker' as const, t: s.desde})),
			// Los prompts no entran al selector: llevan su tecleo (abajo).
			...plan.tarjetas.filter((s) => s.variante !== 'prompt').map((s) => ({id: s.id, tipo: 'tarjeta' as const, t: s.desde})),
			// Los memes suenan como sticker (pop corto al aparecer), no como insert (whoosh): src/style/memes.ts.
			...plan.inserts.map((s) => ({id: s.id, tipo: esMeme(s.asset) ? ('sticker' as const) : ('insert' as const), t: s.desde})),
		];
		const elecciones: Eleccion[] = eventos.length ? elegirSfx(eventos, {catalogo, estilo: estiloSfx, historial, slug, semilla, vozLufs, preferirFuente: notas?.sfx_preferir_fuente ?? null, soloFuentes: leerFuentesPermitidas()}) : [];
		const por = new Map(elecciones.map((x) => [x.id, x]));
		for (const lista of [plan.stickers, plan.tarjetas, plan.inserts]) for (const x of lista) x.sfx = por.get(x.id)?.sfx ?? null;
		sfxResumen = [...elecciones].sort((a, b) => a.t - b.t).map((x) => ({id: x.id, tipo: x.tipo, t: x.t, que: x.sfx ? `${x.categoria} · ${x.archivo_id} · ${x.sfx.ganancia_db} dB · offset ${x.sfx.offset_frames}${x.respaldo ? ' · respaldo' : ''}` : x.motivo === 'silencio-planeado' ? 'silencio (planeado)' : x.motivo}));
		// Regla del prompt: cada tarjeta "prompt" teclea con tu Foley mientras se escribe (lib/director/typing.ts).
		const tecleo = tecleoDeTarjetas(plan.tarjetas, {archivo: archivoTecleo(catalogo, leerFuentesPermitidas()), estilo: ctx.estiloTarjeta, vozLufs, nivelRelDb: estiloSfx.ganancia_db.valor[0]});
		avisos.push(...tecleo.avisos);
		for (const t of plan.tarjetas) {
			const sfx = tecleo.tecleos.get(t.id);
			if (!sfx) continue;
			t.sfx = sfx;
			sfxResumen.push({id: t.id, tipo: 'tarjeta', t: t.desde, que: `печать (prompt) · ${sfx.asset.split('/').pop()} · ${sfx.ganancia_db} dB · с 1-й буквы (+${sfx.offset_frames} кадров) · ${sfx.duracion_frames} кадров (${(sfx.duracion_frames! / 30).toFixed(2)} с, столько печатается)`});
		}
		sfxResumen.sort((a, b) => a.t - b.t);
	}

	// Música de fondo: director-notes.json → musica manda; si no, la única pista de projects/<slug>/music/.
	const musica = elegirMusica(slug, dir, notas, avisos);

	const direccion: Record<string, unknown> = {
		version: 1,
		generado_por: 'tools/director.ts',
		slug,
		semilla,
		borrador: {titular: plan.titularInfo.borrador},
		estilo_version: estilo.version,
		estilo_hash: estilo.hash,
		titular: plan.titular,
		tarjetas: plan.tarjetas,
		stickers: plan.stickers,
		inserts: plan.inserts,
		zooms: zoomsPlan.map(({motivo: _m, ...z}) => z),
		efectos: plan.efectos,
		sfx_extra: [],
		resaltar_palabras: [],
		...(musica ? {musica} : {}),
		...(estilosMedidos ? {estilos: estilosMedidos} : {}),
		ritmo: plan.ritmo,
		cerca: plan.cerca,
		avisos: [...plan.avisos, ...plan.titularInfo.avisos],
		// La base sobre la que se midieron estos tiempos: build-edl.ts no junta una dirección de otra base.
		...(existsSync(join(dir, 'base.mp4')) ? {base_huella: huellaArchivo(join(dir, 'base.mp4'))} : {}),
	};
	direccion.huella = huellaDe(direccion);

	const rutaJson = join(dir, 'direction.json');
	const rutaMd = join(dir, 'direction.md');
	let validacion: ResultadoValidacion | null = null;
	if (op.escribir !== false) {
		if (editadaAMano(rutaJson) && !op.forzar) {
			throw fallo('записать direction.json', `projects/${slug}/direction.json отредактирован вручную (его отпечаток не совпадает)`, 'перенесите эти решения в director-notes.json (они главнее черновика) или запустите с --forzar, чтобы перезаписать его', 2);
		}
		writeFileSync(rutaJson, `${JSON.stringify(direccion, null, '\t')}\n`);
		// La edición que armaría build-edl.ts, validada (sin escribir ninguna edit-vN.json).
		try {
			const edicion = armarEdicion(slug, dir);
			validacion = validarEdicion(EdicionBase.parse(edicion), proyectos === DIR_PROYECTOS ? {} : {proyectos});
		} catch (error) {
			avisos.push(`не удалось собрать монтаж для проверки: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
	const md = informeDireccion({
		slug,
		semilla,
		fecha: new Date().toISOString().slice(0, 10),
		plan,
		estilo,
		franja,
		banda: resumenBanda(ctx, duracion),
		sfx: sfxResumen,
		validacion: validacion ? {reglas: validacion.reglas, hallazgos: validacion.hallazgos, frase: fraseReglas(validacion.reglas)} : null,
		insertsDisponibles,
		prompts: momentosPrompt(palabras),
		musica,
		zooms: zoomsInfo,
		avisos,
	});
	if (op.escribir !== false) writeFileSync(rutaMd, md);
	return {plan, direccion, md, validacion, rutaJson, rutaMd};
}

async function main(): Promise<void> {
	let valores: {semilla?: string; 'sin-sfx'?: boolean; forzar?: boolean; json?: boolean; ayuda?: boolean};
	let posicionales: string[];
	try {
		({values: valores, positionals: posicionales} = parseArgs({
			allowPositionals: true,
			options: {semilla: {type: 'string'}, 'sin-sfx': {type: 'boolean', default: false}, forzar: {type: 'boolean', default: false}, json: {type: 'boolean', default: false}, ayuda: {type: 'boolean', short: 'h', default: false}},
		}));
	} catch (error) {
		const m = error instanceof Error ? /Unknown option '([^']+)'/.exec(error.message) : null;
		throw fallo('прочитать аргументы', m ? `неизвестная опция ${m[1]}` : 'аргументы не в ожидаемом виде', `используйте ${USO}`, 2, error);
	}
	if (valores.ayuda) {
		console.log(`Использование: ${USO}`);
		return;
	}
	const slug = posicionales[0];
	if (!slug) throw fallo('подготовить режиссуру', 'не указан slug', `используйте ${USO}`, 2);
	const r = await dirigir({slug, semilla: valores.semilla, sinSfx: valores['sin-sfx'], forzar: valores.forzar});
	if (valores.json) {
		console.log(JSON.stringify({direccion: r.direccion, validacion: r.validacion && {reglas: r.validacion.reglas, hallazgos: r.validacion.hallazgos}}, null, '\t'));
	} else {
		const p = r.plan;
		console.log(`Режиссура ${slug}: карточек ${p.ritmo.tarjetas} (${p.ritmo.tarjetas_por_min}/мин) · стикеров ${p.ritmo.stickers} (${p.ritmo.stickers_por_min}/мин) · вставок ${p.ritmo.inserts} · заголовок ${p.titular ? `«${p.titular.texto.replace('\n', ' / ')}»${p.titularInfo.borrador ? ' (черновик)' : ''}` : 'нет'}.`);
		if (p.cerca.activo) console.log(`  Крупный план: ваше лицо ${p.cerca.alto_cara_p50} px (p90 ваших рилсов: ${p.cerca.umbral}) · предложено демо: ${p.cerca.demos.length} в моменты действия.`);
		console.log(`  ${relative(RAIZ, r.rutaJson)} и ${relative(RAIZ, r.rutaMd)}`);
		if (r.validacion) {
			console.log(`  validate.ts: ${fraseReglas(r.validacion.reglas)}`);
			for (const h of r.validacion.hallazgos) console.log(`  - [${h.numero ?? h.regla}] ${h.donde}: ${h.detalle}`);
		}
	}
	if (r.validacion && r.validacion.hallazgos.length > 0) {
		throw fallo('подготовить режиссуру', `монтаж, который собрал бы build-edl.ts, не проходит validate.ts (FAIL: ${r.validacion.hallazgos.length})`, `посмотрите projects/${slug}/direction.md и исправьте director-notes.json`, 2);
	}
}

if (esPrincipal(import.meta.url)) void correr(main);
