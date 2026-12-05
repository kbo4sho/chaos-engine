import fs from 'node:fs/promises';
import path from 'node:path';

// Physics waits are bound to frame rate: gravity eases 5% per tick and needs 77 ticks
// to get under 0.02, a freeze lasts 180 ticks, and 8 s fails below about 10 fps.
const PHYSICS_WAIT_MS = 30000;

const count = page => page.$eval('#obj-count', element => Number(element.textContent));

function motion(page) {
  return page.evaluate(() => Composite.allBodies(world).filter(body => body.label !== 'wall').map(body => ({
    id: body.id, type: body.render.type, x: body.position.x, y: body.position.y,
    vx: body.velocity.x, vy: body.velocity.y, static: body.isStatic
  })));
}

async function tap(page, x = 0.42, y = 0.32) {
  const box = await page.$eval('#game', canvas => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    return { left, top, width, height };
  });
  const point = { x: box.left + box.width * x, y: box.top + box.height * y };
  await page.mouse.click(point.x, point.y);
  return point;
}

const waitCount = (page, expected) => page.waitForFunction(
  value => Number(document.querySelector('#obj-count').textContent) === value, {}, expected
);

const planet = (page, name) => page.click(`#gravity-panel .planet-btn[data-name="${name}"]`);

async function clear(page) {
  await page.click('#btn-clear');
  await waitCount(page, 0);
}

async function spawn(page, api) {
  await page.click('#toolbar [data-tool="ball"]');
  const active = await page.$eval('#toolbar [data-tool="ball"]', button => button.classList.contains('active'));
  const point = await tap(page);
  await waitCount(page, 1);
  const placed = await motion(page);
  api.record('select-ball-and-tap', active && placed[0]?.type === 'ball', { point, active, placed, count: await count(page) });
  await api.shot(page, '01-tap.png');

  await page.click('#toolbar [data-tool="block"]');
  const rect = await page.$eval('#game', canvas => ({ x: canvas.getBoundingClientRect().x, y: canvas.getBoundingClientRect().y }));
  const start = { x: rect.x + 320, y: rect.y + 120 };
  const end = { x: start.x - 100, y: start.y - 35 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 5 });
  await page.mouse.up();
  await waitCount(page, 2);
  const launched = (await motion(page)).find(body => body.type === 'block');
  api.record('drag-and-release-block', launched?.vx > 3 && launched?.vy > 0,
    { start, end, launched, count: await count(page) });
  await api.shot(page, '02-slingshot.png');
}

async function chaos(page, api) {
  await planet(page, 'Space');
  await page.click('#btn-pause');
  await page.waitForFunction(() => Math.abs(engine.gravity.y) < 0.02, { timeout: PHYSICS_WAIT_MS });
  for (let row = 1; row <= 3; row++) {
    for (let col = 1; col <= 7; col++) await tap(page, col / 8, row / 4);
  }
  await waitCount(page, 21);
  await page.click('#btn-pause');
  const before = await motion(page);
  await api.shot(page, '01-before-explode.png');
  await page.click('#btn-explode');
  await page.waitForFunction(original => Composite.allBodies(world).some(body => {
    const prior = original.find(item => item.id === body.id);
    return prior && Math.abs(body.velocity.x - prior.vx) > 1;
  }), { timeout: 4000 }, before);
  const after = await motion(page);
  api.record('explode-changes-travel', after.some(body => {
    const prior = before.find(item => item.id === body.id);
    return prior && Math.abs(body.vx - prior.vx) > 1;
  }), { before, after });
  await api.shot(page, '02-explosion.png');

  const priorCount = await count(page);
  await page.click('#btn-rain');
  await page.waitForFunction(previous => Number(document.querySelector('#obj-count').textContent) > previous, {}, priorCount);
  const rainCount = await count(page);
  api.record('rain-adds-bodies', rainCount > priorCount, { priorCount, rainCount });
  await api.shot(page, '03-rain.png');

  await page.click('#btn-pause');
  const pausedAt = await page.evaluate(() => engine.timing.timestamp);
  await new Promise(resolve => setTimeout(resolve, 250));
  const afterPause = await page.evaluate(() => engine.timing.timestamp);
  await api.shot(page, '04-paused.png');
  await page.click('#btn-pause');
  await page.waitForFunction(time => engine.timing.timestamp > time, {}, pausedAt);
  api.record('pause-and-resume', pausedAt === afterPause, { pausedAt, afterPause, resumedAt: await page.evaluate(() => engine.timing.timestamp) });

  const freezeTarget = (await motion(page)).find(body => !body.static && body.type === 'ball');
  await page.click('#btn-freeze');
  const frozen = (await motion(page)).find(body => body.id === freezeTarget.id);
  await api.shot(page, '05-frozen.png');
  await page.waitForFunction(id => {
    const body = Composite.get(world, id, 'body');
    return body && !body.isStatic;
  }, { timeout: PHYSICS_WAIT_MS }, freezeTarget.id);
  const thawed = (await motion(page)).find(body => body.id === freezeTarget.id);
  api.record('freeze-and-thaw-same-body',
    frozen?.static && frozen.vx === 0 && frozen.vy === 0 && thawed && !thawed.static,
    { before: freezeTarget, frozen, thawed });

  for (const [mode, selector] of [
    ['time-warp', '#btn-timewarp'], ['toolbar-slow-motion', '#toolbar [data-tool="slomo"]']
  ]) {
    await page.goto(api.url);
    await page.waitForFunction(() => engine.ready);
    await page.click('#btn-pause');
    await tap(page, 0.42, 0.22);
    await waitCount(page, 1);
    await page.click(selector);
    await page.click('#btn-pause');
    await page.waitForFunction(() => engine.timing.timeScale === 0.2);
    const frames = await page.evaluate(async () => {
      const ball = Composite.allBodies(world).find(body => body.render.type === 'ball');
      const frames = [];
      for (let i = 0; i < 25; i++) {
        const wallTime = await new Promise(requestAnimationFrame);
        frames.push({ wallTime, y: ball.position.y, step: engine.stepCount, simTime: engine.timing.timestamp });
      }
      return frames;
    });
    const movingFrames = frames.slice(1).filter((frame, i) =>
      frame.y > frames[i].y && frame.step === frames[i].step + 1).length;
    const first = frames[0], last = frames.at(-1);
    const rate = (last.simTime - first.simTime) / (last.wallTime - first.wallTime);
    api.record(`${mode}-moves-on-every-animation-frame`,
      movingFrames === frames.length - 1 && Math.abs(rate - 0.2) < 0.035,
      { selector, movingFrames, measuredIntervals: frames.length - 1, rate });
    await fs.writeFile(path.join(api.outDir, `${mode}-frames.json`), JSON.stringify(frames, null, 2));
    await api.shot(page, `06-${mode}.png`);
  }
}

async function gravity(page, api) {
  const initial = await page.$eval('#planet-name', element => element.textContent);
  api.record('default-earth', initial === 'EARTH', initial);
  for (const name of ['Space', 'Mars', 'Jupiter', 'Moon']) {
    await planet(page, name);
    const state = await page.$eval(`#gravity-panel .planet-btn[data-name="${name}"]`,
      button => ({ active: button.classList.contains('active'), label: document.querySelector('#planet-name').textContent }));
    api.record(`select-${name.toLowerCase()}`, state.active && state.label === name.toUpperCase(), state);
  }
  async function drop(name) {
    const target = await page.$eval(`#gravity-panel .planet-btn[data-name="${name}"]`, element => Number(element.dataset.gravity));
    await page.waitForFunction(g => Math.abs(engine.gravity.y - g) < 0.02, { timeout: PHYSICS_WAIT_MS }, target);
    await tap(page, 0.45, 0.26);
    await waitCount(page, 1);
    return page.evaluate(async () => {
      const body = Composite.allBodies(world).find(item => item.render.type === 'ball');
      const start = { time: engine.timing.timestamp, y: body.position.y, vy: body.velocity.y };
      while (engine.timing.timestamp < start.time + 249) await new Promise(requestAnimationFrame);
      return { start, end: { time: engine.timing.timestamp, y: body.position.y, vy: body.velocity.y } };
    });
  }
  const moon = await drop('Moon');
  await api.shot(page, '01-moon.png');
  await clear(page);
  await planet(page, 'Earth');
  const earth = await drop('Earth');
  await api.shot(page, '02-earth.png');
  api.record('moon-and-earth-fall-rates',
    moon.end.y > moon.start.y && earth.end.y - earth.start.y > (moon.end.y - moon.start.y) * 2,
    { moon, earth });
}

async function controls(page, api) {
  await tap(page);
  await waitCount(page, 1);
  await api.shot(page, '01-before-clear.png');
  await clear(page);
  api.record('clear-removes-scene', (await motion(page)).length === 0, { count: await count(page) });
  await api.shot(page, '02-after-clear.png');

  await page.evaluate(() => ChaosEngine.loadLesson({
    id: 'sample-lesson', hideControls: true,
    simulation: { spawnObjects: [{ type: 'circle', x: 220, y: 140, label: 'sample-ball' }] }
  }));
  await waitCount(page, 1);
  const lesson = await page.evaluate(() => ChaosEngine.getState());
  api.record('lesson-spawns-and-hides-toolbar', lesson.lessonActive && lesson.lessonId === 'sample-lesson' &&
    await page.$eval('#toolbar', element => getComputedStyle(element).display === 'none'), lesson);
  await api.shot(page, '03-lesson.png');
  await page.evaluate(() => ChaosEngine.endLesson());
  const ended = await page.evaluate(() => ({
    active: ChaosEngine.getState().lessonActive,
    toolbarVisible: getComputedStyle(document.querySelector('#toolbar')).display !== 'none'
  }));
  api.record('end-lesson-restores-toolbar', !ended.active && ended.toolbarVisible, ended);

  const client = await page.createCDPSession();
  try {
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: api.outDir });
    await page.click('#btn-pause');
    await page.waitForFunction(() => paused);
    const [ball] = await motion(page);
    const preserveDrawingBuffer = await page.evaluate(() =>
      document.querySelector('.world-layer')?.getContext('webgl2').getContextAttributes().preserveDrawingBuffer
    );
    api.record('snap-uses-unpreserved-webgl-buffer', preserveDrawingBuffer === false, { preserveDrawingBuffer });
    await page.click('#btn-screenshot');
    let snapshot;
    const deadline = Date.now() + 5000;
    while (!snapshot && Date.now() < deadline) {
      snapshot = (await fs.readdir(api.outDir)).find(name => /^chaos.*\.png$/i.test(name));
      if (!snapshot) await new Promise(resolve => setTimeout(resolve, 75));
    }
    const png = snapshot ? await fs.readFile(path.join(api.outDir, snapshot)) : null;
    api.record('snap-downloads-png', png?.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
      { filename: snapshot, bytes: png?.length });
    if (png) {
      const pixels = await page.evaluate(async (encoded, ball) => {
        const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], {type:'image/png'}));
        const image = document.createElement('canvas');
        image.width = bitmap.width;
        image.height = bitmap.height;
        const ctx = image.getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const inkAt = (x, y, radius) => {
          const data = ctx.getImageData(Math.round(x-radius), Math.round(y-radius), radius*2, radius*2).data;
          let bright = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (Math.max(data[i], data[i+1], data[i+2]) > 90) bright++;
          }
          return bright;
        };
        const scale = image.width / document.querySelector('#game').width;
        return {body:inkAt(ball.x*scale, ball.y*scale, Math.ceil(44*scale)),
          overlay:inkAt(image.width/2, image.height/2-10, 55)};
      }, png.toString('base64'), ball);
      api.record('snap-contains-body-and-pause-label', pixels.body > 20 && pixels.overlay > 50, pixels);
    }
  } finally {
    await client.detach();
  }
}

async function renderer(page, api) {
  await page.setViewport({ width: 390, height: 664, deviceScaleFactor: 2 });
  await tap(page);
  await waitCount(page, 1);
  const observed = () => page.evaluate(() => {
    const layer = document.querySelector('.world-layer');
    const rect = document.querySelector('#game').getBoundingClientRect();
    return { ...window.__chaosRenderStats, objects: Number(document.querySelector('#obj-count').textContent),
      width: layer?.width, expectedWidth: Math.round(rect.width * devicePixelRatio) };
  });
  const initial = await observed();
  api.record('instanced-world-at-device-resolution', initial.renderer === 'webgl2' &&
    initial.drawCalls > 0 && initial.drawCalls < 10 && initial.width === initial.expectedWidth, initial);
  await api.shot(page, '01-gpu.png');
  // Simulate the browser losing its device. The player continues to place
  // objects and recovery must display the same live physics world.
  await page.evaluate(() => {
    window.lossProbe = document.querySelector('.world-layer').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.lossProbe.loseContext();
  });
  await page.waitForFunction(() => window.__chaosRenderStats.renderer === 'canvas');
  await tap(page, .68, .35);
  await waitCount(page, 2);
  const lost = await observed();
  api.record('spawn-through-context-loss', lost.objects === 2 && lost.renderer === 'canvas', lost);
  await api.shot(page, '02-canvas-during-loss.png');
  await page.evaluate(() => window.lossProbe.restoreContext());
  await page.waitForFunction(() => window.__chaosRenderStats.renderer === 'webgl2' && window.__chaosRenderStats.instances > 0);
  const restored = await observed();
  api.record('restore-live-world', restored.objects === 2 && restored.drawCalls < 10, restored);
  await api.shot(page, '03-restored.png');
  await page.goto(api.url + '?renderer=canvas');
  await page.waitForFunction(() => engine.ready);
  await tap(page);
  await waitCount(page, 1);
  const forced = await observed();
  api.record('canvas-override', forced.renderer === 'canvas' && forced.width === undefined, forced);
  await api.shot(page, '04-forced-canvas.png');
}

export const nativeSandboxJourneys = {
  'world-renderer': renderer, 'spawn-objects': spawn, 'chaos-actions': chaos, gravity, 'sandbox-controls': controls
};

export async function verifyNativeSandbox(page, journey, api) {
  await page.goto(api.url, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.ChaosEngine && engine.ready);
  await nativeSandboxJourneys[journey](page, api);
  const state = await page.evaluate(() => ({
    renderer: window.__chaosRenderStats,
    count: document.querySelector('#obj-count').textContent,
    feedback: document.querySelector('#save-feedback').textContent,
    gravity: document.querySelector('#planet-name').textContent,
    storage: { ...localStorage }
  }));
  await fs.writeFile(path.join(api.outDir, 'page-state.json'), JSON.stringify(state, null, 2));
  await fs.writeFile(path.join(api.outDir, 'localStorage.json'), JSON.stringify(state.storage, null, 2));
}
