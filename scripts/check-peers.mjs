// Fails when npm reports missing, invalid or conflicting dependencies (peer dependencies included).
import { execFileSync } from 'node:child_process';

let output;
try {
	output = execFileSync('npm', ['ls', '--all', '--json'], {
		encoding: 'utf8',
		shell: process.platform === 'win32',
		stdio: ['ignore', 'pipe', 'pipe']
	});
} catch (error) {
	output = error.stdout ?? '{}';
}
const tree = JSON.parse(output || '{}');
// "extraneous" only means a package is on disk but not in the tree (optional platform
// binaries, SvelteKit's generated $app link). It is not a conflict, so it does not fail the check.
const problems = (tree.problems ?? []).filter((p) => !String(p).startsWith('extraneous'));
if (problems.length) {
	console.error(
		`Dependency check failed (${problems.length} problem${problems.length > 1 ? 's' : ''}):`
	);
	for (const p of problems) console.error(`  - ${p}`);
	process.exit(1);
}
console.log('Dependency check passed: no missing, invalid or conflicting packages.');
