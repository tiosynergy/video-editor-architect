/**
 * Prints the EDL that `build-edl` would write right now (subtítulos + direction.json), without writing anything.
 * MG-Studio uses it to preview the director's work before a draft is rendered.
 *
 *   node node_modules/tsx/dist/cli.mjs ui/scripts/preview-edl.ts <slug>     (cwd = repository root)
 */
import {join} from 'node:path';
import {armarEdicion} from '../../tools/build-edl';
import {RAIZ} from '../../tools/lib/manifest';
import {esSlugValido} from '../../tools/lib/slug';

const slug = process.argv[2] ?? '';
if (!esSlugValido(slug)) {
	console.error(`invalid slug: ${slug}`);
	process.exit(2);
}
try {
	process.stdout.write(JSON.stringify(armarEdicion(slug, join(RAIZ, 'projects', slug))));
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(2);
}
