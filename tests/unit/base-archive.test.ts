import {chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {anclarNotas, palabraConVez} from '../../tools/lib/notes-anchor.ts';
import {archivarBase, huellaArchivo, mismaHuella, type FsArchivo} from '../../tools/lib/base-archive.ts';
import type {Palabra} from '../../tools/lib/director/text.ts';

const slug = 'r1';

/** A reel folder with a base, a 4K base and versions: v1 and v2 on the base, v3 on an older archive. */
function reel(): string {
	const dir = join(mkdtempSync(join(tmpdir(), 've-bases-')), slug);
	mkdirSync(dir, {recursive: true});
	writeFileSync(join(dir, 'base.mp4'), Buffer.alloc(3 * 1024 * 1024, 1));
	writeFileSync(join(dir, 'base-4k.mp4'), 'cuatro-k');
	writeFileSync(join(dir, 'edit-v1.json'), `${JSON.stringify({base: `p/${slug}/base.mp4`, duracion_s: 10}, null, '\t')}\n`);
	writeFileSync(join(dir, 'edit-v2.json'), `${JSON.stringify({base: `p/${slug}/base.mp4`, texto_vivo: {persona: `p/${slug}/person.webm`}}, null, '\t')}\n`);
	writeFileSync(join(dir, 'edit-v3.json'), `${JSON.stringify({base: `p/${slug}/bases/b1/base.mp4`}, null, '\t')}\n`);
	mkdirSync(join(dir, 'bases', 'b1'), {recursive: true});
	// adjust.ts leaves older versions read-only.
	chmodSync(join(dir, 'edit-v1.json'), 0o444);
	return dir;
}

const leer = (dir: string, v: number) => JSON.parse(readFileSync(join(dir, `edit-v${v}.json`), 'utf8'));

describe('base-archive.ts — the old base stays with the versions made on it', () => {
	it('links the base into bases/bN and points the versions that used it there', () => {
		const dir = reel();
		const r = archivarBase(dir, slug, {ahora: new Date('2026-12-07T10:00:00Z')});
		expect(r).toEqual({carpeta: 'bases/b2', archivos: ['base.mp4', 'base-4k.mp4'], versiones: [1, 2]});
		expect(leer(dir, 1).base).toBe(`p/${slug}/bases/b2/base.mp4`);
		expect(leer(dir, 2)).toEqual({base: `p/${slug}/bases/b2/base.mp4`, texto_vivo: {persona: `p/${slug}/bases/b2/person.webm`}});
		expect(leer(dir, 3).base).toBe(`p/${slug}/bases/b1/base.mp4`);
		// Same bytes, and the original is still in place until base.ts replaces it.
		expect(readFileSync(join(dir, 'bases', 'b2', 'base.mp4')).equals(readFileSync(join(dir, 'base.mp4')))).toBe(true);
		expect(readFileSync(join(dir, 'bases', 'b2', 'base-4k.mp4'), 'utf8')).toBe('cuatro-k');
		expect(JSON.parse(readFileSync(join(dir, 'bases', 'b2', 'archive.json'), 'utf8'))).toMatchObject({creado_en: '2026-12-07T10:00:00.000Z', versiones: [1, 2]});
		// A read-only version stays read-only.
		expect(statSync(join(dir, 'edit-v1.json')).mode & 0o222).toBe(0);
	});

	it('replacing base.mp4 afterwards (as base.ts does, by rename) does not touch the archived one', () => {
		const dir = reel();
		archivarBase(dir, slug);
		const viejo = huellaArchivo(join(dir, 'bases', 'b2', 'base.mp4'));
		writeFileSync(join(dir, 'base.tmp.mp4'), Buffer.alloc(2 * 1024 * 1024, 7));
		renameSync(join(dir, 'base.tmp.mp4'), join(dir, 'base.mp4'));
		expect(mismaHuella(huellaArchivo(join(dir, 'bases', 'b2', 'base.mp4')), viejo)).toBe(true);
		expect(mismaHuella(huellaArchivo(join(dir, 'base.mp4')), viejo)).toBe(false);
	});

	it('never reuses a bN number that MG-Studio moved to the trash with its last version', () => {
		const dir = reel();
		mkdirSync(join(dir, '..', '_trash', `${slug}__v5__2026-12-06T20-33-37Z`, 'bases', 'b7'), {recursive: true});
		mkdirSync(join(dir, '..', '_trash', `otro__v1__2026-12-06T20-33-37Z`, 'bases', 'b9'), {recursive: true});
		expect(archivarBase(dir, slug)?.carpeta).toBe('bases/b8');
	});

	it('does nothing when no version uses the current base', () => {
		const dir = reel();
		archivarBase(dir, slug);
		expect(archivarBase(dir, slug)).toBeNull();
		expect(existsSync(join(dir, 'bases', 'b3'))).toBe(false);
	});

	it('a failure while rewriting puts every version back and removes the archive', () => {
		const dir = reel();
		const antes = [1, 2, 3].map((v) => readFileSync(join(dir, `edit-v${v}.json`), 'utf8'));
		let renames = 0;
		const fsa: FsArchivo = {
			enlazar: (a, b) => writeFileSync(b, readFileSync(a)),
			renombrar: (a, b) => {
				// v1 is rewritten, v2 fails (a locked file): v1 must come back.
				if (++renames === 2) throw Object.assign(new Error('EBUSY'), {code: 'EBUSY'});
				renameSync(a, b);
			},
		};
		expect(() => archivarBase(dir, slug, {fs: fsa})).toThrow(/EBUSY/);
		expect([1, 2, 3].map((v) => readFileSync(join(dir, `edit-v${v}.json`), 'utf8'))).toEqual(antes);
		expect(existsSync(join(dir, 'bases', 'b2'))).toBe(false);
		expect(existsSync(join(dir, 'edit-v2.json.tmp'))).toBe(false);
	});

	it('a failure while linking leaves no archive and no version changed', () => {
		const dir = reel();
		const fsa: FsArchivo = {
			enlazar: () => {
				throw Object.assign(new Error('ENOSPC'), {code: 'ENOSPC'});
			},
			renombrar: renameSync,
		};
		expect(() => archivarBase(dir, slug, {fs: fsa})).toThrow(/ENOSPC/);
		expect(leer(dir, 1).base).toBe(`p/${slug}/base.mp4`);
		expect(existsSync(join(dir, 'bases', 'b2'))).toBe(false);
	});

	it('the fingerprint reads only the ends but sees a change in size or in them', () => {
		const dir = mkdtempSync(join(tmpdir(), 've-huella-'));
		const a = join(dir, 'a.mp4');
		writeFileSync(a, Buffer.alloc(5 * 1024 * 1024, 3));
		const h = huellaArchivo(a);
		expect(h.bytes).toBe(5 * 1024 * 1024);
		expect(h.sha256).toMatch(/^[0-9a-f]{64}$/);
		const b = Buffer.alloc(5 * 1024 * 1024, 3);
		b[b.length - 1] = 9;
		writeFileSync(a, b);
		expect(mismaHuella(huellaArchivo(a), h)).toBe(false);
		writeFileSync(a, 'tiny');
		expect(huellaArchivo(a).bytes).toBe(4);
	});
});

describe('notes-anchor.ts — the director notes follow the words when the text changes', () => {
	const w = (i: number, t: string, d: number): Palabra => ({i, t, d, h: d + 0.3});
	// Old text: phrase 0 (i 0–2) was cut. New text: it is back, so everything after it moves by 2 s.
	const viejas = [w(3, 'Те,', 1.0), w(4, 'що', 1.4), w(5, 'мотивувало', 1.8), w(6, 'цілі', 3.0), w(7, 'нові', 4.0)];
	const nuevas = [w(0, 'Те,', 1.0), w(1, 'що', 1.4), w(2, 'мотивує', 1.8), w(3, 'Те,', 3.0), w(4, 'що', 3.4), w(5, 'мотивувало', 3.8), w(6, 'цілі', 5.0), w(7, 'нові', 6.0)];

	it('counts «word#n» in the new text', () => {
		expect(palabraConVez(nuevas, 3)).toBe('Те#2');
		expect(palabraConVez(nuevas, 5)).toBe('мотивувало#1');
	});

	it('seconds become a word, «#n» is recounted, hasta moves with its word', () => {
		const notas = {
			_comentario: 'keep',
			tarjetas_forzadas: [
				{texto: 'Мотивація', desde: 1.8, hasta: 2.6},
				{texto: 'Те', desde_palabra: 'Те#1'},
				{texto: 'Індекс', desde_palabra: 6},
				{texto: 'Без часу'},
			],
			stickers_forzados: [{asset: 'library/stickers/a.png', desde_palabra: 'цілі', hasta: 3.8}],
		};
		const r = anclarNotas(notas, viejas, nuevas);
		expect(r.avisos).toEqual([]);
		expect(r.notas._comentario).toBe('keep');
		expect(r.notas.tarjetas_forzadas).toEqual([
			{texto: 'Мотивація', desde_palabra: 'мотивувало#1', hasta: 4.6},
			{texto: 'Те', desde_palabra: 'Те#2'},
			{texto: 'Індекс', desde_palabra: 6},
			{texto: 'Без часу'},
		]);
		expect(r.notas.stickers_forzados).toEqual([{asset: 'library/stickers/a.png', desde_palabra: 'цілі#1', hasta: 5.8}]);
		expect(r.cambios).toHaveLength(3);
		expect(r.cambios[0]).toMatch(/карточка «Мотивація»: 1.8 с → «мотивувало#1», до 4.6 с/);
	});

	it('a card whose word was removed from the text stays as it was, with a warning', () => {
		const sinNuevas = nuevas.filter((p) => p.i !== 7);
		const r = anclarNotas({tarjetas_forzadas: [{texto: 'Нові', desde: 4.0, hasta: 4.8}]}, viejas, sinNuevas);
		expect(r.notas.tarjetas_forzadas).toEqual([{texto: 'Нові', desde: 4.0, hasta: 4.8}]);
		expect(r.cambios).toEqual([]);
		expect(r.avisos[0]).toMatch(/«нові».*убрано из текста/);
	});

	it('nothing to do when the words did not move', () => {
		const r = anclarNotas({tarjetas_forzadas: [{texto: 'x', desde_palabra: 'цілі#1'}]}, viejas, viejas);
		expect(r.cambios).toEqual([]);
	});
});
