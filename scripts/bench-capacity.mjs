#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { cpus } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('../', import.meta.url));
const localURL = 'http://127.0.0.1:8791';
const seed = 20261202;
const viewport = { width: 1280, height: 800, deviceScaleFactor: 1 };
const bodyCounts = [80, 500, 1000, 2000, 4000];
const particleCounts = [0, 10000, 50000];

export function parseArgs(args) {
  const options = { build: 'head', runs: 3, timeout: 20000, bodies: bodyCounts, particles: particleCounts };
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].slice(2);
    const value = args[i + 1];
    if (!args[i].startsWith('--') || !Object.hasOwn(options, key) || value === undefined)
      throw new Error(`Invalid option: ${args[i]}`);
    if (key === 'build') {
      if (value !== 'main' && value !== 'head') throw new Error('--build must be main or head');
      options.build = value;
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
  let physics = 0, renderStart = 0, render = 0;
  const update = Engine.update;
  Engine.update = function (engine, elapsed) {
    const start = performance.now();
    try {
      return update(engine, elapsed);
    } finally {
      physics += performance.now() - start;
    }
  };
  return {
    ready,
    startRender() { renderStart = performance.now(); },
    endRender() { render = performance.now() - renderStart; },
    run({ bodies, particles, seed }) {
      const spacing = bodies === 80 ? 64 : 14;
      const columns = Math.floor((canvas.width - spacing) / spacing);
      const lastRow = Math.ceil(bodies / columns) - 1;
      const rowSpacing = Math.min(spacing, (canvas.height - 2 * spacing) / Math.max(1, lastRow));
      const scale = rowSpacing === spacing ? 0.20 : rowSpacing * 0.95 / 70;
      for (let i = 0; i < bodies; i++) {
        const body = spawnToolAt(i % 2 ? 'block' : 'ball',
          spacing + (i % columns) * spacing, spacing + Math.floor(i / columns) * rowSpacing,
          ((i * 7 + seed) % 19 - 9) * 0.25, 1 + i % 5 * 0.5);
        // Retain the requested population while leaving block collision behavior intact.
        if (i % 2) body.isFragment = true;
        // Use the same scaling primitive as the Resize tool. The large scenes
        // fit the same arena without beginning as a single interpenetrating pile.
        if (bodies !== 80) {
          Body.scale(body, scale, scale);
          body.resizeScale = scale;
        }
      }
      const spawned = Composite.allBodies(world).filter(body => !body.isStatic).length;
      window.__chaosBenchProgress('warmup', spawned, particleCount(), 0);
      const samples = [];
      const warmup = 8;
      const frames = 30;
      let frame = 0, lastTimestamp, firstTimestamp, initialSteps;
      let minLiveParticles = Infinity, maxLiveParticles = 0;
      return new Promise((resolve, reject) => {
        window.__chaosBenchFrame = (timestamp, nextLoop) => {
          try {
            if (nextLoop !== loop) throw new Error('The scheduled callback is not the sandbox loop');
            if (frame === warmup) {
              firstTimestamp = lastTimestamp;
              initialSteps = steps();
            }
            const start = performance.now();
            // Real chaos impulses remain active in each scenario. Refill using
            // the same particle generator without adding extra impulses per load.
            if (frame > 0 && timestamp % 240 < timestamp - lastTimestamp) randomExplosion();
            const refillStart = performance.now();
            if (particles > particleCount()) randomExplosion(particles - particleCount());
            const refillMs = performance.now() - refillStart;
            minLiveParticles = Math.min(minLiveParticles, particleCount());
            maxLiveParticles = Math.max(maxLiveParticles, particleCount());
            physics = 0;
            render = 0;
            const stepsBefore = steps();
            nextLoop(timestamp);
            if (frame >= warmup) {
              const frameMs = performance.now() - start;
              samples.push({
                intervalMs: timestamp - lastTimestamp, frameMs, physicsMs: physics, renderMs: render,
                drawCalls: window.__chaosRenderStats?.drawCalls ?? null,
                physicsSteps: stepsBefore === null ? 1 : steps() - stepsBefore,
                nonRenderJSMS: Math.max(0, frameMs - physics - render - refillMs)
              });
              if (samples.length === 1 || samples.length % 8 === 0) {
                window.__chaosBenchProgress('measurement', spawned, particleCount(), samples.length);
              }
            }
            frame++;
            lastTimestamp = timestamp;
            if (samples.length < frames) return;
            window.__chaosBenchFrame = null;
            let simulated = 0, awake = 0, outsideArena = 0, motion = 0;
            for (const body of Composite.allBodies(world)) {
              if (body.isStatic) continue;
              simulated++;
              if (!body.isSleeping) awake++;
              const { x, y } = body.position;
              if (x < -40 || y < -40 || x > canvas.width + 40 || y > canvas.height + 40) outsideArena++;
              motion += Math.hypot(body.velocity.x, body.velocity.y);
            }
            const totalSteps = steps();
            resolve({
              renderer: window.__chaosRenderStats?.renderer ?? 'canvas',
              samples, elapsedMs: timestamp - firstTimestamp, simulated, awake, outsideArena, motion,
              physicsSteps: totalSteps === null ? frames : totalSteps - initialSteps,
              minLiveParticles, maxLiveParticles, endParticles: particleCount(),
              arena: [canvas.width, canvas.height],
              bodyScale: bodies === 80 ? 1 : scale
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
        await page.exposeFunction('__chaosBenchProgress', (phase, bodies, particles, measuredFrames) => {
          progress = { phase, bodies, particles, measuredFrames };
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
        const result = await page.evaluate(config => window.__chaosBench.run(config), { ...scenario, seed });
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

function summarize(samples, scenario) {
  const complete = samples.filter(sample => sample.samples);
  const medianOf = getValue => quantile(complete.map(getValue).filter(Number.isFinite), 0.5);
  return {
    ...scenario,
    complete: complete.length,
    timeouts: samples.filter(sample => sample.timeout).length,
    errors: samples.flatMap(sample => [...sample.errors, ...(sample.error ? [sample.error] : [])]),
    simulated: medianOf(sample => sample.simulated),
    awake: medianOf(sample => sample.awake),
    outsideArena: medianOf(sample => sample.outsideArena),
    maxLiveParticles: medianOf(sample => sample.maxLiveParticles),
    effectiveFPS: medianOf(sample => 1000 * sample.samples.length / sample.elapsedMs),
    physicsStepsPerSecond: medianOf(sample => 1000 * sample.physicsSteps / sample.elapsedMs),
    frameMedianMS: medianOf(sample => quantile(sample.samples.map(frame => frame.frameMs), 0.5)),
    frameP95MS: medianOf(sample => quantile(sample.samples.map(frame => frame.frameMs), 0.95)),
    intervalMedianMS: medianOf(sample => quantile(sample.samples.map(frame => frame.intervalMs), 0.5)),
    intervalP95MS: medianOf(sample => quantile(sample.samples.map(frame => frame.intervalMs), 0.95)),
    physicsMedianMS: medianOf(sample => quantile(sample.samples.map(frame => frame.physicsMs), 0.5)),
    physicsStepMedianMS: medianOf(sample => quantile(sample.samples.filter(frame => frame.physicsSteps > 0)
      .map(frame => frame.physicsMs / frame.physicsSteps), 0.5)),
    physicsMSPerStep: medianOf(sample => sample.physicsSteps > 0
      ? sample.samples.reduce((sum, frame) => sum + frame.physicsMs, 0) / sample.physicsSteps : NaN),
    drawCallsMedian: medianOf(sample => quantile(sample.samples.map(frame => frame.drawCalls).filter(Number.isFinite), 0.5)),
    drawCallsMax: complete.length && complete[0].samples[0].drawCalls !== null
      ? Math.max(...complete.flatMap(sample => sample.samples.map(frame => frame.drawCalls))) : null,
    renderMedianMS: medianOf(sample => quantile(sample.samples.map(frame => frame.renderMs), 0.5)),
    nonRenderJSMedianMS: medianOf(sample => quantile(sample.samples.map(frame => frame.nonRenderJSMS), 0.5))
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
  const revision = execFileSync('git', ['rev-parse', options.build === 'main' ? 'origin/main' : 'HEAD'], { cwd: root }).toString().trim();
  let temporaryDirectory, server;
  const output = path.join(root, 'bench', 'results');
  await mkdir(output, { recursive: true });
  try {
    if (options.build === 'main') {
      const temporaryRoot = path.join(root, 'node_modules', '.cache');
      await mkdir(temporaryRoot, { recursive: true });
      temporaryDirectory = await mkdtemp(path.join(temporaryRoot, 'chaos-bench-main-'));
      const archive = path.join(temporaryDirectory, 'snapshot.tar');
      execFileSync('git', ['archive', '--format=tar', '-o', archive, revision], { cwd: root });
      execFileSync('tar', ['-xf', archive, '-C', temporaryDirectory]);
      await rm(archive);
    }
    const directory = temporaryDirectory ?? path.resolve(root);
    const source = await readFile(path.join(directory, 'index.html'), 'utf8');
    const html = instrument(source);
    server = await serve(directory);
    const report = {
      ...options, revision, indexSHA256: createHash('sha256').update(source).digest('hex'),
      measuredAt: new Date().toISOString(), cpu: cpus()[0]?.model, seed, viewport, gpu: {}, scenarios: []
    };
    if (options.build === 'head') {
      const files = ['engine/physics.js', 'engine/particles.js', 'engine/webgl2-renderer.js', 'vendor/rapier-0.19.3.js',
        'one-part-missing/sandbox.js', 'one-part-missing/sandbox-shutters.js', 'flags.js'];
      report.runtimeSHA256 = {};
      for (const file of files) {
        const content = await readFile(path.join(directory, file));
        report.runtimeSHA256[file] = createHash('sha256').update(content).digest('hex');
      }
    }
    for (const vsync of [false, true]) {
      const browser = await puppeteer.launch({
        executablePath: chrome,
        headless: true,
        args: [
          '--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required',
          '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
          ...(vsync ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'])
        ]
      });
      try {
        const page = await browser.newPage();
        report.chrome = await browser.version();
        report.gpu[vsync ? 'vsync' : 'unthrottled'] = await page.evaluate(() => {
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
              console.log(`${vsync ? 'vsync' : 'uncapped'} ${bodies} bodies / ${particles} particles (${run}/${options.runs}) ${sample.timeout ? 'timeout' : sample.error ?? (`${sample.simulated} live, ${sample.samples.length} frames`)}`);
            }
            report.scenarios.push({ ...summarize(samples, scenario), runs: samples });
          }
        }
      } finally {
        await browser.close();
      }
    }
    const filename = `${options.build}-${report.measuredAt.replaceAll(':', '-')}.json`;
    const json = JSON.stringify(report, null, 2) + '\n';
    await writeFile(path.join(output, filename), json);
    console.table(report.scenarios.map(({ runs, errors, ...row }) => ({ ...row, errors: errors.length })));
    console.log(`Results: bench/results/${filename}`);
    if (report.scenarios.some(row => row.errors.length || (row.complete > 0 && row.simulated !== row.bodies)))
      process.exitCode = 1;
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(parseArgs(process.argv.slice(2)));
}
