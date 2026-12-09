import {errorResponse, guard} from '@/lib/server/guard';
import {changeLocalVocabulary, readVocabulary} from '@/lib/server/vocabulary';

/** GET → {shared, local}: the dictionary shipped with the repository (read only) and the creator's own. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		return Response.json(readVocabulary());
	} catch (error) {
		return errorResponse(error, 500);
	}
}

/**
 * POST {op: addTerm|removeTerm|addCorrection|removeCorrection, …} → one change to library/vocabulary.local.json,
 * applied to the file as it is now; 400 with the reason when the entry cannot be used.
 */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		return Response.json(changeLocalVocabulary(await request.json()));
	} catch (error) {
		return errorResponse(error);
	}
}
