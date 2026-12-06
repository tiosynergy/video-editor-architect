// SPDX-License-Identifier: MIT
/**
 * Миграция данных со старых (испанских) имён папок и файлов на английские.
 *
 * В декабре 2026 папки и файлы проекта получили английские имена: proyectos/ → projects/, creador.json →
 * creator.json, estilo/ → style/, biblioteca/ → library/, edicion-vN.json → edit-vN.json и так далее. Код читает
 * только новые имена, а эта миграция один раз переносит данные автора, которых нет в git (проекты, стили, библиотеку,
 * creador.json), на новые места.
 *
 * Правила:
 * - Ничего не удаляется и не перезаписывается. Если файл с новым именем уже есть, старый остаётся на месте, и это
 *   попадает в отчёт (`conflictos`). Пустые старые папки убираются.
 * - Повторный запуск ничего не делает (идемпотентно).
 * - Внутри JSON и Markdown пути со старыми именами (`biblioteca/sfx/…`, `proyectos/<slug>/…`, id стиля
 *   `base-neutra`) переписываются на новые. Ключи JSON (`idioma`, `estilo`, `titular`…) не меняются.
 *
 * Запускается сама: из `correr()` (любой CLI в tools/), из `npm ci` (prepare-public) и при старте MG-Studio.
 * Вручную: `npx tsx tools/migrate.ts`.
 */
import {existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const RAIZ_REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Папки верхнего уровня: старое → новое. */
export const RAICES: ReadonlyArray<[string, string]> = [
	['proyectos', 'projects'],
	['entrada', 'input'],
	['referencias', 'references'],
	['estilo', 'style'],
	['biblioteca', 'library'],
	['herramientas/bin', 'tools/bin'],
	['pruebas/fixtures', 'tests/fixtures'],
];

/** Файлы верхнего уровня: старое → новое. */
export const ARCHIVOS_RAIZ: ReadonlyArray<[string, string]> = [['creador.json', 'creator.json']];

/** Имена папок внутри данных автора. */
const CARPETAS: Record<string, string> = {
	salida: 'output',
	tramos: 'segments',
	trozos: 'chunks',
	capturas: 'captures',
	musica: 'music',
	anteriores: 'previous',
	estilos: 'styles',
	fuentes: 'fonts',
	propios: 'own',
	licencias: 'licenses',
	_originales: '_originals',
	_plantilla: '_template',
	'base-neutra': 'neutral-base',
	'estilo-texto-vivo': 'live-text',
	virales: 'virals',
	tipografia: 'typography',
	mascota: 'mascot',
	mascotas: 'mascots',
};

/** Имена файлов данных: старое → новое. */
export const ARCHIVOS: Record<string, string> = {
	'creador.json': 'creator.json',
	'estilo.json': 'style.json',
	'mini-estilo.json': 'mini-style.json',
	'calibracion-alineacion.json': 'calibration-alignment.json',
	'calibracion-cortes.json': 'calibration-cuts.json',
	'calibracion-energia.json': 'calibration-energy.json',
	'calibracion-tiempos.json': 'calibration-timing.json',
	'encuadre.json': 'framing.json',
	'informe.md': 'report.md',
	'velocidad.json': 'speed.json',
	'aires.json': 'pauses.json',
	'ritmo.json': 'rhythm.json',
	'tipografia.json': 'typography.json',
	'muestra.json': 'sample.json',
	'aprender.json': 'learn.json',
	'agregado.json': 'aggregate.json',
	'revision-virales.json': 'viral-review.json',
	'pares.json': 'pairs.json',
	'seleccion.json': 'selection.json',
	'resultado.json': 'result.json',
	'ultima-corrida.json': 'last-run.json',
	'detalle.json': 'detail.json',
	'estilos.json': 'styles.json',
	'perfil.json': 'profile.json',
	'perfil.md': 'profile.md',
	'aprendizajes.md': 'learnings.md',
	'fuentes.json': 'sources.json',
	'LICENCIAS.md': 'LICENSES.md',
	'catalogo.json': 'catalog.json',
	'aprobaciones.json': 'approvals.json',
	'vocabulario.json': 'vocabulary.json',
	'historial-sfx.json': 'sfx-history.json',
	'nivel-sfx.json': 'sfx-level.json',
	'preferencias.json': 'preferences.json',
	'transcripcion.json': 'transcript.json',
	'transcripcion-base.json': 'transcript-base.json',
	'texto-propuesto.md': 'proposed-text.md',
	'texto-aprobado.txt': 'approved-text.txt',
	'texto-editado-ui.md': 'edited-text-ui.md',
	'cortes.json': 'cuts.json',
	'cara.json': 'face.json',
	'subtitulos.json': 'subtitles.json',
	'direccion.json': 'direction.json',
	'direccion.md': 'direction.md',
	'notas-director.json': 'director-notes.json',
	'reporte.json': 'report.json',
	'reporte.md': 'report.md',
	'editar.json': 'edit.json',
	'tramos.json': 'segments.json',
	'trozos.json': 'chunks.json',
	'trozos.md': 'chunks.md',
	'capas.json': 'layers.json',
	'momentos.jsonl': 'moments.jsonl',
	'eventos.json': 'events.json',
	'ocultar.json': 'hide.json',
	'pedido.json': 'request.json',
	'permiso.json': 'permission.json',
	'persona.webm': 'person.webm',
	'pie.json': 'caption.json',
	'pie.md': 'caption.md',
	'toma.json': 'take.json',
	'toma.mp4': 'take.mp4',
	'hojas.json': 'sheets.json',
	'hoja.jpg': 'sheet.jpg',
	'gancho.jpg': 'hook.jpg',
	'etiquetas-ab.png': 'labels-ab.png',
	'sitios.txt': 'sites.txt',
	'guion.json': 'script.json',
	'revision.json': 'review.json',
	'fallos.log': 'failures.log',
	'_intentos.json': '_attempts.json',
	'sincronia-base-16k.wav': 'sync-base-16k.wav',
};

/** Имена по шаблону (версии, отрезки, листы). */
const PATRONES: ReadonlyArray<[RegExp, string]> = [
	[/^edicion-v(\d+)\.json$/, 'edit-v$1.json'],
	[/^borrador-v(\d+)((?:-4k)?\.mp4)$/, 'draft-v$1$2'],
	[/^tramo-(\d+)\.clave$/, 'segment-$1.key'],
	[/^tramo-(\d+)\.(\w+)$/, 'segment-$1.$2'],
	[/^hoja-(\d+)\.(jpg|png)$/, 'sheet-$1.$2'],
	[/^(?:texto-propuesto|proposed-text)\.editado-(\d+)\.md$/, 'proposed-text.edited-$1.md'],
	[/^portada-v(\d+)\.jpg$/, 'cover-v$1.jpg'],
	[/^portada-v(\d+)-cuadricula\.jpg$/, 'cover-v$1-grid.jpg'],
	[/^sincronia-(\w+)-16k\.wav$/, 'sync-$1-16k.wav'],
	[/^notas-director\.estilo-texto-vivo\.json$/, 'director-notes.live-text.json'],
	[/^notas-director\.(.+)\.json$/, 'director-notes.$1.json'],
	[/^(.+)\.clave$/, '$1.key'],
];

/** Новое имя файла или папки (то же имя, если менять нечего). */
export function nombreNuevo(nombre: string, esCarpeta: boolean): string {
	if (esCarpeta) return CARPETAS[nombre] ?? nombre;
	if (ARCHIVOS[nombre]) return ARCHIVOS[nombre];
	for (const [re, a] of PATRONES) if (re.test(nombre)) return nombre.replace(re, a);
	return nombre;
}

/** Пути в тексте: старые сегменты → новые (только то, что выглядит как путь со «/»). */
const SEGMENTOS: Record<string, string> = {
	proyectos: 'projects',
	entrada: 'input',
	referencias: 'references',
	estilo: 'style',
	biblioteca: 'library',
	herramientas: 'tools',
	...CARPETAS,
};
const RUTA = /(?<![\w:@/.\-])((?:[\w.\-<>{}$*~]+\/)+[\w.\-<>{}$*~]*)/g;
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NOMBRES_ARCHIVO = new RegExp(`(?<![\\w.\\-])(${Object.keys(ARCHIVOS).sort((a, b) => b.length - a.length).map(escapar).join('|')})(?![\\w\\-])`, 'g');

/** Переписывает в тексте пути и имена файлов со старыми именами. Ключи JSON не трогает. */
export function reescribirTexto(texto: string): string {
	let t = texto.replace(RUTA, (m) => {
		if (m.includes('://')) return m;
		const partes = m.split('/');
		return partes.map((s, i) => (i === partes.length - 1 ? (s ? nombreNuevo(s, !s.includes('.')) : s) : SEGMENTOS[s] ?? s)).join('/');
	});
	t = t.replace(NOMBRES_ARCHIVO, (m) => ARCHIVOS[m]);
	t = t
		.replace(/(?<![\w-])edicion-v(?=\d|N|<)/g, 'edit-v')
		.replace(/(?<![\w-])borrador-v(?=\d|N|<)/g, 'draft-v')
		.replace(/(?<![\w-])notas-director\.estilo-texto-vivo\.json/g, 'director-notes.live-text.json')
		.replace(/(?<![\w-])base-neutra(?![\w-])/g, 'neutral-base')
		.replace(/(?<![\w-])estilo-texto-vivo(?![\w-])/g, 'live-text')
		.replace(/(?<![\w-])_plantilla(?![\w-])/g, '_template');
	return t;
}

export type InformeMigracion = {movidos: string[]; reescritos: string[]; conflictos: string[]};

const esCarpeta = (ruta: string): boolean => {
	try {
		return statSync(ruta).isDirectory();
	} catch {
		return false;
	}
};

function quitarVacias(dir: string): void {
	if (!esCarpeta(dir)) return;
	for (const e of readdirSync(dir)) quitarVacias(join(dir, e));
	try {
		if (readdirSync(dir).length === 0) rmdirSync(dir);
	} catch {
		// Занята (Windows) или не пустая: остаётся.
	}
}

/** Переносит дерево `origen` в `destino`, переименовывая каждое имя. Ничего не перезаписывает. */
function moverArbol(origen: string, destino: string, raiz: string, inf: InformeMigracion): void {
	if (!existsSync(origen)) return;
	if (!esCarpeta(origen)) {
		if (existsSync(destino)) {
			if (resolve(origen) !== resolve(destino)) inf.conflictos.push(relative(raiz, origen));
			return;
		}
		mkdirSync(dirname(destino), {recursive: true});
		try {
			renameSync(origen, destino);
			inf.movidos.push(`${relative(raiz, origen)} → ${relative(raiz, destino)}`);
		} catch {
			inf.conflictos.push(relative(raiz, origen));
		}
		return;
	}
	for (const e of readdirSync(origen, {withFileTypes: true})) {
		const dir = e.isDirectory();
		moverArbol(join(origen, e.name), join(destino, nombreNuevo(e.name, dir)), raiz, inf);
	}
}

/** Переписывает пути в JSON/Markdown/текстах внутри `dir` (рекурсивно). */
function reescribirArbol(dir: string, raiz: string, inf: InformeMigracion): void {
	if (!esCarpeta(dir)) return;
	for (const e of readdirSync(dir, {withFileTypes: true})) {
		const ruta = join(dir, e.name);
		if (e.isDirectory()) {
			if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
			reescribirArbol(ruta, raiz, inf);
		} else if (/\.(json|jsonl|md|txt)$/.test(e.name)) {
			reescribirArchivo(ruta, raiz, inf);
		}
	}
}

function reescribirArchivo(ruta: string, raiz: string, inf: InformeMigracion): void {
	let texto: string;
	try {
		if (statSync(ruta).size > 50_000_000) return;
		texto = readFileSync(ruta, 'utf8');
	} catch {
		return;
	}
	const nuevo = reescribirTexto(texto);
	if (nuevo !== texto) {
		writeFileSync(ruta, nuevo);
		inf.reescritos.push(relative(raiz, ruta));
	}
}

/** Есть ли что переносить (быстрая проверка без записи). */
export function hayLegado(raiz = RAIZ_REPO): boolean {
	return [...RAICES.map(([o]) => o), ...ARCHIVOS_RAIZ.map(([o]) => o)].some((o) => existsSync(join(raiz, o)));
}

/**
 * Переносит данные со старых имён на новые. Повторный запуск ничего не делает.
 * Пути внутри уже перенесённых файлов переписываются только при первом переносе (когда было что переносить).
 */
export function migrarNombres(raiz = RAIZ_REPO): InformeMigracion {
	const inf: InformeMigracion = {movidos: [], reescritos: [], conflictos: []};
	if (!hayLegado(raiz)) return inf;
	for (const [o, n] of ARCHIVOS_RAIZ) moverArbol(join(raiz, o), join(raiz, n), raiz, inf);
	for (const [o, n] of RAICES) {
		if (o === 'proyectos' && esCarpeta(join(raiz, o))) {
			// Имена проектов (slug) не переводятся: только то, что внутри.
			for (const e of readdirSync(join(raiz, o))) moverArbol(join(raiz, o, e), join(raiz, n, e === 'fallos.log' ? 'failures.log' : e), raiz, inf);
		} else moverArbol(join(raiz, o), join(raiz, n), raiz, inf);
		quitarVacias(join(raiz, o));
	}
	// Внутри новых папок тоже могли остаться старые имена (например, проект, скопированный вручную).
	for (const n of ['projects', 'style', 'library']) {
		const dir = join(raiz, n);
		if (esCarpeta(dir)) {
			const tmp: InformeMigracion = {movidos: [], reescritos: [], conflictos: []};
			if (n === 'projects') {
				for (const e of readdirSync(dir, {withFileTypes: true})) if (e.isDirectory()) renombrarDentro(join(dir, e.name), raiz, tmp);
			} else renombrarDentro(dir, raiz, tmp);
			inf.movidos.push(...tmp.movidos);
			inf.conflictos.push(...tmp.conflictos);
		}
	}
	for (const n of ['projects', 'style', 'library']) reescribirArbol(join(raiz, n), raiz, inf);
	if (existsSync(join(raiz, 'creator.json'))) reescribirArchivo(join(raiz, 'creator.json'), raiz, inf);
	for (const p of ['herramientas', 'pruebas']) quitarVacias(join(raiz, p));
	return inf;
}

/** Переименовывает старые имена внутри уже новой папки (на месте). */
function renombrarDentro(dir: string, raiz: string, inf: InformeMigracion): void {
	for (const e of readdirSync(dir, {withFileTypes: true})) {
		const ruta = join(dir, e.name);
		const dirE = e.isDirectory();
		const nuevo = nombreNuevo(e.name, dirE);
		if (nuevo !== e.name) {
			moverArbol(ruta, join(dir, nuevo), raiz, inf);
			quitarVacias(ruta);
		}
		const actual = nuevo !== e.name && existsSync(join(dir, nuevo)) ? join(dir, nuevo) : ruta;
		if (dirE && esCarpeta(actual) && e.name !== 'node_modules') renombrarDentro(actual, raiz, inf);
	}
}

/** Короткий отчёт по-русски (пусто, если ничего не произошло). */
export function resumenMigracion(inf: InformeMigracion): string {
	if (!inf.movidos.length && !inf.reescritos.length && !inf.conflictos.length) return '';
	const l = [`Перенёс данные на новые английские имена: файлов перенесено ${inf.movidos.length}, путей переписано в ${inf.reescritos.length} файлах.`];
	if (inf.conflictos.length) {
		l.push(`Не тронуты (файл с новым именем уже есть, старый оставлен на месте): ${inf.conflictos.length}.`);
		for (const c of inf.conflictos.slice(0, 10)) l.push(`  · ${c}`);
		if (inf.conflictos.length > 10) l.push(`  · …и ещё ${inf.conflictos.length - 10}`);
	}
	return l.join('\n');
}

let hecho = false;

/** Один раз за процесс, тихо, если переносить нечего. Ошибка миграции не мешает инструменту. */
export function migrarSiHaceFalta(raiz = RAIZ_REPO, log: (s: string) => void = (s) => console.error(s)): void {
	if (hecho || process.env.VITEST || process.env.EDITOR_SIN_MIGRAR) return;
	hecho = true;
	try {
		if (!hayLegado(raiz)) return;
		const r = resumenMigracion(migrarNombres(raiz));
		if (r) log(r);
	} catch (error) {
		log(`Не получилось перенести данные на новые имена: ${error instanceof Error ? error.message : String(error)}. Следующий шаг: запустите npx tsx tools/migrate.ts.`);
	}
}
