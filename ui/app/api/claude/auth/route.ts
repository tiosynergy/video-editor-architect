import {cancelLogin, loginState, logout, startLogin, submitCode} from '@/lib/server/claude-auth';
import {errorResponse, guard} from '@/lib/server/guard';

/** The sign-in started from Settings, polled by the page while the browser tab is open. */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	return Response.json({login: loginState()});
}

/** {action: "login", kind: "claudeai" | "console"} · {action: "code", code} · {action: "cancel"} · {action: "logout"} */
export async function POST(request: Request) {
	const denied = guard(request, true);
	if (denied) return denied;
	try {
		const body = (await request.json()) as {action?: unknown; kind?: unknown; code?: unknown};
		switch (body.action) {
			case 'login':
				return Response.json({login: startLogin(body.kind === 'console' ? 'console' : 'claudeai')});
			case 'code':
				return Response.json({login: submitCode(typeof body.code === 'string' ? body.code : '')});
			case 'cancel':
				return Response.json({login: cancelLogin()});
			case 'logout':
				await logout();
				return Response.json({login: loginState()});
			default:
				throw new Error('неизвестное действие');
		}
	} catch (e) {
		return errorResponse(e);
	}
}
