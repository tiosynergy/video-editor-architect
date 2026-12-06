import type {Checkpoint} from '@/lib/shared/types';
import {stageName} from '@/lib/shared/stages';

/** The 4 steps of the reel workspace, in the order of edit.ts checkpoints. */
export const STEPS = [
	{key: 'texto', label: 'Текст', hint: 'убрать или вернуть фразы'},
	{key: 'direccion', label: 'Режиссура', hint: 'заголовок, карточки, стикеры'},
	{key: 'revision', label: 'Ревью', hint: 'черновик, проверка, QA'},
	{key: 'listo', label: 'Финал', hint: 'MP4 1440×2560'},
] as const;

export function stepIndex(c: Checkpoint): number {
	const i = STEPS.findIndex((s) => s.key === c);
	return i < 0 ? 0 : i;
}

export function stageTag(c: Checkpoint, failed: string | null, stalled = false): {text: string; type: 'red' | 'blue' | 'purple' | 'teal' | 'green' | 'gray' | 'warm-gray'} {
	if (failed) return {text: `ошибка: ${stageName(failed)}`, type: 'red'};
	// Preparation that no job is running any more (the caller checks the jobs) was cut off, not "in progress".
	if (c === null && stalled) return {text: 'подготовка прервана', type: 'warm-gray'};
	switch (c) {
		case 'texto':
			return {text: 'ждёт: текст', type: 'blue'};
		case 'direccion':
			return {text: 'ждёт: режиссура', type: 'purple'};
		case 'revision':
			return {text: 'ждёт: ревью', type: 'teal'};
		case 'listo':
			return {text: 'готово', type: 'green'};
		default:
			return {text: 'подготовка', type: 'gray'};
	}
}

export const mediaUrl = (path: string) => `/api/media?path=${encodeURIComponent(path)}`;

export function formatTime(s: number): string {
	const m = Math.floor(s / 60);
	const r = s - m * 60;
	return `${m}:${r.toFixed(1).padStart(4, '0')}`;
}
