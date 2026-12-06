'use client';

import {Button, InlineNotification, TextArea} from '@carbon/react';
import {Reset, Undo} from '@carbon/icons-react';
import {useEffect, useRef, useState} from 'react';
import type {ProjectDetail} from '@/lib/shared/types';

type Props = {
	project: ProjectDetail;
	editable: boolean;
	/** Called with the edited script, or null when the text is approved as proposed. */
	onApprove: (script: string | null) => Promise<void>;
	busy: boolean;
};

/**
 * Checkpoint 1 as a mode of the window, not a separate step (UX research): the script is the main canvas,
 * discarded phrases stay visible, struck through, with their reason and a one-click way back (US-3.1, US-3.2).
 */
export function TranscriptPanel({project, editable, onApprove, busy}: Props) {
	const proposed = project.proposedText;
	const [script, setScript] = useState(proposed?.script ?? '');
	// Restored phrases are tracked by number: a repeated take is often a substring of the kept one.
	const [restored, setRestored] = useState<Set<number>>(new Set());
	// After approval the text is context, not the task: it starts folded so the player and the decision get the room.
	const [open, setOpen] = useState(false);
	const area = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		setScript(proposed?.script ?? '');
		setRestored(new Set());
	}, [proposed?.script]);

	if (!proposed) {
		return (
			<section className="rf-panel">
				<h3>Текст</h3>
				<p className="rf-muted">Текст появится после транскрипции и нарезки пауз.</p>
			</section>
		);
	}

	const changed = script.trim() !== proposed.script.trim();

	function restore(n: number, text: string) {
		setRestored((r) => new Set(r).add(n));
		const el = area.current;
		const at = el ? el.selectionStart : script.length;
		const before = script.slice(0, at);
		const after = script.slice(at);
		const sep = (s: string) => (s.length === 0 || s.endsWith('\n\n') ? '' : s.endsWith('\n') ? '\n' : '\n\n');
		setScript(`${before}${sep(before)}${text}\n\n${after.replace(/^\n+/, '')}`);
	}

	return (
		<section className="rf-panel rf-stack">
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<h3 style={{margin: 0}}>Текст</h3>
				{changed && editable ? (
					<Button kind="ghost" size="sm" renderIcon={Reset} onClick={() => {
						setScript(proposed.script);
						setRestored(new Set());
					}}>
						Как было
					</Button>
				) : null}
			</div>
			{editable ? (
				<>
					<p className="rf-muted" style={{fontSize: '0.85rem', margin: 0}}>
						Удаляй лишнее прямо в тексте. Можно исправить, как распозналось слово (тілі → цілі). Добавлять слова и менять порядок нельзя: монтаж режет только то, что сказано в записи.
					</p>
					<TextArea ref={area} id="script" labelText="Сценарий рилса (одна фраза на абзац)" hideLabel className="rf-script" rows={18} value={script} onChange={(e) => setScript(e.target.value)} />
				</>
			) : (
				<>
					<div className={open ? undefined : 'rf-folded'} style={{whiteSpace: 'pre-wrap', lineHeight: 1.6}}>
						{project.approvedText ?? proposed.script}
					</div>
					<Button kind="ghost" size="sm" style={{alignSelf: 'flex-start'}} onClick={() => setOpen((o) => !o)}>
						{open ? 'Свернуть текст' : 'Показать весь текст'}
					</Button>
				</>
			)}

			{proposed.discarded.length > 0 && (editable || open) ? (
				<div className="rf-stack" style={{gap: '0.5rem'}}>
					<strong style={{fontSize: '0.9rem'}}>Выброшено автоматически ({proposed.discarded.length})</strong>
					{proposed.discarded.map((d) => {
						const back = restored.has(d.n);
						return (
							<div key={d.n} className="rf-row" style={{justifyContent: 'space-between', flexWrap: 'nowrap', alignItems: 'flex-start'}}>
								<div>
									<span className={back ? undefined : 'rf-discarded'}>«{d.text}»</span>
									<div className="rf-muted" style={{fontSize: '0.8rem'}}>
										{d.from}–{d.to} · {d.reason}
									</div>
								</div>
								{editable && !back ? (
									<Button kind="ghost" size="sm" renderIcon={Undo} iconDescription="Вернуть" hasIconOnly tooltipPosition="left" onClick={() => restore(d.n, d.text)} />
								) : null}
							</div>
						);
					})}
				</div>
			) : null}

			{editable ? (
				<>
					{changed ? <InlineNotification kind="info" lowContrast hideCloseButton title="Текст изменён" subtitle="При утверждении сохраню его в edited-text-ui.md и передам в монтаж." /> : null}
					<Button disabled={busy} onClick={() => void onApprove(changed ? script : null)}>
						{busy ? 'Идёт задача…' : 'Утвердить текст'}
					</Button>
				</>
			) : null}
		</section>
	);
}
