import type {NextConfig} from 'next';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

/**
 * MG-Studio runs only on the creator's machine (127.0.0.1): it reads the repository one folder up
 * and launches the same CLI (tools/reel.ts) that Claude Code uses.
 *
 * The preview (Remotion Player) renders the real composition from ../src, so Turbopack's root is the repository.
 * ui/ installs only @remotion/player: remotion itself (and @remotion/media, @remotion/fonts, zod) come from the
 * root node_modules, so ../src and the Player share ONE copy of remotion (two copies break its React contexts).
 * tests/versions.test.ts checks that @remotion/player matches the root remotion version.
 */
const UI = dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
	reactStrictMode: true,
	poweredByHeader: false,
	turbopack: {root: resolve(UI, '..')},
};

export default nextConfig;
