import {slugDe} from '../../../tools/lib/slug.ts';

/** Style ids stay Latin (style/styles/<id>/, a key in styles.local.json): a Cyrillic name is transliterated. */
const TRANSLIT: Record<string, string> = {а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ё: 'e', ъ: ''};

/** A date as YYYY-MM-DD in the creator's own time zone (not UTC: late in the evening UTC is already tomorrow). */
export function localDate(d = new Date()): string {
	const p = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** "D:\Videos\IMG_4874 Мій рілс.MOV" → "IMG_4874 Мій рілс": a topic to start from, in the file's own language. */
export function topicFromFile(fileName: string): string {
	return fileName
		.replace(/^.*[\\/]/, '')
		.replace(/\.[^.]+$/, '')
		.replace(/[_\s]+/g, ' ')
		.trim();
}

/** "IMG_4874 Мій рілс.MOV" → "2026-12-05-img-4874-мій-рілс" (format and rule: tools/lib/slug.ts, any language). */
export function suggestSlug(fileName: string, today = new Date()): string {
	const date = localDate(today);
	return slugDe(date, topicFromFile(fileName)) ?? `${date}-reel`;
}

/** "Мій стиль Reels" → "mii-stil-reels": an id for style/styles/<id>/ (no date). */
export function styleIdFrom(name: string): string {
	const latin = [...name.toLowerCase()].map((c) => TRANSLIT[c] ?? c).join('');
	return latin.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}
