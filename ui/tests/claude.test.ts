import {describe, expect, it} from 'vitest';
import {adjustPrompt, CLAUDE_ARGS, claudeJob, claudeLines, cleanRequest, shellArgs} from '@/lib/server/claude';

describe('word edits through the local Claude Code', () => {
	it('never asks for unrestricted permissions', () => {
		const flat = CLAUDE_ARGS.join(' ');
		expect(flat).not.toMatch(/dangerously|bypassPermissions/);
		expect(CLAUDE_ARGS).toContain('-p');
		expect(CLAUDE_ARGS.filter((a) => a.startsWith('Bash(')).every((a) => /^Bash\((npx tsx tools\/[a-z/-]+\.ts|ls):\*\)$/.test(a))).toBe(true);
	});

	it('cleans the request and builds the job', () => {
		expect(cleanRequest('  опусти\u0000 стикер\t\tниже  ')).toBe('опусти стикер ниже');
		expect(cleanRequest('x'.repeat(5000)).length).toBe(5000);
		expect(() => claudeJob('demo', 2, 'x'.repeat(1001))).toThrow(/1000/);
		expect(claudeJob('demo', 2, 'x'.repeat(1000)).prompt).toContain('x'.repeat(1000));
		const job = claudeJob('demo', 3, 'опусти стикер на 100 px');
		expect(job).toMatchObject({command: 'claude-adjust', slug: 'demo', heavy: true, args: ['demo', 'v3']});
		expect(job.prompt).toContain('projects/demo, последняя версия v3');
		expect(job.prompt).toContain('«опусти стикер на 100 px»');
		expect(() => claudeJob('../x', 1, 'правка')).toThrow();
		expect(() => claudeJob('demo', 0, 'правка')).toThrow();
		expect(() => claudeJob('demo', 1, ' ')).toThrow();
		expect(adjustPrompt('a', 1, 'b')).toMatch(/не задавай вопросов/);
	});

	it('before v1 a word edit goes to the director notes and runs the director', () => {
		const job = claudeJob('demo', null, 'убери карточку «Минуты»');
		expect(job).toMatchObject({command: 'claude-adjust', slug: 'demo', args: ['demo', 'direccion']});
		expect(job.prompt).toContain('projects/demo/director-notes.json');
		expect(job.prompt).toContain('npx tsx tools/director.ts demo');
		expect(CLAUDE_ARGS).toContain('Bash(npx tsx tools/director.ts:*)');
	});

	it('quotes constant arguments for cmd.exe only on Windows', () => {
		expect(shellArgs(['-p', 'Bash(ls:*)'], true)).toEqual(['-p', '"Bash(ls:*)"']);
		expect(shellArgs(['-p', 'Bash(ls:*)'], false)).toEqual(['-p', 'Bash(ls:*)']);
	});

	it('turns stream-json events into log lines', () => {
		expect(claudeLines('{"type":"system","subtype":"init"}')).toEqual(['Claude Code запущен']);
		expect(claudeLines(JSON.stringify({type: 'assistant', message: {content: [{type: 'text', text: 'Готовлю v4\nок'}, {type: 'tool_use', name: 'Bash', input: {command: 'npx tsx tools/adjust.ts demo --desde 3'}}]}}))).toEqual([
			'Готовлю v4',
			'ок',
			'▶ Bash npx tsx tools/adjust.ts demo --desde 3',
		]);
		expect(claudeLines(JSON.stringify({type: 'result', subtype: 'success', result: 'Стикер ниже на 100 px, v4.', total_cost_usd: 0.123, num_turns: 7}))).toEqual(['Итог · 7 шагов · $0.12:', 'Стикер ниже на 100 px, v4.']);
		expect(claudeLines('{"type":"user"}')).toEqual([]);
		expect(claudeLines('plain text')).toEqual(['plain text']);
	});
});
