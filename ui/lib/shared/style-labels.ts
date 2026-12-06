/**
 * Russian labels for the style registry (style/styles/styles.json).
 * The registry keeps Spanish/English text for the CLI and Claude; MG-Studio shows the interface in Russian,
 * so built-in styles get a Russian name and summary here. Styles the creator made keep their own text.
 */

export const STATE_TEXT: Record<string, string> = {aprobado: 'утверждён', 'en-prueba': 'на пробе', base: 'базовый', descartado: 'отброшен'};

const BUILTIN_RU: Record<string, {nombre: string; resumen: string}> = {
	'neutral-base': {
		nombre: 'Базовый нейтральный',
		resumen:
			'Универсальный стартовый стиль: белые субтитры с чёрной обводкой по 2–3 слова внизу, карточки с ключевыми словами, без стикеров и мемов, скорость 1.0, тишина вырезается.',
	},
};

export function stateText(estado: string): string {
	return STATE_TEXT[estado] ?? estado;
}

export function styleName(s: {id: string; nombre: string}): string {
	return BUILTIN_RU[s.id]?.nombre ?? s.nombre;
}

export function styleSummary(s: {id: string; resumen: string | null}): string | null {
	return BUILTIN_RU[s.id]?.resumen ?? s.resumen;
}
