'use client';

import {Button, InlineNotification} from '@carbon/react';
import {Renew} from '@carbon/icons-react';
import type {Checkpoint, JobView} from '@/lib/shared/types';
import {stageName} from '@/lib/shared/stages';

type Props = {
	checkpoint: Checkpoint;
	failedStage: string | null;
	stalled: boolean;
	messages: string[];
	/** The last job of this reel, if the server still remembers it: its full log opens in the log window. */
	lastJob: JobView | undefined;
	/** Starts preparation again from the raw video; null when the raw video is unknown. */
	onRetry: (() => void) | null;
	onOpenLog: (id: string) => void;
};

/** Which button repeats a stage that failed after a checkpoint: it is already on the page, next to the decision. */
const RETRY_HINT: Record<Exclude<Checkpoint, null>, string> = {
	texto: 'Исправьте причину и нажмите «Утвердить текст» ещё раз.',
	direccion: 'Исправьте причину и нажмите «Утвердить и собрать черновик» в панели справа ещё раз.',
	revision: 'Исправьте причину и повторите действие в панели «Готов ли к финалу»: черновик или финальный рендер.',
	listo: 'Исправьте причину и повторите рендер в панели справа.',
};

/**
 * A failed or cut-off stage always comes with what happened and the way out (Carbon: an error names the problem and
 * offers the fix). Before the text checkpoint the way out is here; after it, it is the stage's own button.
 */
export function RecoveryBanner({checkpoint, failedStage, stalled, messages, lastJob, onRetry, onOpenLog}: Props) {
	if (!failedStage && !(stalled && checkpoint === null)) return null;
	const failed = failedStage !== null;
	const title = failed ? `Этап «${stageName(failedStage)}» не прошёл` : 'Подготовка остановилась на полпути';
	// The first message is the cause ("whisper-cli not found"); the last one only says which stage stopped.
	const reason = messages[0] ?? null;
	const subtitle = failed
		? (reason ?? 'Причина записана в лог задачи.')
		: 'Задача прервалась, например, когда сервер MG-Studio перезапускали. Готовые фрагменты транскрипции сохранены, повтор продолжит с них.';
	const showRetry = checkpoint === null && onRetry !== null;
	const retryLabel = failed ? `Повторить: ${stageName(failedStage)}` : 'Продолжить подготовку';

	return (
		<div className="rf-stack" style={{gap: '0.5rem'}}>
			<InlineNotification kind={failed ? 'error' : 'warning'} hideCloseButton title={title} subtitle={subtitle} style={{maxWidth: 'none'}} />
			<div className="rf-row">
				{showRetry ? (
					<Button size="sm" renderIcon={Renew} onClick={onRetry ?? undefined}>
						{retryLabel}
					</Button>
				) : null}
				{lastJob ? (
					<Button size="sm" kind="ghost" onClick={() => onOpenLog(lastJob.id)}>
						Открыть лог
					</Button>
				) : null}
				{checkpoint !== null ? <span className="rf-muted" style={{fontSize: '0.85rem'}}>{RETRY_HINT[checkpoint]}</span> : null}
				{checkpoint === null && onRetry === null ? <span className="rf-muted" style={{fontSize: '0.85rem'}}>Исходное видео неизвестно: начните заново через «Новый рилс».</span> : null}
			</div>
			{messages.length > 1 ? (
				<details>
					<summary className="rf-muted" style={{cursor: 'pointer', fontSize: '0.85rem'}}>
						Все сообщения ({messages.length})
					</summary>
					<pre className="rf-log" style={{maxHeight: '12rem', marginTop: '0.5rem', whiteSpace: 'pre-wrap'}}>{messages.join('\n\n')}</pre>
				</details>
			) : null}
		</div>
	);
}
