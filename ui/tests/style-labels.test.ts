import {describe, expect, it} from 'vitest';
import {stateText, styleName, styleSummary} from '../lib/shared/style-labels';

describe('style labels', () => {
	it('shows the built-in base style in Russian', () => {
		const s = {id: 'neutral-base', nombre: 'Base neutra', resumen: 'Arranque genérico / generic starter'};
		expect(styleName(s)).toBe('Базовый нейтральный');
		expect(styleSummary(s)).toMatch(/^Универсальный стартовый стиль/);
	});

	it("keeps the creator's own styles as written", () => {
		const s = {id: 'mi-estilo', nombre: 'Мой стиль', resumen: null};
		expect(styleName(s)).toBe('Мой стиль');
		expect(styleSummary(s)).toBeNull();
	});

	it('translates states and leaves unknown ones as is', () => {
		expect(stateText('base')).toBe('базовый');
		expect(stateText('aprobado')).toBe('утверждён');
		expect(stateText('otro')).toBe('otro');
	});
});
