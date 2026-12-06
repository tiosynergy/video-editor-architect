// SPDX-License-Identifier: MIT
/**
 * Миграция со старых испанских имён (tools/lib/migrate.ts): переносит, переписывает пути, ничего не удаляет и не
 * перезаписывает, второй запуск ничего не делает.
 */
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {hayLegado, migrarNombres, nombreNuevo, reescribirTexto} from '../../tools/lib/migrate.ts';

const raices: string[] = [];
afterEach(() => {
	for (const r of raices.splice(0)) rmSync(r, {recursive: true, force: true});
});

function arbol(archivos: Record<string, string>): string {
	const raiz = mkdtempSync(join(tmpdir(), 'migrar-'));
	raices.push(raiz);
	for (const [ruta, contenido] of Object.entries(archivos)) {
		mkdirSync(dirname(join(raiz, ruta)), {recursive: true});
		writeFileSync(join(raiz, ruta), contenido);
	}
	return raiz;
}

const leer = (raiz: string, ruta: string) => readFileSync(join(raiz, ruta), 'utf8');

describe('nombreNuevo', () => {
	it('archivos de datos, versiones, отрезки и листы', () => {
		expect(nombreNuevo('notas-director.json', false)).toBe('director-notes.json');
		expect(nombreNuevo('edicion-v12.json', false)).toBe('edit-v12.json');
		expect(nombreNuevo('borrador-v3-4k.mp4', false)).toBe('draft-v3-4k.mp4');
		expect(nombreNuevo('final-v3.mp4', false)).toBe('final-v3.mp4');
		expect(nombreNuevo('tramo-004.clave', false)).toBe('segment-004.key');
		expect(nombreNuevo('tramo-004.wav', false)).toBe('segment-004.wav');
		expect(nombreNuevo('hoja-01.jpg', false)).toBe('sheet-01.jpg');
		expect(nombreNuevo('salida', true)).toBe('output');
		expect(nombreNuevo('mi-video.mp4', false)).toBe('mi-video.mp4');
	});

	it('reescribirTexto: пути и id стиля, но не ключи JSON', () => {
		const viejo = JSON.stringify({estilo: 'base-neutra', asset: 'biblioteca/sfx/clic/a.wav', ruta: 'proyectos/x/salida/final-v1.mp4', idioma: 'ru'});
		expect(JSON.parse(reescribirTexto(viejo))).toEqual({estilo: 'neutral-base', asset: 'library/sfx/clic/a.wav', ruta: 'projects/x/output/final-v1.mp4', idioma: 'ru'});
		expect(reescribirTexto('ver https://ejemplo.com/biblioteca/x')).toBe('ver https://ejemplo.com/biblioteca/x');
	});
});

describe('migrarNombres', () => {
	it('переносит проекты, стили, библиотеку и creador.json; второй запуск ничего не делает', () => {
		const raiz = arbol({
			'creador.json': JSON.stringify({idioma: 'ru', estilo_activo: 'base-neutra'}),
			'proyectos/test3/edicion-v1.json': JSON.stringify({sfx: [{asset: 'biblioteca/sfx/clic/a.wav'}]}),
			'proyectos/test3/notas-director.json': JSON.stringify({estilo: 'base-neutra'}),
			'proyectos/test3/salida/borrador-v1.mp4': 'mp4',
			'proyectos/test3/tramos/tramo-000.clave': 'k',
			'proyectos/test3/transcripcion.json': '{}',
			'proyectos/musica/audio16k.wav': 'wav',
			'proyectos/_logs/fallos.log': 'log',
			'estilo/estilos/test2/perfil.json': '{}',
			'estilo/estilos/test2/aprendizajes.md': '# x',
			'estilo/estilos/estilos.json': JSON.stringify({estilos: [{id: 'test2', ruta: 'estilo/estilos/test2/'}]}),
			'biblioteca/fuentes/inter/Inter.ttf': 'ttf',
		});
		expect(hayLegado(raiz)).toBe(true);
		const inf = migrarNombres(raiz);
		expect(inf.conflictos).toEqual([]);
		expect(JSON.parse(leer(raiz, 'creator.json')).estilo_activo).toBe('neutral-base');
		expect(JSON.parse(leer(raiz, 'projects/test3/edit-v1.json')).sfx[0].asset).toBe('library/sfx/clic/a.wav');
		expect(JSON.parse(leer(raiz, 'projects/test3/director-notes.json')).estilo).toBe('neutral-base');
		expect(existsSync(join(raiz, 'projects/test3/output/draft-v1.mp4'))).toBe(true);
		expect(existsSync(join(raiz, 'projects/test3/segments/segment-000.key'))).toBe(true);
		expect(existsSync(join(raiz, 'projects/test3/transcript.json'))).toBe(true);
		expect(existsSync(join(raiz, 'projects/musica/audio16k.wav'))).toBe(true); // slug не переводится
		expect(existsSync(join(raiz, 'projects/_logs/failures.log'))).toBe(true);
		expect(existsSync(join(raiz, 'style/styles/test2/profile.json'))).toBe(true);
		expect(existsSync(join(raiz, 'style/styles/test2/learnings.md'))).toBe(true);
		expect(JSON.parse(leer(raiz, 'style/styles/styles.json')).estilos[0].ruta).toBe('style/styles/test2/');
		expect(existsSync(join(raiz, 'library/fonts/inter/Inter.ttf'))).toBe(true);
		for (const viejo of ['proyectos', 'estilo', 'biblioteca', 'creador.json']) expect(existsSync(join(raiz, viejo))).toBe(false);

		expect(hayLegado(raiz)).toBe(false);
		expect(migrarNombres(raiz)).toEqual({movidos: [], reescritos: [], conflictos: []});
	});

	it('никогда не перезаписывает: если новый файл уже есть, старый остаётся на месте', () => {
		const raiz = arbol({
			'proyectos/a/cortes.json': 'viejo',
			'projects/a/cuts.json': 'nuevo',
			'creador.json': '{"idioma":"es"}',
			'creator.json': '{"idioma":"ru"}',
		});
		const inf = migrarNombres(raiz);
		expect(leer(raiz, 'projects/a/cuts.json')).toBe('nuevo');
		expect(leer(raiz, 'proyectos/a/cortes.json')).toBe('viejo');
		expect(leer(raiz, 'creator.json')).toBe('{"idioma":"ru"}');
		expect(leer(raiz, 'creador.json')).toBe('{"idioma":"es"}');
		expect(inf.conflictos.sort()).toEqual([join('creador.json'), join('proyectos', 'a', 'cortes.json')].sort());
	});
});
