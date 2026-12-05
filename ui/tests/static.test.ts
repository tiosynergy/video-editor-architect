import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import {staticPath} from '@/lib/server/static';

const REPO = resolve(__dirname, '..', '..');

describe('preview static files', () => {
	it('maps staticFile() folders and refuses the rest', () => {
		process.env.REEL_ROOT = REPO;
		expect(staticPath(['p', 'demo', 'base.mp4'])).toBe(join(REPO, 'proyectos', 'demo', 'base.mp4'));
		expect(staticPath(['fx', 'clip.mp4'])).toBe(join(REPO, 'pruebas', 'fixtures', 'clip.mp4'));
		expect(staticPath(['biblioteca', 'fuentes', 'inter', 'Inter-Bold.ttf'])).not.toBeNull();
		expect(staticPath(['entrada', 'crudo.mp4'])).toBeNull();
		expect(staticPath(['p', '..', 'creador.json'])).toBeNull();
		expect(staticPath(['p'])).toBeNull();
		expect(staticPath(['p', 'a\\..\\..\\x'])).toBeNull();
		delete process.env.REEL_ROOT;
	});

	it('the Player is the same Remotion version as the composition (one copy of remotion)', () => {
		const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8')) as {dependencies: Record<string, string>};
		expect(pkg.dependencies['@remotion/player']).toBe(pkg.dependencies.remotion);
		const ui = JSON.parse(readFileSync(join(REPO, 'ui', 'package.json'), 'utf8')) as {dependencies: Record<string, string>};
		expect(Object.keys(ui.dependencies).filter((d) => d === 'remotion' || d.startsWith('@remotion/'))).toEqual([]);
		// ../src is type-checked from ui/ too: React types (and their csstype) must come from the root, one copy.
		const uiDev = (ui as unknown as {devDependencies: Record<string, string>}).devDependencies;
		expect(uiDev['@types/react']).toBeUndefined();
	});
});
