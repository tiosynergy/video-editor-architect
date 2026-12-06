// SPDX-License-Identifier: MIT
/**
 * reel.ts: English entry point for every tool.
 *   npx tsx tools/reel.ts <command> [args] [--flags]
 *   npx tsx tools/reel.ts --help
 * Each command runs the existing script (tools/<script>.ts) with its flags translated to Spanish
 * (lib/commands.ts). Exit code is the script's own (0 ok · 1 internal · 2 input · 3 external/spend).
 */
import {spawnSync} from 'node:child_process';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {COMANDOS, ayuda, traducir} from './lib/commands.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));

function main(): number {
	const [comando, ...resto] = process.argv.slice(2);
	if (!comando || comando === '--help' || comando === '-h' || comando === 'help') {
		console.log(ayuda());
		return comando ? 0 : 2;
	}
	const t = traducir(comando, resto);
	if (!t) {
		console.error(`Unknown command "${comando}". Next step: run npx tsx tools/reel.ts --help to see the list (${Object.keys(COMANDOS).length} commands).`);
		return 2;
	}
	// Mismo Node y mismos cargadores de tsx que este proceso.
	const r = spawnSync(process.execPath, [...process.execArgv, join(AQUI, t.script), ...t.args], {stdio: 'inherit'});
	if (r.error) {
		console.error(`Could not start ${t.script}: ${r.error.message}. Next step: run npx tsx tools/${t.script} directly.`);
		return 1;
	}
	return r.status ?? 1;
}

process.exitCode = main();
