import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {describe, expect, it} from 'vitest';
import {keysFile, keyStatus, removeKey, saveKey} from '@/lib/server/api-keys';
import {withDefaultLimit} from '@/lib/shared/speech';

const KEY = 'xai-FAKEFAKEFAKEFAKEFAKE1234';
const home = () => mkdtempSync(join(tmpdir(), 'mg-keys-'));

describe('speech keys (.env)', () => {
	it('writes a new key and reports only present / missing', () => {
		const h = home();
		expect(keyStatus(h, {})).toEqual({XAI_API_KEY: false, GROQ_API_KEY: false});
		saveKey('XAI_API_KEY', `  ${KEY}  `, h);
		expect(readFileSync(keysFile(h), 'utf8')).toBe(`XAI_API_KEY=${KEY}\n`);
		const status = keyStatus(h, {});
		expect(status).toEqual({XAI_API_KEY: true, GROQ_API_KEY: false});
		expect(JSON.stringify(status)).not.toContain(KEY);
	});

	it('replaces the same key and keeps the other lines', () => {
		const h = home();
		mkdirSync(dirname(keysFile(h)), {recursive: true});
		writeFileSync(keysFile(h), '# mine\nGEMINI_API_KEY=abc\nexport XAI_API_KEY=old\n');
		saveKey('XAI_API_KEY', KEY, h);
		expect(readFileSync(keysFile(h), 'utf8')).toBe(`# mine\nGEMINI_API_KEY=abc\nXAI_API_KEY=${KEY}\n`);
		removeKey('XAI_API_KEY', h);
		expect(readFileSync(keysFile(h), 'utf8')).not.toContain('XAI_API_KEY');
		expect(readFileSync(keysFile(h), 'utf8')).toContain('GEMINI_API_KEY=abc');
	});

	it('refuses other names and values that would break the file, without echoing them', () => {
		const h = home();
		expect(() => saveKey('GEMINI_API_KEY', KEY, h)).toThrow('неизвестный ключ');
		for (const bad of ['short', `${KEY}\nAPIFY_TOKEN=x`, `${KEY} x`, `"${KEY}"`]) {
			let message = '';
			try {
				saveKey('GROQ_API_KEY', bad, h);
			} catch (e) {
				message = (e as Error).message;
			}
			expect(message).toMatch(/не похоже на ключ/);
			expect(message).not.toContain(KEY);
		}
	});
});

describe('speech panel default limit', () => {
	it('a cloud engine saved without a limit gets the shown $0.05', () => {
		expect(withDefaultLimit({motor: 'grok', modelo_local: 'large-v3', tope_usd: null}).tope_usd).toBe(0.05);
		expect(withDefaultLimit({motor: 'groq', modelo_local: 'large-v3', tope_usd: 0.2}).tope_usd).toBe(0.2);
		expect(withDefaultLimit({motor: 'local', modelo_local: 'small', tope_usd: null}).tope_usd).toBeNull();
	});
});
