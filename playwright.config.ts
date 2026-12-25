import { defineConfig } from '@playwright/test';

export default defineConfig({
	webServer: [
		{
			command: 'npm run realtime',
			port: 8787,
			reuseExistingServer: !process.env.CI
		},
		{
			// The built site connects to the realtime service on port 8787 (see VITE_REALTIME_URL).
			command: 'npm run build && node build',
			port: 4173,
			env: {
				PORT: '4173',
				HOST: '127.0.0.1',
				ORIGIN: 'http://127.0.0.1:4173',
				VITE_REALTIME_URL: 'ws://127.0.0.1:8787',
				DATABASE_PATH: '.e2e/lamplight.db',
				// The tests create many accounts from one address.
				SIGNUP_LIMIT_PER_HOUR: '10000',
				BODY_SIZE_LIMIT: 'Infinity',
				MEDIA_PATH: '.e2e/media',
				ADMIN_EMAILS: 'admin@example.com,uploads-admin@example.com',
				// Small pieces, so tests can watch an upload continue after an interruption.
				UPLOAD_CHUNK_KB: '64'
			},
			timeout: 120_000,
			reuseExistingServer: !process.env.CI
		}
	],
	use: {
		baseURL: 'http://127.0.0.1:4173',
		// A fake camera and microphone so the video call can be tested without hardware.
		launchOptions: {
			args: [
				'--use-fake-ui-for-media-stream',
				'--use-fake-device-for-media-stream',
				// A "voice" that talks for 1.5 s, then is quiet for 1.5 s, on a loop.
				'--use-file-for-fake-audio-capture=src/routes/room/fixtures/voice.wav'
			]
		}
	},
	testMatch: '**/*.e2e.{ts,js}'
});
