'use client';

import {Button, Checkbox, InlineNotification, Modal, TextArea, TextInput} from '@carbon/react';
import {Edit, Pen, Reset, Undo} from '@carbon/icons-react';
import {useEffect, useRef, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {bare, correctionProblem, heardIndex, isSplitPart, placeRestored, reopenWarning, respell, sameWord, secondsOf, TEXT_SAVED, wordAt, wordKey, type WordSpan} from '@/lib/shared/text';
import type {ProjectDetail} from '@/lib/shared/types';

type Props = {
	project: ProjectDetail;
	editable: boolean;
	/** Called with the edited script, or null when the text is approved as proposed. */
	onApprove: (script: string | null) => Promise<void>;
	busy: boolean;
	/** After the text stage: «Вернуться к тексту» opens it again (not while a job of the reel runs). */
	reopenable?: boolean;
	/** Approves the reopened text; resolves to the error message, or null when the rebuild is queued. */
	onReapprove?: (script: string) => Promise<string | null>;
};


/**
 * Checkpoint 1 as a mode of the window, not a separate step (UX research): the script is the main canvas,
 * discarded phrases stay visible, struck through, with their reason and a one-click way back (US-3.1, US-3.2).
 */
export function TranscriptPanel({project, editable, onApprove, busy, reopenable = false, onReapprove}: Props) {
	const proposed = project.proposedText;
	// «Вернуться к тексту»: the approved text (with the creator's own fixes) is what opens again, not the proposal.
	const [reopened, setReopened] = useState(false);
	const [asking, setAsking] = useState(false);
	const [saving, setSaving] = useState(false);
	const savingRef = useRef(false);
	const [reopenError, setReopenError] = useState<string | null>(null);
	const startText = reopened ? (project.approvedText ?? proposed?.script ?? '') : (proposed?.script ?? '');
	const editing = editable || reopened;
	const [script, setScript] = useState(proposed?.script ?? '');
	// Restored phrases are tracked by number: a repeated take is often a substring of the kept one.
	const [restored, setRestored] = useState<Set<number>>(new Set());
	// After approval the text is context, not the task: it starts folded so the player and the decision get the room.
	const [open, setOpen] = useState(false);
	const area = useRef<HTMLTextAreaElement>(null);
	// «Исправить слово» (Descript's Correct): the spelling of a spoken word changes, its sound and timing do not.
	const [fix, setFix] = useState<{span: WordSpan | null; from: string; heard: string | null; part: boolean; to: string; all: boolean; remember: boolean} | null>(null);
	const [fixError, setFixError] = useState<string | null>(null);
	const [fixSaving, setFixSaving] = useState(false);
	const [fixDone, setFixDone] = useState<string | null>(null);

	useEffect(() => {
		setScript(startText);
		setRestored(new Set());
	}, [startText]);
	// The rebuild moved the reel back to the director: the reopened editor has done its job.
	useEffect(() => {
		if (editable) setReopened(false);
	}, [editable]);

	if (!proposed) {
		return (
			<section className="rf-panel">
				<h3>Текст</h3>
				<p className="rf-muted">Текст появится после транскрипции и нарезки пауз.</p>
			</section>
		);
	}

	const changed = script.trim() !== startText.trim();

	function restore(n: number, text: string, from: string) {
		setRestored((r) => new Set(r).add(n));
		// Where it was said, so cuts.ts finds the words in order; the cursor only when the place cannot be found.
		const placed = placeRestored(script, text, project.spoken, {from: secondsOf(from), starts: project.spokenStarts});
		if (placed !== null) {
			setScript(placed);
			return;
		}
		const el = area.current;
		const at = el ? el.selectionStart : script.length;
		const before = script.slice(0, at);
		const after = script.slice(at);
		const sep = (s: string) => (s.length === 0 || s.endsWith('\n\n') ? '' : s.endsWith('\n') ? '\n' : '\n\n');
		setScript(`${before}${sep(before)}${text}\n\n${after.replace(/^\n+/, '')}`);
	}

	function openFix() {
		const el = area.current;
		const span = el ? wordAt(script, el.selectionStart, el.selectionEnd) : null;
		setFixError(null);
		setFixDone(null);
		// «Как распознано» is what whisper wrote there, even when the script already spells it another way.
		// Only when the place in the recording is clear; otherwise the creator says what whisper heard.
		const i = span ? heardIndex(script, span, project.spoken) : null;
		const from = i !== null ? bare(project.spoken[i]) : span ? bare(span.text) : '';
		// The correction is kept under what whisper itself wrote ("cloud"), not the dictionary's spelling ("Claude"):
		// transcribe.ts applies each correction once, to whisper's own word.
		const raw = i !== null ? (project.spokenHeard?.[i] ?? '') : '';
		const heard = i !== null ? bare(raw || project.spoken[i]) || from : null;
		// The dictionary split one word of whisper into several ("Claudelanada" → "Claude de la nada"): a dictionary
		// entry for one piece would replace the whole rule and lose the rest, so only this reel is corrected.
		const part = i !== null && isSplitPart(project.spokenHeard ?? [], i);
		setFix({span, from, heard, part, to: '', all: false, remember: false});
	}

	async function applyFix() {
		if (!fix || fixSaving) return;
		const problem = correctionProblem(fix.from, fix.to);
		if (problem) {
			setFixError(problem);
			return;
		}
		// Everywhere: the heard spelling and the one under the cursor (the script may carry either).
		const everywhere = [...sameWord(script, fix.from), ...(fix.span ? sameWord(script, fix.span.text) : [])].filter((s, i, all) => all.findIndex((x) => x.start === s.start) === i);
		const spans = fix.all || !fix.span ? everywhere : [fix.span];
		if (spans.length === 0) {
			setFixError(`«${fix.from}» нет в тексте.`);
			return;
		}
		setFixSaving(true);
		try {
			await api(`/api/projects/${encodeURIComponent(project.slug)}/corrections`, {method: 'POST', body: JSON.stringify({from: fix.from, heard: fix.heard ?? fix.from, to: fix.to, remember: fix.remember && !fix.part})});
			setScript(respell(script, spans, fix.to));
			setFixDone(
				`«${fix.from}» → «${fix.to.trim()}»${spans.length > 1 ? ` (${spans.length} раза)` : ''}: в субтитрах будет так, звук и тайминг от услышанного слова.${fix.remember && !fix.part ? ' Записал в словарь для следующих роликов.' : ''}`,
			);
			setFix(null);
		} catch (e) {
			setFixError((e as Error).message);
		} finally {
			setFixSaving(false);
		}
	}

	const fixCount = fix && fix.from ? new Set([...sameWord(script, fix.from), ...(fix.span ? sameWord(script, fix.span.text) : [])].map((s) => s.start)).size : 0;

	return (
		<section className="rf-panel rf-stack">
			<div className="rf-row" style={{justifyContent: 'space-between'}}>
				<h3 style={{margin: 0}}>Текст</h3>
				{changed && editing ? (
					<Button kind="ghost" size="sm" renderIcon={Reset} onClick={() => {
						setScript(startText);
						setRestored(new Set());
					}}>
						Как было
					</Button>
				) : null}
				{!editing && reopenable && onReapprove ? (
					<Button kind="ghost" size="sm" renderIcon={Edit} disabled={busy} onClick={() => setAsking(true)}>
						Вернуться к тексту
					</Button>
				) : null}
			</div>
			<Modal
				open={asking}
				modalHeading="Вернуться к тексту?"
				primaryButtonText="Открыть текст"
				secondaryButtonText="Отмена"
				size="sm"
				onRequestClose={() => setAsking(false)}
				onRequestSubmit={() => {
					setAsking(false);
					setReopenError(null);
					setReopened(true);
				}}
			>
				<p>{reopenWarning(project.versions.at(-1))}</p>
			</Modal>
			<Modal
				open={fix !== null}
				modalHeading="Исправить слово"
				primaryButtonText={fixSaving ? 'Сохраняю…' : 'Исправить'}
				primaryButtonDisabled={fixSaving}
				secondaryButtonText="Отмена"
				size="sm"
				onRequestClose={() => setFix(null)}
				onRequestSubmit={() => void applyFix()}
			>
				{fix ? (
					<div className="rf-stack">
						<p className="rf-muted" style={{margin: 0}}>
							Меняется только написание в субтитрах. Звук и тайминг остаются от слова, которое услышал whisper, похожесть букв не важна.
						</p>
						<TextInput
							id="fix-from"
							labelText="Как распознано"
							value={fix.from}
							readOnly={fix.heard !== null}
							helperText={
								fix.heard !== null
									? [
											wordKey(fix.heard) !== wordKey(fix.from) ? `whisper написал «${fix.heard}», словарь исправил на «${fix.from}».` : 'Так услышал whisper.',
											fix.span && wordKey(fix.span.text) !== wordKey(fix.from) ? `В тексте сейчас: «${fix.span.text}».` : '',
										]
											.filter(Boolean)
											.join(' ')
									: fix.span
										? 'Не могу точно понять, какое слово записи стоит здесь (рядом вырезанный кусок или повтор): впишите, как его распознал whisper.'
										: 'Курсор не стоял на слове: впишите его, исправлю все такие места.'
							}
							onChange={(e) => setFix({...fix, from: e.target.value})}
						/>
						<TextInput id="fix-to" labelText="Как правильно" value={fix.to} autoFocus onChange={(e) => setFix({...fix, to: e.target.value})} />
						<Checkbox
							id="fix-all"
							labelText={`Исправить везде в ролике${fixCount > 0 ? ` (найдено: ${fixCount})` : ''}`}
							checked={fix.all || fix.span === null}
							disabled={fix.span === null}
							onChange={(_, {checked}) => setFix({...fix, all: checked})}
						/>
						<Checkbox
							id="fix-remember"
							labelText="Запомнить в словаре: в следующих роликах писать сразу так"
							helperText={fix.part ? `Словарь сам делает из «${fix.heard}» несколько слов: исправьте это правило в Настройках → «Словарь терминов и брендов».` : undefined}
							disabled={fix.part}
							checked={fix.remember && !fix.part}
							onChange={(_, {checked}) => setFix({...fix, remember: checked})}
						/>
						{fixError ? <InlineNotification kind="error" lowContrast hideCloseButton title="Не получилось" subtitle={fixError} /> : null}
					</div>
				) : null}
			</Modal>
			{editing ? (
				<>
					<p className="rf-muted" style={{fontSize: '0.85rem', margin: 0}}>
						Удаляйте лишнее прямо в тексте. Написание слова можно менять как угодно (хелеці → хайлайті): звук и тайминг останутся от услышанного слова. Для этого есть «Исправить слово» с «Исправить везде». Добавлять слова и менять порядок нельзя: монтаж режет только то, что сказано в записи.
					</p>
					<TextArea ref={area} id="script" labelText="Сценарий рилса (одна фраза на абзац)" hideLabel className="rf-script" rows={18} value={script} onChange={(e) => setScript(e.target.value)} />
					<div className="rf-row">
						<Button kind="tertiary" size="sm" renderIcon={Pen} onClick={openFix}>
							Исправить слово
						</Button>
						<span className="rf-muted" style={{fontSize: '0.8rem'}}>Поставьте курсор на слово, которое распозналось неправильно.</span>
					</div>
					{fixDone ? <InlineNotification kind="success" lowContrast title="Исправлено" subtitle={fixDone} onClose={() => setFixDone(null)} /> : null}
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

			{proposed.discarded.length > 0 && (editing || open) ? (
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
								{editing && !back ? (
									<Button kind="ghost" size="sm" renderIcon={Undo} iconDescription="Вернуть" hasIconOnly tooltipPosition="left" onClick={() => restore(d.n, d.text, d.from)} />
								) : null}
							</div>
						);
					})}
				</div>
			) : null}

			{reopened ? (
				<>
					{reopenError ? <InlineNotification kind="error" lowContrast hideCloseButton title="Не получилось" subtitle={reopenError} /> : null}
					<div className="rf-row">
						<Button
							// Unchanged text is allowed too: it rebuilds the reel on the same text (the retry after a failed director).
							disabled={busy || saving}
							onClick={async () => {
								if (savingRef.current || !onReapprove) return;
								savingRef.current = true;
								setSaving(true);
								setReopenError(null);
								try {
									const error = await onReapprove(script);
									if (error) setReopenError(error);
									else setReopened(false);
								} finally {
									savingRef.current = false;
									setSaving(false);
								}
							}}
						>
							{saving ? 'Сохраняю…' : reopenError?.startsWith(TEXT_SAVED) ? 'Пересобрать' : 'Утвердить текст'}
						</Button>
						<Button kind="secondary" disabled={saving} onClick={() => setReopened(false)}>
							Отмена
						</Button>
					</div>
				</>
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
