import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

/**
 * Content-Security-Policy: scripts only from this site (SvelteKit adds a nonce or hash to
 * its own inline script), nothing loaded from other sites except a video link someone pastes.
 */
type KitOptions = NonNullable<Parameters<typeof sveltekit>[0]>;
type CspDirectives = NonNullable<NonNullable<KitOptions['csp']>['directives']>;
type CspSource = NonNullable<CspDirectives['connect-src']>[number];

function contentSecurityPolicy(): CspDirectives {
	// The realtime service is reached at /rt on this site; in development and tests it runs
	// on its own port, given by VITE_REALTIME_URL.
	const realtime = process.env.VITE_REALTIME_URL;
	const dev = process.env.NODE_ENV !== 'production';
	return {
		'default-src': ['self'],
		'script-src': ['self'],
		// Svelte sets inline style attributes (call tiles, day strip, film tiles).
		'style-src': ['self', 'unsafe-inline'],
		'img-src': ['self', 'data:', 'blob:'],
		'font-src': ['self', 'data:'],
		// A film opened from a file plays from a blob: URL; a pasted link can be any https site.
		'media-src': ['self', 'blob:', 'https:'],
		'connect-src': [
			'self',
			...(realtime ? [realtime as CspSource] : []),
			...(dev ? (['ws://localhost:8787', 'ws://127.0.0.1:8787'] as CspSource[]) : [])
		],
		'object-src': ['none'],
		'base-uri': ['self'],
		'form-action': ['self'],
		'frame-ancestors': ['none']
	};
}

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			csp: { mode: 'auto', directives: contentSecurityPolicy() }
		}),

		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			strategy: ['url', 'cookie', 'baseLocale'],
			emitTsDeclarations: true
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}', 'realtime/**/*.{test,spec}.ts'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
