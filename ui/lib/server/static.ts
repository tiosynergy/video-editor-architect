import 'server-only';
import {insideRepo, isInside} from './root';

/**
 * The same folders Remotion serves from public/ (herramientas/preparar-public.ts): an EDL names its assets as
 * staticFile('p/<slug>/base.mp4'), 'biblioteca/…', 'demos/…' or 'fx/…'. entrada/ is never served.
 */
export const STATIC_ROOTS: Record<string, string> = {p: 'proyectos', biblioteca: 'biblioteca', demos: 'demos', fx: 'pruebas/fixtures'};

/** Absolute path for a staticFile() path, or null when it is not one of the served folders. */
export function staticPath(parts: string[]): string | null {
	const [head, ...rest] = parts;
	const folder = head ? STATIC_ROOTS[head] : undefined;
	if (!folder || rest.length === 0 || rest.some((p) => p === '..' || p === '' || p.includes('\\'))) return null;
	try {
		const base = insideRepo(folder);
		const full = insideRepo(folder, ...rest);
		return isInside(base, full) ? full : null;
	} catch {
		return null;
	}
}
