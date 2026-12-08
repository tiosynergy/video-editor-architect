'use client';

import {Button, DismissibleTag, InlineNotification, Layer, Stack, Tag, TextInput} from '@carbon/react';
import {Add, TrashCan} from '@carbon/icons-react';
import {useCallback, useEffect, useState} from 'react';
import {api} from '@/components/JobsProvider';
import {correctionError, correctionKey, type VocabularyChange, type VocabularyState} from '@/lib/shared/vocabulary';

/**
 * Settings → Словарь: the creator's own terms and corrections (library/vocabulary.local.json, outside git), the
 * glossary Opus Clip, Submagic and CapCut keep. Terms go into whisper's prompt so it writes them right; corrections
 * fix what it still hears wrong, at the end of every transcription. The shared file is shown, not edited.
 */
export function VocabularyPanel() {
	const [state, setState] = useState<VocabularyState | null>(null);
	const [term, setTerm] = useState('');
	const [from, setFrom] = useState('');
	const [to, setTo] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState<string | null>(null);

	const load = useCallback(async () => {
		try {
			setState(await api<VocabularyState>('/api/vocabulary'));
		} catch (e) {
			setError((e as Error).message);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	if (!state) return error ? <InlineNotification kind="error" title="Словарь" subtitle={error} hideCloseButton /> : null;
	const local = state.local;

	async function save(change: VocabularyChange, message: string): Promise<boolean> {
		try {
			setState(await api<VocabularyState>('/api/vocabulary', {method: 'POST', body: JSON.stringify(change)}));
			setSaved(message);
			setError(null);
			return true;
		} catch (e) {
			setError((e as Error).message);
			setSaved(null);
			return false;
		}
	}

	async function addTerm() {
		const t = term.trim();
		if (!t) return;
		if (await save({op: 'addTerm', term: t}, `Термин «${t}» добавлен`)) setTerm('');
	}

	async function addCorrection() {
		const problem = correctionError(from, to);
		if (problem) {
			setError(problem);
			return;
		}
		const key = correctionKey(from);
		if (await save({op: 'addCorrection', from, to}, `Исправление «${key}» → «${to.trim()}» добавлено`)) {
			setFrom('');
			setTo('');
		}
	}

	const sharedCorrections = Object.entries(state.shared.correcciones).filter(([k]) => !(k in local.correcciones));

	return (
		<section className="rf-panel">
			<h3>Словарь терминов и брендов</h3>
			<p className="rf-muted" style={{marginBottom: '1rem'}}>
				Термины подсказываются локальному whisper, чтобы он сразу писал их правильно. Исправления применяются в конце каждого распознавания (и в облаке тоже): «как слышит» → «как пишется». Действуют на следующие транскрипции; для уже распознанного ролика используйте «Исправить слово» в окне «Текст». Хранится в library/vocabulary.local.json, в git не попадает.
			</p>
			{error ? <InlineNotification kind="error" title="Ошибка" subtitle={error} onClose={() => setError(null)} /> : null}
			{saved ? <InlineNotification kind="success" lowContrast title="Сохранено" subtitle={saved} onClose={() => setSaved(null)} /> : null}
			<Layer>
				<Stack gap={6}>
					<div className="rf-stack" style={{gap: '0.5rem'}}>
						<strong style={{fontSize: '0.9rem'}}>Термины ({state.shared.terminos.length + local.terminos.length})</strong>
						<div className="rf-row" style={{flexWrap: 'wrap', gap: '0.25rem'}}>
							{state.shared.terminos.map((t) => (
								<Tag key={`s-${t}`} type="gray" title="Из общего словаря репозитория">
									{t}
								</Tag>
							))}
							{local.terminos.map((t) => (
								<DismissibleTag
									key={`l-${t}`}
									type="blue"
									text={t}
									dismissTooltipLabel="Убрать"
									onClose={() => void save({op: 'removeTerm', term: t}, `Термин «${t}» убран`)}
								/>
							))}
							{state.shared.terminos.length + local.terminos.length === 0 ? <span className="rf-muted">Пока пусто.</span> : null}
						</div>
						<div className="rf-row" style={{alignItems: 'flex-end', flexWrap: 'nowrap'}}>
							<TextInput id="voc-term" labelText="Новый термин" placeholder="Claude Code" value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void addTerm()} />
							<Button kind="tertiary" size="md" renderIcon={Add} onClick={() => void addTerm()}>
								Добавить
							</Button>
						</div>
					</div>
					<div className="rf-stack" style={{gap: '0.5rem'}}>
						<strong style={{fontSize: '0.9rem'}}>Исправления ({sharedCorrections.length + Object.keys(local.correcciones).length})</strong>
						{sharedCorrections.map(([k, v]) => (
							<div key={`s-${k}`} className="rf-row rf-muted" title="Из общего словаря репозитория">
								«{k}» → «{v}»
							</div>
						))}
						{Object.entries(local.correcciones).map(([k, v]) => (
							<div key={`l-${k}`} className="rf-row" style={{justifyContent: 'space-between', flexWrap: 'nowrap'}}>
								<span>
									«{k}» → «{v}»
								</span>
								<Button
									kind="ghost"
									size="sm"
									hasIconOnly
									renderIcon={TrashCan}
									iconDescription="Убрать"
									tooltipPosition="left"
									onClick={() => void save({op: 'removeCorrection', from: k}, `Исправление «${k}» убрано`)}
								/>
							</div>
						))}
						<div className="rf-row" style={{alignItems: 'flex-end', flexWrap: 'nowrap'}}>
							<TextInput id="voc-from" labelText="Как слышит whisper" placeholder="хелеці" value={from} onChange={(e) => setFrom(e.target.value)} />
							<TextInput id="voc-to" labelText="Как пишется" placeholder="хайлайті" value={to} onChange={(e) => setTo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void addCorrection()} />
							<Button kind="tertiary" size="md" renderIcon={Add} onClick={() => void addCorrection()}>
								Добавить
							</Button>
						</div>
					</div>
				</Stack>
			</Layer>
		</section>
	);
}
