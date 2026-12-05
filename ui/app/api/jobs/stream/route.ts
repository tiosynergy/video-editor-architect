import {guard} from '@/lib/server/guard';
import {getJob, listJobs, subscribe} from '@/lib/server/jobs';

/**
 * Server-Sent Events: `status` events for every job, and `line` events for one job when ?id= is given.
 * The jobs live in the server process, so a page reload just subscribes again.
 */
export async function GET(request: Request) {
	const denied = guard(request);
	if (denied) return denied;
	const id = new URL(request.url).searchParams.get('id');
	const encoder = new TextEncoder();
	let close = () => {};
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const send = (event: string, data: unknown) => {
				try {
					controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
				} catch {
					close();
				}
			};
			send('jobs', listJobs());
			if (id) {
				const job = getJob(id);
				if (job) send('log', job.log);
			}
			const offAll = subscribe('*', (e) => {
				if (e.type === 'status') send('status', e.job);
			});
			const offOne = id
				? subscribe(id, (e) => {
						if (e.type === 'line') send('line', e.line);
					})
				: () => {};
			const ping = setInterval(() => send('ping', Date.now()), 15_000);
			close = () => {
				clearInterval(ping);
				offAll();
				offOne();
			};
			request.signal.addEventListener('abort', () => {
				close();
				try {
					controller.close();
				} catch {
					// already closed
				}
			});
		},
		cancel() {
			close();
		},
	});
	return new Response(stream, {headers: {'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive'}});
}
