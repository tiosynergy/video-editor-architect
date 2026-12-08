import type {SpeechSettings} from './types';

/** Limit shown (and saved) for a cloud engine until the creator types another one. */
export const DEFAULT_LIMIT_USD = 0.05;

/** What the panel saves is what it shows: a cloud engine with no limit yet gets the displayed default. */
export function withDefaultLimit(s: SpeechSettings): SpeechSettings {
	return s.motor !== 'local' && s.tope_usd === null ? {...s, tope_usd: DEFAULT_LIMIT_USD} : s;
}
