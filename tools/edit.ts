// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * edit.ts — /edit de punta a punta, con sus puntos de control.
 *
 *   npx tsx tools/edit.ts <crudo> [--slug s]                  1. ingesta, transcripción y propuesta de cortes → para en el TEXTO
 *   npx tsx tools/edit.ts --slug s --aprobar-texto [archivo]  2. cortes aprobados, base, cara, encuadre, subtítulos y dirección → para en la DIRECCIÓN
 *   npx tsx tools/edit.ts --slug s --borrador                 3. armar-edl, validar, borrador 720p y QA → para en la REVISIÓN
 *   npx tsx tools/edit.ts --slug s --final [--version N]      4. render final con loudness y QA final
 *   npx tsx tools/edit.ts <crudo> --todo [--slug s]           todo sin parar (texto propuesto y dirección tal cual)
 *
 * Cada etapa corre como su propia CLI (y queda en el manifest del proyecto). Este comando está excluido del
 * sandbox porque llama a whisper (GPU), Vision (cara) y Chrome (render): va SOLO en su llamada de Bash.
 * Entre el paso 2 y el 3, Claude revisa direction.md y, si quiere cambiar algo, escribe director-notes.json
 * y vuelve a correr `npx tsx tools/director.ts <slug>` antes de --borrador.
 * Tiempos por etapa: projects/<slug>/edit.json.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {parseArgs} from 'node:util';
import {correr, esPrincipal, fallo, FalloEditor, type CodigoFallo} from './lib/failure';
import {RAIZ} from './lib/manifest';
import {esSlugValido, REGLA_SLUG} from './lib/slug';
import {ingerir} from './ingest';
import {argvTsx} from './lib/tsx';
import {anclarNotasEnDisco, leerPalabrasBase} from './lib/notes-anchor';

const USO = 'npx tsx tools/edit.ts <исходник> [--slug s] | --slug s --aprobar-texto [файл] | --slug s --borrador | --slug s --final [--version N] | <исходник> --todo';

type Registro = {
	version: 1;
	slug: string;
	crudo: string | null;
	punto_de_control: 'texto' | 'direccion' | 'revision' | 'listo' | null;
	etapas: Array<{etapa: string; inicio: string; duracion_s: number; ok: boolean}>;
};

const dirDe = (slug: string) => join(RAIZ, 'projects', slug);

function leerRegistro(slug: string): Registro {
	const ruta = join(dirDe(slug), 'edit.json');
	if (existsSync(ruta)) return JSON.parse(readFileSync(ruta, 'utf8')) as Registro;
	return {version: 1, slug, crudo: null, punto_de_control: null, etapas: []};
}

function guardarRegistro(r: Registro): void {
	writeFileSync(join(dirDe(r.slug), 'edit.json'), `${JSON.stringify(r, null, '\t')}\n`);
}

/** Corre una CLI del proyecto como etapa; si falla, propaga su código con una frase clara. */
function etapa(r: Registro, nombre: string, script: string, args: string[]): void {
	const inicio = Date.now();
	console.log(`\n▶ ${nombre}`);
	const [programa, argv] = argvTsx(script, args);
	const res = spawnSync(programa, argv, {cwd: RAIZ, stdio: 'inherit', env: process.env});
	const ok = res.status === 0;
	r.etapas.push({etapa: nombre, inicio: new Date(inicio).toISOString(), duracion_s: Math.round((Date.now() - inicio) / 100) / 10, ok});
	guardarRegistro(r);
	if (!ok) {
		const codigo = ([1, 2, 3].includes(res.status ?? 1) ? res.status : 1) as CodigoFallo;
		throw fallo(`завершить этап "${nombre}"`, `${script} завершился с кодом ${res.status ?? res.signal}`, `посмотрите сообщение выше и запустите монтаж ещё раз (в MG-Studio или через edit.ts)`, codigo);
	}
}

const existe = (rel: string) => existsSync(join(RAIZ, rel));

/** Paso 1: ingesta + transcripción + propuesta de cortes. */
async function paso1(crudo: string, slugPedido: string | undefined): Promise<Registro> {
	const ing = await ingerir({ruta: crudo, slug: slugPedido});
	const r = leerRegistro(ing.slug);
	r.crudo = crudo;
	guardarRegistro(r);
	etapa(r, 'транскрипция', 'tools/transcribe.ts', [ing.slug]);
	etapa(r, 'нарезка (предложение)', 'tools/cuts.ts', [ing.slug]);
	r.punto_de_control = 'texto';
	guardarRegistro(r);
	return r;
}

/** Paso 2: texto aprobado → base → cara → encuadre → base reencuadrada → cara → subtítulos → dirección. */
function paso2(r: Registro, textoAprobado: string | null): void {
	const s = r.slug;
	if (textoAprobado) {
		// Si el texto se vuelve a aprobar (MG-Studio «Вернуться к тексту»), las notas del director se re-anclan a las palabras.
		const viejas = leerPalabrasBase(join(dirDe(s), 'transcript-base.json'));
		etapa(r, 'нарезка (утверждённый текст)', 'tools/cuts.ts', [s, '--aplicar-texto', textoAprobado]);
		if (viejas) {
			const {cambios, avisos} = anclarNotasEnDisco(dirDe(s), viejas);
			for (const c of cambios) console.log(`  заметки режиссёра: ${c}`);
			for (const a of avisos) console.error(`Предупреждение: ${a}`);
		}
	}
	const cortes = `projects/${s}/cuts.json`;
	etapa(r, 'база', 'tools/base.ts', [s, '--cortes', cortes]);
	etapa(r, 'лицо', 'tools/face.ts', [s]);
	if (existe('tools/framing.ts') && !existe('style/framing.json')) {
		console.error('Предупреждение: нет style/framing.json (цель кадрирования): продолжаю без перекадрирования. Обучите его через /learn-style.');
	} else if (existe('tools/framing.ts')) {
		// Calcula el recorte para que tu cara quede como en tus reels y, con --aplicar, rehace la base desde el original.
		etapa(r, 'кадрирование', 'tools/framing.ts', [s, '--aplicar']);
		const rutaEncuadre = join(dirDe(s), 'framing.json');
		const identidad = existsSync(rutaEncuadre) ? (JSON.parse(readFileSync(rutaEncuadre, 'utf8')) as {identidad?: boolean}).identidad !== false : true;
		if (!identidad) etapa(r, 'лицо (перекадрированная база)', 'tools/face.ts', [s]);
	}
	etapa(r, 'субтитры', 'tools/subtitles.ts', [s]);
	if (existe('tools/director.ts')) etapa(r, 'режиссура (черновик)', 'tools/director.ts', [s]);
	r.punto_de_control = 'direccion';
	guardarRegistro(r);
}

function versionMasAlta(slug: string): number {
	return Math.max(
		0,
		...readdirSync(dirDe(slug))
			.map((n) => Number(/^edit-v(\d+)\.json$/.exec(n)?.[1] ?? 0))
			.filter((n) => n > 0),
	);
}

/** Paso 3: armar la edición, validarla, borrador y QA del borrador. */
function paso3(r: Registro): number {
	const s = r.slug;
	etapa(r, 'собрать монтаж', 'tools/build-edl.ts', [s]);
	const v = versionMasAlta(s);
	etapa(r, 'проверка', 'tools/validate.ts', [`projects/${s}/edit-v${v}.json`]);
	etapa(r, 'черновик', 'tools/render.ts', [s, '--version', String(v), '--borrador']);
	etapa(r, 'QA черновика', 'tools/qa.ts', [s, '--version', String(v), '--borrador']);
	r.punto_de_control = 'revision';
	guardarRegistro(r);
	return v;
}

/** Paso 4: render final con loudness y QA final. */
function paso4(r: Registro, version: number): void {
	const s = r.slug;
	etapa(r, 'финальный рендер', 'tools/render.ts', [s, '--version', String(version)]);
	etapa(r, 'финальный QA', 'tools/qa.ts', [s, '--version', String(version)]);
	r.punto_de_control = 'listo';
	guardarRegistro(r);
}

function resumenTiempos(r: Registro): string {
	const total = r.etapas.reduce((a, e) => a + e.duracion_s, 0);
	return `этапов: ${r.etapas.length} за ${total.toFixed(1)} с (подробно в projects/${r.slug}/edit.json)`;
}

async function main(): Promise<void> {
	let v: Record<string, string | boolean | undefined>;
	let pos: string[];
	try {
		const p = parseArgs({
			allowPositionals: true,
			options: {
				slug: {type: 'string'},
				'aprobar-texto': {type: 'boolean'},
				borrador: {type: 'boolean'},
				final: {type: 'boolean'},
				todo: {type: 'boolean'},
				version: {type: 'string'},
			},
		});
		v = p.values;
		pos = p.positionals;
	} catch (error) {
		throw fallo('прочитать опции', (error as Error).message, `используйте: ${USO}`, 2);
	}
	const slug = v.slug as string | undefined;
	if (slug !== undefined && !esSlugValido(slug)) throw fallo('смонтировать', `"${slug}" — некорректный slug`, `используйте ${REGLA_SLUG}`, 2);

	if (v.todo) {
		const crudo = pos[0];
		if (!crudo) throw fallo('смонтировать', 'не указан путь к исходнику', `используйте: ${USO}`, 2);
		const r = await paso1(crudo, slug);
		paso2(r, null);
		const version = paso3(r);
		paso4(r, version);
		console.log(`\n✔ Готово: projects/${r.slug}/output/final-v${version}.mp4 · ${resumenTiempos(r)}`);
		return;
	}
	if (v['aprobar-texto']) {
		if (!slug) throw fallo('смонтировать', 'не указан --slug', `используйте: ${USO}`, 2);
		const archivo = pos[0] ?? null;
		const r = leerRegistro(slug);
		paso2(r, archivo);
		console.log(`\n⏸ Контрольная точка (режиссура): посмотрите projects/${slug}/direction.md. Чтобы что-то поменять, напишите projects/${slug}/director-notes.json и запустите npx tsx tools/director.ts ${slug}. Затем: npx tsx tools/edit.ts --slug ${slug} --borrador`);
		return;
	}
	if (v.borrador) {
		if (!slug) throw fallo('смонтировать', 'не указан --slug', `используйте: ${USO}`, 2);
		const r = leerRegistro(slug);
		const version = paso3(r);
		console.log(`\n⏸ Контрольная точка (проверка): черновик в projects/${slug}/output/draft-v${version}.mp4, контактные листы в projects/${slug}/qa/. Если всё в порядке: npx tsx tools/edit.ts --slug ${slug} --final --version ${version}`);
		return;
	}
	if (v.final) {
		if (!slug) throw fallo('смонтировать', 'не указан --slug', `используйте: ${USO}`, 2);
		const r = leerRegistro(slug);
		const version = v.version ? Number(v.version) : versionMasAlta(slug);
		if (!Number.isInteger(version) || version < 1) throw fallo('смонтировать', `версия "${v.version}" некорректна`, 'используйте --version N с целым числом', 2);
		paso4(r, version);
		console.log(`\n✔ Готово: projects/${slug}/output/final-v${version}.mp4 · ${resumenTiempos(r)}`);
		return;
	}
	const crudo = pos[0];
	if (!crudo) throw fallo('смонтировать', 'не указан путь к исходнику', `используйте: ${USO}`, 2);
	const r = await paso1(crudo, slug);
	console.log(`\n⏸ Контрольная точка (текст): посмотрите projects/${r.slug}/proposed-text.md (${relative(RAIZ, join(dirDe(r.slug), 'proposed-text.md'))}). Если утверждаете как есть: npx tsx tools/edit.ts --slug ${r.slug} --aprobar-texto; если правите: … --aprobar-texto <файл>`);
}

if (esPrincipal(import.meta.url)) {
	void correr(async () => {
		try {
			await main();
		} catch (error) {
			if (error instanceof FalloEditor) throw error;
			throw fallo('смонтировать', (error as Error).message ?? String(error), 'посмотрите сообщение и запустите снова', 1, error);
		}
	});
}
