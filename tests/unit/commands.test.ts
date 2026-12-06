// SPDX-License-Identifier: MIT
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {BANDERAS, COMANDOS, ayuda, traducir, traducirBandera} from '../../tools/lib/commands.ts';

const HERRAMIENTAS = join(import.meta.dirname, '../../tools');

function fuentes(dir: string): string {
	let todo = '';
	for (const n of readdirSync(dir)) {
		const r = join(dir, n);
		if (statSync(r).isDirectory()) todo += fuentes(r);
		else if (n.endsWith('.ts')) todo += readFileSync(r, 'utf8');
	}
	return todo;
}

describe('comandos en inglés (reel.ts)', () => {
	it('cada comando apunta a un script que existe', () => {
		for (const [k, c] of Object.entries(COMANDOS)) expect(existsSync(join(HERRAMIENTAS, c.script)), k).toBe(true);
	});

	it('cada bandera en español de la tabla la usa alguna herramienta', () => {
		const codigo = fuentes(HERRAMIENTAS).replace(readFileSync(join(HERRAMIENTAS, 'lib/commands.ts'), 'utf8'), '');
		for (const es of new Set(Object.values(BANDERAS))) expect(codigo.includes(es), es).toBe(true);
	});

	it('traduce banderas, con y sin =valor, y deja pasar las demás', () => {
		expect(traducirBandera('--yes')).toBe('--si');
		expect(traducirBandera('--yes-spend=0.40')).toBe('--si-gasto=0.40');
		expect(traducirBandera('--approve-pop=none')).toBe('--aprobar-pop=ninguno');
		expect(traducirBandera('--json')).toBe('--json');
		expect(traducirBandera('--aprobar-texto')).toBe('--aprobar-texto');
	});

	it('edit: banderas de los puntos de control y la ruta del crudo sin tocar', () => {
		expect(traducir('edit', ['--slug', 's', '--approve-text', 'texto.md'])).toEqual({script: 'edit.ts', args: ['--slug', 's', '--aprobar-texto', 'texto.md']});
		expect(traducir('edit', ['crudo.mp4', '--all'])).toEqual({script: 'edit.ts', args: ['crudo.mp4', '--todo']});
	});

	it('demo: el subcomando y el tema se traducen', () => {
		expect(traducir('demo', ['record', 'mi-demo', '--script', 'demos/mi-demo/script.json', '--theme', 'dark', '--no-session'])).toEqual({
			script: 'recorder/studio.ts',
			args: ['grabar', 'mi-demo', '--guion', 'demos/mi-demo/script.json', '--tema', 'oscuro', '--sin-sesion'],
		});
		// Un slug que se llame como un subcomando no se traduce si no va primero.
		expect(traducir('demo', ['review', 'record', '--approve'])?.args).toEqual(['revision', 'record', '--aprobar']);
	});

	it('comando desconocido: null; la ayuda lista todos', () => {
		expect(traducir('nope', [])).toBeNull();
		const texto = ayuda();
		for (const k of Object.keys(COMANDOS)) expect(texto).toContain(k);
	});
});
