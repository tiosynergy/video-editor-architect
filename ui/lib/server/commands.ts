import 'server-only';
import {SLUG_CUERPO} from '../../../tools/lib/slug.ts';
import {isValidSlug} from './root';

/**
 * The only CLI commands the UI may launch (a subset of tools/lib/commands.ts), each with the flags it may pass.
 * Nothing here spends money: --yes-spend is never passed, so paid steps (Apify, Gemini) still stop with exit code 3
 * and stay in Claude Code, where the price is shown first (US-10.1).
 */
type Spec = {
	/** Flags allowed (English, as reel.ts takes them). `true` = takes a value. */
	flags: Record<string, boolean>;
	/** Positional arguments allowed (0, 1 or 2). */
	positionals: number;
	/** Heavy commands (whisper, Vision, Chrome) run one at a time. */
	heavy: boolean;
	label: string;
};

export const ALLOWED: Record<string, Spec> = {
	edit: {flags: {'--slug': true, '--approve-text': false, '--draft': false, '--final': false, '--all': false, '--version': true}, positionals: 1, heavy: true, label: 'Монтаж'},
	direct: {flags: {'--no-sfx': false, '--force': false}, positionals: 1, heavy: false, label: 'Режиссёр'},
	'build-edl': {flags: {}, positionals: 1, heavy: false, label: 'Сборка EDL'},
	validate: {flags: {'--json': false}, positionals: 1, heavy: false, label: 'Проверка'},
	render: {flags: {'--version': true, '--draft': false, '--4k': false}, positionals: 1, heavy: true, label: 'Рендер'},
	qa: {flags: {'--version': true}, positionals: 1, heavy: true, label: 'QA'},
	adjust: {flags: {'--from': true}, positionals: 1, heavy: false, label: 'Новая версия'},
	'live-text': {flags: {'--version': true}, positionals: 1, heavy: false, label: 'Текст vivo'},
	doctor: {flags: {}, positionals: 0, heavy: false, label: 'Диагностика'},
	setup: {flags: {}, positionals: 0, heavy: false, label: 'План установки'},
	'sticker-logo': {flags: {'--list': false}, positionals: 0, heavy: false, label: 'Логотипы'},
};

const SAFE_VALUE = /^[\p{L}\p{M}\p{N} _.,:/\\()-]{1,300}$/u;
/** The slug in a positional argument: the slug itself or a path under projects/<slug>/. */
const SLUG_ARG = new RegExp(`^(?:projects[/\\\\])?(${SLUG_CUERPO})(?:[/\\\\]|$)`, 'u');

export type CheckedCommand = {command: string; args: string[]; heavy: boolean; label: string; slug: string | null};

/** Validates a request from the browser. Throws with a readable message when something is not allowed. */
export function checkCommand(command: string, args: readonly string[]): CheckedCommand {
	const spec = ALLOWED[command];
	if (!spec) throw new Error(`команда «${command}» не разрешена в интерфейсе`);
	const out: string[] = [];
	let positionals = 0;
	let slug: string | null = null;
	for (let i = 0; i < args.length; i++) {
		const a = String(args[i]);
		if (a.startsWith('--')) {
			if (!(a in spec.flags)) throw new Error(`флаг ${a} не разрешён для ${command}`);
			out.push(a);
			if (spec.flags[a]) {
				const v = String(args[++i] ?? '');
				if (!SAFE_VALUE.test(v) || v.startsWith('-')) throw new Error(`недопустимое значение для ${a}`);
				if (a === '--slug') {
					if (!isValidSlug(v)) throw new Error(`недопустимый slug «${v}»`);
					slug = v;
				}
				out.push(v);
			}
			continue;
		}
		if (++positionals > spec.positionals) throw new Error(`лишний аргумент «${a}» для ${command}`);
		if (!SAFE_VALUE.test(a) || a.includes('..')) throw new Error(`недопустимый аргумент «${a}»`);
		out.push(a);
		// For per-project commands the positional is the slug or a path under projects/<slug>/.
		const m = SLUG_ARG.exec(a);
		if (!slug && m && isValidSlug(m[1]) && command !== 'edit') slug = m[1];
	}
	return {command, args: out, heavy: spec.heavy, label: spec.label, slug};
}
