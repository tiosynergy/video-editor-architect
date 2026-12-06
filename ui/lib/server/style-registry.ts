import 'server-only';
import {existsSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {insideRepo} from './root';

/**
 * The style registry has two files in style/styles/:
 * - styles.json: the shipped registry (neutral-base), tracked in git and never written by MG-Studio;
 * - styles.local.json: the author's own styles, gitignored like their folders, so a commit never publishes them.
 * Readers see both (a local entry with the same id wins); writers only touch styles.local.json.
 * Entries an older version wrote into styles.json are still read, and move to styles.local.json on the next write.
 */

export type RegistryEntry = {id: string; nombre?: string; carpeta?: string; estado?: string; desde?: string | null; referencia?: unknown; resumen?: string | null; version?: number};
export type Registry = Record<string, unknown> & {estilos: RegistryEntry[]};

const stylesDir = () => insideRepo('style', 'styles');
export const sharedRegistryPath = () => join(stylesDir(), 'styles.json');
export const localRegistryPath = () => join(stylesDir(), 'styles.local.json');

function readFile(path: string): Registry {
	const r = (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}) as Registry;
	if (!Array.isArray(r.estilos)) r.estilos = [];
	return r;
}

/** Ids of the shipped styles: entries with estado "base" in styles.json. */
function sharedIds(shared: Registry): Set<string> {
	return new Set(shared.estilos.filter((e) => e.estado === 'base').map((e) => e.id));
}

/** Both files merged: shipped entries first, then the author's; a local entry replaces a shared one with its id. */
export function readRegistry(): Registry {
	const shared = readFile(sharedRegistryPath());
	const local = readFile(localRegistryPath());
	const localIds = new Set(local.estilos.map((e) => e.id));
	return {...shared, estilos: [...shared.estilos.filter((e) => !localIds.has(e.id)), ...local.estilos]};
}

/** Saves the author's entries (everything that is not a shipped style) to styles.local.json. */
export function writeRegistry(registry: Registry): void {
	const base = sharedIds(readFile(sharedRegistryPath()));
	const path = localRegistryPath();
	const tmp = `${path}.tmp-ui`;
	writeFileSync(tmp, `${JSON.stringify({estilos: registry.estilos.filter((e) => !base.has(e.id))}, null, '\t')}\n`);
	renameSync(tmp, path);
}
