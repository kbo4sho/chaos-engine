// `npm run build` — `node --check` over every tracked .js/.mjs file outside vendor/.
// scripts/check-syntax-baseline.txt lists files that fail today. It may only shrink:
// a new failure fails the build, and so does a listed file that now passes (delete its line).
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const baselinePath = new URL('./check-syntax-baseline.txt', import.meta.url);
const baseline = new Set(
  readFileSync(baselinePath, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#')),
);

const files = execFileSync('git', ['ls-files', '*.js', '*.mjs', ':!:vendor/**'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

const failing = new Map();
for (const file of files) {
  const { status, stderr } = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (status !== 0) failing.set(file, stderr.trim());
}

const newFailures = [...failing.keys()].filter((file) => !baseline.has(file));
const stale = [...baseline].filter((file) => !failing.has(file));

for (const file of newFailures) console.error(`SYNTAX ERROR ${file}\n${failing.get(file)}\n`);
for (const file of stale) {
  console.error(`STALE BASELINE ${file}: now passes or no longer tracked. Delete its line from scripts/check-syntax-baseline.txt.`);
}
if (newFailures.length || stale.length) process.exit(1);
console.log(`node --check: ${files.length} files OK (${baseline.size} baselined)`);
