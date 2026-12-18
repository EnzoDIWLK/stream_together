import { defineConfig } from '@playwright/test';

export default defineConfig({
	webServer: {
		command: 'npm run build && node build',
		port: 4173,
		env: { PORT: '4173', HOST: '127.0.0.1', ORIGIN: 'http://127.0.0.1:4173' },
		reuseExistingServer: !process.env.CI
	},
	use: { baseURL: 'http://127.0.0.1:4173' },
	testMatch: '**/*.e2e.{ts,js}'
});
