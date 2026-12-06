import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

const g = globalThis as unknown as {__mgStudioJobs?: unknown};
const cmd = {command: 'edit', args: ['--slug', 'test3', '--draft'], label: 'Монтаж', slug: 'test3', heavy: true};

/** Fake repository: its "tsx" only waits, so a job stays running until it is cancelled. */
function fakeRepo(): string {
	const root = mkdtempSync(join(tmpdir(), 'mg-jobs-'));
	mkdirSync(join(root, 'node_modules', 'tsx', 'dist'), {recursive: true});
	writeFileSync(join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'setTimeout(() => {}, 5000);\n');
	return root;
}

async function load() {
	vi.resetModules();
	return import('@/lib/server/jobs');
}

describe('MG-Studio jobs', () => {
	let root: string;
	beforeEach(() => {
		root = fakeRepo();
		process.env.REEL_ROOT = root;
		delete g.__mgStudioJobs;
	});
	afterEach(async () => {
		const jobs = await import('@/lib/server/jobs');
		for (const j of jobs.listJobs()) jobs.cancelJob(j.id);
		delete g.__mgStudioJobs;
		delete process.env.REEL_ROOT;
	});

	it('does not start the same command twice while it is queued or running', async () => {
		const jobs = await load();
		const first = jobs.enqueue(cmd);
		const again = jobs.enqueue({...cmd, args: [...cmd.args]});
		expect(again.id).toBe(first.id);
		expect(again.duplicate).toBe(true);
		const other = jobs.enqueue({...cmd, args: ['--slug', 'test3']});
		expect(other.id).not.toBe(first.id);
		expect(jobs.listJobs()).toHaveLength(2);
	});

	it('after a restart, jobs that were queued or running show as interrupted with a note in their log', async () => {
		const jobs = await load();
		const running = jobs.enqueue(cmd);
		const saved = JSON.parse(readFileSync(jobs.jobsFile(), 'utf8')) as {jobs: {id: string; status: string}[]};
		expect(saved.jobs.find((j) => j.id === running.id)?.status).toBe('running');

		// The server process dies: memory is gone, the record stays.
		delete g.__mgStudioJobs;
		const after = await load();
		const restored = after.getJob(running.id);
		expect(restored?.status).toBe('interrupted');
		expect(restored?.log.at(-1)).toBe(after.INTERRUPTED_LINE);
		// An interrupted job does not block starting it again.
		expect(after.enqueue(cmd).id).not.toBe(running.id);
	});

	it('a broken record does not stop the server', async () => {
		mkdirSync(join(root, 'projects', '_logs'), {recursive: true});
		writeFileSync(join(root, 'projects', '_logs', 'mg-studio-jobs.json'), '{oops');
		const jobs = await load();
		expect(jobs.listJobs()).toEqual([]);
	});
});
