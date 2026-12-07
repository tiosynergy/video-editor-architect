import {chmodSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {forgetVersion, probeVersion} from '@/lib/server/claude';

/** A fake `claude` that prints a version after `delayMs`: a .cmd on Windows (run through cmd.exe), a script elsewhere. */
function fakeClaude(dir: string, delayMs: number): string {
	const js = join(dir, 'fake-claude.js');
	writeFileSync(js, `setTimeout(() => { console.log('9.9.9 (Claude Code)'); }, ${delayMs});\n`);
	if (process.platform === 'win32') {
		const cmd = join(dir, 'claude.cmd');
		writeFileSync(cmd, `@"${process.execPath}" "${js}" %*\r\n`);
		return cmd;
	}
	const sh = join(dir, 'claude');
	writeFileSync(sh, `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`);
	chmodSync(sh, 0o755);
	return sh;
}

describe('claude --version on a slow computer', () => {
	let dir: string;
	const saved = process.env.CLAUDE_BIN;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'mg-claude-'));
		forgetVersion();
	});

	afterEach(() => {
		if (saved === undefined) delete process.env.CLAUDE_BIN;
		else process.env.CLAUDE_BIN = saved;
		forgetVersion();
		rmSync(dir, {recursive: true, force: true});
	});

	it('a slow answer is "did not answer", not "not installed"', async () => {
		process.env.CLAUDE_BIN = fakeClaude(dir, 5_000);
		expect(await probeVersion(300)).toEqual({version: null, timedOut: true});
	}, 60_000);

	it('remembers the version it found, and forgets it on request', async () => {
		process.env.CLAUDE_BIN = fakeClaude(dir, 0);
		expect(await probeVersion(20_000)).toEqual({version: '9.9.9 (Claude Code)', timedOut: false});
		process.env.CLAUDE_BIN = join(dir, 'missing-claude');
		expect((await probeVersion(20_000)).version).toBe('9.9.9 (Claude Code)');
		forgetVersion();
		expect(await probeVersion(20_000)).toEqual({version: null, timedOut: false});
	}, 60_000);
});
