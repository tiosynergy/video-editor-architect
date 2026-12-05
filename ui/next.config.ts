import type {NextConfig} from 'next';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

/**
 * RadFlow Studio runs only on the creator's machine (127.0.0.1): it reads the repository one folder up
 * and launches the same CLI (herramientas/reel.ts) that Claude Code uses.
 */
const nextConfig: NextConfig = {
	reactStrictMode: true,
	poweredByHeader: false,
	// ui/ is its own package inside the repository: do not let the root lockfile pick the workspace root.
	turbopack: {root: dirname(fileURLToPath(import.meta.url))},
	sassOptions: {quietDeps: true, silenceDeprecations: ['import', 'global-builtin', 'legacy-js-api']},
};

export default nextConfig;
