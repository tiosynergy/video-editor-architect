import 'server-only';
import {existsSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {cleanVocabulary, correctionKey, type Vocabulary, type VocabularyState} from '@/lib/shared/vocabulary';
import {isValidSlug, projectDir, repoRoot} from './root';

/**
 * The creator's dictionary of terms and corrections. library/vocabulary.json ships with the repository (read only
 * here); library/vocabulary.local.json is the creator's own (in .gitignore) and is what the page writes. The tools
 * read both (tools/lib/vocabulary.ts). A reel's own corrections («Исправить слово») go to projects/<slug>/corrections.json:
 * cuts.ts takes them as the spoken word's other spelling, so the subtitle changes and the sound and timing do not.
 */
export const sharedVocabularyPath = (): string => join(repoRoot(), 'library', 'vocabulary.json');
export const localVocabularyPath = (): string => join(repoRoot(), 'library', 'vocabulary.local.json');
export const PROJECT_CORRECTIONS = 'corrections.json';

function readFile(path: string): Vocabulary {
	if (!existsSync(path)) return {terminos: [], correcciones: {}};
	let raw: unknown;
	try {
		raw = JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''));
	} catch {
		throw new Error(`${path} — некорректный JSON: исправьте файл или удалите его`);
	}
	return cleanVocabulary(raw);
}

/** Keeps every other key of the file (a "_nota", say) and replaces only terms and corrections. */
function writeFile(path: string, v: Vocabulary): void {
	let rest: Record<string, unknown> = {};
	if (existsSync(path)) {
		try {
			const raw = JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, '')) as unknown;
			if (raw && typeof raw === 'object' && !Array.isArray(raw)) rest = raw as Record<string, unknown>;
		} catch {
			// A broken file is replaced: what the page shows is what gets written.
		}
	}
	const tmp = `${path}.tmp`;
	writeFileSync(tmp, `${JSON.stringify({...rest, terminos: v.terminos, correcciones: v.correcciones}, null, '\t')}\n`);
	renameSync(tmp, path);
}

export function readVocabulary(): VocabularyState {
	return {shared: readFile(sharedVocabularyPath()), local: readFile(localVocabularyPath())};
}

/** One change to the creator's own dictionary (VocabularyChange), applied to the file as it is now: two quick changes never undo each other. */
export function changeLocalVocabulary(input: unknown): VocabularyState {
	const c = (input ?? {}) as Record<string, unknown>;
	const text = (k: string): string => {
		if (typeof c[k] !== 'string' || (c[k] as string).trim() === '') throw new Error('пустое значение');
		return (c[k] as string).trim();
	};
	const local = readFile(localVocabularyPath());
	const shared = readFile(sharedVocabularyPath());
	let next: Vocabulary;
	switch (c.op) {
		case 'addTerm': {
			const term = text('term');
			if ([...shared.terminos, ...local.terminos].some((t) => t.toLocaleLowerCase() === term.toLocaleLowerCase())) throw new Error(`«${term}» уже есть в словаре`);
			next = {...local, terminos: [...local.terminos, term]};
			break;
		}
		case 'removeTerm': {
			const term = text('term');
			next = {...local, terminos: local.terminos.filter((t) => t !== term)};
			break;
		}
		case 'addCorrection':
			next = {...local, correcciones: {...local.correcciones, [correctionKey(text('from'))]: text('to')}};
			break;
		case 'removeCorrection': {
			const {[correctionKey(text('from'))]: _gone, ...rest} = local.correcciones;
			next = {...local, correcciones: rest};
			break;
		}
		default:
			throw new Error('неизвестное изменение словаря');
	}
	writeFile(localVocabularyPath(), cleanVocabulary(next, true));
	return readVocabulary();
}

function correctionsPath(slug: string): string {
	if (!isValidSlug(slug)) throw new Error(`неверное имя рилса: ${slug}`);
	const dir = projectDir(slug);
	if (!existsSync(dir)) throw new Error(`рилс «${slug}» не найден`);
	return join(dir, PROJECT_CORRECTIONS);
}

export function readProjectCorrections(slug: string): Record<string, string> {
	return readFile(correctionsPath(slug)).correcciones;
}

/**
 * «Исправить слово»: `from` (as whisper wrote it) is spelled `to` in this reel. With `remember`, also in the
 * creator's dictionary: future transcriptions write it right away, and `to` becomes a term whisper is told about.
 */
export function addCorrection(slug: string, from: string, to: string, remember: boolean): {project: Record<string, string>; vocabulary: VocabularyState} {
	const key = correctionKey(from);
	const value = to.trim();
	if (/\s/.test(key) || /\s/.test(value)) throw new Error('исправляется одно слово на одно слово: звук и тайминг берутся от одного услышанного слова');
	const clean = cleanVocabulary({correcciones: {[key]: value}}, true).correcciones;
	if (!clean[key]) throw new Error('исправление должно быть одним словом на одно слово');
	const path = correctionsPath(slug);
	const current = readFile(path);
	writeFile(path, {terminos: current.terminos, correcciones: {...current.correcciones, [key]: value}});
	if (remember) {
		const local = readFile(localVocabularyPath());
		const terms = local.terminos.some((t) => t.toLocaleLowerCase() === value.toLocaleLowerCase()) ? local.terminos : [...local.terminos, value];
		writeFile(localVocabularyPath(), {terminos: terms, correcciones: {...local.correcciones, [key]: value}});
	}
	return {project: readFile(path).correcciones, vocabulary: readVocabulary()};
}
