import 'server-only';
import {existsSync} from 'node:fs';
import {isAbsolute, relative, resolve, sep} from 'node:path';

/**
 * Repository root (the folder that holds herramientas/, proyectos/, creador.json).
 * By default ui/ lives inside the repository, so the root is one level up. REEL_ROOT overrides it.
 */
export function repoRoot(): string {
	const fromEnv = process.env.REEL_ROOT;
	const root = resolve(fromEnv && fromEnv.length > 0 ? fromEnv : resolve(process.cwd(), '..'));
	return root;
}

export function rootLooksValid(root = repoRoot()): boolean {
	return existsSync(resolve(root, 'herramientas', 'reel.ts'));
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

export const SLUG_PATTERN = /^[a-z0-9_][a-z0-9_-]{0,79}$/;

export function isValidSlug(slug: string): boolean {
	return SLUG_PATTERN.test(slug) && slug !== '_logs';
}

export function projectDir(slug: string): string {
	if (!isValidSlug(slug)) throw new Error(`invalid slug: ${slug}`);
	return insideRepo('proyectos', slug);
}
