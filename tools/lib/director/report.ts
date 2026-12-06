// Copyright (c) 2026 Enrique Rocha (@soyenriquerocha)
// SPDX-License-Identifier: MIT
// id: er-2f298797
/**
 * direction.md: план режиссёра по-русски, чтобы Claude его проверил и решил. Каждый момент со словом, которое его
 * запускает, что выбрано, почему и какие были варианты; что отброшено и почему; крупный план и моменты, которые просят
 * демо; заголовок с пометкой ЧЕРНОВИК; темп и типы карточек против измеренного в ваших рилсах и откуда каждое число. Чистая функция.
 */
import type {EstadoRegla, Hallazgo} from '../../validate.ts';
import {textoMedida, type EstiloDirector, type Medida, type NoMedida} from './style.ts';
import type {Plan} from './plan.ts';
import type {MomentoPrompt} from './typing.ts';

/**
 * Темп в пределах вашего? С p10/p90 по рилсам в style.json: внутри [p10, p90]. Без них: ±25 % от медианы.
 * Возвращает фразу для direction.md и выполняется ли (null, если нет замера).
 */
export function ritmoContraEstilo(valor: number, m: Medida | NoMedida): {cumple: boolean | null; frase: string} {
	if (m.valor === null) return {cumple: null, frase: 'N/A (нет замера)'};
	const mediana = m.valor;
	const desvio = mediana > 0 ? Math.round(((valor - mediana) / mediana) * 1000) / 10 : 0;
	const vsMediana = `${desvio >= 0 ? '+' : ''}${desvio} % к вашей медиане (${mediana})`;
	if (m.p10 !== undefined && m.p90 !== undefined) {
		const cumple = valor >= m.p10 - 1e-9 && valor <= m.p90 + 1e-9;
		return {cumple, frase: `${cumple ? 'внутри' : 'вне'} вашего диапазона по рилсам [p10 ${m.p10}, p90 ${m.p90}] · ${vsMediana}`};
	}
	const cumple = Math.abs(valor - mediana) <= 0.25 * mediana + 1e-9;
	return {cumple, frase: `${cumple ? 'внутри' : 'вне'} ±25 % от вашей медианы (${mediana}; без p10/p90 по рилсам) · ${vsMediana}`};
}

export type DatosInforme = {
	slug: string;
	semilla: string;
	fecha: string;
	plan: Plan;
	estilo: EstiloDirector;
	franja: {y0: number; y1: number; fuente: string};
	banda: {p10: number | null; p50: number | null; min: number | null; n: number; boca?: {p10: number | null; p50: number | null; min: number | null}; boca_estimada?: boolean};
	sfx: Array<{id: string; tipo: string; t: number; que: string}> | null;
	validacion: {reglas: EstadoRegla[]; hallazgos: Hallazgo[]; frase: string} | null;
	insertsDisponibles: string[];
	/** Моменты, где вы диктуете промпт («говорите Claude»…): lib/director/typing.ts → momentosPrompt. */
	prompts?: MomentoPrompt[];
	/** Фоновая музыка (direction.json → musica). */
	musica?: {asset: string; ganancia_db: number; duck_db: number; fundido_s: number; inicio_s: number} | null;
	/** Предложенные зумы (lib/director/zooms.ts) и откуда взялось их число. */
	zooms?: {config: {por_min: number; escala: number; transicion: string; fuente: string} | null; motivo: string; zooms: Array<{id: string; desde: number; hasta: number; escala: number; origen: {x: number; y: number}; motivo: string}>};
	avisos: string[];
};

const s2 = (x: number): string => x.toFixed(2);
const celda = (x: string): string => x.replace(/\|/g, '\\|').replace(/\n/g, ' / ');

export function informeDireccion(d: DatosInforme): string {
	const {plan, estilo} = d;
	const r = plan.ritmo;
	const lineas: string[] = [];
	lineas.push(`# Режиссура · ${d.slug}`);
	lineas.push('');
	lineas.push(`> ЧЕРНОВИК режиссёра (tools/director.ts, ${d.fecha}, seed "${d.semilla}"). Claude его проверяет: то, что решаете вручную, идёт в \`projects/${d.slug}/director-notes.json\` (titular, tarjetas_forzadas, stickers_forzados, inserts, quitar, sin_tarjetas, sin_stickers) и главнее этого черновика. Затем снова запустите \`npx tsx tools/director.ts ${d.slug}\` и \`npx tsx tools/build-edl.ts ${d.slug}\`.`);
	lineas.push('');
	lineas.push('## Сводка');
	lineas.push('');
	lineas.push(`- Длительность базы: ${s2(r.duracion_s)} с.`);
	const rt = ritmoContraEstilo(r.tarjetas_por_min, estilo.ritmo.tarjetas_por_min);
	const rk = ritmoContraEstilo(r.stickers_por_min, estilo.ritmo.stickers_por_min);
	lineas.push(`- Карточки: ${r.tarjetas} (${r.tarjetas_por_min}/мин): **${rt.frase}**. В ваших рилсах: ${textoMedida(estilo.ritmo.tarjetas_por_min, '/мин')}. Цель для этой длительности: ${r.objetivo_tarjetas}.`);
	lineas.push(`- Стикеры: ${r.stickers} (${r.stickers_por_min}/мин): **${rk.frase}**. В ваших рилсах: ${textoMedida(estilo.ritmo.stickers_por_min, '/мин')}. Цель: ${r.objetivo_stickers}.`);
	lineas.push(`- Карточек на стикер: ${r.stickers ? s2(r.tarjetas / r.stickers) : 'N/A'} (ваши рилсы: ${estilo.ritmo.stickers_por_min.valor ? s2(estilo.ritmo.tarjetas_por_min.valor / estilo.ritmo.stickers_por_min.valor) : 'N/A'}).`);
	lineas.push(`- Вставки: ${r.inserts} (те, что просит director-notes.json, и в крупном плане записанные демо, совпавшие с моментом действия).`);
	lineas.push(`- Крупный план: ${plan.cerca.activo ? '**да**' : 'нет'} (высота вашего лица p50 ${plan.cerca.alto_cara_p50 ?? 'N/A'} px против ${plan.cerca.umbral !== null ? `${plan.cerca.umbral} px` : 'N/A'}: ${plan.cerca.fuente}).`);
	const b = d.banda;
	lineas.push(
		`- Свободная зона (до полосы субтитров ${d.franja.y0}–${d.franja.y1}, n = ${b.n} окон по 1 с): под ртом (рот макс. + ${estilo.cabeza.margen_boca.valor} px, предел)${b.boca_estimada ? ' — рот ОЦЕНЁН (в face.json нет рта)' : ''}: ${b.n && b.boca ? `p10 ${b.boca.p10} px · p50 ${b.boca.p50} px · мин ${b.boca.min} px` : 'N/A (нет face.json)'}; под подбородком (подбородок макс. + ${estilo.cabeza.margen_barbilla.valor} px, предпочтение): ${b.n ? `p10 ${b.p10} px · p50 ${b.p50} px · мин ${b.min} px` : 'N/A'}.`,
	);
	const noCaben = plan.descartes.filter((x) => /не помещается|ни один из/.test(x.motivo)).length;
	const chocan = plan.descartes.filter((x) => /^пересекается с/.test(x.motivo)).length;
	const porRitmo = plan.descartes.filter((x) => /целевой темп/.test(x.motivo)).length;
	lineas.push(`- Отброшено: ${plan.descartes.length} (${noCaben} не помещаются под ртом, ${chocan} пересекаются с другим слоем в тот же момент, ${porRitmo} из-за темпа, ${plan.descartes.length - noCaben - chocan - porRitmo} по другим причинам; см. «Отброшено»).`);
	const tipos = r.tipos_tarjeta;
	const totalTipos = Object.values(tipos).reduce((a, x) => a + x, 0);
	const pct = (n: number, t: number) => (t ? `${Math.round((100 * n) / t)} %` : 'N/A');
	const suyos = estilo.tipos_tarjeta;
	const totalSuyos = suyos.valor ? Object.values(suyos.valor).reduce((a, x) => a + x, 0) : 0;
	const orden = ['clave', 'frase', 'cifra', 'producto', 'pregunta', 'comando', 'notas'];
	const nombres = [...new Set([...orden, ...Object.keys(tipos), ...Object.keys(suyos.valor ?? {})])].filter((k) => (tipos[k] ?? 0) > 0 || (suyos.valor?.[k] ?? 0) > 0);
	lineas.push(
		`- Типы карточек: ${nombres.map((k) => `${k} ${tipos[k] ?? 0} (${pct(tipos[k] ?? 0, totalTipos)})`).join(' · ')}. Ваши рилсы: ${suyos.valor ? `${nombres.map((k) => `${k} ${pct(suyos.valor![k] ?? 0, totalSuyos)}`).join(' · ')} (n = ${totalSuyos} карточек; ${suyos.fuente})` : `N/A (${suyos.nota})`}.`,
	);
	if (d.validacion) lineas.push(`- validate.ts по монтажу, который соберёт build-edl: **${d.validacion.frase}**${d.validacion.hallazgos.length ? ` · ${d.validacion.hallazgos.length} FAIL` : ''}.`);
	lineas.push('');

	lineas.push('## Заголовок');
	lineas.push('');
	if (plan.titular) {
		lineas.push(`- Текст: «${plan.titular.texto.replace(/\n/g, ' / ')}»${plan.titularInfo.borrador ? ' — **borrador: true** (перепишите голосом автора и положите в director-notes.json → titular)' : ''}.`);
		lineas.push(`- Откуда: ${plan.titularInfo.origen}.`);
		const rev = plan.titularInfo.revision;
		if (rev) {
			lineas.push(`- voice.md: ${rev.prohibidas.length === 0 ? 'ничего из списка «Запрещено»' : `есть ${rev.prohibidas.map((x) => x.descripcion).join(', ')}`}. Хук: ${rev.hook.cumple ? 'выполнен' : '**не выполнен**'} (число: ${rev.hook.numero ? 'да' : 'нет'} · обращение «вы/ты»: ${rev.hook.tu ? 'да' : 'нет'} · напряжение: ${rev.hook.tension ? 'да' : 'нет'}; voice.md просит хотя бы одно).`);
			for (const a of rev.avisos) lineas.push(`- Замечание по голосу: ${a.descripcion} («${a.texto}»).`);
		} else lineas.push('- voice.md: N/A (creator.json → voz не указывает на существующий voice.md).');
		lineas.push(`- Блок: y = ${plan.titular.caja?.y}${plan.titular.caja?.escala ? `, масштаб ${plan.titular.caja.escala}` : ''} · всё видео · tapaCabeza = true (измеренное исключение: идёт над головой).`);
	} else lineas.push(`- Без заголовка. ${plan.titularInfo.origen}`);
	for (const a of plan.titularInfo.avisos) lineas.push(`- Раскладка: ${a}.`);
	lineas.push('');

	lineas.push('## Моменты');
	lineas.push('');
	lineas.push('| id | время | слово | что | почему | варианты | раскладка |');
	lineas.push('|---|---|---|---|---|---|---|');
	for (const m of [...plan.decisiones].sort((a, b) => a.t - b.t)) {
		lineas.push(`| ${m.id} | ${s2(m.t)}–${s2(m.hasta)} с | «${celda(m.palabra)}» | ${celda(m.que)}${m.tipo_palabra ? ` [${m.tipo_palabra}]` : ''} | ${celda(m.motivo)}${m.origen === 'notas' ? ' (заметки)' : ''} | ${celda(m.alternativas.join('; ') || '—')} | ${celda(m.avisos.join('; ') || 'на своём измеренном месте')} |`);
	}
	if (plan.decisiones.length === 0) lineas.push('| — | — | — | ничего | — | — | — |');
	lineas.push('');

	if (plan.cerca.activo) {
		lineas.push('## Крупный план');
		lineas.push('');
		lineas.push(`- Высота вашего лица ${plan.cerca.alto_cara_p50} px (p50 по ${plan.cerca.n_cuadros} кадрам с лицом), а p90 ваших недавних рилсов — ${plan.cerca.umbral} px (${plan.cerca.fuente}): это крупный план.`);
		lineas.push('- Как в ваших крупных планах: карточки и логотипы на обычном месте, поверх бороды и шеи, касаясь подбородка, но никогда не рта, носа и глаз; карточки и стикеры идут в своём темпе.');
		lineas.push('- Приоритет: полноэкранные демо в моменты действия (резервируются раньше карточек и стикеров).');
		for (const x of plan.cerca.demos) lineas.push(`  - ${s2(x.t)} с · ${x.accion}: «${x.frase}» → ${x.asset}${x.id ? ` (${x.id})` : ' (не вошло)'} · общее: ${x.comunes.join(', ')}.`);
		if (plan.cerca.demos.length === 0) lineas.push('  - Ни одно записанное демо не совпало с вашими моментами действия.');
		if (plan.cerca.sin_demo.length) lineas.push(`- Без записанного демо (запишите через /record-demo, если нужно): ${plan.cerca.sin_demo.map((m) => `${s2(m.t)} с «${m.frase}»`).join('; ')}.`);
		lineas.push('');
	}

	lineas.push('## Моменты, которые просят демо (решаете вы)');
	lineas.push('');
	if (plan.demos.length === 0) lineas.push('- Нет.');
	for (const m of plan.demos) lineas.push(`- ${s2(m.t)} с · ${m.accion}: «${m.frase}»${plan.cerca.demos.some((x) => Math.abs(x.t - m.t) < 0.01) ? ' — с демо (крупный план)' : ''}`);
	if (d.insertsDisponibles.length) lineas.push(`- Вставки, доступные в проекте: ${d.insertsDisponibles.join(', ')}.`);
	lineas.push('- Чтобы добавить: `inserts: [{"asset": "p/<slug>/inserts/x.mp4", "desde_palabra": "переходите в раздел", "duracion": 3, "layout": "pantalla-completa"}]` в director-notes.json.');
	lineas.push('');

	lineas.push('## Продиктованные промпты (решаете вы)');
	lineas.push('');
	const prompts = d.prompts ?? [];
	const tarjetasPrompt = plan.tarjetas.filter((t) => t.variante === 'prompt');
	if (prompts.length === 0) lineas.push('- Нет (фраз вроде «говорите / просите / пишете Claude» не найдено).');
	for (const m of prompts) {
		const puesto = tarjetasPrompt.some((t) => t.desde >= m.t - 0.5 && t.desde <= m.hasta + 0.5);
		lineas.push(`- ПРОМПТ ${s2(m.desde)}–${s2(m.hasta)} с, после «${m.disparo}»: здесь диктуется промпт; положите его в tarjetas_forzadas с variante prompt и дословным текстом${puesto ? ' (здесь уже есть карточка prompt)' : ''}. Что было сказано: «${m.texto}».`);
		lineas.push(`  - \`{"texto": "<дословный промпт, без слов-паразитов>", "variante": "prompt", "desde_palabra": "${m.desde_palabra}"}\`: появляется печатаясь (~31 симв./с) под ваш стук клавиш; длиннее ~120 символов сам делится на две карточки подряд.`);
	}
	lineas.push('');

	lineas.push('## Отброшено');
	lineas.push('');
	if (plan.descartes.length === 0) lineas.push('- Ничего.');
	for (const x of plan.descartes) lineas.push(`- ${s2(x.t)} с «${x.palabra}» · ${x.que}: ${x.motivo}.`);
	lineas.push('');

	lineas.push('## Зумы, эффекты и выделение');
	lineas.push('');
	const zi = d.zooms;
	if (!zi || !zi.config) lineas.push(`- Зумы: нет (${zi?.motivo || textoMedida(estilo.zooms_por_min)}).`);
	else if (zi.zooms.length === 0) lineas.push(`- Зумы: нет: стиль просит ${zi.config.por_min}/мин (${zi.config.fuente}), но не нашлось фразы без слоёв.`);
	else {
		lineas.push(`- Зумы: ${zi.zooms.length} (${zi.config.por_min}/мин · ×${zi.config.escala} · ${zi.config.transicion}; ${zi.config.fuente}). Только там, где сверху нет слоёв; чтобы убрать: \`"sin_zooms": true\` в director-notes.json.`);
		for (const z of zi.zooms) lineas.push(`  - ${z.id} ${s2(z.desde)}–${s2(z.hasta)} с · ×${z.escala} к (${z.origen.x}, ${z.origen.y}) · ${z.motivo}`);
	}
	lineas.push(plan.efectos.length ? `- Размытие: ${plan.efectos.map((x) => `${s2(x.desde)}–${s2(x.hasta)} с`).join(', ')} (${textoMedida(estilo.desenfoque_por_min, '/мин')}; всегда с карточками сверху, макс. 1 на 30 с).` : `- Размытие: нет (${textoMedida(estilo.desenfoque_por_min)}).`);
	lineas.push(`- Выделение в субтитрах: resaltar_palabras = [] (${textoMedida(estilo.resaltado_pct, ' %')}).`);
	lineas.push('');

	lineas.push('## Музыка');
	lineas.push('');
	const mus = d.musica;
	lineas.push(mus ? `- ${mus.asset} · ${mus.ganancia_db} dB, приглушается на ${mus.duck_db} dB, пока вы говорите, затухание ${mus.fundido_s} с${mus.inicio_s ? `, с ${mus.inicio_s} с трека` : ''}. Чтобы убрать: \`"musica": false\` в director-notes.json.` : '- Без музыки. Чтобы добавить: положите трек в projects/<slug>/music/ или `"musica": {"asset": "p/<slug>/music/x.mp3"}` в director-notes.json.');
	lineas.push('');

	lineas.push('## SFX');
	lineas.push('');
	if (!d.sfx) lineas.push('- Без SFX (--sin-sfx): выберите их потом через `npx tsx tools/sfx/pick.ts --edicion … --salida …`.');
	else for (const x of d.sfx) lineas.push(`- ${s2(x.t)} с · ${x.id} (${x.tipo}): ${x.que}`);
	lineas.push('');

	if (d.validacion && d.validacion.hallazgos.length) {
		lineas.push('## FAIL из validate.ts');
		lineas.push('');
		for (const h of d.validacion.hallazgos) lineas.push(`- [${h.numero ?? h.regla}] ${h.donde}: ${h.detalle}`);
		lineas.push('');
	}

	lineas.push('## Использованный стиль (каждое число с n и источником)');
	lineas.push('');
	const filas: Array<[string, string]> = [
		['Карточек в минуту', textoMedida(estilo.ritmo.tarjetas_por_min)],
		['Стикеров в минуту', textoMedida(estilo.ritmo.stickers_por_min)],
		['Длительность карточки p10/p50', `${textoMedida(estilo.duracion.tarjeta.p10, ' с')} · ${textoMedida(estilo.duracion.tarjeta.p50, ' с')}`],
		['Длительность стикера p10/p50', `${textoMedida(estilo.duracion.sticker.p10, ' с')} · ${textoMedida(estilo.duracion.sticker.p50, ' с')}`],
		['Минимальный интервал', textoMedida(estilo.separacion_min_s, ' с')],
		['Минимум на слово', textoMedida(estilo.min_por_palabra_s, ' с')],
		['Задержка появления', textoMedida(estilo.desfase_aparicion_s, ' с')],
		['Ширина стикера p10/p50 (видимая)', `${textoMedida(estilo.sticker.ancho_p10, ' px')} · ${textoMedida(estilo.sticker.ancho_p50, ' px')}`],
		['Центр стикеров по y', textoMedida(estilo.sticker.centro_y, ' px')],
		['Карточка: y, интервал, масштаб списка', `${textoMedida(estilo.tarjeta.y, ' px')} · ${textoMedida(estilo.tarjeta.separacion_px, ' px')} · ${textoMedida(estilo.tarjeta.escala_lista)}`],
		['Карточка: диапазон центра в рилсе (p10–p90)', `${textoMedida(estilo.tarjeta.y_rango.p10, ' px')} · ${textoMedida(estilo.tarjeta.y_rango.p90, ' px')}`],
		['Защищённая зона: отступ под ртом', textoMedida(estilo.cabeza.margen_boca, ' px')],
		['Предпочтение: воздух под подбородком', textoMedida(estilo.cabeza.margen_barbilla, ' px')],
		['Высота лица в ваших рилсах (порог крупного плана = её p90)', textoMedida(estilo.encuadre.alto_cara, ' px')],
		['Длительность ваших вставок (предложенные демо длятся её p90)', `${textoMedida(estilo.insert.duracion_p50, ' с')} · p90 ${textoMedida(estilo.insert.duracion_p90, ' с')}`],
		['Заголовок: y', textoMedida(estilo.titular.y, ' px')],
		['Полоса субтитров', `${d.franja.y0}–${d.franja.y1} (${d.franja.fuente})`],
		['Зона интерфейса сверху / по бокам', `${textoMedida(estilo.zona_ui.arriba, ' px')} · ${textoMedida(estilo.zona_ui.izquierda, ' px')}`],
		['tapaCabeza на рилс (p90)', textoMedida(estilo.tapa_cabeza_p90)],
	];
	lineas.push('| что | значение |');
	lineas.push('|---|---|');
	for (const [a, b] of filas) lineas.push(`| ${a} | ${celda(b)} |`);
	lineas.push('');
	const todos = [...plan.avisos, ...d.avisos];
	if (todos.length) {
		lineas.push('## Предупреждения');
		lineas.push('');
		for (const a of todos) lineas.push(`- ${a}`);
		lineas.push('');
	}
	return `${lineas.join('\n')}\n`;
}
