// SPDX-License-Identifier: MIT
/**
 * migrate.ts — переносит данные автора со старых испанских имён на английские (proyectos/ → projects/,
 * creador.json → creator.json, estilo/ → style/, biblioteca/ → library/, edicion-vN.json → edit-vN.json…).
 *
 *   npx tsx tools/migrate.ts [--json]
 *
 * Обычно запускать не нужно: любой инструмент делает это сам при первом запуске. Ничего не удаляет и не
 * перезаписывает; повторный запуск ничего не делает. Подробности: tools/lib/migrate.ts.
 */
import {correr, esPrincipal} from './lib/failure.ts';
import {hayLegado, migrarNombres, RAIZ_REPO, resumenMigracion} from './lib/migrate.ts';

if (esPrincipal(import.meta.url)) {
	process.env.EDITOR_SIN_MIGRAR = '1'; // correr() не должен запускать её второй раз
	void correr(() => {
		const habia = hayLegado(RAIZ_REPO);
		const inf = migrarNombres(RAIZ_REPO);
		if (process.argv.includes('--json')) {
			console.log(JSON.stringify(inf, null, 2));
			return;
		}
		console.log(habia ? resumenMigracion(inf) || 'Переносить было нечего.' : 'Старых имён нет: переносить нечего.');
	});
}
