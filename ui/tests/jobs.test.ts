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
	// "ok" / "fail" among the arguments end the job at once with code 0 / 1; anything else waits.
	writeFileSync(join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), "const a = process.argv;\nif (a.includes('ok')) process.exit(0);\nif (a.includes('fail')) process.exit(1);\nsetTimeout(() => {}, 5000);\n");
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

	const step = (args: string[]) => ({command: 'direct', args, label: 'Режиссёр', slug: 'r9', heavy: false});
	const draft = (args: string[]) => ({command: 'edit', args, label: 'Монтаж', slug: 'r9', heavy: false});
	const ended = async (jobs: Awaited<ReturnType<typeof load>>, id: string) => {
		await vi.waitFor(() => expect(['done', 'failed', 'cancelled', 'interrupted']).toContain(jobs.getJob(id)?.status), {timeout: 4000});
		return jobs.getJob(id)!;
	};

	it('a job that waits for another runs only after it ends well', async () => {
		const jobs = await load();
		const parent = jobs.enqueue(step(['ok']));
		const child = jobs.enqueue(draft(['ok']), {after: parent.id});
		expect(child.after).toBe(parent.id);
		expect((await ended(jobs, parent.id)).status).toBe('done');
		expect((await ended(jobs, child.id)).status).toBe('done');
	});

	it('when the director fails, the draft waiting for it is cancelled with the reason, not run', async () => {
		const jobs = await load();
		const parent = jobs.enqueue(step(['fail']));
		const child = jobs.enqueue(draft(['ok']), {after: parent.id});
		expect((await ended(jobs, parent.id)).status).toBe('failed');
		const c = await ended(jobs, child.id);
		expect(c.status).toBe('cancelled');
		expect(c.startedAt).toBeNull();
		expect(c.log.join('\n')).toMatch(/Не запущено: «Режиссёр» завершилась с ошибкой/);
	});

	it('cancelling a queued parent cancels the job waiting for it; an unknown parent is refused', async () => {
		const jobs = await load();
		const blocker = jobs.enqueue(step(['wait']));
		const parent = jobs.enqueue(step(['ok', 'p']));
		const child = jobs.enqueue(draft(['ok', 'c']), {after: parent.id});
		expect(jobs.getJob(parent.id)?.status).toBe('queued');
		jobs.cancelJob(parent.id);
		expect(jobs.getJob(child.id)?.status).toBe('cancelled');
		expect(jobs.getJob(blocker.id)?.status).toBe('running');
		expect(() => jobs.enqueue(step(['ok']), {after: 'nope'})).toThrow(/не найдена/);
	});

	it('after a restart a job that waited is interrupted too, and keeps whom it waited for', async () => {
		const jobs = await load();
		const parent = jobs.enqueue(step(['wait']));
		const child = jobs.enqueue(draft(['ok', 'c']), {after: parent.id});
		delete g.__mgStudioJobs;
		const after = await load();
		expect(after.getJob(child.id)).toMatchObject({status: 'interrupted', after: parent.id});
	});

	it('trimming the history keeps a finished job that a queued job still waits for', async () => {
		const {trimHistory} = await load();
		const done = (id: string) => ({id, status: 'done' as const, after: null});
		const store = {
			jobs: [done('parent'), done('old1'), done('old2'), {id: 'heavy', status: 'running' as const, after: null}, {id: 'child', status: 'queued' as const, after: 'parent'}],
		};
		trimHistory(store, 3);
		expect(store.jobs.map((j) => j.id)).toEqual(['parent', 'heavy', 'child']);
		// Once nothing waits for it, it goes like any other finished job.
		store.jobs[2] = {id: 'child', status: 'done' as never, after: 'parent'};
		trimHistory(store, 2);
		expect(store.jobs.map((j) => j.id)).toEqual(['heavy', 'child']);
	});

	it('a broken record does not stop the server', async () => {
		mkdirSync(join(root, 'projects', '_logs'), {recursive: true});
		writeFileSync(join(root, 'projects', '_logs', 'mg-studio-jobs.json'), '{oops');
		const jobs = await load();
		expect(jobs.listJobs()).toEqual([]);
	});
});
