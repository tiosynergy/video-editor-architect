// SPDX-License-Identifier: MIT
/**
 * OCR en cirílico: qué idiomas recibe el motor según la voz del creador, cómo elige ocr.py el modelo (eslav de
 * PP-OCRv5 para uk/ru) y las etiquetas de secreto en ucraniano y ruso.
 */
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {tieneEtiquetaSecreto} from '../../tools/recorder/secrets.ts';
import {idiomasOcr} from '../../tools/lib/ocr.ts';
import {pythonVenv, RAIZ_PROYECTO} from '../../tools/lib/platform.ts';

describe('idiomas del OCR según la voz', () => {
	it('ucraniano y ruso piden cirílico primero y el inglés al final', () => {
		expect(idiomasOcr('uk')).toEqual(['uk-UA', 'ru-RU', 'en-US']);
		expect(idiomasOcr('ru')).toEqual(['ru-RU', 'uk-UA', 'en-US']);
	});
	it('español y auto siguen con lo de siempre', () => {
		expect(idiomasOcr('es')).toEqual(['es-MX', 'es-ES']);
		expect(idiomasOcr('auto')).toEqual(['es-MX', 'es-ES']);
	});
});

describe('etiquetas de secreto en cirílico', () => {
	it('las encuentra', () => {
		for (const t of ['Пароль: qwerty123', 'Ваш API-ключ', 'токен доступу', 'Учетные данные']) expect(tieneEtiquetaSecreto(t), t).toBe(true);
	});
	it('no confunde palabras que solo empiezan igual', () => {
		expect(tieneEtiquetaSecreto('ключовий момент')).toBe(false);
		expect(tieneEtiquetaSecreto('секретарка')).toBe(false);
	});
	it('las latinas siguen', () => {
		expect(tieneEtiquetaSecreto('API key: abc')).toBe(true);
	});
});

const DIR_PY = join(RAIZ_PROYECTO, 'tools', 'py');
const PYTHON = [pythonVenv(), 'python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 9)'], {encoding: 'utf8'}).status === 0);

describe.skipIf(!PYTHON)('ocr.py elige la escritura por los idiomas', () => {
	it('uk/ru/be → cirílico; lo demás → latín', () => {
		const r = spawnSync(PYTHON!, ['-B', '-c', `import sys; sys.path.insert(0, ${JSON.stringify(DIR_PY)})
import ocr
print(ocr.escritura_de(['uk-UA','en-US']), ocr.escritura_de(['ru']), ocr.escritura_de(['es-MX','es-ES']), ocr.escritura_de([]))`], {encoding: 'utf8'});
		expect(r.status, r.stderr).toBe(0);
		expect(r.stdout.trim()).toBe('cirilico cirilico latin latin');
	});
	it('--idiomas se lee (antes se ignoraba)', () => {
		const r = spawnSync(PYTHON!, ['-B', '-c', `import sys; sys.path.insert(0, ${JSON.stringify(DIR_PY)})
import ocr
print(ocr.leer_opciones(['--ancho','10','--alto','10','--fps','1','--idiomas','uk-UA,en-US'])['idiomas'])`], {encoding: 'utf8'});
		expect(r.status, r.stderr).toBe(0);
		expect(r.stdout.trim()).toBe("['uk-UA', 'en-US']");
	});
});
