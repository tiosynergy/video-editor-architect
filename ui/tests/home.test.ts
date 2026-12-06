import {describe, expect, it} from 'vitest';
import {compareHome, homeEntry} from '@/lib/shared/home';
import type {ProjectSummary} from '@/lib/shared/types';

const base: ProjectSummary = {
	slug: 'test',
	checkpoint: null,
	version: null,
	updatedAt: '2026-12-01T10:00:00.000Z',
	latestVideo: null,
	failedStage: null,
	stalled: true,
	rawSource: 'input/raw.mp4',
};
const p = (over: Partial<ProjectSummary>): ProjectSummary => ({...base, ...over});

describe('homeEntry', () => {
	it('busy wins over everything: in work, open', () => {
		const e = homeEntry(p({failedStage: 'transcribir', stalled: false}), true);
		expect(e).toMatchObject({group: 'working', status: 'Идёт монтаж', action: {kind: 'link', label: 'Открыть'}});
	});

	it('failed preparation with a raw source: retry the stage, in Russian, on top', () => {
		const e = homeEntry(p({failedStage: 'transcribir', stalled: false}), false);
		expect(e).toEqual({group: 'attention', status: 'Этап «транскрипция» не прошёл', action: {kind: 'retry', label: 'Повторить: транскрипция'}, order: 0, tone: 'error'});
	});

	it('failed preparation without a raw source: only open', () => {
		const e = homeEntry(p({failedStage: 'base', stalled: false, rawSource: null}), false);
		expect(e.action).toEqual({kind: 'link', label: 'Открыть'});
		expect(e.status).toBe('Этап «база» не прошёл');
	});

	it('stalled preparation: continue, or open without a raw source', () => {
		expect(homeEntry(p({}), false)).toEqual({group: 'attention', status: 'Подготовка прервана', action: {kind: 'retry', label: 'Продолжить подготовку'}, order: 0, tone: 'warning'});
		expect(homeEntry(p({rawSource: null}), false).action).toEqual({kind: 'link', label: 'Открыть'});
	});

	it('failure after a checkpoint: open and retry there', () => {
		const e = homeEntry(p({checkpoint: 'revision', failedStage: 'render final', stalled: false, version: 2}), false);
		expect(e).toMatchObject({group: 'attention', status: 'Этап «финальный рендер» не прошёл', action: {kind: 'link', label: 'Открыть и повторить'}, order: 0});
	});

	it('checkpoints wait for the author, below the problems', () => {
		expect(homeEntry(p({checkpoint: 'texto', stalled: false}), false)).toMatchObject({group: 'attention', status: 'Ждёт утверждения текста', action: {label: 'Утвердить текст'}, order: 1, tone: 'info'});
		expect(homeEntry(p({checkpoint: 'direccion', stalled: false}), false)).toMatchObject({status: 'Режиссура готова, ждёт решения', action: {label: 'Проверить режиссуру'}, order: 1});
		expect(homeEntry(p({checkpoint: 'revision', stalled: false, version: 3}), false)).toMatchObject({status: 'Черновик v3 ждёт ревью', action: {label: 'Открыть ревью'}, order: 1});
	});

	it('finished reel goes to done', () => {
		expect(homeEntry(p({checkpoint: 'listo', stalled: false, version: 4}), false)).toEqual({group: 'done', status: 'Финал v4 готов', action: {kind: 'link', label: 'Смотреть финал'}, order: 0, tone: 'success'});
	});

	it('no Spanish in what the page shows', () => {
		for (const stage of ['transcribir', 'subtítulos', 'dirección (borrador)', 'cortes (propuesta)']) {
			const e = homeEntry(p({failedStage: stage, stalled: false}), false);
			expect(`${e.status} ${e.action.label}`).not.toMatch(/[áéíóúñ]|transcribir|cortes|borrador/i);
		}
	});
});

describe('compareHome', () => {
	it('order first, then newest first', () => {
		const items = [
			{p: p({slug: 'old-wait', checkpoint: 'texto', updatedAt: '2026-12-01T00:00:00Z'}), at: 'old-wait'},
			{p: p({slug: 'new-wait', checkpoint: 'texto', updatedAt: '2026-12-03T00:00:00Z'}), at: 'new-wait'},
			{p: p({slug: 'error', failedStage: 'base', updatedAt: '2026-11-01T00:00:00Z'}), at: 'error'},
		].map(({p: proj}) => ({p: proj, entry: homeEntry(proj, false)}));
		expect(items.sort(compareHome).map((i) => i.p.slug)).toEqual(['error', 'new-wait', 'old-wait']);
	});
});
