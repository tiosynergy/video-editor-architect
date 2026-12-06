// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * Candado de gasto para scripts (reglas 2 y 3 de la casa).
 *
 * Todo script que gaste dinero o créditos (Gemini, Apify…) llama a `exigirSiGasto(process.argv, …)`
 * al principio de su `main`, ANTES de cualquier llamada de red. Solo sigue si en la línea de comandos viene
 * `--si-gasto=<monto en USD>` y ese monto cubre el estimado. El monto sale de tu "sí" en el chat:
 * primero te digo cuánto cuesta y después corro el comando con ese número.
 *
 * Códigos de salida:
 *   3  falta tu sí o lo que aprobaste no alcanza
 *   2  la bandera viene mal escrita (vacía, con $ o comas, repetida…)
 *   1  el script pasó un estimado roto (NaN, negativo, infinito): sin estimado válido no se gasta nada
 */
import {fallo} from './failure.ts';

const BANDERA = '--si-gasto';
const EJEMPLO = `${BANDERA}=0.05`;

/** Solo dígitos y punto decimal: nada de $, comas, signos, exponentes ni Infinity. */
const MONTO_VALIDO = /^(?:\d+(?:\.\d+)?|\.\d+)$/;

/** Margen para errores de punto flotante (0.1 + 0.2 da 0.30000000000000004); queda muy por debajo de un centavo. */
const TOLERANCIA_USD = 1e-9;

export type OpcionesGasto = {
	/** Servicio que cobra, tal como lo vas a leer en el mensaje (por ejemplo 'Gemini' o 'Apify'). */
	servicio: string;
	/** Costo estimado de esta corrida, en dólares. */
	estimadoUsd: number;
};

/**
 * Lee `--si-gasto=<monto>` de argv (sirve `process.argv` completo o ya recortado).
 * Devuelve el monto aprobado en USD, o null si la bandera no viene.
 * Lo que va después de `--` son datos y no opciones, así que ahí no se busca.
 * Si la bandera viene mal escrita lanza un FalloEditor con código 2.
 */
export function parsearSiGasto(argv: readonly string[]): number | null {
	const valores: string[] = [];
	for (const arg of argv) {
		if (arg === '--') break;
		if (arg === BANDERA) {
			throw fallo(`прочитать ${BANDERA}`, 'указан без суммы', `пишите слитно со знаком равенства, например ${EJEMPLO}`, 2);
		}
		if (arg.startsWith(`${BANDERA}=`)) valores.push(arg.slice(BANDERA.length + 1));
	}
	if (valores.length === 0) return null;
	if (valores.length > 1) {
		throw fallo(
			`прочитать ${BANDERA}`,
			`указан ${valores.length} раз(а), и непонятно, какой действует`,
			`оставьте один раз, например ${EJEMPLO}`,
			2,
		);
	}
	const texto = valores[0];
	// Number() de un número enorme da Infinity: también se rechaza, sería un sí sin tope.
	const monto = MONTO_VALIDO.test(texto) ? Number(texto) : Number.NaN;
	if (!Number.isFinite(monto)) {
		const porque = texto === '' ? 'viene sin monto' : `«${mostrar(texto)}» no es un monto en dólares`;
		throw fallo(`прочитать ${BANDERA}`, porque, `пишите только цифрами с точкой, например ${EJEMPLO}`, 2);
	}
	return monto;
}

/**
 * El candado: lanza un FalloEditor con código 3 si no aprobaste el gasto o si lo aprobado no cubre el estimado.
 * Es síncrona a propósito: llámala antes del primer `await` que toque la red.
 * Devuelve el monto que aprobaste, que sirve de tope durante la corrida.
 */
export function exigirSiGasto(argv: readonly string[], opciones: OpcionesGasto): number {
	const servicio = revisarServicio(opciones?.servicio);
	const estimado = revisarEstimado(opciones?.estimadoUsd, servicio);
	const aprobado = parsearSiGasto(argv);
	const pedir = montoParaAprobar(estimado);
	const siguientePaso = `скажите «да» на US$${pedir}, и я запущу с ${BANDERA}=${pedir}`;
	if (aprobado === null) {
		throw fallo(
			`использовать ${servicio}`,
			`ожидаемый расход US$${formatearUsd(estimado)}, а вашего «да» нет (нет ${BANDERA})`,
			siguientePaso,
			3,
			{servicio, estimadoUsd: estimado},
		);
	}
	if (aprobado + TOLERANCIA_USD < estimado) {
		throw fallo(
			`использовать ${servicio}`,
			`ожидаемый расход US$${formatearUsd(estimado)}, а вы одобрили только US$${formatearUsd(aprobado)}`,
			siguientePaso,
			3,
			{servicio, estimadoUsd: estimado, aprobadoUsd: aprobado},
		);
	}
	return aprobado;
}

/**
 * Monto que te pido aprobar para un estimado: centavos redondeados hacia arriba
 * (mínimo US$0.01 si cuesta algo), como texto listo para `--si-gasto=`.
 * Ese monto siempre pasa el candado con el mismo estimado.
 */
export function montoParaAprobar(estimadoUsd: number): string {
	const estimado = revisarEstimado(estimadoUsd);
	const centavos = Math.ceil(estimado * 100 - TOLERANCIA_USD * 100);
	const minimo = estimado > TOLERANCIA_USD ? 1 : 0;
	return (Math.max(minimo, centavos) / 100).toFixed(2);
}

function revisarServicio(servicio: unknown): string {
	if (typeof servicio !== 'string' || servicio.trim() === '') {
		throw fallo(
			'проверить расход',
			'скрипт не сказал, какой сервис берёт деньги',
			'передайте exigirSiGasto название сервиса, например Gemini или Apify',
			1,
		);
	}
	return servicio.trim();
}

function revisarEstimado(estimado: unknown, servicio = 'este servicio'): number {
	if (typeof estimado !== 'number' || !Number.isFinite(estimado) || estimado < 0) {
		throw fallo(
			`посчитать расход на ${servicio}`,
			`оценка (${String(estimado)}) — некорректная сумма в долларах`,
			'исправьте расчёт стоимости в скрипте: без корректной оценки я ничего не трачу',
			1,
		);
	}
	return estimado;
}

/** Centavos exactos con 2 decimales (1.90); fracciones de centavo con hasta 6 (0.0026). */
function formatearUsd(monto: number): string {
	const centavos = monto * 100;
	if (Math.abs(centavos - Math.round(centavos)) < 1e-6) return (Math.round(centavos) / 100).toFixed(2);
	const texto = monto.toFixed(6).replace(/0+$/, '');
	return texto.endsWith('.') ? `${texto}00` : texto;
}

/** Lo que escribiste en la bandera, corto y sin caracteres raros, para citarlo en el mensaje. */
function mostrar(texto: string): string {
	const limpio = texto.replace(/[^\x20-\x7E]/g, '?');
	return limpio.length > 20 ? `${limpio.slice(0, 20)}…` : limpio;
}
