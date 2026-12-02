#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { arch, cpus, platform, release } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('../', import.meta.url));
const localURL = 'http://127.0.0.1:8791';
const seed = 20261202;
const viewport = { width: 1280, height: 800, deviceScaleFactor: 1 };
const bodyCounts = [80, 500, 1000, 2000, 4000];
const particleCounts = [0, 10000, 50000];
const workload = {
  seed, viewport, tools: ['ball', 'block'], gravity: 'Earth',
  grid: { normalSpacing: 64, denseSpacing: 14, denseScale: 0.2, minimumScalePadding: 0.95,
    maximumSpawnWidth: 70, normalSizeBodyCount: 80 },
  launch: { modulus: 19, offset: 9, stride: 7, vxScale: 0.25, vyBase: 1, vyStride: 0.5, vyCycle: 5 },
  particleSource: 'sandbox explosion emitter', blastIntervalMs: 240,
  warmupMs: 250, warmupFrames: 4, measurementMs: 800, measurementFrames: 8
};

export function parseArgs(args) {
  const options = { build: 'head', runs: 3, timeout: 20000, bodies: bodyCounts, particles: particleCounts, summary: null };
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].slice(2);
    const value = args[i + 1];
    if (!args[i].startsWith('--') || !Object.hasOwn(options, key) || value === undefined)
      throw new Error(`Invalid option: ${args[i]}`);
    if (key === 'build') {
      if (value !== 'main' && value !== 'head') throw new Error('--build must be main or head');
      options.build = value;
    } else if (key === 'summary') {
      if (!value.trim() || value.startsWith('--')) throw new Error('--summary must be a file path');
      options.summary = value;
    } else if (key === 'bodies' || key === 'particles') {
      const allowed = key === 'bodies' ? bodyCounts : particleCounts;
      const values = value.split(',').map(item => /^\d+$/.test(item) ? Number(item) : NaN);
      if (values.some(n => !allowed.includes(n)) || values.length !== new Set(values).size)
        throw new Error(`--${key} must be a list of distinct values from ${allowed}`);
      options[key] = values;
    } else {
      const number = /^\d+$/.test(value) ? Number(value) : NaN;
      if (!Number.isSafeInteger(number) || number < 1 || number > 120000)
        throw new Error(`--${key} must be an integer from 1 to 120000`);
      options[key] = number;
    }
  }
  return options;
}

function inject(html, from, to) {
  if (!html.includes(from)) throw new Error(`Benchmark instrumentation anchor missing: ${from}`);
  return html.replace(from, to);
}

function instrument(html) {
  const start = 'function randomExplosion() {';
  const end = '\n  const allBodies = ';
  const offset = html.indexOf(start);
  const middle = html.indexOf(end, offset);
  if (offset < 0 || middle < 0) throw new Error('Sandbox explosion path missing');
  let explosion = html.slice(offset, middle);
  explosion = inject(explosion, start, 'function randomExplosion(benchmarkCount) {');
  explosion = inject(explosion, 'explosions.push(', 'if (benchmarkCount === undefined) explosions.push(');
  explosion = inject(explosion, 'i < 40', 'i < (benchmarkCount ?? 40)');
  html = html.slice(0, offset) + explosion + '\n  if (benchmarkCount !== undefined) return;\n' + html.slice(middle);
  html = inject(html, '  // ── RENDER ──\n  ctx.save();', '  // ── RENDER ──\n  window.__chaosBench?.startRender();\n  ctx.save();');
  html = inject(html, '  ctx.restore();\n}\n\nrequestAnimationFrame(loop);',
    '  ctx.restore();\n  window.__chaosBench?.endRender();\n}\n\nrequestAnimationFrame(loop);');
  return inject(html, "console.log('⚡ CHAOS ENGINE initialized');", `
    window.__chaosBench = (${installBench.toString()})({
      loop, spawnToolAt, randomExplosion, canvas, Body, Composite, Engine, world,
      particleCount: () => particles.length,
      ready: () => engine.ready !== false,
      steps: () => engine.stepCount ?? null
    });
    console.log('⚡ CHAOS ENGINE initialized');
  `);
}

function installBench({ loop, spawnToolAt, randomExplosion, canvas, Body, Composite, Engine, world, particleCount, steps, ready }) {
  let physics = 0, physicsSteps = 0, renderStart = 0, render = 0;
  const update = Engine.update;
  Engine.update = function (engine, elapsed) {
    const start = performance.now();
    const before = steps();
    try {
      const result = update(engine, elapsed);
      physicsSteps += before === null ? 1 : steps() - before;
      return result;
    } finally {
      physics += performance.now() - start;
    }
  };
  return {
    ready,
    startRender() { renderStart = performance.now(); },
    endRender() { render = performance.now() - renderStart; },
    run({ bodies, particles, workload }) {
      const { grid, launch, seed, tools, blastIntervalMs, warmupMs, warmupFrames,
        measurementMs, measurementFrames } = workload;
      const spacing = bodies === grid.normalSizeBodyCount ? grid.normalSpacing : grid.denseSpacing;
      const columns = Math.floor((canvas.width - spacing) / spacing);
      const lastRow = Math.ceil(bodies / columns) - 1;
      const rowSpacing = Math.min(spacing, (canvas.height - 2 * spacing) / Math.max(1, lastRow));
      const bodyScale = bodies === grid.normalSizeBodyCount ? 1 : rowSpacing === spacing ? grid.denseScale
        : rowSpacing * grid.minimumScalePadding / grid.maximumSpawnWidth;
      for (let i = 0; i < bodies; i++) {
        const body = spawnToolAt(tools[i % tools.length],
          spacing + (i % columns) * spacing, spacing + Math.floor(i / columns) * rowSpacing,
          ((i * launch.stride + seed) % launch.modulus - launch.offset) * launch.vxScale,
          launch.vyBase + i % launch.vyCycle * launch.vyStride);
        if (bodyScale !== 1) {
          Body.scale(body, bodyScale, bodyScale);
          body.resizeScale = bodyScale;
        }
      }

      const countLiveBodies = () => {
        let count = 0;
        for (const body of Composite.allBodies(world)) if (!body.isStatic) count++;
        return count;
      };
      const spawned = countLiveBodies();
      window.__chaosBenchProgress('warmup', spawned, particleCount(), 0, bodyScale);
      const samples = [];
      let frame = 0, startedAt, recordingFrom, previousEnd, nextBlast = 0;
      let maxLiveParticles = 0, totalSteps = 0, blasts = 0;
      return new Promise((resolve, reject) => {
        window.__chaosBenchFrame = (timestamp, nextLoop) => {
          try {
            if (nextLoop !== loop) throw new Error('The scheduled callback is not the sandbox loop');
            const start = performance.now();
            startedAt ??= start;
            if (recordingFrom === undefined && frame >= warmupFrames && start - startedAt >= warmupMs)
              recordingFrom = previousEnd;
            const age = start - startedAt;
            if (age >= nextBlast) {
              randomExplosion();
              blasts++;
              nextBlast = (Math.floor(age / blastIntervalMs) + 1) * blastIntervalMs;
            }
            if (particles > particleCount()) randomExplosion(particles - particleCount());
            physics = 0;
            physicsSteps = 0;
            render = 0;
            nextLoop(timestamp);
            const end = performance.now();
            if (recordingFrom !== undefined) {
              const liveBodies = countLiveBodies();
              const liveParticles = particleCount();
              maxLiveParticles = Math.max(maxLiveParticles, liveParticles);
              totalSteps += physicsSteps;
              samples.push({
                intervalMs: end - previousEnd, frameMs: end - start, physicsMs: physics, renderMs: render,
                drawCalls: window.__chaosRenderStats?.drawCalls ?? null, physicsSteps, liveBodies, liveParticles
              });
              if (samples.length === 1 || samples.length % 8 === 0)
                window.__chaosBenchProgress('measurement', liveBodies, liveParticles, samples.length, bodyScale);
            }
            frame++;
            previousEnd = end;
            if (samples.length < measurementFrames || end - recordingFrom < measurementMs) return;
            window.__chaosBenchFrame = null;
            resolve({
              renderer: window.__chaosRenderStats?.renderer ?? 'canvas',
              samples, elapsedMs: end - recordingFrom, spawned, blasts, physicsSteps: totalSteps,
              maxLiveParticles, arena: [canvas.width, canvas.height], bodyScale
            });
          } catch (error) { reject(error); }
        };
        window.__startChaosBenchAnimation();
      });
    }
  };
}

async function measure(browser, html, scenario, options) {
  const context = await browser.createBrowserContext();
  const errors = [];
  const warnings = [];
  let progress = { phase: 'loading', bodies: 0, particles: 0, measuredFrames: 0 };
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const page = await context.newPage();
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
          if (message.type() === 'error') errors.push(message.text());
          if (message.type() === 'warn') warnings.push(message.text());
        });
        await page.setViewport(viewport);
        await page.exposeFunction('__chaosBenchProgress', (phase, bodies, particles, measuredFrames, bodyScale) => {
          progress = { phase, bodies, particles, measuredFrames, bodyScale };
        });
        await page.setRequestInterception(true);
        page.on('request', request => {
          const url = request.url();
          const action = url === `${localURL}/`
            ? request.respond({ status: 200, contentType: 'text/html', body: html })
            : url.startsWith(`${localURL}/`) || url.startsWith('data:') || url.startsWith('blob:')
              ? request.continue() : request.abort();
          action.catch(() => {});
        });
        await page.evaluateOnNewDocument(initialSeed => {
          let random = initialSeed;
          Math.random = () => {
            random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
            return random / 4294967296;
          };
          const raf = window.requestAnimationFrame.bind(window);
          const waiting = [];
          let holding = true;
          window.requestAnimationFrame = callback => {
            if (callback.name !== 'loop') return raf(callback);
            if (holding) return waiting.push(callback);
            return raf(timestamp => {
              if (window.__chaosBenchFrame) window.__chaosBenchFrame(timestamp, callback);
            });
          };
          window.__startChaosBenchAnimation = () => {
            holding = false;
            for (const callback of waiting) window.requestAnimationFrame(callback);
          };
        }, seed);
        await page.goto(`${localURL}/`, { waitUntil: 'load', timeout: options.timeout });
        await page.waitForFunction(() => window.__chaosBench?.ready(), { timeout: options.timeout });
        // Activate audio with a real gesture outside the playfield.
        await page.click('#obj-count');
        const result = await page.evaluate(config => window.__chaosBench.run(config), { ...scenario, workload });
        return { ...result, errors, warnings };
      })(),
      new Promise(resolve => {
        timer = setTimeout(() => resolve({ timeout: true, progress, errors, warnings }), options.timeout);
      })
    ]);
  } catch (error) {
    return { error: error.message, errors, warnings };
  } finally {
    clearTimeout(timer);
    await context.close().catch(() => {});
  }
}

function quantile(values, q) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * q;
  const low = Math.floor(index);
  return sorted[low] + (index - low) * (sorted[Math.ceil(index)] - sorted[low]);
}

export function summarize(runs, scenario) {
  const valid = runs.filter(run => run.samples && run.physicsSteps > 0 && run.spawned === scenario.bodies &&
    !run.errors.length && !run.error);
  const medianOf = getValue => quantile(valid.map(getValue).filter(Number.isFinite), 0.5);
  const frameQuantile = (key, q) => medianOf(run => quantile(run.samples.map(frame => frame[key])
    .filter(Number.isFinite), q));
  const round = value => value === null ? null : Number(value.toFixed(2));
  return {
    ...scenario,
    bodyScale: runs.map(run => run.bodyScale ?? run.progress?.bodyScale).find(Number.isFinite) ?? null,
    valid: valid.length === runs.length,
    validRuns: valid.length,
    timeouts: runs.filter(run => run.timeout).length,
    zeroStepRuns: runs.filter(run => run.samples && run.physicsSteps === 0).length,
    errorRuns: runs.filter(run => run.error || run.errors.length).length,
    spawnMismatchRuns: runs.filter(run => run.samples && run.spawned !== scenario.bodies).length,
    fps: round(medianOf(run => 1000 * run.samples.length / run.elapsedMs)),
    stepsPerSecond: round(medianOf(run => 1000 * run.physicsSteps / run.elapsedMs)),
    frameMedianMs: round(frameQuantile('frameMs', 0.5)),
    frameP95Ms: round(frameQuantile('frameMs', 0.95)),
    physicsStepMs: round(medianOf(run => quantile(run.samples.filter(frame => frame.physicsSteps > 0)
      .map(frame => frame.physicsMs / frame.physicsSteps), 0.5))),
    renderMs: round(frameQuantile('renderMs', 0.5)),
    drawCalls: frameQuantile('drawCalls', 0.5),
    liveBodies: frameQuantile('liveBodies', 0.5),
    maxLiveParticles: valid.length ? Math.max(...valid.map(run => run.maxLiveParticles)) : null
  };
}

async function serve(directory) {
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
    '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png' };
  const server = http.createServer(async (request, response) => {
    try {
      const filename = path.resolve(directory, '.' + decodeURIComponent(new URL(request.url, localURL).pathname));
      if (!filename.startsWith(directory + path.sep)) throw new Error('Invalid path');
      const contents = await readFile(filename);
      response.writeHead(200, { 'Content-Type': mime[path.extname(filename)] ?? 'application/octet-stream' });
      response.end(contents);
    } catch {
      // Baseline has no favicon file.
      response.writeHead(request.url === '/favicon.ico' ? 204 : 404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(8791, '127.0.0.1', resolve);
  });
  return server;
}

async function main(options) {
  const chrome = process.env.CHAOS_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (!existsSync(chrome)) throw new Error('Chrome was not found. Set CHAOS_CHROME to the executable.');
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const sha = git('rev-parse', options.build === 'main' ? 'origin/main' : 'HEAD');
  const dirty = options.build === 'head' &&
    Boolean(git('status', '--porcelain', '--untracked-files=all', '--', '.', ':(exclude)bench/results'));
  const revision = sha + (dirty ? '-dirty' : '');
  const cache = path.join(root, 'node_modules', '.cache');
  const rawDir = path.join(root, 'bench', 'raw');
  await Promise.all([mkdir(cache, { recursive: true }), mkdir(rawDir, { recursive: true })]);
  const temporary = await mkdtemp(path.join(cache, 'chaos-bench-'));
  let server;
  try {
    let directory = path.resolve(root);
    if (options.build === 'main') {
      directory = path.join(temporary, 'main');
      await mkdir(directory);
      const archive = path.join(temporary, 'snapshot.tar');
      execFileSync('git', ['archive', '--format=tar', '-o', archive, sha], { cwd: root });
      execFileSync('tar', ['-xf', archive, '-C', directory]);
      await rm(archive);
    }
    const source = await readFile(path.join(directory, 'index.html'), 'utf8');
    const html = instrument(source);
    server = await serve(directory);
    const report = {
      build: options.build, revision, indexSHA256: createHash('sha256').update(source).digest('hex'),
      measuredAt: new Date().toISOString(),
      environment: { platform: platform(), osRelease: release(), arch: arch(), cpu: cpus()[0]?.model,
        chrome: null, gpu: {} },
      workload: { ...workload, runs: options.runs, timeoutMs: options.timeout, bodies: options.bodies,
        particles: options.particles, pacing: ['uncapped', 'vsync'] },
      scenarios: []
    };
    const raw = [];
    for (const vsync of [false, true]) {
      const browser = await puppeteer.launch({
        executablePath: chrome,
        userDataDir: path.join(temporary, vsync ? 'vsync' : 'uncapped'),
        headless: true,
        args: [
          '--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
          '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
          ...(vsync ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'])
        ]
      });
      try {
        const page = await browser.newPage();
        report.environment.chrome = await browser.version();
        report.environment.gpu[vsync ? 'vsync' : 'uncapped'] = await page.evaluate(() => {
          const gl = document.createElement('canvas').getContext('webgl2');
          const ext = gl?.getExtension('WEBGL_debug_renderer_info');
          return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) ?? null;
        });
        await page.close();
        for (const bodies of options.bodies) {
          for (const particles of options.particles) {
            const scenario = { bodies, particles, vsync };
            const samples = [];
            for (let run = 1; run <= options.runs; run++) {
              const sample = await measure(browser, html, scenario, options);
              samples.push(sample);
              const status = sample.timeout ? 'timeout' : sample.error ??
                `${sample.samples.at(-1).liveBodies} live, ${sample.samples.length} frames, ${sample.physicsSteps} steps`;
              console.log(`${vsync ? 'vsync' : 'uncapped'} ${bodies} bodies / ${particles} particles (${run}/${options.runs}) ${status}`);
            }
            report.scenarios.push(summarize(samples, scenario));
            raw.push({ ...scenario, runs: samples });
          }
        }
      } finally {
        await browser.close();
      }
    }
    const filename = `${options.build}-${report.measuredAt.replaceAll(':', '-')}.json`;
    await writeFile(path.join(rawDir, filename), JSON.stringify({ ...report, samples: raw }, null, 2) + '\n');
    if (options.summary) {
      const summary = path.resolve(root, options.summary);
      await mkdir(path.dirname(summary), { recursive: true });
      const header = JSON.stringify({ ...report, scenarios: [] }, null, 2);
      const rows = report.scenarios.map(row => '    ' + JSON.stringify(row)).join(',\n');
      await writeFile(summary, header.replace('"scenarios": []', `"scenarios": [\n${rows}\n  ]`) + '\n');
    }
    console.log(`Raw results: bench/raw/${filename}`);
    if (options.summary) console.log(`Summary: ${options.summary}`);
    if (report.scenarios.some(row => !row.valid)) process.exitCode = 1;
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await rm(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(parseArgs(process.argv.slice(2)));
}
