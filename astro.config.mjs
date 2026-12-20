// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
	build: {
		format: 'file',
	},
	vite: {
		plugins: [tailwindcss()],
		build: {
			// Match Tailwind CSS v4 / DaisyUI v5 browser support baseline
			cssTarget: ['chrome111', 'edge111', 'firefox128', 'safari16.4'],
		},
	},
});
