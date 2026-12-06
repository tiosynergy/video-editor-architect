// SPDX-License-Identifier: MIT
/**
 * Cómo correr una CLI del proyecto (`tsx <script>`) como proceso hijo, igual en macOS, Linux y Windows.
 *
 * `spawn('npx', …)` y `spawn('node_modules/.bin/tsx', …)` no sirven en Windows sin shell: allí son `npx.cmd` y
 * `tsx.cmd`, y Node (desde 18.20/20.12) se niega a lanzar un .cmd sin `shell: true` (EINVAL). En su lugar se lanza
 * el mismo Node que corre ahora (`process.execPath`) con el CLI de tsx del proyecto: sin shell, sin depender del PATH.
 */
import {createRequire} from 'node:module';

/** Ruta absoluta del CLI de tsx instalado en node_modules (tsx/dist/cli.mjs). */
export const TSX_CLI: string = createRequire(import.meta.url).resolve('tsx/cli');

/** [programa, argumentos] para correr `tsx <script> …args` sin shell. */
export function argvTsx(script: string, args: readonly string[] = []): [string, string[]] {
	return [process.execPath, [TSX_CLI, script, ...args]];
}
