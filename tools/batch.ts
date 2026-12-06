// SPDX-License-Identifier: MIT
/**
 * batch.ts — varios crudos de una vez (pasos de /edit para cada video de una carpeta).
 *
 *   npx tsx tools/batch.ts <carpeta> [--todo] [--prefijo tema]
 *
 * Toma los videos de <carpeta> (.mp4 .mov .m4v .mkv .webm, en orden alfabético, sin entrar a subcarpetas) y corre
 * edit.ts con cada uno, uno tras otro:
 *  - sin --todo: el paso 1 (ingesta, transcripción y propuesta de cortes) y se detiene en el TEXTO de cada uno, para
 *    que Claude los revise juntos;
 *  - con --todo: el reel completo de cada uno sin parar (texto propuesto y dirección tal cual).
 * Con --prefijo, el slug de cada uno es <prefijo>-NN; si no, el que sugiere la ingesta (fecha + nombre del archivo).
 * Si uno falla, sigue con el siguiente. Al final: un resumen y projects/_logs/lote-<fecha>.json.
 * Como edit.ts, corre fuera del sandbox (whisper, Vision y Chrome) y va SOLO en su llamada de Bash.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {correr, esPrincipal, fallo} from './lib/failure.ts';
import {DIR_PROYECTOS, RAIZ} from './lib/manifest.ts';
import {esSlugValido, REGLA_SLUG} from './lib/slug.ts';

const USO = 'npx tsx tools/batch.ts <carpeta> [--todo] [--prefijo tema]';

export const EXT_VIDEO = /\.(mp4|mov|m4v|mkv|webm)$/i;

/** Los crudos de una carpeta: solo videos, sin ocultos, en orden alfabético natural ("parte-2" antes de "parte-10"). */
export function crudosDe(nombres: readonly string[]): string[] {
	return nombres.filter((n) => !n.startsWith('.') && EXT_VIDEO.test(n)).sort((a, b) => a.localeCompare(b, undefined, {numeric: true, sensitivity: 'base'}));
}

/** Los argumentos de edit.ts para un crudo del lote. */
export function argumentosEditar(crudo: string, o: {todo: boolean; slug: string | null}): string[] {
	return [crudo, ...(o.slug ? ['--slug', o.slug] : []), ...(o.todo ? ['--todo'] : [])];
}

export type ResultadoLote = {crudo: string; slug: string | null; ok: boolean; codigo: number | null; segundos: number};

export function correrLote(o: {carpeta: string; todo: boolean; prefijo: string | null; correrUno?: (args: string[]) => number | null}): ResultadoLote[] {
	const carpeta = resolve(o.carpeta);
	if (!existsSync(carpeta) || !statSync(carpeta).isDirectory()) throw fallo('запустить пакет', `нет папки ${o.carpeta}`, `используйте ${USO}`, 2);
	if (o.prefijo !== null && !esSlugValido(`${o.prefijo}-01`)) throw fallo('запустить пакет', `"${o.prefijo}" не подходит как префикс slug`, REGLA_SLUG, 2);
	const crudos = crudosDe(readdirSync(carpeta));
	if (!crudos.length) throw fallo('запустить пакет', `в ${o.carpeta} нет видео`, 'положите туда исходники (.mp4, .mov…)', 2);
	const uno = o.correrUno ?? ((args: string[]) => spawnSync('npx', ['tsx', join('tools', 'edit.ts'), ...args], {cwd: RAIZ, stdio: 'inherit', env: process.env, shell: process.platform === 'win32'}).status);
	const salida: ResultadoLote[] = [];
	crudos.forEach((nombre, k) => {
		const slug = o.prefijo ? `${o.prefijo}-${String(k + 1).padStart(2, '0')}` : null;
		console.log(`\n■ ${k + 1}/${crudos.length}: ${nombre}${slug ? ` → ${slug}` : ''}`);
		const t0 = Date.now();
		const codigo = uno(argumentosEditar(join(carpeta, nombre), {todo: o.todo, slug}));
		salida.push({crudo: join(carpeta, nombre), slug, ok: codigo === 0, codigo, segundos: Math.round((Date.now() - t0) / 100) / 10});
	});
	return salida;
}

async function main(): Promise<void> {
	const {values, positionals} = parseArgs({allowPositionals: true, options: {todo: {type: 'boolean', default: false}, prefijo: {type: 'string'}}});
	if (!positionals[0]) throw fallo('запустить пакет', 'не указана папка', `используйте ${USO}`, 2);
	const r = correrLote({carpeta: positionals[0], todo: values.todo, prefijo: values.prefijo ?? null});
	const dirLogs = join(DIR_PROYECTOS, '_logs');
	mkdirSync(dirLogs, {recursive: true});
	const ruta = join(dirLogs, `lote-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
	writeFileSync(ruta, `${JSON.stringify({version: 1, carpeta: resolve(positionals[0]), todo: values.todo, resultados: r}, null, '\t')}\n`);
	const bien = r.filter((x) => x.ok).length;
	console.log(`\nПакет: успешно ${bien} из ${r.length}${values.todo ? '' : ' (остановлены на ТЕКСТЕ: проверьте каждый через /edit)'}.`);
	for (const x of r.filter((y) => !y.ok)) console.log(`  не удалось ${relative(RAIZ, x.crudo)} (код ${x.codigo}): посмотрите его сообщение выше и повторите отдельно через edit.ts`);
	console.log(`  ${relative(RAIZ, ruta)}`);
	if (bien < r.length) process.exitCode = 1;
}

if (esPrincipal(import.meta.url)) void correr(main);
