import {describe, expect, it} from 'vitest';
import {failureMessages} from '@/lib/shared/failures';

const LOG = [
	'2026-12-05T22:08:19.250Z {"mensaje":"Не нашёл whisper-cli.","codigo":2}',
	'2026-12-05T22:08:19.316Z {"mensaje":"Не получилось завершить этап «транскрипция».","codigo":2}',
	'2026-12-06T17:29:55.002Z {"mensaje":"Не получилось записать direction.json: projects/test3/direction.json отредактирован вручную.","codigo":2}',
	'не строка лога',
	'2026-12-06T17:30:00.000Z не json',
].join('\n');

describe('failureMessages', () => {
	it('takes the lines written while the failed stage ran', () => {
		const stage = {etapa: 'транскрипция', inicio: '2026-12-05T22:08:17.458Z', duracion_s: 1.9, ok: false};
		expect(failureMessages(LOG, 'test1', stage)).toEqual(['Не нашёл whisper-cli.', 'Не получилось завершить этап «транскрипция».']);
	});

	it('takes later lines that name the project folder', () => {
		const stage = {etapa: 'режиссура', inicio: '2026-12-06T17:00:00.000Z', duracion_s: 1, ok: false};
		expect(failureMessages(LOG, 'test3', stage)).toEqual(['Не получилось записать direction.json: projects/test3/direction.json отредактирован вручную.']);
		expect(failureMessages(LOG, 'test2', stage)).toEqual([]);
	});

	it('returns nothing without a log', () => {
		expect(failureMessages('', 'test1', undefined)).toEqual([]);
	});
});
