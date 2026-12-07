import 'server-only';
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {isAbsolute, relative, resolve, sep} from 'node:path';
import {esSlugValido} from '../../../tools/lib/slug.ts';

/**
 * Repository root (the folder that holds tools/, projects/, creator.json).
 * By default ui/ lives inside the repository, so the root is one level up. REEL_ROOT overrides it.
 */
export function repoRoot(): string {
	const fromEnv = process.env.REEL_ROOT;
	const root = resolve(fromEnv && fromEnv.length > 0 ? fromEnv : resolve(process.cwd(), '..'));
	migrateOnce(root);
	return root;
}

/** Old Spanish names that tools/migrate.ts moves to the English ones (proyectos/ → projects/…). */
const LEGACY = ['proyectos', 'creador.json', 'estilo', 'biblioteca', 'entrada', 'referencias'];
let migrated = false;

/** Once per server process: if data still sits under the old names, run tools/migrate.ts (it never deletes). */
function migrateOnce(root: string): void {
	if (migrated || process.env.VITEST) return;
	migrated = true;
	if (!LEGACY.some((n) => existsSync(resolve(root, n)))) return;
	const cli = resolve(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
	if (!existsSync(cli)) return;
	spawnSync(process.execPath, [cli, resolve(root, 'tools', 'migrate.ts')], {cwd: root, stdio: 'inherit'});
}

export function rootLooksValid(root = repoRoot()): boolean {
	return existsSync(resolve(root, 'tools', 'reel.ts'));
}

/** True when `child` is `parent` itself or sits inside it (no "..", no other drive). */
export function isInside(parent: string, child: string): boolean {
	const rel = relative(resolve(parent), resolve(child));
	return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).includes('..'));
}

/** Resolves a path relative to the repository and refuses anything outside it. */
export function insideRepo(...parts: string[]): string {
	const root = repoRoot();
	const full = resolve(root, ...parts);
	if (!isInside(root, full)) throw new Error(`path outside the repository: ${parts.join('/')}`);
	return full;
}

/** One rule for project folder names, shared with the CLI (tools/lib/slug.ts): any language, see there. */
export function isValidSlug(slug: string): boolean {
	return esSlugValido(slug);
}

export function projectDir(slug: string): string {
	if (!isValidSlug(slug)) throw new Error(`invalid slug: ${slug}`);
	return insideRepo('projects', slug);
}
