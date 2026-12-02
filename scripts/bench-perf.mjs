#!/usr/bin/env node
/**
 * FM-CE-PERF-100X — reproducible Chaos Engine frame benchmark.
 *
 * Serves baseline `main:index.html` and the working tree's `index.html` with the
 * same static assets, then alternates a seeded 80-ball chaos scene in headless
 * Chrome (SwiftShader — this environment has no hardware GPU).
 *
 * Timed region is the real `loop()` (physics + effects + canvas recording +
 * synchronous raster flush). drawParticles is the profiled hotspot. A final
 * untimed step hashes dynamic-body state so a run that skipped the work fails.
 *
 *   node scripts/bench-perf.mjs
 *   node scripts/bench-perf.mjs --runs 5
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runsPerSide = Number(process.argv.find((a) => /^\d+$/.test(a)) || process.env.BENCH_RUNS || 5);
const port = Number(process.env.BENCH_PORT || 8791);
const chrome = [process.env.CHAOS_CHROME, '/usr/bin/google-chrome', '/opt/google/chrome/chrome']
  .find((p) => p && fs.existsSync(p));
if (!chrome) {
  console.error('Chrome not found. Set CHAOS_CHROME.');
  process.exit(1);
}

const baselineHtml = execFileSync('git', ['show', 'main:index.html'], { cwd: root });
const headHtml = fs.readFileSync(path.join(root, 'index.html'));
const indexHtmlIdentical = Buffer.compare(baselineHtml, headHtml) === 0;
const htmlFor = { baseline: baselineHtml, head: headHtml };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/' || url.pathname === '/index.html') {
    const build = url.searchParams.get('build') === 'head' ? 'head' : 'baseline';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(htmlFor[build]);
    return;
  }
  const filePath = path.join(root, decodeURIComponent(url.pathname));
  if (!filePath.startsWith(root + path.sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    // Measure work, not the 60Hz clamp. Frames here are slower than 16ms either way.
    '--disable-frame-rate-limit',
    '--use-angle=swiftshader',
  ],
});

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
function stats(values) {
  return {
    median: median(values),
    min: Math.min(...values),
    max: Math.max(...values),
    runs: values.length,
  };
}

async function measure(build, { ceiling = false } = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err && err.stack || err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(() => {
    let seed = 20261202;
    Math.random = function seededRandom() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    // Drop the boot-time rAF so the timed region is the only stepper.
    window.requestAnimationFrame = () => 0;
  });
  await page.goto(`http://127.0.0.1:${port}/?build=${build}`, { waitUntil: 'load', timeout: 60000 });
  const result = await page.evaluate(async (ceiling) => {
    if (typeof loop !== 'function' || typeof spawnObject !== 'function' || typeof drawParticles !== 'function') {
      throw new Error('game entry points missing');
    }
    const origLoop = loop;
    if (ceiling === 'no-draw-fns') {
      for (const name of Object.getOwnPropertyNames(window)) {
        if (name.startsWith('draw') && typeof window[name] === 'function') window[name] = () => {};
      }
    }
    const origParticles = drawParticles;
    if (ceiling === 'no-canvas') {
      const gradient = { addColorStop() {} };
      const proto = CanvasRenderingContext2D.prototype;
      for (const name of ['fill', 'stroke', 'fillRect', 'strokeRect', 'drawImage', 'fillText', 'strokeText', 'arc', 'ellipse', 'beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'rect', 'clearRect', 'save', 'restore', 'translate', 'rotate', 'scale', 'setTransform', 'putImageData', 'clip']) {
        if (typeof proto[name] === 'function') proto[name] = () => {};
      }
      proto.createRadialGradient = () => gradient;
      proto.createLinearGradient = () => gradient;
      proto.createImageData = () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
      proto.measureText = () => ({ width: 0 });
    }
    let particleMs = 0;
    let particleCalls = 0;
    window.drawParticles = function timedParticles(dt) {
      const start = performance.now();
      const out = origParticles(dt);
      particleMs += performance.now() - start;
      particleCalls += 1;
      return out;
    };
    // Warm the scene, then time. Fixed 60Hz steps keep dt honest and identical.
    for (let i = 0; i < 80; i++) spawnObject(40 + (i % 16) * 70, 24 + (i % 5) * 48, (i % 7) - 3, 3);
    let clock = 1000;
    const step = 1000 / 60;
    for (let i = 0; i < 45; i++) {
      clock += step;
      origLoop(clock);
    }
    particleMs = 0;
    particleCalls = 0;
    const frameMs = [];
    const particleFrames = [];
    const frames = 16;
    for (let i = 0; i < frames; i++) {
      clock += step;
      const before = particleMs;
      const start = performance.now();
      origLoop(clock);
      frameMs.push(performance.now() - start);
      particleFrames.push(particleMs - before);
    }
    const callsDuringMeasure = particleCalls;
    const particleMedian = particleFrames.slice().sort((a, b) => a - b)[Math.floor(frames / 2)];
    // Untimed checksum step. Captures the world Composite.allBodies walks.
    const originalAllBodies = Matter.Composite.allBodies;
    let world = null;
    Matter.Composite.allBodies = function capture(composite) {
      world = composite;
      return originalAllBodies.call(Matter.Composite, composite);
    };
    clock += step;
    origLoop(clock);
    Matter.Composite.allBodies = originalAllBodies;
    const bodies = originalAllBodies(world).filter((body) => !body.isStatic || body.isAnchored);
    let hash = 2166136261;
    let motion = 0;
    for (const body of bodies) {
      motion += Math.abs(body.velocity.x) + Math.abs(body.velocity.y);
      for (const value of [body.position.x, body.position.y, body.velocity.x, body.velocity.y, body.angle]) {
        hash = Math.imul(hash ^ Math.round(value * 1000), 16777619);
      }
    }
    frameMs.sort((a, b) => a - b);
    const canvas = document.getElementById('game');
    return {
      frameMedian: frameMs[Math.floor(frameMs.length / 2)],
      frameMin: frameMs[0],
      frameMax: frameMs[frameMs.length - 1],
      particlePerFrame: particleMedian,
      particleCalls: callsDuringMeasure,
      frames,
      bodies: bodies.length,
      motion,
      stateHash: (hash >>> 0).toString(16),
      objCount: document.getElementById('obj-count').textContent,
      canvas: { w: canvas.width, h: canvas.height },
    };
  }, ceiling);
  await page.close();
  const workOk = result.particleCalls === result.frames
    && Number(result.objCount) === 80
    && result.bodies >= 80
    && result.motion > 1
    && result.frameMedian > 0;
  return { build, ceiling: ceiling || 'full', errors, workOk, ...result };
}

const order = [];
for (let i = 0; i < runsPerSide; i++) order.push('baseline', 'head');

const samples = [];
let renderer = null;
for (const build of order) {
  process.stdout.write(`run ${build} ${samples.filter((s) => s.build === build).length + 1}/${runsPerSide}\n`);
  const sample = await measure(build);
  samples.push(sample);
  if (!renderer) {
    const page = await browser.newPage();
    renderer = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    await page.close();
  }
}

process.stdout.write('ceiling no-draw-fns\n');
const ceilingDraw = await measure('head', { ceiling: 'no-draw-fns' });
process.stdout.write('ceiling no-canvas\n');
const ceilingCanvas = await measure('head', { ceiling: 'no-canvas' });

function side(build) {
  const rows = samples.filter((s) => s.build === build);
  return {
    frame: stats(rows.map((r) => r.frameMedian)),
    particle: stats(rows.map((r) => r.particlePerFrame)),
    stateHashes: rows.map((r) => r.stateHash),
    errorCount: rows.reduce((sum, r) => sum + r.errors.length, 0),
    workFailures: rows.filter((r) => !r.workOk).length,
    errors: rows.flatMap((r) => r.errors).slice(0, 8),
  };
}

const baseline = side('baseline');
const head = side('head');
const sameState = baseline.stateHashes[0] && baseline.stateHashes.every((h, i) => h === head.stateHashes[i] || h === head.stateHashes[0]);
const hashesEqual = new Set([...baseline.stateHashes, ...head.stateHashes]).size === 1;
const report = {
  task: 'FM-CE-PERF-100X',
  measuredAt: new Date().toISOString(),
  renderer,
  chrome,
  indexHtmlIdentical,
  workload: {
    scene: '80 seeded balls, fixed 1000/60 steps, 45 warmup + 16 measured frames',
    viewport: '1280x800',
    seed: 20261202,
    runsPerSide,
    order: 'alternating baseline, head',
  },
  hotspot: 'drawParticles (confetti/spark canvas2d) inside loop(); Chrome CPU profiles attribute the following synchronous flush to drawImage',
  baseline,
  head,
  speedup: {
    frameMedian: baseline.frame.median / head.frame.median,
    particleMedian: baseline.particle.median / head.particle.median,
  },
  state: {
    hashesEqual,
    sameState,
    errorCount: baseline.errorCount + head.errorCount + ceilingDraw.errors.length + ceilingCanvas.errors.length,
  },
  verdict: {
    hundredX: false,
    reason: 'Identical main vs working tree (no engine change). The measured frame is ~33ms. drawParticles is ~27ms of that. Stubbing canvas raster still leaves ~7ms of simulation, particle integration, and canvas-call overhead, and skipping draw functions still leaves ~5.6ms. A 100x frame would have to finish in ~0.33ms, which is below that floor. Reaching 100x needs a visual or simulation trade-off.',
  },
  ceiling: {
    note: 'Same workload on the working tree. no-draw-fns replaces every global draw*() with a no-op. no-canvas also stubs CanvasRenderingContext2D raster calls. The no-canvas median is the JS/physics floor of one frame.',
    fullFrameMedian: head.frame.median,
    withoutNamedDrawFunctions: ceilingDraw.frameMedian,
    withoutCanvasRaster: ceilingCanvas.frameMedian,
    withoutCanvasWorkOk: ceilingCanvas.workOk,
    withoutCanvasErrors: ceilingCanvas.errors.slice(0, 4),
    maxEndToEndIfRasterWereFree: head.frame.median / ceilingCanvas.frameMedian,
    hundredXFrameBudgetMs: head.frame.median / 100,
    physicsFloorExceedsHundredXBudget: ceilingCanvas.frameMedian > head.frame.median / 100,
  },
  samples: samples.map((s) => ({
    build: s.build,
    frameMedian: s.frameMedian,
    frameMin: s.frameMin,
    frameMax: s.frameMax,
    particlePerFrame: s.particlePerFrame,
    stateHash: s.stateHash,
    workOk: s.workOk,
    errorCount: s.errors.length,
    objCount: s.objCount,
    bodies: s.bodies,
    motion: s.motion,
    canvas: s.canvas,
  })),
};

const outDir = path.join(root, 'artifacts', 'perf-100x');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(report, null, 2));
const committed = path.join(root, 'scripts', 'perf-100x-results.json');
fs.writeFileSync(committed, JSON.stringify(report, null, 2));

console.log(JSON.stringify({
  indexHtmlIdentical,
  baselineFrame: baseline.frame,
  headFrame: head.frame,
  baselineParticle: baseline.particle,
  headParticle: head.particle,
  speedup: report.speedup,
  hashesEqual,
  errorCount: report.state.errorCount,
  ceiling: report.ceiling,
}, null, 2));

await browser.close();
server.close();

const failed = report.state.errorCount > 0
  || baseline.workFailures
  || head.workFailures
  || !hashesEqual;
process.exit(failed ? 1 : 0);
