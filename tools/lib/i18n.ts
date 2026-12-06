// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * Idioma de los mensajes al usuario (es/en/ru).
 *
 * El idioma sale de `creator.json` → `idioma` (contrato compartido de `tools/lib/creator.ts`; misma ruta,
 * `rutaCreador()`). Si no hay creator.json, o no dice nada válido, se usa español: así la salida es idéntica
 * a la de siempre.
 *
 * Orden: idioma fijado con `fijarIdioma()` (pruebas) > `EDITOR_IDIOMA` (entorno; CI y pruebas) > `creator.json` → `idioma` > 'ru'.
 *
 * No usa `leerCreador()` a propósito: si creator.json está mal, leerCreador lanza un fallo, y failure.ts traduce su
 * mensaje con este módulo (se llamarían en círculo). Aquí solo se lee `idioma`, tolerante a un archivo roto.
 *
 * Solo se traducen prefijos, resúmenes y encabezados (failure.ts, validate.ts y report.ts). El detalle que arma
 * cada herramienta sigue en su idioma.
 */
import {existsSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {ARCHIVO_CREADOR, rutaCreador} from './creator.ts';

export const IDIOMAS = ['es', 'en', 'ru'] as const;
export type Idioma = (typeof IDIOMAS)[number];

/**
 * Idioma por defecto de este fork: ruso. Los textos de detalle de las herramientas están escritos en ruso, así que
 * el marco ("Не получилось …") también va en ruso cuando creator.json no dice nada.
 */
export const IDIOMA_POR_DEFECTO: Idioma = 'ru';

export const esIdioma = (x: unknown): x is Idioma => typeof x === 'string' && (IDIOMAS as readonly string[]).includes(x);

const ES = {
	// failure.ts
	'fallo.mensaje': 'No pude {que}: {porque}. Siguiente paso: {paso}.',
	'fallo.interno': 'No pude terminar: {motivo}. Siguiente paso: revisa projects/_logs/failures.log y avísame.',
	'fallo.codigo.1': 'fallo interno',
	'fallo.codigo.2': 'entrada inválida o falta algo tuyo',
	'fallo.codigo.3': 'servicio externo, llave, cuota o gasto sin tu sí',
	'fallo.paso.reintentar': 'vuelve a correr el mismo comando',
	'fallo.paso.revisar_ruta': 'revisa la ruta del archivo',
	'fallo.paso.doctor': 'corre npx tsx tools/doctor.ts y sigue lo que diga',
	'fallo.paso.llave': 'agrega la llave en ~/.config/claude-editor/.env (la escribes tú) y revisa con npx tsx tools/doctor.ts',
	'fallo.paso.si_gasto': 'di cuánto cuesta y, con un sí en el mismo turno, vuelve a correr con --si-gasto=<monto>',
	'fallo.paso.cuota': 'espera a que se renueve la cuota del servicio o revisa tu plan',
	// validate.ts
	'validar.frase': 'cumple {cumple} de {total} reglas ({na} N/A)',
	'validar.problemas': '✖ {ruta}: {n} problema(s)',
	'validar.valida': '✔ {ruta}: válida · {frase}',
	'validar.que': 'validar',
	'validar.que_edicion': 'validar la edición',
	'validar.sin_ruta': 'falta la ruta de la EDL',
	'validar.sin_ruta.paso': 'corre npx tsx tools/validate.ts projects/<slug>/edit-vN.json',
	'validar.no_existe': 'no existe {ruta}',
	'validar.no_json': '{ruta} no es JSON válido',
	'validar.no_json.paso': 'corrige el JSON y vuelve a validar',
	'validar.reglas_fallan': '{n} regla(s) no se cumplen',
	'validar.reglas_fallan.paso': 'corrige los puntos de arriba y vuelve a validar',
	// report.ts
	'reporte.conteo': 'cumple {cumple} de {total} checks ({na} N/A)',
	'reporte.nivel.bloqueante': 'Lo que impide subir',
	'reporte.nivel.gasto': 'Lo que gasta',
	'reporte.nivel.estetico': 'Lo estético',
	'reporte.estado.PASA': '**PASA**',
	'reporte.estado.FALLA': '**FALLA**',
	'reporte.estado.N/A': 'N/A',
	'reporte.titulo': '# Reporte — {slug}',
	'reporte.actualizado': 'Actualizado: {fecha}. Lo genera `tools/lib/report.ts` desde `report.json`: no lo edites a mano.',
	'reporte.nota': 'Cada número lleva su N y su fuente; lo que no se midió queda N/A con su nota. "Cumple X de Y" cuenta solo los checks medidos.',
	'reporte.sin_resultados': 'Todavía no hay resultados de render ni de QA.',
	'reporte.mas_reciente': ' (la más reciente)',
	'reporte.generado': 'Generado: {fecha}. {conteo}.',
	'reporte.tabla_checks': '| Check | Estado | Valor | Criterio | N | Fuente | Nota |',
	'reporte.tabla_etapa': '| Etapa | Tiempo |',
	'reporte.total': '| **total** | **{tiempo}** |',
	'reporte.tiempos': '## Tiempos por etapa (manifest.json)',
	'reporte.tabla_tiempos': '| Etapa | Tiempo | Detalle |',
} as const;

export type Clave = keyof typeof ES;

const EN: Record<Clave, string> = {
	'fallo.mensaje': "Couldn't {que}: {porque}. Next step: {paso}.",
	'fallo.interno': "Couldn't finish: {motivo}. Next step: check projects/_logs/failures.log and tell me.",
	'fallo.codigo.1': 'internal error',
	'fallo.codigo.2': 'invalid input or something missing from you',
	'fallo.codigo.3': 'external service, key, quota or spending without your yes',
	'fallo.paso.reintentar': 'run the same command again',
	'fallo.paso.revisar_ruta': 'check the file path',
	'fallo.paso.doctor': 'run npx tsx tools/doctor.ts and follow what it says',
	'fallo.paso.llave': 'add the key to ~/.config/claude-editor/.env (you write it yourself) and check with npx tsx tools/doctor.ts',
	'fallo.paso.si_gasto': 'say how much it costs and, with a yes in the same turn, run it again with --si-gasto=<amount>',
	'fallo.paso.cuota': "wait for the service quota to reset or check your plan",
	'validar.frase': 'passes {cumple} of {total} rules ({na} N/A)',
	'validar.problemas': '✖ {ruta}: {n} problem(s)',
	'validar.valida': '✔ {ruta}: valid · {frase}',
	'validar.que': 'validate',
	'validar.que_edicion': 'validate the edit',
	'validar.sin_ruta': 'the EDL path is missing',
	'validar.sin_ruta.paso': 'run npx tsx tools/validate.ts projects/<slug>/edit-vN.json',
	'validar.no_existe': '{ruta} does not exist',
	'validar.no_json': '{ruta} is not valid JSON',
	'validar.no_json.paso': 'fix the JSON and validate again',
	'validar.reglas_fallan': '{n} rule(s) not met',
	'validar.reglas_fallan.paso': 'fix the points above and validate again',
	'reporte.conteo': 'passes {cumple} of {total} checks ({na} N/A)',
	'reporte.nivel.bloqueante': 'What blocks publishing',
	'reporte.nivel.gasto': 'What costs money',
	'reporte.nivel.estetico': 'Look and feel',
	'reporte.estado.PASA': '**PASS**',
	'reporte.estado.FALLA': '**FAIL**',
	'reporte.estado.N/A': 'N/A',
	'reporte.titulo': '# Report — {slug}',
	'reporte.actualizado': 'Updated: {fecha}. Generated by `tools/lib/report.ts` from `report.json`: do not edit it by hand.',
	'reporte.nota': 'Every number carries its N and its source; anything not measured is N/A with a note. "Passes X of Y" counts only measured checks.',
	'reporte.sin_resultados': 'No render or QA results yet.',
	'reporte.mas_reciente': ' (latest)',
	'reporte.generado': 'Generated: {fecha}. {conteo}.',
	'reporte.tabla_checks': '| Check | Status | Value | Criterion | N | Source | Note |',
	'reporte.tabla_etapa': '| Stage | Time |',
	'reporte.total': '| **total** | **{tiempo}** |',
	'reporte.tiempos': '## Time per stage (manifest.json)',
	'reporte.tabla_tiempos': '| Stage | Time | Detail |',
};

const RU: Record<Clave, string> = {
	'fallo.mensaje': 'Не получилось {que}: {porque}. Следующий шаг: {paso}.',
	'fallo.interno': 'Не получилось закончить: {motivo}. Следующий шаг: посмотрите projects/_logs/failures.log и напишите мне.',
	'fallo.codigo.1': 'внутренняя ошибка',
	'fallo.codigo.2': 'неверные входные данные или чего-то не хватает',
	'fallo.codigo.3': 'внешний сервис, ключ, квота или расход без вашего «да»',
	'fallo.paso.reintentar': 'запустите ту же команду ещё раз',
	'fallo.paso.revisar_ruta': 'проверьте путь к файлу',
	'fallo.paso.doctor': 'запустите npx tsx tools/doctor.ts и сделайте то, что он скажет',
	'fallo.paso.llave': 'добавьте ключ в ~/.config/claude-editor/.env (его пишете вы сами) и проверьте через npx tsx tools/doctor.ts',
	'fallo.paso.si_gasto': 'скажите, сколько это стоит, и после «да» в том же сообщении запустите снова с --si-gasto=<сумма>',
	'fallo.paso.cuota': 'подождите, пока квота сервиса обновится, или проверьте свой тариф',
	'validar.frase': 'выполнено {cumple} из {total} правил ({na} N/A)',
	'validar.problemas': '✖ {ruta}: проблем: {n}',
	'validar.valida': '✔ {ruta}: корректно · {frase}',
	'validar.que': 'проверить',
	'validar.que_edicion': 'проверить монтаж',
	'validar.sin_ruta': 'не указан путь к EDL',
	'validar.sin_ruta.paso': 'запустите npx tsx tools/validate.ts projects/<slug>/edit-vN.json',
	'validar.no_existe': '{ruta} не существует',
	'validar.no_json': '{ruta} — некорректный JSON',
	'validar.no_json.paso': 'исправьте JSON и проверьте снова',
	'validar.reglas_fallan': 'не выполнено правил: {n}',
	'validar.reglas_fallan.paso': 'исправьте пункты выше и проверьте снова',
	'reporte.conteo': 'выполнено {cumple} из {total} проверок ({na} N/A)',
	'reporte.nivel.bloqueante': 'Что мешает публикации',
	'reporte.nivel.gasto': 'Что стоит денег',
	'reporte.nivel.estetico': 'Внешний вид',
	'reporte.estado.PASA': '**ОК**',
	'reporte.estado.FALLA': '**ОШИБКА**',
	'reporte.estado.N/A': 'N/A',
	'reporte.titulo': '# Отчёт — {slug}',
	'reporte.actualizado': 'Обновлено: {fecha}. Создаётся `tools/lib/report.ts` из `report.json`: не редактируйте вручную.',
	'reporte.nota': 'У каждого числа есть N и источник; то, что не измерено, помечено N/A с пояснением. «Выполнено X из Y» считает только измеренные проверки.',
	'reporte.sin_resultados': 'Пока нет результатов рендера и QA.',
	'reporte.mas_reciente': ' (последняя)',
	'reporte.generado': 'Создано: {fecha}. {conteo}.',
	'reporte.tabla_checks': '| Проверка | Статус | Значение | Критерий | N | Источник | Примечание |',
	'reporte.tabla_etapa': '| Этап | Время |',
	'reporte.total': '| **итого** | **{tiempo}** |',
	'reporte.tiempos': '## Время по этапам (manifest.json)',
	'reporte.tabla_tiempos': '| Этап | Время | Подробности |',
};

const DICCIONARIOS: Record<Idioma, Record<Clave, string>> = {es: ES, en: EN, ru: RU};

// ───────────────────────── de dónde sale el idioma ─────────────────────────

let fijado: Idioma | null = null;

/** Fija el idioma (pruebas o un CLI con --idioma). `null` vuelve a leerlo de creator.json. */
export function fijarIdioma(i: Idioma | null): void {
	fijado = i;
}

let cache: {ruta: string; mtimeMs: number; size: number; idioma: Idioma | null} | null = null;

/** Lee `idioma` de un creator.json; null si no existe, no es JSON o no trae un idioma válido. */
export function leerIdiomaDe(ruta: string): Idioma | null {
	try {
		if (!existsSync(ruta)) return null;
		const {mtimeMs, size} = statSync(ruta);
		if (cache && cache.ruta === ruta && cache.mtimeMs === mtimeMs && cache.size === size) return cache.idioma;
		const datos = JSON.parse(readFileSync(ruta, 'utf8')) as {idioma?: unknown};
		const idioma = esIdioma(datos?.idioma) ? datos.idioma : null;
		cache = {ruta, mtimeMs, size, idioma};
		return idioma;
	} catch {
		return null;
	}
}

/** Idioma del creador: 'ru' por defecto. `raiz` cambia la carpeta donde se busca creator.json (pruebas). */
export function idioma(raiz?: string): Idioma {
	if (fijado) return fijado;
	const delEntorno = process.env.EDITOR_IDIOMA?.trim();
	if (esIdioma(delEntorno)) return delEntorno;
	return leerIdiomaDe(raiz ? join(raiz, ARCHIVO_CREADOR) : rutaCreador()) ?? IDIOMA_POR_DEFECTO;
}

/** Texto de una clave con sus {variables}. Una variable que falta se deja tal cual ({x}). */
export function t(clave: Clave, vars?: Record<string, string | number>, en?: Idioma): string {
	const plantilla = DICCIONARIOS[en ?? idioma()][clave] ?? ES[clave];
	if (!vars) return plantilla;
	return plantilla.replace(/\{([a-z_]+)\}/gi, (todo, nombre: string) => (nombre in vars ? String(vars[nombre]) : todo));
}

/** Todas las claves (para pruebas: ningún idioma se queda sin traducir). */
export const CLAVES = Object.keys(ES) as Clave[];
export const diccionario = (i: Idioma): Readonly<Record<Clave, string>> => DICCIONARIOS[i];
