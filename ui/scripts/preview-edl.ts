/**
 * Prints the EDL that `build-edl` would write right now (subtítulos + direccion.json), without writing anything.
 * RadFlow Studio uses it to preview the director's work before a draft is rendered.
 *
 *   node node_modules/tsx/dist/cli.mjs ui/scripts/preview-edl.ts <slug>     (cwd = repository root)
 */
import {join} from 'node:path';
import {armarEdicion} from '../../herramientas/armar-edl';
import {RAIZ} from '../../herramientas/lib/manifest';

const slug = process.argv[2] ?? '';
if (!/^[a-z0-9_][a-z0-9_-]{0,79}$/.test(slug)) {
	console.error(`invalid slug: ${slug}`);
	process.exit(2);
}
try {
	process.stdout.write(JSON.stringify(armarEdicion(slug, join(RAIZ, 'proyectos', slug))));
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(2);
}
