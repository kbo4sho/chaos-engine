import { describe, it, expect, afterEach } from 'vitest';
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { installSandboxPhysics, releaseSandboxOnClose } from './helpers/rapier-sandbox.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const codec = fs.readFileSync(new URL('../save-codec.js', import.meta.url), 'utf8');
const examples = fs.readFileSync(new URL('../examples/chaos-examples.js', import.meta.url), 'utf8');
const machines = fs.readFileSync(new URL('../examples/rube-machines.js', import.meta.url), 'utf8');
const liveHarnesses = [];

function gameHarness(stored = {}, size = { width: 1024, height: 600 }) {
  const errors = [];
  const drawnText = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(html, { url:'http://localhost', runScripts:'outside-only', virtualConsole });
  const { window } = dom;
  installSandboxPhysics(window);
  const gradient = { addColorStop() {} };
  const context = new Proxy({}, { get:(_, key) => {
    if (key === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
    if (key === 'fillText') return text => drawnText.push(text);
    return key.startsWith('create') ? () => gradient : () => {};
  } });
  window.HTMLCanvasElement.prototype.getContext = () => context;
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { get:() => size.width });
  Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { get:() => size.height });
  window.innerWidth = size.width;
  window.innerHeight = size.height;
  window.HTMLCanvasElement.prototype.getBoundingClientRect = function () {
    return {left:0, top:0, width:this.width, height:this.height};
  };
  window.setTimeout = (callback, ms = 0) => {
    if (typeof callback === 'function' && !ms) callback();
    return 1;
  };
  window.clearTimeout = () => {};
  window.setInterval = () => 1;
  window.requestAnimationFrame = () => 1;
  window.HTMLDialogElement.prototype.showModal = function () {
    if (this.open) throw new window.DOMException('already open', 'InvalidStateError');
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
  for (const [key, value] of Object.entries(stored)) window.localStorage.setItem(key, value);
  window.eval(examples);
  window.eval(machines);
  window.eval(codec);
  window.eval(script + '\nwindow.__runGame = code => eval(code);');
  const run = code => window.__runGame(code);
  releaseSandboxOnClose(window, run);
  const click = id => window.document.getElementById(id).click();
  const feedback = () => window.document.getElementById('save-feedback').textContent;
  const tap = (x,y) => {
    const canvas = window.document.getElementById('game');
    for (const type of ['mousedown', 'mouseup']) {
      canvas.dispatchEvent(new window.MouseEvent(type, {clientX:x, clientY:y, cancelable:true}));
    }
  };
  const api = { window, run, click, feedback, tap, errors, drawnText };
  liveHarnesses.push(api);
  return api;
}

afterEach(() => {
  while (liveHarnesses.length) liveHarnesses.pop().window.close();
});

function optionValues(api) {
  return [...api.window.document.getElementById('save-slot').options].map(option => option.value);
}

describe('Built-in example scenes', () => {
  it('lists the six immutable examples beside the user slots', () => {
    const api = gameHarness();
    const values = optionValues(api);
    expect(api.window.ChaosExamples.catalog.map(example => example.id)).toEqual([
      'kinetic-cascade', 'halo-garden', 'wreck-deck', 'cinder-foundry', 'orbital-bloom', 'tidal-lock'
    ]);
    expect(values).toEqual([
      'example:kinetic-cascade', 'example:halo-garden', 'example:wreck-deck',
      'example:cinder-foundry', 'example:orbital-bloom', 'example:tidal-lock', '1', '2', '3'
    ]);
    expect(api.window.document.getElementById('save-slot').value).toBe('1');
    expect(api.window.document.querySelector('#save-slot optgroup[label="Examples"]').childElementCount).toBe(6);
  });

  it.each([
    ['kinetic-cascade', 'Kinetic Cascade', ['ramp', 'domino', 'pinwheel']],
    ['halo-garden', 'Halo Garden', ['star', 'balloon', 'magnet']],
    ['wreck-deck', 'Wreck Deck', ['jenga', 'wrecking-ball', 'bomb']]
  ])('loads %s through the save codec without writing user slots', (id, name, types) => {
    const existing = JSON.stringify({ version:1, savedAt:'2026-01-01T00:00:00.000Z', checksum:'abc', graph:{ entry:null, nodes:[] } });
    const api = gameHarness({ 'chaos-engine-save-1': existing });
    api.window.document.getElementById('save-slot').value = `example:${id}`;
    api.window.document.getElementById('save-slot').dispatchEvent(new api.window.Event('change'));
    const hint = api.window.ChaosExamples.catalog.find(example => example.id === id).description;
    expect(api.window.document.getElementById('save-slot-hint').textContent).toContain(hint);
    api.click('btn-load');
    expect(api.window.document.getElementById('save-confirm-title').textContent).toBe(`Load ${name}?`);
    expect(api.window.document.getElementById('save-confirm-description').textContent).toContain('Your saved slots stay as they are');
    const before = api.window.localStorage.getItem('chaos-engine-save-1');
    api.click('save-accept');
    expect(api.feedback()).toContain(`LOADED ${name.toUpperCase()}`);
    const rendered = api.run('captureGameState().bodies.map(body => body.render.type)');
    for (const type of types) expect(rendered).toContain(type);
    expect(api.run('captureGameState().bodies.length')).toBeGreaterThan(5);
    expect(() => api.run('Engine.update(engine, 1000 / 60)')).not.toThrow();
    expect(api.window.localStorage.getItem('chaos-engine-save-1')).toBe(before);
    expect(api.window.localStorage.getItem('chaos-engine-save-2')).toBeNull();
    expect(optionValues(api).filter(value => value.startsWith('example:'))).toHaveLength(6);
    expect(api.errors).toEqual([]);
  });

  it('refuses to save over an example and leaves user storage untouched', () => {
    const api = gameHarness();
    api.window.document.getElementById('save-slot').value = 'example:wreck-deck';
    api.click('btn-save');
    expect(api.feedback()).toContain('PICK SLOT 1–3');
    expect(api.window.localStorage.getItem('chaos-engine-save-1')).toBeNull();
    expect([...Array(api.window.localStorage.length)].map((_, i) => api.window.localStorage.key(i))
      .filter(key => key && key.startsWith('chaos-engine-save-'))).toEqual([]);
  });

  it('encodes each example as a versioned save graph', () => {
    const api = gameHarness();
    for (const example of api.window.ChaosExamples.catalog) {
      const raw = api.run(`snapshotExample('${example.id}')`);
      const save = JSON.parse(raw);
      expect(save.version).toBe(1);
      expect(save.graph.nodes.length).toBeGreaterThan(10);
      expect(save.checksum).toBe(api.run(`ChaosSaveCodec.checksum(${JSON.stringify(save.graph)})`));
      expect(save.example.id).toBe(example.id);
      expect(() => api.run(`readGameSave(${JSON.stringify(raw)})`)).not.toThrow();
    }
  });

  it('starts the load confirm when an example is chosen, without pressing LOAD', () => {
    const api = gameHarness();
    const slot = api.window.document.getElementById('save-slot');
    slot.value = 'example:halo-garden';
    slot.dispatchEvent(new api.window.Event('change', { bubbles: true }));
    expect(api.window.document.getElementById('save-confirm').open).toBe(true);
    expect(api.window.document.getElementById('save-confirm-title').textContent).toBe('Load Halo Garden?');
    expect(api.window.document.getElementById('obj-count').textContent).toBe('0');
    api.click('save-accept');
    expect(api.feedback()).toContain('LOADED HALO GARDEN');
    expect(Number(api.window.document.getElementById('obj-count').textContent)).toBeGreaterThan(5);
    expect(api.window.document.getElementById('planet-name').textContent).toBe('MOON');
  });

  it.each([
    ['kinetic-cascade', 'Kinetic Cascade'],
    ['halo-garden', 'Halo Garden'],
    ['wreck-deck', 'Wreck Deck']
  ])('loads %s on a phone-sized canvas', (id, name) => {
    const api = gameHarness({}, { width: 390, height: 664 });
    expect(api.run('canvas.width')).toBe(390);
    expect(api.run('canvas.height')).toBe(664);
    const slot = api.window.document.getElementById('save-slot');
    slot.value = `example:${id}`;
    slot.dispatchEvent(new api.window.Event('change', { bubbles: true }));
    api.click('save-accept');
    expect(api.feedback()).toContain(`LOADED ${name.toUpperCase()}`);
    expect(api.run('captureGameState().bodies.length')).toBeGreaterThan(5);
    expect(() => api.run('Engine.update(engine, 1000 / 60)')).not.toThrow();
    expect(api.errors).toEqual([]);
  });

  it('keeps the save cluster out of the pan-x chaos scroller', () => {
    const api = gameHarness();
    const cluster = api.window.document.getElementById('save-cluster');
    const actions = api.window.document.getElementById('chaos-actions');
    expect(cluster.contains(api.window.document.getElementById('save-slot'))).toBe(true);
    expect(cluster.contains(api.window.document.getElementById('btn-load'))).toBe(true);
    expect(actions.contains(api.window.document.getElementById('btn-explode'))).toBe(true);
    expect(actions.contains(api.window.document.getElementById('btn-load'))).toBe(false);
    expect(html).toContain('#save-cluster .chaos-btn, #save-cluster #save-slot { touch-action:manipulation; }');
    expect(html).toContain('#toolbar, #chaos-actions');
    expect(html).toContain('grid-template-areas:');
    expect(html).toContain('-webkit-line-clamp:2');
    expect(html).not.toContain('#save-slot-hint { max-width:120px');
    expect(html).toMatch(/#save-confirm \{[\s\S]*position:fixed/);
  });
});

const rubeMachines = [
  ['cinder-foundry', 'Cinder Foundry', ['press','billet','lift','top','hammer','tip','belt','first','row-1','row-2','row-3','row-4','smelter','west-forge','east-forge','pour','shot-a','shot-b','blast'], 550],
  ['orbital-bloom', 'Orbital Bloom', ['updraft','cup','array-a','array-b','repeller','attractor','array-c','spring','crown','violet','blue','galaxy','west-gate','east-gate','focus','wave-1','wave-2','wave-3','fireworks'], 450],
  ['tidal-lock', 'Tidal Lock', ['head','counter','cable','cam','kicker','belt','split','west-wheel','east-wheel','west-flow','east-flow','gravity','gate-1','vent-1','gate-2','vent-2','gate-3','tide'], 500]
];
const cuts = [
  ['cinder-foundry','wrecking hammer',4],
  ['cinder-foundry','pour collector',15],
  ['orbital-bloom','updraft crown',1],
  ['orbital-bloom','focus crystal',14],
  ['tidal-lock','counterweight crown',1],
  ['tidal-lock','tailrace mixing bed',11]
];

function advanceExample(api, frames, stopAfter) {
  return api.run(`(() => {
    const start = performance.now();
    for (let frame = 1; frame <= ${frames} && exampleMachine.milestones.length < ${stopAfter}; frame++) {
      tickSandbox(start + frame * Matter.STEP_MS, Matter.STEP_MS, 1, true);
    }
    return ChaosEngine.getExampleProgress();
  })()`);
}

const machineSizes = [{width:1280,height:800}, {width:390,height:664}];
const chainTimeout = 1500;

function loadMachine(api, id) {
  const slot = api.window.document.getElementById('save-slot');
  slot.value = 'example:' + id;
  api.click('btn-load');
  api.click('save-accept');
  return slot;
}

function expectDemoPresentation(api, active) {
  const {document} = api.window;
  expect(document.getElementById('app').classList.contains('compact-example')).toBe(active);
  expect(document.getElementById('save-feedback').classList.contains('example-loaded')).toBe(active);
  for (const id of ['toolbar', 'chaos']) {
    expect(document.getElementById('toggle-' + id).getAttribute('aria-expanded')).toBe(String(!active));
  }
  api.drawnText.length = 0;
  api.run(`comboCount = 4; comboTimer = 20; destructionMeter = 25;
    destructionLevelBanner = {text:'TEST DESTRUCTION BANNER', timer:20, color:'#fff'};
    loop(lastTime);`);
  expect(api.drawnText.includes('4x COMBO')).toBe(!active);
  expect(api.drawnText.includes('TEST DESTRUCTION BANNER')).toBe(!active);
  expect(api.drawnText.some(text => text.startsWith('💥 DESTRUCTION:'))).toBe(!active);
}

function reloadMachine(api) {
  api.window.document.getElementById('save-slot').value = '2';
  api.click('btn-save');
  expect(api.feedback()).toContain('SAVED TO SLOT 2');
  const saved = api.window.localStorage.getItem('chaos-engine-save-2');
  const reloaded = gameHarness({'chaos-engine-save-2':saved}, machineSizes[1]);
  reloaded.window.document.getElementById('save-slot').value = '2';
  reloaded.click('btn-load');
  reloaded.click('save-accept');
  expect(reloaded.feedback()).toBe('LOADED SLOT 2');
  return reloaded;
}

function expectToolFeedback(api) {
  const {document} = api.window;
  // Drive actual firing and crossing logic with controlled geometry.
  api.run(`fireCannon(cannons[0]);
    placeOrToggleHatchAt({x:120,y:83});
    toggleHatch(hatches.at(-1));
    placeOrReverseTripwireAt({x:100,y:120});
    placeOrReverseTripwireAt({x:240,y:120});
    const ball = Bodies.circle(170, 121, 12);
    ball.positionPrev.y = 119;
    Composite.add(world, ball);
    updateTripwires();`);
  for (const [id, message] of [
    ['cannon', 'CANNON FIRED!'], ['hatch', 'HATCH OPENING'], ['tripwire', 'TRIPWIRE FIRED']
  ]) {
    const feedback = document.getElementById(id + '-feedback');
    expect(feedback.classList.contains('active')).toBe(true);
    expect(feedback.textContent).toContain(message);
  }
}

describe('Rube Goldberg example machines', () => {
  it('prefers an overlapping Orbital Bloom star-gate rail to the focus crystal when erasing', () => {
    for (const size of machineSizes) {
      const api = gameHarness({}, size);
      loadMachine(api,'orbital-bloom');
      const inspect = label => api.window.ChaosEngine.getExampleInspection(label).part;
      const rail = inspect('west star gate');
      const crystal = inspect('focus crystal');
      const hits = api.run(`Matter.Query.point(Composite.allBodies(world),${JSON.stringify(rail)})
        .map(body => [body.label,body.isSensor])`);
      expect(hits).toContainEqual(['west star gate',false]);
      expect(hits).toContainEqual(['focus crystal',true]);

      api.window.document.querySelector('[data-tool="eraser"]').click();
      api.tap(rail.x,rail.y);
      expect(inspect('west star gate')).toBeNull();
      expect(inspect('focus crystal')).toEqual(crystal);
      expect(api.errors).toEqual([]);
      api.window.close();
    }
  });

  it('loads and finishes a PR #12 v2 Orbital Bloom save from Slot 2', () => {
    const fixture = new URL('./fixtures/pr-12-orbital-bloom-v2.json.gz', import.meta.url);
    const raw = gunzipSync(fs.readFileSync(fixture)).toString();
    const api = gameHarness({'chaos-engine-save-2':raw},machineSizes[0]);
    api.window.document.getElementById('save-slot').value = '2';
    api.click('btn-load');
    api.click('save-accept');
    expect(api.feedback()).toBe('LOADED SLOT 2');
    expect(api.run('exampleMachine.version')).toBe(2);
    expect(api.run('canvas.width')).toBe(1200);
    const restored = api.window.ChaosEngine.getExampleProgress();
    expect(restored).toMatchObject({id:'orbital-bloom',active:'tripwire',elapsedMs:2817,finale:false});
    expect(restored.milestones.map(stage => stage.id)).toEqual(['funnel','rail','portal','trampoline']);
    const finished = advanceExample(api,180,10);
    expect(finished.finale).toBe(true);
    expect(finished.milestones.slice(4).map(stage => stage.id))
      .toEqual(['tripwire','wheel','magnet','chute','ignition','fireworks']);
    expect(api.window.localStorage.getItem('chaos-engine-save-2')).toBe(raw);
    expect(api.errors).toEqual([]);
  });

  it('returns the full sandbox HUD and controls at the finale and after reloading it', () => {
    const api = gameHarness({}, machineSizes[1]);
    loadMachine(api, 'cinder-foundry');
    expect(advanceExample(api, chainTimeout, 17).finale).toBe(false);
    expectDemoPresentation(api, true);
    expect(api.window.document.getElementById('cannon-feedback').classList.contains('active')).toBe(false);
    expect(api.window.document.getElementById('tripwire-feedback').classList.contains('active')).toBe(false);

    expect(advanceExample(api, chainTimeout, 19).finale).toBe(true);
    expectDemoPresentation(api, false);
    const restored = reloadMachine(api);
    expect(restored.window.ChaosEngine.getExampleProgress().finale).toBe(true);
    expectDemoPresentation(restored, false);
    expectToolFeedback(restored);
    expect([...api.errors, ...restored.errors]).toEqual([]);
  });

  it.each([
    ['place a ball', 'ball'],
    ['place a seesaw', 'seesaw'],
    ['erase', 'eraser'],
    ['fire a cannon', 'cannon'],
    ['rain', null]
  ])(
    'returns the full sandbox HUD and controls after the first edit (%s) and on reload', (edit, tool) => {
      const api = gameHarness({}, machineSizes[1]);
      const {document} = api.window;
      loadMachine(api, 'cinder-foundry');
      expectDemoPresentation(api, true);
      document.querySelector('[data-tool="eraser"]').click();
      api.tap(25, 65);
      expectDemoPresentation(api, true);

      if (!tool) {
        api.click('btn-rain');
        expect(api.run('pendingPhysicsActions.some(action => action.kind === "rain")')).toBe(true);
      } else {
        document.querySelector(`[data-tool="${tool}"]`).click();
        const bodyCount = api.window.ChaosEngine.getState().objectCount;
        const {x,y} = api.run({
          ball:'({x:25,y:65})',
          seesaw:'({x:85,y:115})',
          eraser:'Composite.allBodies(world).find(body => body.label === "freight billet").position',
          cannon:'cannons[0].position'
        }[tool]);
        if (tool === 'seesaw') {
          const seesawCount = api.run('seesaws.length');
          api.tap(x,y);
          expect(api.run('seesaws.length')).toBe(seesawCount + 1);
        } else {
          api.tap(x,y);
          expect(api.window.ChaosEngine.getState().objectCount).toBe(bodyCount + (tool === 'eraser' ? -1 : 1));
        }
        if (tool === 'cannon') expect(document.getElementById('cannon-feedback').textContent).toBe('CANNON FIRED!');
      }
      expect(api.window.ChaosEngine.getExampleProgress().finale).toBe(false);
      expectDemoPresentation(api, false);
      expectToolFeedback(api);
      const restored = reloadMachine(api);
      expect(restored.window.ChaosEngine.getExampleProgress().finale).toBe(false);
      expectDemoPresentation(restored, false);
      expect([...api.errors, ...restored.errors]).toEqual([]);
    }
  );

  it.each(rubeMachines)('completes %s five times through LOAD on desktop and phone', (id, name, stages, minimumBodies) => {
    for (const size of machineSizes) {
      const api = gameHarness({}, size);
      const timings = [];
      api.click('btn-blackhole');
      api.click('btn-pause');
      for (let run = 0; run < 5; run++) {
        const slot = api.window.document.getElementById('save-slot');
        slot.value = `example:${id}`;
        slot.dispatchEvent(new api.window.Event('change', { bubbles:true }));
        expect(api.window.document.getElementById('save-confirm-title').textContent).toBe(`Load ${name}?`);
        api.click('save-accept');
        expect(api.feedback()).toContain(`LOADED ${name.toUpperCase()}`);
        expect(api.window.ChaosEngine.getState().paused).toBe(false);
        const progress = advanceExample(api, chainTimeout, stages.length);
        expect(progress.milestones.map(stage => stage.id), JSON.stringify(progress)).toEqual(stages);
        expect(progress.finale).toBe(true);
        expect(progress.elapsedMs).toBeGreaterThanOrEqual(12000);
        expect(progress.elapsedMs).toBeLessThanOrEqual(25000);
        const assembly = api.window.ChaosEngine.getExampleTelemetry();
        expect(assembly.total).toBeGreaterThanOrEqual(size.width > 600 ? 850 : minimumBodies);
        if (size.width > 600) {
          expect(assembly.dynamic).toBeGreaterThanOrEqual(650);
          expect((assembly.bounds.maxX - assembly.bounds.minX) / assembly.viewportWidth).toBeGreaterThanOrEqual(0.85);
        }
        expect(assembly.total).toBe(assembly.dynamic + assembly.static);
        const times = progress.milestones.map(stage => stage.ms);
        expect(times.every((ms, i) => i === 0 || ms > times[i - 1])).toBe(true);
        if (id === 'tidal-lock' && size.width === 1280) {
          const eastTailrace = progress.milestones.find(stage => stage.id === 'east-flow');
          expect(eastTailrace.ms).toBeLessThanOrEqual(14000);
          expect(progress.elapsedMs).toBeGreaterThanOrEqual(13000);
          expect(progress.elapsedMs).toBeLessThanOrEqual(16000);
          const escapedPearls = api.run(`(() => {
            const bodies = Composite.allBodies(world);
            const wall = bodies.find(body => body.label === 'east terrace wall');
            return bodies.filter(body => body.label === 'flood pearl 1' && body.position.x > wall.bounds.max.x).length;
          })()`);
          expect(escapedPearls).toBe(0);
        }
        timings.push(times);
        expect(api.errors).toEqual([]);
      }
      // Rapier can resolve the domino contact on a neighboring frame when
      // reusing a world. The order and the delivery window must stay stable.
      for (let stage = 0; stage < stages.length; stage++) {
        const times = timings.map(run => run[stage]);
        expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(34);
      }
      api.window.close();
    }
  }, 45000);

  it.each(cuts)('fails %s at the missing %s on both layouts', (id, part, completed) => {
    const stages = rubeMachines.find(machine => machine[0] === id)[2];
    for (const size of machineSizes) {
      const api = gameHarness({}, size);
      loadMachine(api,id);
      api.window.document.querySelector('[data-tool="eraser"]').click();
      const inspection = () => api.window.ChaosEngine.getExampleInspection(part);
      const point = inspection().part;
      expect(point,part).toBeTruthy();
      api.tap(point.x,point.y);
      expect(inspection().part,part).toBeNull();
      const result = advanceExample(api,chainTimeout,stages.length);
      expect(result.elapsedMs).toBe(chainTimeout * 1000 / 60);
      expect(result.finale).toBe(false);
      expect(result.milestones.map(stage => stage.id)).toEqual(stages.slice(0,completed));
      expect(inspection().reached).toEqual(stages.slice(0,completed));
      expect(api.errors).toEqual([]);
      api.window.close();
    }
  },45000);

  it.each([
    ['cinder-foundry','gantry turn 2','row-4','smelter'],
    ['orbital-bloom','C₁','array-b','crown'],
    ['tidal-lock','conveyor','split','gravity']
  ])('checks a second coupled path in %s with the %s erased', (id,part,upstream,downstream) => {
    for (const size of machineSizes) {
      const api = gameHarness({},size);
      loadMachine(api,id);
      const inspection = () => api.window.ChaosEngine.getExampleInspection(part);
      const point = part === 'conveyor'
        ? api.run('conveyors[3].position')
        : inspection().part;
      api.window.document.querySelector('[data-tool="eraser"]').click();
      const before = api.run('Composite.allBodies(world).length + portals.filter(portal => !portal.disabled).length');
      api.tap(point.x,point.y);
      expect(api.run('Composite.allBodies(world).length + portals.filter(portal => !portal.disabled).length')).toBeLessThan(before);
      const progress = advanceExample(api,chainTimeout,25);
      expect(progress.finale).toBe(false);
      expect(inspection().reached).toContain(upstream);
      expect(inspection().reached).not.toContain(downstream);
      expect(api.errors).toEqual([]);
      api.window.close();
    }
  },45000);

  it.each([
    ['cinder-foundry', 18, 'blast', 'pendingPhysicsActions.some(action => action.kind === "bomb")'],
    ['orbital-bloom', 18, 'fireworks', 'rocketBodies.length === (exampleMachine.phone ? 5 : 7) && rocketBodies.every(rocket => Number.isFinite(rocket.fireworkFuseMs))'],
    ['tidal-lock', 17, 'tide', 'hatches.length === 3 && hatches.every(entry => entry.body.hatchOpen)']
  ])('restores %s and its in-flight machinery after a page reload', (id, checkpoint, active, inFlight) => {
    for (const size of machineSizes) {
      const api = gameHarness({}, size);
      const slot = loadMachine(api,id);
      const before = advanceExample(api, chainTimeout, checkpoint);
      expect(before.active).toBe(active);
      expect(before.milestones).toHaveLength(checkpoint);
      expect(api.run(inFlight)).toBe(true);

      slot.value = '2';
      api.click('btn-save');
      expect(api.feedback()).toContain('SAVED TO SLOT 2');
      const saved = api.window.localStorage.getItem('chaos-engine-save-2');
      expect(saved).toBeTruthy();
      expect(api.window.localStorage.getItem('chaos-engine-save-1')).toBeNull();
      const reloaded = gameHarness({'chaos-engine-save-2':saved}, size);
      reloaded.window.document.getElementById('save-slot').value = '2';
      reloaded.click('btn-load');
      reloaded.click('save-accept');
      expect(reloaded.feedback()).toContain('LOADED SLOT 2');
      expect(reloaded.window.ChaosEngine.getExampleProgress()).toEqual(before);
      expect(reloaded.run(inFlight)).toBe(true);
      expect(advanceExample(reloaded, 180, checkpoint + 1).finale).toBe(true);
      reloaded.click('btn-clear');
      reloaded.click('btn-clear');
      expect(reloaded.window.ChaosEngine.getExampleProgress()).toBeNull();
      expect([...api.errors,...reloaded.errors]).toEqual([]);
      api.window.close();
      reloaded.window.close();
    }
  });
});

it('decays a portal cooldown only on unpaused 60 Hz wall ticks', () => {
  const api = gameHarness();
  api.run(`placePortal(100, 100); placePortal(700, 100);
    const ball = spawnObject(100, 100);
    tickSandbox(performance.now(), Matter.STEP_MS, 1, true);`);
  const cooldown = () => api.run('portalCooldowns.values().next().value');
  expect(cooldown()).toBe(30);
  for (let frame = 0; frame < 3; frame++) {
    api.run('tickSandbox(performance.now(), Matter.STEP_MS / 4, 0.2, false)');
  }
  expect(cooldown()).toBe(30);
  api.run('tickSandbox(performance.now(), Matter.STEP_MS / 4, 0.2, true)');
  expect(cooldown()).toBe(29);
  api.click('btn-pause');
  api.run('tickSandbox(performance.now(), Matter.STEP_MS, 1, true)');
  expect(cooldown()).toBe(29);
  api.click('btn-pause');
  api.run('tickSandbox(performance.now(), Matter.STEP_MS, 1, true)');
  expect(cooldown()).toBe(28);
});
