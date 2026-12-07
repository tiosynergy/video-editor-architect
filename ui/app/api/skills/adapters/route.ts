import {errorResponse, guard} from '@/lib/server/guard';
import {listAdapters, removeAdapter, saveAdapter, skillDir, skillScripts} from '@/lib/server/skill-adapters';

/** Skills connected to MG-Studio (adapters), ready presets for installed skills, and the python command used. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	try {
		const url = new URL(request.url);
		const skill = url.searchParams.get('scripts');
		if (skill) {
			const dir = skillDir(skill);
			return Response.json({scripts: dir ? skillScripts(dir) : []});
		}
		return Response.json(listAdapters());
	} catch (e) {
		return errorResponse(e, 500);
	}
}

/** {action: "save", adapter} («Подключить» / «Сохранить») · {action: "remove", skill} («Отключить от MG-Studio»). */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json()) as Record<string, unknown>;
		if (body.action === 'save') saveAdapter(body.adapter);
		else if (body.action === 'remove') removeAdapter(typeof body.skill === 'string' ? body.skill : '');
		else throw new Error('неизвестное действие');
		return Response.json(listAdapters());
	} catch (e) {
		return errorResponse(e);
	}
}
