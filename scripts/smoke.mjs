// Starts the production server from ./build and checks that the home page answers HTTP 200.
// Used by CI and by `npm run ci:local`. Exits non-zero with a clear message on failure.
import { spawn } from 'node:child_process';

const port = process.env.SMOKE_PORT ?? '4173';
const url = `http://127.0.0.1:${port}/`;
const server = spawn(process.execPath, ['build'], {
	env: { ...process.env, PORT: port, HOST: '127.0.0.1', ORIGIN: `http://127.0.0.1:${port}` },
	stdio: ['ignore', 'inherit', 'inherit']
});

let exited = false;
server.on('exit', (code) => {
	exited = true;
	if (code) console.error(`Smoke test: the server exited early with code ${code}.`);
});

const deadline = Date.now() + 20_000;
let lastError = 'no response';
let ok = false;
while (Date.now() < deadline && !exited) {
	try {
		const res = await fetch(url);
		if (res.status === 200) {
			ok = true;
			break;
		}
		lastError = `HTTP ${res.status}`;
	} catch (error) {
		lastError = error instanceof Error ? error.message : String(error);
	}
	await new Promise((r) => setTimeout(r, 500));
}

server.kill('SIGTERM');
if (ok) {
	console.log(`Smoke test passed: ${url} answered 200.`);
} else {
	console.error(
		`Smoke test failed: ${url} did not answer 200 within 20 s (last result: ${lastError}).`
	);
	process.exit(1);
}
