import { expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../one-part-missing/', import.meta.url));

function packedModules() {
  const source = readFileSync(join(root, 'portable.js'), 'utf8');
  const block = source.match(/const modules = \[([\s\S]*?)\];/);
  if (!block) throw new Error('Could not find the packed modules list in one-part-missing/portable.js');
  return [...block[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1]);
}

const fromImport = /\b(?:from\s+|import\(\s*)['"](\.[^'"]+)['"]/g;

function importClosure(entry) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(join(root, file), 'utf8');
    for (const match of source.matchAll(fromImport)) {
      const resolved = relative(root, join(root, dirname(file), match[1])).replaceAll('\\', '/');
      const next = resolved.endsWith('.js') ? resolved : resolved + '.js';
      if (!existsSync(join(root, next)))
        throw new Error(`import of ${match[1]} from ${file} does not resolve to a file under one-part-missing/`);
      queue.push(next);
    }
  }
  return [...seen].map((file) => file.replace(/\.js$/, ''));
}

it("packs every module in play.js's import closure so a downloaded puzzle can start", () => {
  const packed = packedModules();
  const needed = importClosure('play.js');
  const missing = needed.filter((name) => !packed.includes(name));
  const extra = packed.filter((name) => !needed.includes(name));
  expect(
    missing,
    missing.length
      ? `one-part-missing/portable.js is missing packed modules that play.js imports (the downloaded puzzle will not start): ${missing.join(', ')}. Add them to the modules list in portable.js.`
      : undefined,
  ).toEqual([]);
  expect(
    extra,
    extra.length
      ? `one-part-missing/portable.js packs modules that play.js does not import: ${extra.join(', ')}. Remove them from the modules list in portable.js.`
      : undefined,
  ).toEqual([]);
});
