/**
 * Regenerate src/corpus-snapshot.ts from the current parser behaviour.
 *
 * Run via `npm run test:update-corpus`. This is deliberately a separate
 * command from `npm test`: the snapshot must only ever be rewritten by
 * a human who has read the failing diff and decided the change was
 * intended. Auto-updating on test failure would make the fixture
 * worthless.
 *
 * Bundles a tiny entry module (via esbuild stdin) that imports the
 * corpus, describes every entry, and writes the snapshot file.
 */

import esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(__filename), '..');
const outfile = resolve(repoRoot, 'dist', 'regen-corpus.cjs');

const entry = `
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CORPUS, describeDocument } from './src/corpus';

const header = [
	'/**',
	' * GENERATED FILE — do not edit by hand.',
	' *',
	' * Snapshot of what the parser and compute step currently do with',
	' * every entry in \`corpus.ts\`. Regenerate with:',
	' *',
	' *   npm run test:update-corpus',
	' *',
	' * Only regenerate after reading the failing diff from \`npm test\` and',
	' * confirming each moved entry was supposed to move. An entry that',
	' * changes without an \`expectedToChange\` tag in corpus.ts is a',
	' * regression, and rerunning this script would bury it.',
	' */',
	'',
	'export const CORPUS_SNAPSHOT: Record<string, string[]> = {',
];

const body = [];
for (const entry of CORPUS) {
	const lines = describeDocument(entry.source);
	body.push('\\t' + JSON.stringify(entry.id) + ': [');
	for (const line of lines) {
		body.push('\\t\\t' + JSON.stringify(line) + ',');
	}
	body.push('\\t],');
}

const text = [...header, ...body, '};', ''].join('\\n');
writeFileSync(resolve(${JSON.stringify(repoRoot)}, 'src', 'corpus-snapshot.ts'), text, 'utf8');
console.log('Wrote src/corpus-snapshot.ts (' + CORPUS.length + ' entries)');
`;

mkdirSync(dirname(outfile), { recursive: true });

await esbuild.build({
	stdin: {
		contents: entry,
		resolveDir: repoRoot,
		sourcefile: 'regen-corpus-entry.ts',
		loader: 'ts',
	},
	bundle: true,
	platform: 'node',
	format: 'cjs',
	target: ['node16'],
	logLevel: 'warning',
	outfile,
});

const result = spawnSync(process.execPath, [outfile], {
	stdio: 'inherit',
	cwd: repoRoot,
});

process.exit(result.status ?? 1);
