import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, describe, expect, it, vi} from 'vitest';

const fallos = {n: 0, codigo: 'EPERM'};
vi.mock('node:fs', async (original) => {
	const fs = await original<typeof import('node:fs')>();
	return {
		...fs,
		renameSync: (a: string, b: string) => {
			if (fallos.n > 0) {
				fallos.n--;
				throw Object.assign(new Error(`${fallos.codigo}: rename`), {code: fallos.codigo});
			}
			fs.renameSync(a, b);
		},
	};
});

const {renombrarSeguro} = await import('../../tools/lib/rename.ts');

function par() {
	const dir = mkdtempSync(join(tmpdir(), 'renombrar-'));
	const desde = join(dir, 'report.md.tmp');
	const hacia = join(dir, 'report.md');
	writeFileSync(desde, 'nuevo');
	writeFileSync(hacia, 'viejo');
	return {desde, hacia};
}

describe('renombrarSeguro (Windows: destino abierto un instante)', () => {
	afterEach(() => {
		fallos.n = 0;
		fallos.codigo = 'EPERM';
	});

	it('reintenta tras EPERM y termina renombrando', () => {
		const {desde, hacia} = par();
		fallos.n = 2;
		renombrarSeguro(desde, hacia);
		expect(readFileSync(hacia, 'utf8')).toBe('nuevo');
		expect(existsSync(desde)).toBe(false);
	});

	it('si nunca deja renombrar, copia encima y borra el temporal', () => {
		const {desde, hacia} = par();
		fallos.n = 100;
		renombrarSeguro(desde, hacia);
		expect(readFileSync(hacia, 'utf8')).toBe('nuevo');
		expect(existsSync(desde)).toBe(false);
	});

	it('otros errores no se esconden', () => {
		const {desde, hacia} = par();
		fallos.n = 1;
		fallos.codigo = 'ENOENT';
		expect(() => renombrarSeguro(desde, hacia)).toThrow(/ENOENT/);
	});
});
