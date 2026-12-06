import 'server-only';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {PreviewSource} from '@/lib/shared/types';
import {runScript} from './jobs';
import {projectDir} from './root';

/** Which previews a project can show: every edit-vN.json, plus the director's current work once base.mp4 exists. */
export function previewSources(slug: string, versions: number[]): PreviewSource[] {
	const dir = projectDir(slug);
	const out: PreviewSource[] = [];
	if (existsSync(join(dir, 'direction.json')) && existsSync(join(dir, 'base.mp4'))) out.push('direccion');
	for (const v of [...versions].reverse()) out.push(`v${v}`);
	return out;
}

/** The EDL for the player: a saved edit-vN.json, or what build-edl would assemble now (scripts/preview-edl.ts). */
export async function previewEdl(slug: string, source: PreviewSource): Promise<unknown> {
	const dir = projectDir(slug);
	const m = /^v(\d+)$/.exec(source);
	if (m) {
		const path = join(dir, `edit-v${Number(m[1])}.json`);
		if (!existsSync(path)) throw new Error(`нет edit-v${m[1]}.json`);
		return JSON.parse(readFileSync(path, 'utf8'));
	}
	if (source !== 'direccion') throw new Error(`неизвестный источник превью: ${source}`);
	const r = await runScript(join('ui', 'scripts', 'preview-edl.ts'), [slug], 60_000);
	if (r.code !== 0) throw new Error(r.stderr.trim().split('\n').slice(-3).join(' ') || `preview-edl завершился с кодом ${r.code}`);
	return JSON.parse(r.stdout);
}
