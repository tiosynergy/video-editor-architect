import type {Finding, Layer, RuleState, ValidationResult} from './types';

/** First "12.3 s" / "en 4,5 s" in a message, as seconds. */
export function secondsIn(text: string): number | null {
	const m = /(\d+(?:[.,]\d+)?)\s*[sс](?![\p{L}\p{N}])/u.exec(text); // «с» (рус.) и «s» (старые сообщения)
	return m ? Number(m[1].replace(',', '.')) : null;
}

/** Parses the stdout of `reel.ts validate <file> --json` (printed before the CLI exits with code 2 on findings). */
export function parseValidation(version: number, code: number, stdout: string, stderr: string): ValidationResult {
	const start = stdout.indexOf('{');
	const end = stdout.lastIndexOf('}');
	if (start < 0 || end < start) {
		return {version, ok: false, findings: [], rules: [], warnings: [], error: (stderr || stdout).trim().split('\n').slice(-3).join(' ') || `код выхода ${code}`};
	}
	try {
		const data = JSON.parse(stdout.slice(start, end + 1)) as {
			hallazgos?: {regla: string; numero?: string; donde: string; detalle: string}[];
			reglas?: RuleState[];
			avisos?: string[];
		};
		const findings: Finding[] = (data.hallazgos ?? []).map((h) => ({...h, seconds: secondsIn(h.detalle)}));
		return {version, ok: findings.length === 0, findings, rules: data.reglas ?? [], warnings: data.avisos ?? [], error: null};
	} catch (error) {
		return {version, ok: false, findings: [], rules: [], warnings: [], error: `не смог прочитать JSON проверки: ${(error as Error).message}`};
	}
}

/** Where a finding points on the timeline: its own time, or the start of the layer it names ("k3", "k3.caja"). */
export function findingTime(f: Finding, layers: readonly Layer[]): number | null {
	if (f.seconds !== null) return f.seconds;
	const id = f.donde.split('.')[0];
	const layer = layers.find((l) => l.id === id);
	return layer ? layer.from : null;
}

/** "passes X of Y rules (Z N/A)", the one line the creator reads first (JS-6.1). */
export function rulesLine(rules: readonly RuleState[]): {passed: number; total: number; na: number} {
	const na = rules.filter((r) => r.estado === 'N/A').length;
	return {passed: rules.filter((r) => r.estado === 'PASA').length, total: rules.length - na, na};
}
