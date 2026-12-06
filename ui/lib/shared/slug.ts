const TRANSLIT: Record<string, string> = {а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ё: 'e', ъ: ''};

/** "IMG_4874 Мій рілс.MOV" → "2026-12-05-img-4874-mii-rils" (format recommended by tools/lib/slug.ts). */
export function suggestSlug(fileName: string, today = new Date()): string {
	const base = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').toLowerCase();
	const latin = [...base].map((c) => TRANSLIT[c] ?? c).join('');
	const topic = latin.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'reel';
	return `${today.toISOString().slice(0, 10)}-${topic}`;
}

/** "Мій стиль Reels" → "mii-stil-reels": an id for style/styles/<id>/ (no date). */
export function styleIdFrom(name: string): string {
	const latin = [...name.toLowerCase()].map((c) => TRANSLIT[c] ?? c).join('');
	return latin.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}
