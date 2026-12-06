import {stageName} from './stages';
import type {ProjectSummary} from './types';

export type HomeGroup = 'attention' | 'working' | 'done';

/** Colour of the card's left stripe. */
export type HomeTone = 'error' | 'warning' | 'info' | 'success' | 'working';

export type HomeAction = {kind: 'link'; label: string} | {kind: 'retry'; label: string};

export type HomeEntry = {
	group: HomeGroup;
	status: string;
	action: HomeAction;
	/** Within a group: lower first (problems above checkpoints waiting for a decision). */
	order: number;
	tone: HomeTone;
};

const link = (label: string): HomeAction => ({kind: 'link', label});

/** What the home page shows for a reel: which section, one status line and the one next step. */
export function homeEntry(p: ProjectSummary, busy: boolean): HomeEntry {
	if (busy) return {group: 'working', status: 'Идёт монтаж', action: link('Открыть'), order: 0, tone: 'working'};

	if (p.failedStage) {
		const stage = stageName(p.failedStage);
		const status = `Этап «${stage}» не прошёл`;
		if (p.checkpoint === null) {
			const action: HomeAction = p.rawSource ? {kind: 'retry', label: `Повторить: ${stage}`} : link('Открыть');
			return {group: 'attention', status, action, order: 0, tone: 'error'};
		}
		return {group: 'attention', status, action: link('Открыть и повторить'), order: 0, tone: 'error'};
	}

	const v = p.version !== null ? ` v${p.version}` : '';
	switch (p.checkpoint) {
		case null: {
			// Preparation stopped without an error (stalled is true whenever there is no checkpoint and no failure).
			const action: HomeAction = p.rawSource ? {kind: 'retry', label: 'Продолжить подготовку'} : link('Открыть');
			return {group: 'attention', status: 'Подготовка прервана', action, order: 0, tone: 'warning'};
		}
		case 'texto':
			return {group: 'attention', status: 'Ждёт утверждения текста', action: link('Утвердить текст'), order: 1, tone: 'info'};
		case 'direccion':
			return {group: 'attention', status: 'Режиссура готова, ждёт решения', action: link('Проверить режиссуру'), order: 1, tone: 'info'};
		case 'revision':
			return {group: 'attention', status: `Черновик${v} ждёт ревью`, action: link('Открыть ревью'), order: 1, tone: 'info'};
		case 'listo':
			return {group: 'done', status: `Финал${v} готов`, action: link('Смотреть финал'), order: 0, tone: 'success'};
	}
}

/** Sort inside a section: order, then the most recently changed first. */
export function compareHome(a: {entry: HomeEntry; p: ProjectSummary}, b: {entry: HomeEntry; p: ProjectSummary}): number {
	return a.entry.order - b.entry.order || b.p.updatedAt.localeCompare(a.p.updatedAt);
}
