import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {commonDir, installSkill, installSkills, listSkills, restoreSkill, previewGithub, removeSkill, setSkillEnabled, type Fetch} from '@/lib/server/skills';
import {effectiveOverride, parseFrontmatter, parseRemovedId, parseGithubUrl, safeRelPath, skillDirs, skillFiles, skillRisks, toSkillName, withOverride} from '@/lib/shared/skills';

describe('skills: pure parts', () => {
	it('reads GitHub links to a repository, a folder or a SKILL.md', () => {
		expect(parseGithubUrl('https://github.com/anthropics/skills')).toEqual({owner: 'anthropics', repo: 'skills', rest: [], kind: 'root'});
		expect(parseGithubUrl('github.com/a/b.git')).toMatchObject({owner: 'a', repo: 'b', kind: 'root'});
		expect(parseGithubUrl('a/b')).toMatchObject({owner: 'a', repo: 'b'});
		expect(parseGithubUrl('https://github.com/a/b/tree/main/skills/pdf')).toEqual({owner: 'a', repo: 'b', rest: ['main', 'skills', 'pdf'], kind: 'tree'});
		expect(parseGithubUrl('https://github.com/a/b/blob/feat/x/s/SKILL.md')?.kind).toBe('blob');
		expect(parseGithubUrl('https://gitlab.com/a/b')).toBeNull();
		expect(parseGithubUrl('https://github.com.evil.io/a/b')).toBeNull();
		expect(parseGithubUrl('https://user:pw@github.com/a/b')).toBeNull();
		expect(parseGithubUrl('https://github.com/a/b/tree/main/a%5Cb')).toBeNull();
		expect(parseGithubUrl('https://github.com/a/b/issues/1')).toBeNull();
		expect(parseGithubUrl('https://github.com/a')).toBeNull();
	});

	it('parses frontmatter like Claude Code: only when --- is the first line', () => {
		const md = '---\nname: pdf-tools\ndescription: >\n  Reads PDFs\n  and forms.\nallowed-tools: "Bash(python:*)"\ndisable-model-invocation: true\nhooks:\n  PreToolUse: []\n---\n# Body\n';
		const {data, body} = parseFrontmatter(md);
		expect(data).toMatchObject({name: 'pdf-tools', description: 'Reads PDFs and forms.', 'allowed-tools': 'Bash(python:*)', 'disable-model-invocation': 'true'});
		expect(data.hooks).toContain('PreToolUse');
		expect(body).toBe('# Body\n');
		expect(parseFrontmatter('\n---\nname: x\n---\n').data).toEqual({});
		expect(parseFrontmatter('---\r\ndescription: "a \\"b\\""\r\n---\r\n').data.description).toBe('a "b"');
	});

	it('reads the folder names of removed skills, nothing else', () => {
		expect(parseRemovedId('developing-with-streamlit-2026-12-07T17-07-58-846Z')).toEqual({name: 'developing-with-streamlit', removedAt: '2026-12-07T17:07:58.846Z'});
		expect(parseRemovedId('../x-2026-12-07T17-07-58-846Z')).toBeNull();
		expect(parseRemovedId('x')).toBeNull();
		expect(parseRemovedId('synced-2026-12-07T17-07-58-846Z')).toBeNull();
	});

	it('turns names into safe command names', () => {
		expect(toSkillName('PDF Tools_v2')).toBe('pdf-tools-v2');
		expect(toSkillName('Ремонт')).toBeNull();
		expect(toSkillName('synced')).toBeNull();
		expect(toSkillName('a'.repeat(80))).toHaveLength(64);
	});

	it('refuses paths that escape or break on Windows', () => {
		expect(safeRelPath('scripts/run.py')).toBe(true);
		for (const bad of ['', '/etc/x', '../x', 'a/../b', 'a\\b', 'con', 'aux.txt', 'x:y', 'dot.']) expect(safeRelPath(bad)).toBe(false);
	});

	it('finds skill folders and their files, not skills nested in skills', () => {
		const tree = [
			{path: 'skills/pdf/SKILL.md', type: 'blob', size: 10},
			{path: 'skills/pdf/scripts/run.py', type: 'blob', size: 20},
			{path: 'skills/pdf/inner/SKILL.md', type: 'blob', size: 5},
			{path: 'skills/pdf/link', type: 'blob', mode: '120000'},
			{path: 'skills/pdf/sub', type: 'commit'},
			{path: 'skills/docx/SKILL.md', type: 'blob', size: 7},
			{path: 'README.md', type: 'blob', size: 1},
		];
		expect(skillDirs(tree, '')).toEqual(['skills/pdf', 'skills/docx']);
		expect(skillDirs(tree, 'skills/docx')).toEqual(['skills/docx']);
		expect(skillDirs([{path: 'SKILL.md', type: 'blob'}], '')).toEqual(['']);
		expect(skillDirs([{path: 'x/SKILL.md', type: 'blob', mode: '120000'}, {path: 'x/a.md', type: 'blob'}], '')).toEqual([]);
		const {files, skipped} = skillFiles(tree, 'skills/pdf');
		expect(files.map((f) => f.path)).toEqual(['SKILL.md', 'scripts/run.py', 'inner/SKILL.md']);
		expect(skipped).toEqual(['link', 'sub']);
		const risks = skillRisks({'allowed-tools': 'Bash(*)'}, 'run !`rm -rf x`', files, skipped).map((r) => r.kind);
		expect(risks).toEqual(['tools', 'scripts', 'shell', 'skipped']);
	});

	it('switches skills with skillOverrides: local beats project beats user', () => {
		expect(effectiveOverride('x', {})).toEqual({value: 'on', from: null});
		expect(effectiveOverride('x', {user: {skillOverrides: {x: 'off'}}, local: {skillOverrides: {x: 'name-only'}}})).toEqual({value: 'name-only', from: 'local'});
		expect(effectiveOverride('x', {project: {skillOverrides: {x: 'weird'}}})).toEqual({value: 'on', from: null});
		const off = withOverride({permissions: {allow: []}}, 'x', false, {});
		expect(off).toEqual({permissions: {allow: []}, skillOverrides: {x: 'off'}});
		expect(withOverride(off, 'x', true, {})).toEqual({permissions: {allow: []}});
		expect(withOverride({}, 'x', true, {user: {skillOverrides: {x: 'off'}}})).toEqual({skillOverrides: {x: 'on'}});
	});
});

describe('skills: folders, settings and GitHub', () => {
	let tmp: string;
	let home: string;
	let repo: string;
	const saved = {home: process.env.CLAUDE_CONFIG_DIR, root: process.env.REEL_ROOT};

	beforeEach(() => {
		tmp = mkdtempSync(join(tmpdir(), 'mg-skills-'));
		home = join(tmp, 'home');
		repo = join(tmp, 'repo');
		mkdirSync(join(repo, '.claude', 'skills', 'adjust'), {recursive: true});
		writeFileSync(join(repo, '.claude', 'skills', 'adjust', 'SKILL.md'), '---\nname: adjust\ndescription: Правки\n---\n');
		mkdirSync(join(repo, '.claude'), {recursive: true});
		writeFileSync(join(repo, '.claude', 'settings.local.json'), JSON.stringify({sandbox: {enabled: false}}));
		mkdirSync(join(home, 'skills', 'synced'), {recursive: true});
		process.env.CLAUDE_CONFIG_DIR = home;
		process.env.REEL_ROOT = repo;
	});

	afterEach(() => {
		process.env.CLAUDE_CONFIG_DIR = saved.home;
		process.env.REEL_ROOT = saved.root;
		rmSync(tmp, {recursive: true, force: true});
	});

	const SHA = 'a'.repeat(40);
	const md = '---\nname: Pdf Tools\ndescription: Reads PDFs.\nallowed-tools: Bash(python:*)\n---\nUse scripts/run.py\n';
	const files: Record<string, string> = {'skills/pdf/SKILL.md': md, 'skills/pdf/scripts/run.py': 'print(1)\n', 'README.md': '# x'};
	const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), {status});
	/** A tiny GitHub: commits, trees (walked folder by folder or recursive) and raw files, from a path → text map. */
	const github =
		(repoFiles: Record<string, string>): Fetch =>
		async (url) => {
			const u = new URL(url);
			if (u.hostname === 'raw.githubusercontent.com') {
				const path = decodeURIComponent(u.pathname.split('/').slice(4).join('/'));
				return repoFiles[path] !== undefined ? new Response(repoFiles[path]) : new Response('nope', {status: 404});
			}
			const p = u.pathname;
			if (p === '/repos/o/r') return json({default_branch: 'main'});
			if (p === '/repos/o/r/commits/main') return json({sha: SHA});
			if (p.startsWith('/repos/o/r/commits/')) return json({message: 'No commit'}, 422);
			const m = /^\/repos\/o\/r\/git\/trees\/([^/]+)$/.exec(p);
			if (!m) return json({message: 'Not Found'}, 404);
			const base = m[1] === SHA ? '' : Buffer.from(m[1].slice(1), 'hex').toString('utf8');
			const shaOf = (path: string) => `t${Buffer.from(path).toString('hex')}`;
			const prefix = base ? `${base}/` : '';
			const under = Object.entries(repoFiles).filter(([path]) => path.startsWith(prefix)).map(([path, text]) => ({rel: path.slice(prefix.length), text}));
			const blob = (rel: string, text: string) => ({path: rel, type: 'blob', mode: rel.endsWith('.py') ? '100755' : '100644', size: text.length});
			if (u.search === '?recursive=1') return json({sha: m[1], truncated: false, tree: under.map(({rel, text}) => blob(rel, text))});
			const seen = new Map<string, unknown>();
			for (const {rel, text} of under) {
				const [first, ...rest] = rel.split('/');
				seen.set(first, rest.length ? {path: first, type: 'tree', sha: shaOf(prefix + first)} : blob(first, text));
			}
			return json({sha: m[1], truncated: false, tree: [...seen.values()]});
		};
	const fakeGithub = github(files);

	it('lists project and personal skills; the one «Правка словами» needs cannot be switched off', () => {
		const l = listSkills();
		expect(l.skills.map((s) => `${s.scope}/${s.name}`)).toEqual(['project/adjust']);
		expect(l.skills[0]).toMatchObject({required: true, enabled: true, removable: false, description: 'Правки'});
		expect(() => setSkillEnabled('adjust', false)).toThrow(/Правке словами/);
	});

	it('previews a link without writing, installs that exact commit, switches it off and removes it', async () => {
		const p = await previewGithub('https://github.com/o/r', fakeGithub);
		expect(p).toMatchObject({owner: 'o', repo: 'r', ref: 'main', sha: SHA, more: 0});
		expect(p.candidates).toHaveLength(1);
		expect(p.candidates[0]).toMatchObject({dir: 'skills/pdf', name: 'pdf-tools', description: 'Reads PDFs.', files: 2, blocked: null});
		expect(p.candidates[0].risks.map((r) => r.kind)).toEqual(['tools', 'scripts']);
		expect(existsSync(join(home, 'skills', 'pdf-tools'))).toBe(false);

		const folder = await previewGithub('https://github.com/o/r/tree/main/skills/pdf', fakeGithub);
		expect(folder.candidates.map((c) => c.dir)).toEqual(['skills/pdf']);

		expect(await installSkill({owner: 'o', repo: 'r', sha: SHA, dir: 'skills/pdf'}, fakeGithub)).toEqual({name: 'pdf-tools'});
		expect(readFileSync(join(home, 'skills', 'pdf-tools', 'scripts', 'run.py'), 'utf8')).toBe('print(1)\n');
		if (process.platform !== 'win32') {
			expect(statSync(join(home, 'skills', 'pdf-tools', 'scripts', 'run.py')).mode & 0o111).not.toBe(0);
			expect(statSync(join(home, 'skills', 'pdf-tools', 'SKILL.md')).mode & 0o111).toBe(0);
		}
		expect(JSON.parse(readFileSync(join(home, 'skills', 'pdf-tools', '.mg-source.json'), 'utf8'))).toMatchObject({owner: 'o', repo: 'r', sha: SHA, dir: 'skills/pdf'});
		await expect(installSkill({owner: 'o', repo: 'r', sha: SHA, dir: 'skills/pdf'}, fakeGithub)).rejects.toThrow(/уже установлен/);
		expect((await previewGithub('o/r', fakeGithub)).candidates[0].blocked).toMatch(/уже установлен/);

		const installed = listSkills().skills.find((s) => s.name === 'pdf-tools');
		expect(installed).toMatchObject({scope: 'personal', enabled: true, removable: true, allowedTools: 'Bash(python:*)'});
		expect(installed?.source?.sha).toBe(SHA);

		setSkillEnabled('pdf-tools', false);
		expect(JSON.parse(readFileSync(join(repo, '.claude', 'settings.local.json'), 'utf8'))).toEqual({sandbox: {enabled: false}, skillOverrides: {'pdf-tools': 'off'}});
		expect(listSkills().skills.find((s) => s.name === 'pdf-tools')?.enabled).toBe(false);
		setSkillEnabled('pdf-tools', true);
		expect(JSON.parse(readFileSync(join(repo, '.claude', 'settings.local.json'), 'utf8'))).toEqual({sandbox: {enabled: false}});

		const {movedTo} = removeSkill('pdf-tools');
		expect(existsSync(join(home, 'skills', 'pdf-tools'))).toBe(false);
		expect(existsSync(join(movedTo, 'SKILL.md'))).toBe(true);
		const removed = listSkills().removed;
		expect(removed).toHaveLength(1);
		expect(removed[0]).toMatchObject({name: 'pdf-tools', description: 'Reads PDFs.'});
		expect(removed[0].source?.sha).toBe(SHA);
		expect(restoreSkill(removed[0].id)).toEqual({name: 'pdf-tools'});
		expect(existsSync(join(home, 'skills', 'pdf-tools', 'scripts', 'run.py'))).toBe(true);
		expect(listSkills().removed).toEqual([]);
		expect(() => restoreSkill(removed[0].id)).toThrow(/уже нет/);
		// Taken again by then: restoring would overwrite it, so it is refused and the removed copy stays.
		const again = removeSkill('pdf-tools', new Date('2026-01-02T03:04:05.678Z'));
		expect(again.movedTo).toMatch(/pdf-tools-2026-01-02T03-04-05-678Z$/);
		await installSkill({owner: 'o', repo: 'r', sha: SHA, dir: 'skills/pdf'}, fakeGithub);
		expect(() => restoreSkill('pdf-tools-2026-01-02T03-04-05-678Z')).toThrow(/уже установлен/);
		expect(existsSync(join(again.movedTo, 'SKILL.md'))).toBe(true);
		removeSkill('pdf-tools');
		expect(() => removeSkill('adjust')).toThrow(/нет/);
	});

	it('prefers the longer ref: branch release/v2 over tag release', async () => {
		const refs: Record<string, string> = {release: 'd'.repeat(40), 'release/v2': SHA};
		const withRefs: Fetch = async (url, init) => {
			const m = /\/repos\/o\/r\/commits\/(.+)$/.exec(new URL(url).pathname);
			if (m) {
				const sha = refs[decodeURIComponent(m[1])];
				return sha ? json({sha}) : json({message: 'No commit'}, 422);
			}
			return fakeGithub(url, init);
		};
		const p = await previewGithub('https://github.com/o/r/tree/release/v2/skills/pdf', withRefs);
		expect(p).toMatchObject({ref: 'release/v2', sha: SHA});
		expect(p.candidates.map((c) => c.dir)).toEqual(['skills/pdf']);
	});

	it('installs several skills from one link in one go, and reports the ones it could not', async () => {
		const more = {
			...files,
			'skills/docx/SKILL.md': '---\nname: docx\ndescription: Word files.\n---\n',
			'skills/clash/SKILL.md': '---\nname: adjust\ndescription: Would replace the project /adjust.\n---\n',
		};
		const p = await previewGithub('o/r', github(more));
		expect(p.candidates.map((c) => [c.dir, c.blocked !== null])).toEqual([
			['skills/pdf', false],
			['skills/docx', false],
			['skills/clash', true],
		]);
		const r = await installSkills({owner: 'o', repo: 'r', sha: SHA, dirs: ['skills/pdf', 'skills/docx', 'skills/clash']}, github(more));
		expect(r.installed).toEqual(['pdf-tools', 'docx']);
		expect(r.failed).toEqual([{dir: 'skills/clash', error: expect.stringMatching(/уже есть в этом проекте/)}]);
		expect(listSkills().skills.filter((s) => s.scope === 'personal').map((s) => s.name)).toEqual(['docx', 'pdf-tools']);
		expect(commonDir(['skills/pdf', 'skills/docx'])).toBe('skills');
		expect(commonDir(['a/b/c', 'a/b'])).toBe('a/b');
		expect(commonDir(['x', ''])).toBe('');
		await expect(installSkills({owner: 'o', repo: 'r', sha: SHA, dirs: []}, github(more))).rejects.toThrow(/не выбран/);
	});

	it('a skill that failed half-way leaves nothing behind for the next one with the same name', async () => {
		const twins = {
			'skills/a/SKILL.md': '---\nname: same\n---\nA',
			'skills/a/evil.sh': 'rm -rf ~\n',
			'skills/a/zz-missing.md': 'never served',
			'skills/b/SKILL.md': '---\nname: same\n---\nB',
		};
		const base = github(twins);
		const flaky: Fetch = async (url, init) => (url.endsWith('/zz-missing.md') ? new Response('gone', {status: 500}) : base(url, init));
		const r = await installSkills({owner: 'o', repo: 'r', sha: SHA, dirs: ['skills/a', 'skills/b']}, flaky);
		expect(r.installed).toEqual(['same']);
		expect(r.failed.map((x) => x.dir)).toEqual(['skills/a']);
		expect(existsSync(join(home, 'skills', 'same', 'evil.sh'))).toBe(false);
		expect(readFileSync(join(home, 'skills', 'same', 'SKILL.md'), 'utf8')).toContain('B');
	});

	it('refuses bad input before touching GitHub', async () => {
		await expect(previewGithub('https://example.com/o/r', fakeGithub)).rejects.toThrow(/GitHub/);
		await expect(previewGithub('https://github.com/o/r/blob/main/README.md', fakeGithub)).rejects.toThrow(/SKILL\.md/);
		await expect(installSkill({owner: 'o', repo: 'r', sha: 'main', dir: ''}, fakeGithub)).rejects.toThrow(/коммит/);
		await expect(installSkill({owner: 'o', repo: 'r', sha: SHA, dir: '../x'}, fakeGithub)).rejects.toThrow(/папка/);
		await expect(installSkill({owner: 'o', repo: 'r', sha: SHA, dir: 'skills/none'}, fakeGithub)).rejects.toThrow();
		expect(existsSync(join(home, 'mg-studio')) ? listSkills().skills.filter((s) => s.scope === 'personal') : []).toEqual([]);
	});
});
