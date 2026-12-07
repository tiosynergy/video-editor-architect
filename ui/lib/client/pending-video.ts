'use client';

/**
 * A video dropped on the home page waits here for /new, which starts uploading it. A module variable, not storage:
 * a File cannot be serialised, and client navigation keeps the module alive.
 */
let pending: File | null = null;

export function setPendingVideo(file: File): void {
	pending = file;
}

export function takePendingVideo(): File | null {
	const f = pending;
	pending = null;
	return f;
}
