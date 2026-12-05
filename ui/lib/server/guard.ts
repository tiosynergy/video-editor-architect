import 'server-only';

/**
 * The UI launches commands on this machine, so it only answers requests addressed to the loopback host
 * (blocks DNS-rebinding pages) and, for writes, only from its own origin.
 */
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function hostName(value: string | null): string | null {
	if (!value) return null;
	try {
		return new URL(value.includes('://') ? value : `http://${value}`).hostname;
	} catch {
		return null;
	}
}

export function guard(request: Request, write = false): Response | null {
	const host = hostName(request.headers.get('host'));
	if (!host || !LOCAL_HOSTS.has(host)) return Response.json({error: 'RadFlow Studio отвечает только на 127.0.0.1'}, {status: 403});
	if (write) {
		const origin = request.headers.get('origin');
		if (origin && !LOCAL_HOSTS.has(hostName(origin) ?? '')) return Response.json({error: 'запрос с чужого сайта отклонён'}, {status: 403});
	}
	return null;
}

export const errorResponse = (error: unknown, status = 400): Response =>
	Response.json({error: error instanceof Error ? error.message : String(error)}, {status});
