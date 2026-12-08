// SPDX-License-Identifier: MIT
/**
 * El director con voz en ucraniano y ruso: cifras, pasos, listas, "називається X", preguntas de cierre, prompts dictados,
 * acciones de pantalla y conceptos de sticker. El español no cambia (lo cubre director.test.ts).
 */
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {idiomaDelReel} from '../../tools/director.ts';
import {esCirilico, esVerboCirilico} from '../../tools/lib/director/cyrillic.ts';
import {candidatosListas, candidatosStickers, candidatosTarjetas, detectarMarcas, esVerbo, momentosDemo} from '../../tools/lib/director/moments.ts';
import {momentosPrompt} from '../../tools/lib/director/typing.ts';
import {detectarCifras, normalizar, numeroEnPalabras, type Palabra} from '../../tools/lib/director/text.ts';

function palabrasDe(texto: string, paso = 0.35): Palabra[] {
	return texto
		.split(/\s+/)
		.filter(Boolean)
		.map((t, i) => ({i, t, d: Math.round(i * paso * 1000) / 1000, h: Math.round((i * paso + paso - 0.05) * 1000) / 1000}));
}
const textos = (cs: ReadonlyArray<{texto?: string}>): string[] => cs.map((c) => c.texto ?? '');
const tarjetas = (texto: string): string[] => {
	const p = palabrasDe(texto);
	return textos(candidatosTarjetas(p, detectarMarcas(p, {terminos: [], logos: []})));
};

describe('normalizar en cirílico', () => {
	it('deja й y ї, cambia ё → е y unifica los apóstrofos', () => {
		expect(normalizar('Мільйон')).toBe('мільйон');
		expect(normalizar('Їжак')).toBe('їжак');
		expect(normalizar('Ещё')).toBe('еще');
		expect(normalizar('пʼять')).toBe("п'ять");
		expect(normalizar('п’ять')).toBe("п'ять");
	});
	it('el español sigue igual', () => {
		expect(normalizar('Año Pingüino Canción')).toBe('año pinguino cancion');
	});
	it('esCirilico', () => {
		expect(esCirilico('привіт')).toBe(true);
		expect(esCirilico('hola')).toBe(false);
	});
});

describe('cifras en ucraniano y ruso', () => {
	const n = (t: string) => numeroEnPalabras(t.split(' ').map(normalizar), 0);
	it('compone decenas, centenas y miles', () => {
		expect(n("двадцять п'ять")).toEqual({valor: 25, usadas: 2});
		expect(n('сто двадцять три')).toEqual({valor: 123, usadas: 3});
		expect(n('дві тисячі')).toEqual({valor: 2000, usadas: 2});
		expect(n('тысяча двести')).toEqual({valor: 1200, usadas: 2});
		expect(n('пʼятнадцять')).toEqual({valor: 15, usadas: 1});
	});
	it('porcentajes, dinero y cantidades', () => {
		const c = (t: string) => detectarCifras(palabrasDe(t)).map((x) => x.texto);
		expect(c("це економить п'ятдесят відсотків часу")).toEqual(['50%']);
		expect(c('коштує двадцять доларів на місяць')).toEqual(['$20']);
		expect(c("всього п'ятсот гривень,")).toEqual(['500 гривень']);
		expect(c('я зробив три промпти для цього')).toEqual(['3 промпти']);
		expect(c('стоит сто долларов')).toEqual(['$100']);
	});
	it('"один" solo cuenta con moneda o porcentaje', () => {
		expect(detectarCifras(palabrasDe('один інструмент робить усе'))).toEqual([]);
	});
});

describe('tarjetas en ucraniano', () => {
	it('"називається X" da el nombre', () => {
		expect(tarjetas('цей інструмент називається Claude Code, і він безкоштовний.')).toContain('Claude Code');
	});
	it('"це X" al cerrar la cláusula', () => {
		expect(tarjetas('і найголовніше, це безкоштовно.')).toContain('Безкоштовно');
	});
	it('pasos sin artículos: la primera frase nominal después del verbo', () => {
		const t = tarjetas('спочатку відкриваєш налаштування. потім вмикаєш режим планування.');
		// Como en español ("abres la configuración"), gana el verbo con su sustantivo.
		expect(t).toContain('Відкриваєш налаштування');
		expect(t.some((x) => /режим планування/i.test(x))).toBe(true);
	});
	it('la pregunta del cierre, sin "¿"', () => {
		const t = tarjetas('напиши в коментарях, який інструмент обереш.');
		expect(t.some((x) => x.replace('\n', ' ') === 'Який інструмент обереш?')).toBe(true);
	});
	it('una pregunta dicha con "?"', () => {
		const t = tarjetas('а як це працює? дуже просто.');
		expect(t.some((x) => x.replace('\n', ' ') === 'Як це працює?')).toBe(true);
	});
	it('ruso: "называется X"', () => {
		expect(tarjetas('эта функция называется Artifacts, и она бесплатная.')).toContain('Artifacts');
	});
});

describe('listas en ucraniano y ruso', () => {
	it('"A, B і C" se apila', () => {
		const p = palabrasDe('тут є чат, проєкти і артефакти.', 0.3);
		const l = candidatosListas(p);
		expect(l).toHaveLength(1);
		expect(l[0].items!.map((x) => x.texto)).toEqual(['Чат', 'Проєкти', 'Артефакти']);
	});
	it('"A, B или C" en ruso', () => {
		const l = candidatosListas(palabrasDe('можно выбрать текст, картинки или видео.', 0.3));
		expect(l).toHaveLength(1);
		expect(l[0].items!.map((x) => x.texto)).toEqual(['Текст', 'Картинки', 'Видео']);
	});
});

describe('verbos en cirílico', () => {
	it('2.ª persona, imperativo plural e infinitivo', () => {
		for (const w of ['відкриваєш', 'натисніть', 'написати', 'открываешь', 'нажмите']) expect(esVerboCirilico(normalizar(w)), w).toBe(true);
		for (const w of ['інструмент', 'налаштування', 'чат']) expect(esVerboCirilico(normalizar(w)), w).toBe(false);
		expect(esVerbo('копіюєш')).toBe(true);
	});
});

describe('prompts dictados en ucraniano y ruso', () => {
	it('"скажи Claude: …" toma el tramo hasta el final de la frase', () => {
		const m = momentosPrompt(palabrasDe('просто скажи Claude: зроби мені лендинг для кавʼярні. і все.'));
		expect(m).toHaveLength(1);
		expect(m[0].desde_palabra).toBe('зроби');
		expect(m[0].texto).toBe('зроби мені лендинг для кавʼярні.');
	});
	it('con preposición y "Клоду"', () => {
		const m = momentosPrompt(palabrasDe('ти пишеш у Клоду: перепиши цей текст коротше.'));
		expect(m).toHaveLength(1);
		expect(m[0].texto).toBe('перепиши цей текст коротше.');
	});
	it('ruso: "напиши Claude"', () => {
		const m = momentosPrompt(palabrasDe('теперь напиши Claude: сделай мне таблицу расходов.'));
		expect(m).toHaveLength(1);
		expect(m[0].texto).toBe('сделай мне таблицу расходов.');
	});
	it('sin Claude no hay prompt', () => {
		expect(momentosPrompt(palabrasDe('напиши мені в коментарях.'))).toEqual([]);
	});
	it('el español sigue igual', () => {
		expect(momentosPrompt(palabrasDe('le dices a Claude: hazme una página.'))).toHaveLength(1);
	});
});

describe('demos y stickers en cirílico', () => {
	it('acciones de pantalla', () => {
		const a = momentosDemo(palabrasDe('відкриваєш сайт і натискаєш кнопку. потім копіюєш посилання.', 0.5)).map((m) => m.accion);
		expect(a).toEqual(['открыть', 'нажать', 'скопировать ссылку']);
	});
	it('conceptos con las etiquetas del catálogo', () => {
		const p = palabrasDe('і це безкоштовно.');
		const s = candidatosStickers(p, []);
		expect(s.map((x) => x.sticker!.concepto)).toEqual(['gratis']);
		expect(s[0].sticker!.etiquetas).toContain('gratis');
	});
});

describe('idiomaDelReel: con idioma_voz "auto", el idioma que detectó transcribe.ts', () => {
	it('auto → el de transcript.json; un idioma fijo manda; sin transcript se queda auto', () => {
		const dir = mkdtempSync(join(tmpdir(), 've-idioma-'));
		expect(idiomaDelReel(dir, () => 'auto')).toBe('auto');
		writeFileSync(join(dir, 'transcript.json'), JSON.stringify({idioma: 'uk'}));
		expect(idiomaDelReel(dir, () => 'auto')).toBe('uk');
		expect(idiomaDelReel(dir, () => 'es')).toBe('es');
		// transcribe.ts guarda "auto" tal cual: decide lo dicho (transcript-base.json se lee primero).
		writeFileSync(join(dir, 'transcript.json'), JSON.stringify({idioma: 'auto'}));
		writeFileSync(join(dir, 'transcript-base.json'), JSON.stringify({idioma: 'auto', palabras: [{t: 'Практикуйте'}, {t: 'усвідомленість'}]}));
		expect(idiomaDelReel(dir, () => 'auto')).toBe('uk');
		writeFileSync(join(dir, 'transcript-base.json'), JSON.stringify({palabras: [{t: 'Привет'}, {t: 'мир'}]}));
		expect(idiomaDelReel(dir, () => 'auto')).toBe('ru');
		writeFileSync(join(dir, 'transcript-base.json'), JSON.stringify({palabras: [{t: 'Hola'}]}));
		expect(idiomaDelReel(dir, () => 'auto')).toBe('auto');
	});
});
