import 'server-only';
import {slugDeUrl} from '../../../tools/lib/slug.ts';

/** The [slug] of a route, decoded: a folder name in any language may reach the route still percent-encoded. */
export const slugParam = (raw: string): string => slugDeUrl(raw);
