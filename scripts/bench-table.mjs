#!/usr/bin/env node
import { readFile } from 'node:fs/promises';

const [mainPath = 'bench/results/before-main.summary.json', headPath = 'bench/results/after-head.summary.json'] =
  process.argv.slice(2);
const [main, head] = await Promise.all([mainPath, headPath].map(async file => JSON.parse(await readFile(file, 'utf8'))));
if (JSON.stringify(main.workload) !== JSON.stringify(head.workload))
  throw new Error('The benchmark summaries must use the same workload.');
const fields = [
  ['Vsync FPS', 'fps'],
  ['CPU frame med / p95 (ms)', 'frameMedianMs', 'frameP95Ms'],
  ['Physics step (ms)', 'physicsStepMs'],
  ['Render (ms)', 'renderMs'],
  ['World draws', 'drawCalls'],
  ['Live bodies', 'liveBodies'],
  ['Steps/s', 'stepsPerSecond']
];
const sameScene = (a, b) => a.bodies === b.bodies && a.particles === b.particles && a.vsync === b.vsync;
const format = value => value?.toLocaleString('en-US', { maximumFractionDigits: 2 }) ?? '—';
const cell = (row, keys) => row?.valid ? keys.map(key => format(row[key])).join(' / ') : '—';
const header = ['Spawned bodies', 'Particle target', ...fields.map(([label]) => label)];
const line = cells => '| ' + cells.join(' | ') + ' |';
const lines = [line(header), line(header.map(() => '---:'))];
for (const after of head.scenarios.filter(row => row.vsync)) {
  const before = main.scenarios.find(row => sameScene(row, after));
  const metrics = fields.map(([, ...keys]) => cell(before, keys) + ' → ' + cell(after, keys));
  lines.push(line([format(after.bodies), format(after.particles), ...metrics]));
}
console.log(lines.join('\n'));
