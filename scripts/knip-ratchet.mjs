// `npm run knip` — knip (unused files, exports, dependencies) with a shrink-only baseline.
// knip-baseline.json lists findings that exist today as "<type>:<file>:<name>" ("files:<file>" for unused files).
//   --baseline  rewrite the baseline from the current findings (only for adopting new knip rules)
//   --prune     drop baseline entries that were fixed (the baseline only shrinks)
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const baselinePath = new URL('../knip-baseline.json', import.meta.url);
const flag = process.argv[2];

const run = spawnSync('npx', ['--no-install', 'knip', '--reporter', 'json', '--no-exit-code'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
if (run.status !== 0) {
  console.error(run.stderr || run.stdout);
  process.exit(run.status ?? 1);
}

const findings = new Set();
for (const issue of JSON.parse(run.stdout).issues) {
  for (const [type, items] of Object.entries(issue)) {
    if (!Array.isArray(items)) continue;
    for (const item of items) findings.add(type === 'files' ? `files:${issue.file}` : `${type}:${issue.file}:${item.name ?? item}`);
  }
}

const write = (keys) => writeFileSync(baselinePath, JSON.stringify([...keys].sort(), null, 2) + '\n');
const baseline = new Set(JSON.parse(readFileSync(baselinePath, 'utf8')));

if (flag === '--baseline') {
  write(findings);
  console.log(`knip baseline: ${findings.size} findings recorded`);
  process.exit(0);
}

const added = [...findings].filter((key) => !baseline.has(key));
const fixed = [...baseline].filter((key) => !findings.has(key));

if (flag === '--prune') {
  write(new Set([...baseline].filter((key) => findings.has(key))));
  console.log(`knip baseline: pruned ${fixed.length}, ${baseline.size - fixed.length} remain`);
  process.exit(0);
}

for (const key of added) {
  console.error(`NEW knip finding ${key}\n  Fix: delete the unused file/export/dependency, or import it where it is needed.`);
}
for (const key of fixed) console.error(`STALE knip baseline entry ${key}\n  Fix: run \`npm run knip:prune\` and commit knip-baseline.json.`);
if (added.length || fixed.length) process.exit(1);
console.log(`knip: no new findings (${baseline.size} baselined)`);
