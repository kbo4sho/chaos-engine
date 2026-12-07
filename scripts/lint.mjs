// `npm run lint` — ESLint with the baseline ratchet in eslint-suppressions.json.
//   --baseline  record every current violation (only for adopting a new rule; review the diff)
//   --prune     drop baseline entries whose violations were fixed (the baseline only shrinks)
// On over-count, only new violations (by source-line fingerprint vs eslint-suppression-fingerprints.json) are printed.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const fingerprintsPath = new URL('../eslint-suppression-fingerprints.json', import.meta.url);
const flag = process.argv[2];

function runEslint(args, inherit = false) {
  return spawnSync('npx', ['--no-install', 'eslint', ...args], {
    encoding: 'utf8',
    cwd: root,
    stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  });
}

function emptySuppressions() {
  const file = join(mkdtempSync(join(tmpdir(), 'eslint-empty-')), 'eslint-suppressions.json');
  writeFileSync(file, '{}\n');
  return file;
}

function collect(suppressionsFile) {
  const outFile = join(mkdtempSync(join(tmpdir(), 'eslint-out-')), 'eslint.json');
  const args = ['.', '-f', 'json', '-o', outFile, '--suppressions-location', suppressionsFile];
  const result = runEslint(args);
  if (result.error) throw result.error;
  let reports;
  try {
    reports = JSON.parse(readFileSync(outFile, 'utf8') || '[]');
  } catch {
    // eslint crashed before writing JSON
    reports = [];
  }
  if (existsSync(outFile)) unlinkSync(outFile);
  const messages = [];
  for (const file of reports) {
    const rel = relative(root, file.filePath).replaceAll('\\', '/');
    const lines = existsSync(file.filePath) ? readFileSync(file.filePath, 'utf8').split('\n') : [];
    for (const m of file.messages || []) {
      if (!m.ruleId) continue;
      const lineText = m.line ? (lines[m.line - 1] ?? '') : '';
      messages.push({
        file: rel,
        line: m.line,
        column: m.column,
        rule: m.ruleId,
        message: m.message,
        lineText,
      });
    }
  }
  return { status: result.status, stderr: result.stderr || '', stdout: result.stdout || '', messages };
}

function fingerprintsFrom(messages) {
  const out = {};
  for (const m of messages) {
    const byFile = (out[m.file] ??= {});
    const byRule = (byFile[m.rule] ??= {});
    const key = m.lineText.trim();
    byRule[key] = (byRule[key] || 0) + 1;
  }
  return out;
}

function saveFingerprints(messages) {
  writeFileSync(fingerprintsPath, JSON.stringify(fingerprintsFrom(messages), null, 2) + '\n');
}

function loadFingerprints() {
  try {
    return JSON.parse(readFileSync(fingerprintsPath, 'utf8'));
  } catch {
    return {};
  }
}

if (flag === '--baseline' || flag === '--prune') {
  const args = ['.'];
  if (flag === '--baseline') args.push('--suppress-all');
  if (flag === '--prune') args.push('--prune-suppressions');
  const { status } = runEslint(args, true);
  const empty = emptySuppressions();
  try {
    saveFingerprints(collect(empty).messages);
  } finally {
    unlinkSync(empty);
  }
  process.exit(status ?? 1);
}

const result = collect(fileURLToPath(new URL('../eslint-suppressions.json', import.meta.url)));
if (result.stderr) process.stderr.write(result.stderr);
if (result.status === 0) process.exit(0);

const fingerprints = loadFingerprints();
const seen = {};
const byFile = new Map();
let omitted = 0;
for (const m of result.messages) {
  const key = `${m.file}\n${m.rule}\n${m.lineText.trim()}`;
  const used = (seen[key] = (seen[key] || 0) + 1);
  const known = fingerprints[m.file]?.[m.rule]?.[m.lineText.trim()] || 0;
  const baselined = Boolean(fingerprints[m.file]?.[m.rule]);
  if (baselined && used <= known) {
    omitted++;
    continue;
  }
  let list = byFile.get(m.file);
  if (!list) {
    list = [];
    byFile.set(m.file, list);
  }
  list.push(m);
}

let printed = 0;
for (const [file, list] of byFile) {
  console.error(`\n${file}`);
  for (const m of list) {
    console.error(`  ${m.line}:${m.column}  error  ${m.message}  ${m.rule}`);
    printed++;
  }
}

if (printed) {
  console.error(
    `\nlint failed. ${printed} new error${printed === 1 ? '' : 's'} shown` +
      (omitted ? ` (${omitted} baselined violation${omitted === 1 ? '' : 's'} omitted)` : '') +
      '.',
  );
} else if (!/do not occur anymore/i.test(result.stderr)) {
  console.error('\nlint failed. A baselined rule went over its count, but the new line matches an existing fingerprint.');
}
console.error(
  'Fix each reported line; do not hide it with `npm run lint:baseline` or eslint-disable.\n' +
    'If the message says suppressions "do not occur anymore", you fixed baselined violations: run `npm run lint:prune` and commit eslint-suppressions.json.',
);
process.exit(result.status ?? 1);
