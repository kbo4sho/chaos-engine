/**
 * Chaos Engine Test Suite
 * Tests DOM structure, button existence, and code patterns
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';
import { installSandboxPhysics, releaseSandboxOnClose } from './helpers/rapier-sandbox.js';

let dom, document, html, scriptContent;

beforeAll(() => {
  const htmlPath = path.join(process.cwd(), 'index.html');
  html = fs.readFileSync(htmlPath, 'utf-8');
  dom = new JSDOM(html, { url: 'http://localhost' });
  document = dom.window.document;
  
  // Extract script content for code analysis
  scriptContent = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || '';
});

// ============================================
// TOOL BUTTON EXISTENCE TESTS
// ============================================

describe('Tool Button Existence', () => {
  const allTools = [
    'ball', 'block', 'rocket', 'car', 'dino', 'bomb', 'star', 'balloon',
    'portal', 'bumper', 'beachball', 'duck', 'domino', 'anvil', 'ragdoll',
    'trampoline', 'conveyor-left', 'conveyor-right', 'wrecking', 'ice', 'fan',
    'magnet', 'pin', 'seesaw', 'rope', 'chain-link', 'eraser', 'draw', 'slomo', 'grab', 'anchor', 'resize', 'clone', 'motor', 'flipper', 'swap', 'snip', 'fission', 'alchemy', 'strut', 'rotate', 'fusion', 'hinge', 'spring', 'launch', 'float', 'pivot', 'reverse', 'punch', 'blink', 'squash', 'pulse', 'relay', 'curve', 'swirl', 'brake', 'thruster', 'phase', 'gyro', 'charge', 'twist', 'lift', 'orbit', 'weld', 'tether', 'stack', 'mirror', 'web', 'ramp', 'pinwheel', 'basket', 'cannon', 'domino-run', 'elevator', 'recycler', 'hatch', 'piston', 'parachute', 'saw', 'funnel', 'catapult', 'press', 'zipline', 'siphon', 'gearbox', 'rail', 'sieve', 'winch', 'tripwire', 'ratchet', 'breaklink', 'damper', 'pulley', 'oneway', 'torsion', 'syrup', 'keel', 'cam', 'hopper', 'rack', 'latch', 'clutch', 'deflect', 'trim', 'bank'
  ];

  allTools.forEach(tool => {
    it(`should have button for ${tool} tool`, () => {
      const btn = document.querySelector(`[data-tool="${tool}"]`);
      expect(btn).not.toBeNull();
      expect(btn.classList.contains('tool-btn')).toBe(true);
    });
  });

  it('should have exactly 105 tool buttons', () => {
    const buttons = document.querySelectorAll('.tool-btn');
    expect(buttons.length).toBe(105);
  });

  it('should append Bank after Trim at the end of the object toolbar', () => {
    const toolbar = document.getElementById('toolbar');
    expect(toolbar.lastElementChild?.dataset.tool).toBe('bank');
    expect(toolbar.lastElementChild?.textContent).toContain('Bank');
    expect(toolbar.lastElementChild?.previousElementSibling?.dataset.tool).toBe('trim');
    expect(toolbar.lastElementChild?.previousElementSibling?.previousElementSibling?.dataset.tool).toBe('deflect');
    expect(html).toMatch(/#toolbar\s*\{[\s\S]*?justify-content:flex-start/);
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?\.tool-btn\s*\{ min-width:52px; height:50px/);
  });

  it('should have ball as default active tool', () => {
    const ballBtn = document.querySelector('[data-tool="ball"]');
    expect(ballBtn.classList.contains('active')).toBe(true);
  });

  it('should have draw button with special class', () => {
    const drawBtn = document.querySelector('[data-tool="draw"]');
    expect(drawBtn.classList.contains('draw-btn')).toBe(true);
  });
});

// ============================================
// RATCHET TOOL TESTS (DOM Wiring + Executable Physics Logic)
// ============================================

describe('Ratchet Tool', () => {
  function createRatchetHarness() {
    const testDocument = new JSDOM(html).window.document;
    const bodies = [];
    const Body = {
      setAngle: (body, angle) => { body.angle = angle; },
      setAngularVelocity: (body, velocity) => { body.angularVelocity = velocity; }
    };
    const Composite = {
      allBodies: () => bodies,
      get: (world, id) => bodies.find(body => body.id === id)
    };
    const Matter = {
      Query: { point: (candidates, pos) => candidates.filter(body =>
        Math.hypot(body.position.x - pos.x, body.position.y - pos.y) <= 10
      ) },
      Sleeping: { set: () => {} }
    };
    const source = scriptContent.slice(
      scriptContent.indexOf('function getRatchetStep'),
      scriptContent.indexOf('const SIEVE_TOTAL_WIDTH')
    );
    const eligibility = scriptContent.slice(
      scriptContent.indexOf('function isGyroableBody'),
      scriptContent.indexOf('function findGyroableBodyAt')
    );
    const picking = scriptContent.slice(
      scriptContent.indexOf('function pickBodyHit'),
      scriptContent.indexOf('function eraseBodyAt')
    );
    const api = new Function('document', 'Body', 'Composite', 'Matter', `
      const world = {};
      const ratchetBodies = new Map();
      let ratchetFeedbackTimer = 0;
      const performance = { now: () => 100 };
      const setTimeout = () => 1;
      const clearTimeout = () => {};
      const haptic = () => {};
      const playSound = () => {};
      const addTripwireBurst = () => {};
      ${eligibility}
      ${picking}
      ${source}
      return { getRatchetStep, findRatchetBodyAt, cycleRatchetAt, updateRatchets, pruneRatchets, ratchetBodies };
    `)(testDocument, Body, Composite, Matter);
    const addBody = (overrides = {}) => {
      const body = { id:bodies.length + 1, label:'ball', isStatic:false,
        position:{ x:100, y:100 }, velocity:{ x:3, y:4 }, angle:0, angularVelocity:0, ...overrides };
      body.parent = body;
      bodies.push(body);
      return body;
    };
    return { ...api, bodies, addBody, document:testDocument };
  }

  it('should select Ratchet through the real shared toolbar listener', () => {
    const testDocument = new JSDOM(html).window.document;
    const listener = scriptContent.slice(
      scriptContent.indexOf("document.querySelectorAll('.tool-btn').forEach(btn =>"),
      scriptContent.indexOf('const FLIPPER_WIDTH')
    );
    const resetNames = [...new Set([...listener.matchAll(/\b(reset[A-Za-z]+)\(/g)].map(match => match[1]))];
    const state = new Function('document', ...resetNames, `
      let currentTool = 'ball';
      let drawMode = false;
      const playSound = () => {};
      ${listener}
      return { getTool: () => currentTool };
    `)(testDocument, ...resetNames.map(() => () => {}));
    const button = testDocument.querySelector('[data-tool="ratchet"]');
    expect(button.getAttribute('aria-label')).toContain('clockwise-only');
    expect(button.title).toContain('then off');
    button.click();
    expect(state.getTool()).toBe('ratchet');
    expect(button.classList.contains('active')).toBe(true);
    expect(testDocument.querySelector('[data-tool="ball"]').classList.contains('active')).toBe(false);
    testDocument.querySelector('[data-tool="block"]').click();
    expect(state.getTool()).toBe('block');
    expect(button.classList.contains('active')).toBe(false);
    expect(scriptContent).toContain("if (currentTool === 'ratchet') {\n    finishPointerTool(cycleRatchetAt(pos));");
  });

  it('should allow forward spin, block reverse spin, and remain passive at rest', () => {
    const { getRatchetStep } = createRatchetHarness();
    expect(getRatchetStep(0.8, 0.5, 0.2, 1)).toEqual({ angle:0.8, stopAngle:0.8, angularVelocity:0.2, blocked:false });
    expect(getRatchetStep(0.2, 0.5, -0.3, 1)).toEqual({ angle:0.5, stopAngle:0.5, angularVelocity:0, blocked:true });
    expect(getRatchetStep(-0.8, -0.5, -0.2, -1)).toEqual({ angle:-0.8, stopAngle:-0.8, angularVelocity:-0.2, blocked:false });
    expect(getRatchetStep(-0.2, -0.5, 0.3, -1)).toEqual({ angle:-0.5, stopAngle:-0.5, angularVelocity:0, blocked:true });
    expect(getRatchetStep(0.5, 0.5, 0, 1)).toMatchObject({ angularVelocity:0, blocked:false });
    expect(getRatchetStep(20, 19, 0.2, 1).angle).toBe(20);
    expect(getRatchetStep(-20, -19, -0.2, -1).angle).toBe(-20);
  });

  it('should cycle CW, CCW, and off without moving or spawning parts', () => {
    const api = createRatchetHarness();
    const body = api.addBody({ angle:1, angularVelocity:-0.3 });
    expect(api.cycleRatchetAt(body.position)).toBe(1);
    expect(api.ratchetBodies.get(body)).toMatchObject({ direction:1, stopAngle:1 });
    expect(body.angularVelocity).toBe(0);
    body.angle = 2;
    expect(api.cycleRatchetAt(body.position)).toBe(-1);
    expect(api.ratchetBodies.get(body)).toMatchObject({ direction:-1, stopAngle:2 });
    expect(api.cycleRatchetAt(body.position)).toBe(0);
    expect(api.ratchetBodies.size).toBe(0);
    expect(api.document.getElementById('ratchet-feedback').textContent).toBe('RATCHET: FREE SPIN');
    expect(api.bodies).toEqual([body]);
    expect(body.position).toEqual({ x:100, y:100 });
    expect(body.velocity).toEqual({ x:3, y:4 });
  });

  it('should advance its stop only forward and reject backward angle and torque', () => {
    const api = createRatchetHarness();
    const body = api.addBody();
    api.cycleRatchetAt(body.position);
    body.angle = 0.75;
    body.angularVelocity = 0.15;
    api.updateRatchets();
    expect(api.ratchetBodies.get(body).stopAngle).toBe(0.75);
    body.angle = 0.65;
    body.angularVelocity = -0.1;
    api.updateRatchets();
    expect(body.angle).toBe(0.75);
    expect(body.angularVelocity).toBe(0);
    expect(api.ratchetBodies.get(body).blockedUntil).toBe(280);
    expect(body.velocity).toEqual({ x:3, y:4 });
    api.cycleRatchetAt(body.position);
    body.angle = 0.5;
    body.angularVelocity = -0.1;
    api.updateRatchets();
    expect(api.ratchetBodies.get(body).stopAngle).toBe(0.5);
    body.angle = 0.6;
    body.angularVelocity = 0.1;
    api.updateRatchets();
    expect(body.angle).toBe(0.5);
    expect(body.angularVelocity).toBe(0);
    expect(scriptContent).toMatch(/Engine.update\(engine,[\s\S]*?updateRatchets\(\);/);
  });

  it('should target parts within 46px and recover from empty or ineligible taps', () => {
    const api = createRatchetHarness();
    const body = api.addBody();
    api.addBody({ label:'wall', position:{ x:200, y:100 }, isStatic:true });
    expect(api.findRatchetBodyAt({ x:145, y:100 })).toBe(body);
    expect(api.findRatchetBodyAt({ x:147, y:100 })).toBeNull();
    expect(api.cycleRatchetAt({ x:200, y:100 })).toBe(false);
    expect(api.ratchetBodies.size).toBe(0);
    expect(api.document.getElementById('ratchet-feedback').textContent).toBe('RATCHET: TAP A PART');
  });

  it('should suspend on anchored parts and prune removed parts even while paused', () => {
    const api = createRatchetHarness();
    const body = api.addBody();
    api.cycleRatchetAt(body.position);
    body.isStatic = true;
    body.angle = 1.25;
    api.updateRatchets();
    expect(api.ratchetBodies.get(body).stopAngle).toBe(1.25);
    expect(api.findRatchetBodyAt(body.position)).toBe(body);
    body.isStatic = false;
    body.angle = 1.1;
    body.angularVelocity = -0.1;
    api.updateRatchets();
    expect(body.angle).toBe(1.25);
    api.bodies.length = 0;
    api.pruneRatchets();
    expect(api.ratchetBodies.size).toBe(0);
  });

  it('should render directional teeth, announce state, and clear feedback and tracking', () => {
    expect(document.getElementById('ratchet-feedback').getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('drawRatchetMarkers(timestamp);');
    expect(scriptContent).toContain("ctx.fillText(entry.direction === 1 ? 'CW ONLY ↻' : 'CCW ONLY ↺'");
    expect(scriptContent).toContain("if (tool !== 'ratchet') resetRatchetFeedback(true);");
    expect(scriptContent).toContain('ratchetBodies.clear();');
    expect(scriptContent).toContain('ratchetBodies.delete(b);');
    expect(scriptContent).toContain('ratchetBodies.delete(source);');
    expect(scriptContent).toContain("ratchet: '#ffd166'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#ratchet-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// TRIPWIRE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Tripwire Tool', () => {
  it('should keep Tripwire selectable immediately before Ratchet', () => {
    const tripwireBtn = document.querySelector('[data-tool="tripwire"]');
    expect(tripwireBtn).not.toBeNull();
    expect(tripwireBtn?.getAttribute('aria-label')).toContain('launch tripwire');
    expect(tripwireBtn?.previousElementSibling?.dataset.tool).toBe('winch');
    expect(tripwireBtn?.nextElementSibling?.dataset.tool).toBe('ratchet');
    expect(scriptContent).toContain("currentTool === 'tripwire'");
    expect(scriptContent).toContain('placeOrReverseTripwireAt(pos)');
  });

  it('should clamp endpoints and calculate exact beam geometry and crossing points', () => {
    const pointSource = scriptContent.slice(
      scriptContent.indexOf('function getTripwirePoint'),
      scriptContent.indexOf('\nfunction getTripwireGeometry')
    );
    const geometrySource = scriptContent.slice(
      scriptContent.indexOf('function getTripwireGeometry'),
      scriptContent.indexOf('\nfunction getPointToTripwire')
    );
    const metricSource = scriptContent.slice(
      scriptContent.indexOf('function getPointToTripwire'),
      scriptContent.indexOf('\nfunction getTripwireCrossing')
    );
    const crossingSource = scriptContent.slice(
      scriptContent.indexOf('function getTripwireCrossing'),
      scriptContent.indexOf('\nfunction getTripwireKickVelocity')
    );
    const helpers = new Function(`
      ${pointSource}
      ${geometrySource}
      ${metricSource}
      ${crossingSource}
      return { getTripwirePoint, getTripwireGeometry, getPointToTripwire, getTripwireCrossing };
    `)();

    expect(helpers.getTripwirePoint({ x:2, y:4 }, 390, 500)).toEqual({ x:20, y:20 });
    expect(helpers.getTripwirePoint({ x:388, y:498 }, 390, 500)).toEqual({ x:370, y:456 });
    expect(helpers.getTripwireGeometry({ x:0, y:0 }, { x:100, y:0 })).toEqual({
      length:100,
      tangent:{ x:1, y:0 },
      normal:{ x:-0, y:1 }
    });
    expect(helpers.getPointToTripwire({ x:50, y:10 }, { x:0, y:0 }, { x:100, y:0 })).toMatchObject({
      distance:10,
      progress:0.5,
      signedDistance:10,
      closest:{ x:50, y:0 }
    });
    expect(helpers.getTripwireCrossing(
      { x:50, y:-5 }, { x:50, y:5 }, { x:0, y:0 }, { x:100, y:0 }
    )).toEqual({ crossed:true, progress:0.5, point:{ x:50, y:0 } });
  });

  it('should preserve along-wire speed and replace crossing speed with a directional kick', () => {
    const geometrySource = scriptContent.slice(
      scriptContent.indexOf('function getTripwireGeometry'),
      scriptContent.indexOf('\nfunction getPointToTripwire')
    );
    const kickSource = scriptContent.slice(
      scriptContent.indexOf('function getTripwireKickVelocity'),
      scriptContent.indexOf('\nfunction getTripwireDefaultDirection')
    );
    const directionSource = scriptContent.slice(
      scriptContent.indexOf('function getTripwireDefaultDirection'),
      scriptContent.indexOf('\nfunction getTripwireDirectionName')
    );
    const helpers = new Function(`
      const TRIPWIRE_KICK_SPEED = 11.5;
      ${geometrySource}
      ${kickSource}
      ${directionSource}
      return { getTripwireGeometry, getTripwireKickVelocity, getTripwireDefaultDirection };
    `)();
    const geometry = helpers.getTripwireGeometry({ x:0, y:0 }, { x:100, y:0 });

    expect(helpers.getTripwireKickVelocity({ x:3, y:6 }, geometry, -1)).toEqual({ x:3, y:-11.5 });
    expect(helpers.getTripwireKickVelocity({ x:-4, y:-14 }, geometry, 1)).toEqual({ x:-4, y:14 });
    expect(helpers.getTripwireDefaultDirection(geometry, { x:50, y:100 }, 390)).toBe(-1);
  });

  it('should arm two-tap beams, reverse them directly, and launch crossing bodies', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const TRIPWIRE_MIN_LENGTH'),
      scriptContent.indexOf('const SIEVE_TOTAL_WIDTH')
    );
    expect(source).toContain('tripwireStart = getTripwirePoint(pos, canvas.width, canvas.height)');
    expect(source).toContain('tripwires.push(entry)');
    expect(source).toContain('existing.entry.direction *= -1');
    expect(source).toContain('getTripwireCrossing(previous, body.position');
    expect(source).toContain('Body.setVelocity(body, velocity)');
    expect(source).toContain('entry.cooldowns.set(body.id, TRIPWIRE_REARM_FRAMES)');
    expect(scriptContent).toContain('updateTripwires();');
  });

  it('should render accessible feedback and clean pending or active wire state', () => {
    expect(document.getElementById('tripwire-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawTripwires(timestamp)');
    expect(scriptContent).toContain('drawTripwires(timestamp);');
    expect(scriptContent).toContain("if (tool !== 'tripwire') resetTripwireSelection(true)");
    expect(scriptContent).toContain('return eraseTripwireAt(pos);');
    expect(scriptContent).toContain('tripwires = [];');
    expect(scriptContent).toContain('resetTripwireSelection(true);');
    expect(scriptContent).toContain("tripwire: '#ff5fd7'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#tripwire-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// WINCH TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Winch Tool', () => {
  it('should expose Winch as the final selectable toolbar tool', () => {
    const winchBtn = document.querySelector('[data-tool="winch"]');
    expect(winchBtn).not.toBeNull();
    expect(winchBtn?.getAttribute('aria-label')).toContain('powered winch');
    expect(winchBtn?.previousElementSibling?.dataset.tool).toBe('sieve');
    expect(winchBtn?.nextElementSibling?.dataset.tool).toBe('tripwire');
    expect(scriptContent).toContain("currentTool === 'winch'");
    expect(scriptContent).toContain('winchBodyAt(pos)');
  });

  it('should clamp anchors and step cable length exactly toward either stop', () => {
    const anchorSource = scriptContent.slice(
      scriptContent.indexOf('function getWinchAnchor'),
      scriptContent.indexOf('\nfunction getWinchNextLength')
    );
    const stepSource = scriptContent.slice(
      scriptContent.indexOf('function getWinchNextLength'),
      scriptContent.indexOf('\nfunction isWinchableBody')
    );
    const helpers = new Function(`
      const WINCH_REEL_SPEED = 2.1;
      ${anchorSource}
      ${stepSource}
      return { getWinchAnchor, getWinchNextLength };
    `)();

    expect(helpers.getWinchAnchor({ x:2, y:4 }, 390, 500)).toEqual({ x:26, y:26 });
    expect(helpers.getWinchAnchor({ x:388, y:498 }, 390, 500)).toEqual({ x:364, y:456 });
    expect(helpers.getWinchNextLength(160, 80)).toBe(157.9);
    expect(helpers.getWinchNextLength(80, 160, 3)).toBe(83);
    expect(helpers.getWinchNextLength(81, 80, 3)).toBe(80);
  });

  it('should suspend one loose part on a real powered constraint and reverse from the spool', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const WINCH_MIN_ROUTE'),
      scriptContent.indexOf('const SIEVE_TOTAL_WIDTH')
    );
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Composite.allConstraints(world).some');
    expect(source).toContain('Constraint.create({');
    expect(source).toContain("render:{ type:'winch-cable' }");
    expect(source).toContain('body.isWinched = true');
    expect(source).toContain('winches.push(entry)');
    expect(source).toContain('function toggleWinch(entry)');
    expect(source).toContain('entry.targetLength = reelingOut ? entry.maxLength : entry.minLength');
    expect(source).toContain('entry.constraint.length = nextLength');
    expect(scriptContent).toContain('updateWinches(stepScale);');
  });

  it('should render accessible feedback and clean selection/cables on tool change, Snip, Eraser, or Clear', () => {
    expect(document.getElementById('winch-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawWinches(timestamp)');
    expect(scriptContent).toContain('drawWinches(timestamp);');
    expect(scriptContent).toContain("ctx.fillText(entry.direction < 0 ? '↑' : '↓'");
    expect(scriptContent).toContain("if (tool !== 'winch') resetWinchSelection(true)");
    expect(scriptContent).toContain('delete entry.body.isWinched;');
    expect(scriptContent).toContain('winches = [];');
    expect(scriptContent).toContain('resetWinchSelection(true);');
    expect(scriptContent).toContain("winch: '#ffd166'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#winch-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// SIEVE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Sieve Tool', () => {
  it('should keep Sieve selectable immediately before Winch', () => {
    const sieveBtn = document.querySelector('[data-tool="sieve"]');
    expect(sieveBtn).not.toBeNull();
    expect(sieveBtn?.getAttribute('aria-label')).toContain('size-sorting sieve');
    expect(sieveBtn?.previousElementSibling?.dataset.tool).toBe('rail');
    expect(sieveBtn?.nextElementSibling?.dataset.tool).toBe('winch');
    expect(scriptContent).toContain("currentTool === 'sieve'");
    expect(scriptContent).toContain('placeOrCycleSieveAt(pos)');
  });

  it('should clamp placement and calculate exact narrow, medium, and wide bar layouts', () => {
    const placementSource = scriptContent.slice(
      scriptContent.indexOf('function getSievePlacement'),
      scriptContent.indexOf('\nfunction getSieveBarLayout')
    );
    const layoutSource = scriptContent.slice(
      scriptContent.indexOf('function getSieveBarLayout'),
      scriptContent.indexOf('\nfunction createSieveAssembly')
    );
    const helpers = new Function(`
      const SIEVE_TOTAL_WIDTH = 168;
      const SIEVE_GAPS = [12, 44, 68];
      const SIEVE_HALF_WIDTH = SIEVE_TOTAL_WIDTH / 2;
      ${placementSource}
      ${layoutSource}
      return { getSievePlacement, getSieveBarLayout };
    `)();

    expect(helpers.getSievePlacement({ x:2, y:4 }, 390, 500)).toEqual({ x:96, y:34 });
    expect(helpers.getSievePlacement({ x:388, y:498 }, 390, 500)).toEqual({ x:294, y:458 });
    expect(helpers.getSieveBarLayout({ x:200, y:180 }, 0)).toMatchObject({
      gapIndex:0,
      gap:12,
      width:78,
      bars:[{ side:'left', x:155, y:180 }, { side:'right', x:245, y:180 }]
    });
    expect(helpers.getSieveBarLayout({ x:200, y:180 }, 1)).toMatchObject({ gapIndex:1, gap:44, width:62 });
    expect(helpers.getSieveBarLayout({ x:200, y:180 }, 2)).toMatchObject({ gapIndex:2, gap:68, width:50 });
    expect(helpers.getSieveBarLayout({ x:200, y:180 }, 3).gapIndex).toBe(0);
  });

  it('should create two real static bars and cycle their physical opening', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const SIEVE_TOTAL_WIDTH'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain('Bodies.rectangle(bar.x, bar.y, layout.width, SIEVE_BAR_THICKNESS');
    expect(source).toContain('isStatic:true');
    expect(source).toContain("label:'sieve-bar'");
    expect(source).toContain('Body.scale(body, layout.width / body.sieveWidth, 1)');
    expect(source).toContain('Body.setPosition(body');
    expect(source).toContain('setSieveGap(existing, existing.gapIndex + 1)');
    expect(source).toContain('Composite.add(world, assembly.bodies)');
    expect(source).toContain('sieves.push(assembly)');
  });

  it('should provide touch targeting, rendering, feedback, and complete cleanup', () => {
    expect(document.getElementById('sieve-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("case 'sieve-bar':");
    expect(scriptContent).toContain('let nearestDist = 62');
    expect(scriptContent).toContain("if (tool !== 'sieve') resetSieveFeedback(true)");
    expect(scriptContent).toContain('sieves = sieves.filter(entry => {');
    expect(scriptContent).toContain('entry.bodies.forEach(body => bodiesToRemove.add(body))');
    expect(scriptContent).toContain('sieves = [];');
    expect(scriptContent).toContain('resetSieveFeedback(true);');
    expect(scriptContent).toContain("sieve: '#a7f3d0'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#sieve-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// RAIL TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Rail Tool', () => {
  it('should keep Rail selectable immediately before Sieve', () => {
    const railBtn = document.querySelector('[data-tool="rail"]');
    expect(railBtn).not.toBeNull();
    expect(railBtn?.getAttribute('aria-label')).toContain('finite sliding rail');
    expect(railBtn?.previousElementSibling?.dataset.tool).toBe('gearbox');
    expect(railBtn?.nextElementSibling?.dataset.tool).toBe('sieve');
    expect(scriptContent).toContain("currentTool === 'rail'");
    expect(scriptContent).toContain('railBodyAt(pos)');
  });

  it('should clamp endpoints and project motion onto the finite guide with endpoint bounce', () => {
    const endpointSource = scriptContent.slice(
      scriptContent.indexOf('function getRailEndpoint'),
      scriptContent.indexOf('\nfunction getRailGeometry')
    );
    const geometrySource = scriptContent.slice(
      scriptContent.indexOf('function getRailGeometry'),
      scriptContent.indexOf('\nfunction getRailConstrainedMotion')
    );
    const motionSource = scriptContent.slice(
      scriptContent.indexOf('function getRailConstrainedMotion'),
      scriptContent.indexOf('\nfunction isRailableBody')
    );
    const helpers = new Function(`
      const RAIL_EDGE_BOUNCE = 0.42;
      ${endpointSource}
      ${geometrySource}
      ${motionSource}
      return { getRailEndpoint, getRailGeometry, getRailConstrainedMotion };
    `)();

    expect(helpers.getRailEndpoint({ x:2, y:4 }, 390, 500)).toEqual({ x:24, y:24 });
    expect(helpers.getRailEndpoint({ x:388, y:498 }, 390, 500)).toEqual({ x:366, y:458 });
    expect(helpers.getRailGeometry({ x:0, y:0 }, { x:60, y:80 })).toEqual({ length:100, tangent:{ x:0.6, y:0.8 } });
    expect(helpers.getRailConstrainedMotion({ x:40, y:30 }, { x:5, y:8 }, { x:0, y:0 }, { x:100, y:0 })).toMatchObject({
      progress:0.4,
      position:{ x:40, y:0 },
      velocity:{ x:5, y:0 }
    });
    expect(helpers.getRailConstrainedMotion({ x:-5, y:0 }, { x:-10, y:3 }, { x:0, y:0 }, { x:100, y:0 })).toMatchObject({
      progress:0,
      position:{ x:0, y:0 },
      velocity:{ x:4.2, y:0 }
    });
  });

  it('should select one loose part, create a persistent guide, and release the rider directly', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const RAIL_MIN_LENGTH'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Composite.allConstraints(world).some');
    expect(source).toContain("return 'selected'");
    expect(source).toContain('rails.push(entry)');
    expect(source).toContain('body.isRailed = true');
    expect(source).toContain('Body.setPosition(body, start)');
    expect(source).toContain('function updateRails()');
    expect(source).toContain('getRailConstrainedMotion(entry.body.position');
    expect(source).toContain('function releaseRail(entry, silent = false)');
    expect(source).toContain("return 'released'");
    expect(scriptContent).toContain('updateRails();');
  });

  it('should render accessible CRT feedback and clean selection and guides on tool change, Eraser, or Clear', () => {
    expect(document.getElementById('rail-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawRails(timestamp)');
    expect(scriptContent).toContain('drawRails(timestamp);');
    expect(scriptContent).toContain("ctx.fillText('RIDER'");
    expect(scriptContent).toContain("if (tool !== 'rail') resetRailSelection(true)");
    expect(scriptContent).toContain('if (railSelection && removedBodyIds.has(railSelection.id)) resetRailSelection(true)');
    expect(scriptContent).toContain('delete entry.body.isRailed;');
    expect(scriptContent).toContain('rails = [];');
    expect(scriptContent).toContain('resetRailSelection(true);');
    expect(scriptContent).toContain("rail: '#67e8ff'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#rail-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// GEARBOX TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Gearbox Tool', () => {
  it('should expose Gearbox immediately before Rail', () => {
    const gearboxBtn = document.querySelector('[data-tool="gearbox"]');
    expect(gearboxBtn).not.toBeNull();
    expect(gearboxBtn?.getAttribute('aria-label')).toContain('opposite-spinning gearbox');
    expect(gearboxBtn?.previousElementSibling?.dataset.tool).toBe('siphon');
    expect(gearboxBtn?.nextElementSibling?.dataset.tool).toBe('rail');
    expect(scriptContent).toContain("currentTool === 'gearbox'");
    expect(scriptContent).toContain('gearboxBodiesAt(pos)');
  });

  it('should calculate exact opposite edge speeds with idle motion and a safety cap', () => {
    const couplingSource = scriptContent.slice(
      scriptContent.indexOf('function getGearboxCoupling'),
      scriptContent.indexOf('\nfunction getGearboxRadius')
    );
    const getGearboxCoupling = new Function(`
      const GEARBOX_IDLE_SPEED = 0.18;
      const GEARBOX_MAX_SPEED = 0.72;
      ${couplingSource}
      return getGearboxCoupling;
    `)();

    expect(getGearboxCoupling(0, 0, 20, 40)).toEqual({ angularVelocityA:0.18, angularVelocityB:-0.09, ratio:0.5 });
    expect(getGearboxCoupling(0.3, 0.05, 30, 15)).toEqual({ angularVelocityA:0.3, angularVelocityB:-0.6, ratio:2 });
    expect(getGearboxCoupling(4, 0, 40, 10)).toEqual({ angularVelocityA:0.18, angularVelocityB:-0.72, ratio:4 });
  });

  it('should select two loose parts, link them, and disengage from either member', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const GEARBOX_IDLE_SPEED'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Composite.allConstraints(world).some');
    expect(source).toContain("return 'selected'");
    expect(source).toContain('gearboxes.push(entry)');
    expect(source).toContain('bodyA.isGearboxed = true');
    expect(source).toContain('Body.setAngularVelocity(bodyA, coupling.angularVelocityA)');
    expect(source).toContain('function releaseGearbox(entry, silent = false)');
    expect(source).toContain("return 'released'");
  });

  it('should keep live gearboxes counter-rotating and render a visible transmission', () => {
    expect(scriptContent).toContain('function updateGearboxes()');
    expect(scriptContent).toContain('updateGearboxes();');
    expect(scriptContent).toContain('const motorA = motorizedBodies.has(entry.bodyA)');
    expect(scriptContent).toContain('if (motorB && !motorA) angularVelocityA = 0');
    expect(scriptContent).toContain('Body.setAngularVelocity(entry.bodyB, coupling.angularVelocityB)');
    expect(scriptContent).toContain('function drawGearboxes(timestamp)');
    expect(scriptContent).toContain('drawGearboxes(timestamp);');
    expect(scriptContent).toContain("ctx.fillText(direction > 0 ? '↻' : '↺'");
    expect(scriptContent).toContain("gearbox: '#ffb347'");
  });

  it('should provide accessible feedback and clean selection and links on tool change, Eraser, or Clear', () => {
    expect(document.getElementById('gearbox-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("if (tool !== 'gearbox') resetGearboxSelection(true)");
    expect(scriptContent).toContain('if (gearboxSelection && removedBodyIds.has(gearboxSelection.id)) resetGearboxSelection(true)');
    expect(scriptContent).toContain('delete entry.bodyA.isGearboxed;');
    expect(scriptContent).toContain('gearboxes = [];');
    expect(scriptContent).toContain('resetGearboxSelection(true);');
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#gearbox-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// SIPHON TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Siphon Tool', () => {
  it('should expose Siphon as the final selectable toolbar tool', () => {
    const siphonBtn = document.querySelector('[data-tool="siphon"]');
    expect(siphonBtn).not.toBeNull();
    expect(siphonBtn?.getAttribute('aria-label')).toContain('physical area');
    expect(siphonBtn?.previousElementSibling?.dataset.tool).toBe('zipline');
    expect(siphonBtn?.nextElementSibling?.dataset.tool).toBe('gearbox');
    expect(scriptContent).toContain("currentTool === 'siphon'");
    expect(scriptContent).toContain('siphonBodiesAt(pos)');
  });

  it('should calculate a capped area-conserving transfer', () => {
    const transferSource = scriptContent.slice(
      scriptContent.indexOf('function getSiphonTransfer'),
      scriptContent.indexOf('\nfunction isSiphonableBody')
    );
    const getSiphonTransfer = new Function(`
      const SIPHON_MIN_AREA = 180;
      const SIPHON_MAX_AREA = 24000;
      const SIPHON_PORTION = 0.22;
      ${transferSource}
      return getSiphonTransfer;
    `)();

    const transfer = getSiphonTransfer(1000, 500);
    expect(transfer.amount).toBe(220);
    expect(1000 * transfer.donorFactor ** 2).toBeCloseTo(780);
    expect(500 * transfer.receiverFactor ** 2).toBeCloseTo(720);
    expect(getSiphonTransfer(180, 500)).toBeNull();
    expect(getSiphonTransfer(1000, 24000)).toBeNull();
  });

  it('should select two loose parts and physically scale both in opposite directions', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const SIPHON_MIN_AREA'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Composite.allConstraints(world).some');
    expect(source).toContain("return 'selected'");
    expect(source).toContain('Body.scale(donor, transfer.donorFactor, transfer.donorFactor)');
    expect(source).toContain('Body.scale(target, transfer.receiverFactor, transfer.receiverFactor)');
    expect(source).toContain('Matter.Sleeping.set(donor, false)');
    expect(source).toContain('return { donor, receiver:target, ...transfer }');
  });

  it('should render accessible feedback and clean selection on tool change, Eraser, or Clear', () => {
    expect(document.getElementById('siphon-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawSiphonMarker(timestamp)');
    expect(scriptContent).toContain('drawSiphonMarker(timestamp);');
    expect(scriptContent).toContain("if (tool !== 'siphon') resetSiphonSelection(true)");
    expect(scriptContent).toContain('if (siphonDonor && removedBodyIds.has(siphonDonor.id)) resetSiphonSelection(true)');
    expect(scriptContent).toContain('siphonDonor = null;');
    expect(scriptContent).toContain('siphonFlash = null;');
    expect(scriptContent).toContain("siphon: '#7dff7a'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#siphon-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// ZIPLINE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Zipline Tool', () => {
  it('should expose Zipline before Siphon in the toolbar', () => {
    const ziplineBtn = document.querySelector('[data-tool="zipline"]');
    expect(ziplineBtn).not.toBeNull();
    expect(ziplineBtn?.getAttribute('aria-label')).toContain('powered zipline');
    expect(ziplineBtn?.previousElementSibling?.dataset.tool).toBe('press');
    expect(ziplineBtn?.nextElementSibling?.dataset.tool).toBe('siphon');
    expect(scriptContent).toContain("currentTool === 'zipline'");
    expect(scriptContent).toContain('ziplineBodyAt(pos)');
  });

  it('should clamp endpoints and calculate exact cable geometry and travel steps', () => {
    const endpointSource = scriptContent.slice(
      scriptContent.indexOf('function getZiplineEndpoint'),
      scriptContent.indexOf('\nfunction getZiplineGeometry')
    );
    const geometrySource = scriptContent.slice(
      scriptContent.indexOf('function getZiplineGeometry'),
      scriptContent.indexOf('\nfunction getZiplineStep')
    );
    const stepSource = scriptContent.slice(
      scriptContent.indexOf('function getZiplineStep'),
      scriptContent.indexOf('\nfunction isZiplineableBody')
    );
    const helpers = new Function(`${endpointSource}\n${geometrySource}\n${stepSource}; return { getZiplineEndpoint, getZiplineGeometry, getZiplineStep };`)();

    expect(helpers.getZiplineEndpoint({ x:2, y:4 }, 390, 500)).toEqual({ x:24, y:24 });
    expect(helpers.getZiplineEndpoint({ x:388, y:498 }, 390, 500)).toEqual({ x:366, y:458 });
    expect(helpers.getZiplineGeometry({ x:10, y:20 }, { x:130, y:110 })).toEqual({ length:150, tangent:{ x:0.8, y:0.6 } });
    expect(helpers.getZiplineStep(0.25, 5, 100)).toBeCloseTo(0.3);
    expect(helpers.getZiplineStep(0.98, 5, 100)).toBe(1);
  });

  it('should select a loose body, create a powered ride, and release with momentum', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const ZIPLINE_MIN_LENGTH'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Composite.allConstraints(world).some');
    expect(source).toContain('ziplines.push(entry)');
    expect(source).toContain('body.isZiplining = true');
    expect(source).toContain('function updateZiplines(timeScale = 1)');
    expect(source).toContain('entry.progress = getZiplineStep');
    expect(source).toContain('Body.setPosition(entry.body');
    expect(source).toContain('if (entry.progress >= 1) releaseZipline(entry, true)');
    expect(scriptContent).toContain('updateZiplines(stepScale);');
  });

  it('should render cable feedback and clean selection and rides on tool change, Eraser, or Clear', () => {
    expect(document.getElementById('zipline-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawZiplines(timestamp)');
    expect(scriptContent).toContain('drawZiplines(timestamp);');
    expect(scriptContent).toContain("if (tool !== 'zipline') resetZiplineSelection(true)");
    expect(scriptContent).toContain('ziplines = ziplines.filter(entry => !removedBodyIds.has(entry.body.id))');
    expect(scriptContent).toContain('ziplines = [];');
    expect(scriptContent).toContain('resetZiplineSelection(true);');
    expect(scriptContent).toContain("zipline: '#4de3ff'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#zipline-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// PRESS TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Press Tool', () => {
  it('should expose Press as the final selectable toolbar tool', () => {
    const pressBtn = document.querySelector('[data-tool="press"]');
    expect(pressBtn).not.toBeNull();
    expect(pressBtn?.getAttribute('aria-label')).toContain('flatten and eject loose parts');
    expect(pressBtn?.previousElementSibling?.dataset.tool).toBe('catapult');
    expect(pressBtn?.nextElementSibling?.dataset.tool).toBe('zipline');
    expect(scriptContent).toContain("currentTool === 'press'");
    expect(scriptContent).toContain('placeOrTogglePressAt(pos)');
  });

  it('should clamp placement and step the ram exactly to either stop', () => {
    const placementSource = scriptContent.slice(
      scriptContent.indexOf('function getPressPlacement'),
      scriptContent.indexOf('\nfunction getPressStep')
    );
    const stepSource = scriptContent.slice(
      scriptContent.indexOf('function getPressStep'),
      scriptContent.indexOf('\nfunction createPressAssembly')
    );
    const helpers = new Function(`
      const PRESS_WIDTH = 112;
      const PRESS_OPEN_OFFSET = 96;
      const PRESS_CLOSED_OFFSET = 44;
      const PRESS_SPEED = 5;
      ${placementSource}
      ${stepSource}
      return { getPressPlacement, getPressStep };
    `)();

    expect(helpers.getPressPlacement({ x:2, y:4 }, 390, 500)).toEqual({ x:68, bedY:116, openY:20, closedY:72 });
    expect(helpers.getPressPlacement({ x:388, y:498 }, 390, 500)).toEqual({ x:322, bedY:464, openY:368, closedY:420 });
    expect(helpers.getPressStep(20, 72)).toBe(25);
    expect(helpers.getPressStep(70, 72)).toBe(72);
    expect(helpers.getPressStep(72, 20)).toBe(67);
  });

  it('should create real colliding plates and flatten then eject eligible payloads', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const PRESS_WIDTH'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain('Bodies.rectangle(placement.x, y, PRESS_WIDTH, PRESS_PLATE_HEIGHT');
    expect(source).toContain('isStatic:true');
    expect(source).toContain("label:`press-${role}`");
    expect(source).toContain('body.isPressPart = true');
    expect(source).toContain('Body.scale(body, PRESS_SCALE_X, PRESS_SCALE_Y)');
    expect(source).toContain('body.pressCount = (body.pressCount || 0) + 1');
    expect(source).toContain('Body.setVelocity(body');
    expect(source).toContain('function updatePresses(timeScale = 1)');
    expect(scriptContent).toContain('updatePresses(stepScale);');
    expect(scriptContent).toContain('!pair.bodyA.isPressPart && !pair.bodyB.isPressPart');
    expect(source).toContain('PRESS_MAX_PASSES = 3');
  });

  it('should provide touch targeting, CRT rendering, feedback, and complete cleanup', () => {
    expect(document.getElementById('press-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("case 'press-plate':");
    expect(scriptContent).toContain('let nearestDist = 64');
    expect(scriptContent).toContain("if (tool !== 'press') resetPressFeedback(true)");
    expect(scriptContent).toContain('presses = presses.filter(entry => {');
    expect(scriptContent).toContain('presses = [];');
    expect(scriptContent).toContain('resetPressFeedback(true);');
    expect(scriptContent).toContain("press: '#e879f9'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#press-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// CATAPULT TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Catapult Tool', () => {
  it('should expose Catapult as the final selectable toolbar tool', () => {
    const catapultBtn = document.querySelector('[data-tool="catapult"]');
    expect(catapultBtn).not.toBeNull();
    expect(catapultBtn?.getAttribute('aria-label')).toContain('launch objects loaded in its cup');
    expect(catapultBtn?.previousElementSibling?.dataset.tool).toBe('funnel');
    expect(catapultBtn?.nextElementSibling?.dataset.tool).toBe('press');
    expect(scriptContent).toContain("currentTool === 'catapult'");
    expect(scriptContent).toContain('placeOrFireCatapultAt(pos)');
  });

  it('should clamp placement, face inward, and animate through a full firing cycle', () => {
    const placementSource = scriptContent.slice(
      scriptContent.indexOf('function getCatapultPlacement'),
      scriptContent.indexOf('\nfunction getCatapultPose')
    );
    const poseSource = scriptContent.slice(
      scriptContent.indexOf('function getCatapultPose'),
      scriptContent.indexOf('\nfunction getCatapultLaunchVelocity')
    );
    const launchSource = scriptContent.slice(
      scriptContent.indexOf('function getCatapultLaunchVelocity'),
      scriptContent.indexOf('\nfunction createCatapultAssembly')
    );
    const helpers = new Function(`
      const CATAPULT_ARM_LENGTH = 96;
      ${placementSource}
      ${poseSource}
      ${launchSource}
      return { getCatapultPlacement, getCatapultPose, getCatapultLaunchVelocity };
    `)();

    expect(helpers.getCatapultPlacement({ x:2, y:4 }, 390, 500)).toEqual({ pivot:{ x:28, y:54 }, direction:1 });
    expect(helpers.getCatapultPlacement({ x:388, y:498 }, 390, 500)).toEqual({ pivot:{ x:362, y:436 }, direction:-1 });
    const rest = helpers.getCatapultPose({ x:100, y:200 }, 1, 0);
    const fired = helpers.getCatapultPose({ x:100, y:200 }, 1, 0.24);
    const returned = helpers.getCatapultPose({ x:100, y:200 }, 1, 1);
    expect(fired.tip.y).toBeLessThan(rest.tip.y - 50);
    expect(returned.angle).toBeCloseTo(rest.angle);
    expect(helpers.getCatapultLaunchVelocity(1)).toEqual({ x:10.8, y:-12.6 });
    expect(helpers.getCatapultLaunchVelocity(-1)).toEqual({ x:-10.8, y:-12.6 });
  });

  it('should create a real colliding arm and launch nearby existing dynamic objects', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const CATAPULT_ARM_LENGTH'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain('Bodies.rectangle(pose.center.x, pose.center.y, CATAPULT_ARM_LENGTH, CATAPULT_ARM_HEIGHT');
    expect(source).toContain('isStatic:true');
    expect(source).toContain("label:'catapult-arm'");
    expect(source).toContain('Math.hypot(body.position.x - cup.x, body.position.y - cup.y) <= CATAPULT_LOAD_RADIUS');
    expect(source).toContain('Body.setVelocity(body');
    expect(source).toContain('Body.setAngularVelocity(body');
    expect(source).toContain('updateCatapults(timestamp)');
  });

  it('should provide feedback, touch targeting, rendering, and complete cleanup', () => {
    expect(document.getElementById('catapult-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("case 'catapult-arm':");
    expect(scriptContent).toContain('let nearestDist = 62');
    expect(scriptContent).toContain("if (tool !== 'catapult') resetCatapultFeedback(true)");
    expect(scriptContent).toContain('catapults = catapults.filter(entry => {');
    expect(scriptContent).toContain('catapults = [];');
    expect(scriptContent).toContain('resetCatapultFeedback(true);');
    expect(scriptContent).toContain("catapult: '#ff9f43'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#catapult-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// FUNNEL TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Funnel Tool', () => {
  it('should expose Funnel as the final selectable toolbar tool', () => {
    const funnelBtn = document.querySelector('[data-tool="funnel"]');
    expect(funnelBtn).not.toBeNull();
    expect(funnelBtn?.getAttribute('aria-label')).toContain('reroute objects');
    expect(funnelBtn?.previousElementSibling?.dataset.tool).toBe('saw');
    expect(funnelBtn?.nextElementSibling?.dataset.tool).toBe('catapult');
    expect(scriptContent).toContain("currentTool === 'funnel'");
    expect(scriptContent).toContain('placeOrRotateFunnelAt(pos)');
  });

  it('should clamp placement and calculate quarter-turn rail layouts', () => {
    const placementSource = scriptContent.match(/function getFunnelPlacement\([\s\S]*?\n\}/)?.[0];
    const layoutSource = scriptContent.match(/function getFunnelRailLayout\([\s\S]*?\n\}/)?.[0];
    expect(placementSource).toBeTruthy();
    expect(layoutSource).toBeTruthy();
    const helpers = new Function(`
      const FUNNEL_BOUND_RADIUS = 52;
      const FUNNEL_RAIL_OFFSET = 28;
      const FUNNEL_RAIL_ANGLE = 1.12;
      ${placementSource}
      ${layoutSource}
      return { getFunnelPlacement, getFunnelRailLayout };
    `)();

    expect(helpers.getFunnelPlacement({ x:2, y:4 }, 390, 500)).toEqual({ x:64, y:64 });
    expect(helpers.getFunnelPlacement({ x:388, y:498 }, 390, 500)).toEqual({ x:326, y:416 });
    const down = helpers.getFunnelRailLayout({ x:200, y:180 }, 0);
    expect(down.map(rail => [rail.x, rail.y])).toEqual([[172, 180], [228, 180]]);
    const left = helpers.getFunnelRailLayout({ x:200, y:180 }, 1);
    expect(left[0].x).toBeCloseTo(200);
    expect(left[0].y).toBeCloseTo(152);
    expect(left[1].x).toBeCloseTo(200);
    expect(left[1].y).toBeCloseTo(208);
  });

  it('should create two real static rails and rotate their collision geometry', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const FUNNEL_RAIL_LENGTH'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain('Bodies.rectangle(rail.x, rail.y, FUNNEL_RAIL_LENGTH, FUNNEL_RAIL_THICKNESS');
    expect(source).toContain('isStatic:true');
    expect(source).toContain("label:'funnel-rail'");
    expect(source).toContain('Body.setPosition(body');
    expect(source).toContain('Body.setAngle(body');
    expect(source).toContain('setFunnelOrientation(existing, existing.orientation + 1)');
    expect(source).toContain('Composite.add(world, assembly.bodies)');
  });

  it('should provide rendering, touch targeting, feedback, and complete cleanup', () => {
    expect(document.getElementById('funnel-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("case 'funnel-rail':");
    expect(scriptContent).toContain('let nearestDist = 58');
    expect(scriptContent).toContain("if (tool !== 'funnel') resetFunnelFeedback(true)");
    expect(scriptContent).toContain('funnels = funnels.filter(entry => {');
    expect(scriptContent).toContain('entry.bodies.forEach(body => bodiesToRemove.add(body))');
    expect(scriptContent).toContain('funnels = [];');
    expect(scriptContent).toContain('resetFunnelFeedback(true);');
    expect(scriptContent).toContain("funnel: '#ffc857'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#funnel-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// SAW TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Saw Tool', () => {
  it('should keep Saw selectable immediately before Funnel', () => {
    const sawBtn = document.querySelector('[data-tool="saw"]');
    expect(sawBtn).not.toBeNull();
    expect(sawBtn?.getAttribute('aria-label')).toContain('slices loose parts');
    expect(sawBtn?.previousElementSibling?.dataset.tool).toBe('parachute');
    expect(sawBtn?.nextElementSibling?.dataset.tool).toBe('funnel');
    expect(scriptContent).toContain("currentTool === 'saw'");
    expect(scriptContent).toContain('placeOrReverseSawAt(pos)');
  });

  it('should clamp placement and reverse between equal spin speeds', () => {
    const placementSource = scriptContent.match(/function getSawPlacement\([\s\S]*?\n\}/)?.[0];
    const spinSource = scriptContent.match(/function getSawSpin\([\s\S]*?\n\}/)?.[0];
    expect(placementSource).toBeTruthy();
    expect(spinSource).toBeTruthy();
    const helpers = new Function(`
      const SAW_RADIUS = 42;
      const SAW_SPIN_SPEED = 0.48;
      ${placementSource}
      ${spinSource}
      return { getSawPlacement, getSawSpin };
    `)();

    expect(helpers.getSawPlacement({ x:2, y:4 }, 390, 500)).toEqual({ x:54, y:54 });
    expect(helpers.getSawPlacement({ x:388, y:498 }, 390, 500)).toEqual({ x:336, y:426 });
    expect(helpers.getSawSpin(1)).toEqual({ angularVelocity:0.48, nextDirection:-1 });
    expect(helpers.getSawSpin(-1)).toEqual({ angularVelocity:-0.48, nextDirection:1 });
  });

  it('should create a pinned physical blade and split eligible contact bodies', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const SAW_RADIUS'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain("label:'saw'");
    expect(source).toContain('body.isSaw = true');
    expect(source).toContain('Constraint.create({');
    expect(source).toContain('Body.setAngularVelocity(entry.body, targetSpeed)');
    expect(source).toContain('function isSawCuttableBody(body)');
    expect(source).toContain('!Composite.allConstraints(world).some');
    expect(source).toContain('const half = createBodyClone(source, position)');
    expect(source).toContain('half.sawCutDepth = (source.sawCutDepth || 0) + 1');
    expect(scriptContent).toContain("schedulePhysicsAction('saw', { saw:sawBody, body:sawCandidate })");
    expect(scriptContent).toContain('updateSaws();');
  });

  it('should provide visible feedback, touch targeting, rendering, and cleanup', () => {
    expect(document.getElementById('saw-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("case 'saw':");
    expect(scriptContent).toContain('let nearestDist = 58');
    expect(scriptContent).toContain("if (tool !== 'saw') resetSawFeedback(true)");
    expect(scriptContent).toContain('saws = saws.filter(entry => !removedBodyIds.has(entry.body.id)');
    expect(scriptContent).toContain('saws = [];');
    expect(scriptContent).toContain('sawCutDebounce.clear();');
    expect(scriptContent).toContain('resetSawFeedback(true);');
    expect(scriptContent).toContain("saw: '#ff5f57'");
    expect(html).toMatch(/@media\(max-width:600px\)[\s\S]*?#saw-feedback \{ top:14px; font-size:19px/);
  });
});

// ============================================
// PARACHUTE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Parachute Tool', () => {
  it('should keep Parachute selectable immediately before Saw', () => {
    const parachuteBtn = document.querySelector('[data-tool="parachute"]');
    expect(parachuteBtn).not.toBeNull();
    expect(parachuteBtn?.getAttribute('aria-label')).toContain('Deploy or release a parachute');
    expect(parachuteBtn?.previousElementSibling?.dataset.tool).toBe('piston');
    expect(parachuteBtn?.nextElementSibling?.dataset.tool).toBe('saw');
    expect(scriptContent).toContain("currentTool === 'parachute'");
    expect(scriptContent).toContain('toggleParachuteAt(pos)');
  });

  it('should apply capped gravity-aware drag only while descending', () => {
    const forceSource = scriptContent.match(/function getParachuteForce\([\s\S]*?\n\}/)?.[0];
    expect(forceSource).toBeTruthy();
    const getParachuteForce = new Function(`
      const PARACHUTE_DRAG_COEFFICIENT = 0.00005;
      const PARACHUTE_LATERAL_COEFFICIENT = 0.000012;
      ${forceSource}
      return getParachuteForce;
    `)();

    expect(getParachuteForce({ x:0, y:10 }, 2, { x:0, y:1 }, 0.001)).toEqual({ x:-0, y:-0.0037 });
    expect(getParachuteForce({ x:0, y:-4 }, 2, { x:0, y:1 }, 0.001)).toEqual({ x:0, y:0 });
    expect(getParachuteForce({ x:6, y:0 }, 1, { x:1, y:0 }, 0.001).x).toBeCloseTo(-0.0018);
    expect(getParachuteForce({ x:3, y:10 }, 2, { x:0, y:1 }, 0.001).x).toBeLessThan(0);
  });

  it('should toggle real persistent drag on a touch-friendly dynamic target', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const PARACHUTE_DRAG_COEFFICIENT'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('parachuteBodies.add(target)');
    expect(source).toContain('parachuteBodies.delete(target)');
    expect(source).toContain('target.isParachute = true');
    expect(source).toContain('Body.applyForce(body, body.position, force)');
    expect(scriptContent).toContain('applyParachuteForces();');
  });

  it('should render a visible canopy and clean state on tool change, Eraser, and Clear', () => {
    expect(document.getElementById('parachute-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawParachuteMarkers(timestamp)');
    expect(scriptContent).toContain('drawParachuteMarkers(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'parachute') resetParachuteFeedback(true)");
    expect(scriptContent).toContain('parachuteBodies.delete(b);');
    expect(scriptContent).toContain('parachuteBodies.clear();');
    expect(scriptContent).toContain('resetParachuteFeedback(true);');
    expect(scriptContent).toContain("parachute: '#7dd3fc'");
  });
});

// ============================================
// PISTON TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Piston Tool', () => {
  it('should keep Piston selectable immediately before Parachute', () => {
    const pistonBtn = document.querySelector('[data-tool="piston"]');
    expect(pistonBtn).not.toBeNull();
    expect(pistonBtn?.getAttribute('aria-label')).toContain('extend and retract');
    expect(pistonBtn?.previousElementSibling?.dataset.tool).toBe('hatch');
    expect(pistonBtn?.nextElementSibling?.dataset.tool).toBe('parachute');
    expect(scriptContent).toContain("currentTool === 'piston'");
    expect(scriptContent).toContain('placeOrTogglePistonAt(pos)');
  });

  it('should clamp placement and point the ram toward the canvas center', () => {
    const placementSource = scriptContent.match(/function getPistonPlacement\([\s\S]*?\n\}/)?.[0];
    expect(placementSource).toBeTruthy();
    const getPistonPlacement = new Function(`
      const PISTON_WIDTH = 28;
      const PISTON_HEIGHT = 72;
      const PISTON_TRAVEL = 96;
      ${placementSource}
      return getPistonPlacement;
    `)();

    expect(getPistonPlacement({ x:2, y:4 }, 390, 500)).toEqual({
      retractedX:32, extendedX:128, y:56, direction:1
    });
    expect(getPistonPlacement({ x:388, y:498 }, 390, 500)).toEqual({
      retractedX:358, extendedX:262, y:436, direction:-1
    });
  });

  it('should move in capped steps and land exactly at each stop', () => {
    const stepSource = scriptContent.match(/function getPistonStep\([\s\S]*?\n\}/)?.[0];
    expect(stepSource).toBeTruthy();
    const getPistonStep = new Function(`
      const PISTON_SPEED = 7;
      ${stepSource}
      return getPistonStep;
    `)();

    expect(getPistonStep(100, 196)).toEqual({ x:107, reached:false, direction:1 });
    expect(getPistonStep(196, 100)).toEqual({ x:189, reached:false, direction:-1 });
    expect(getPistonStep(191, 196)).toEqual({ x:196, reached:true, direction:0 });
  });

  it('should create a real colliding static ram and toggle between fixed stops', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const PISTON_WIDTH'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain("label:'piston'");
    expect(source).toContain('isStatic:true');
    expect(scriptContent.match(/function createPistonBody\([\s\S]*?\n\}/)?.[0]).not.toContain('isSensor:true');
    expect(source).toContain('body.isPiston = true');
    expect(source).toContain('entry.targetX = extending ? entry.extendedX : entry.retractedX');
    expect(source).toContain('Body.setPosition(entry.body, { x:step.x, y:entry.y }, true)');
    expect(scriptContent).toContain('updatePistons(stepScale)');
  });

  it('should provide touch targeting, rendering, feedback, and cleanup', () => {
    expect(document.getElementById('piston-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("case 'piston':");
    expect(scriptContent).toContain('let nearestDist = 58');
    expect(scriptContent).toContain("if (tool !== 'piston') resetPistonFeedback(true)");
    expect(scriptContent).toContain('pistons = pistons.filter(entry => !removedBodyIds.has(entry.body.id))');
    expect(scriptContent).toContain('pistons = [];');
    expect(scriptContent).toContain('resetPistonFeedback(true);');
    expect(scriptContent).toContain("piston: '#ff6b4a'");
  });
});

// ============================================
// HATCH TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Hatch Tool', () => {
  it('should expose Hatch as the final selectable toolbar tool', () => {
    const hatchBtn = document.querySelector('[data-tool="hatch"]');
    expect(hatchBtn).not.toBeNull();
    expect(hatchBtn?.getAttribute('aria-label')).toContain('open and close');
    expect(hatchBtn?.previousElementSibling?.dataset.tool).toBe('recycler');
    expect(hatchBtn?.nextElementSibling?.dataset.tool).toBe('piston');
    expect(scriptContent).toContain("currentTool === 'hatch'");
    expect(scriptContent).toContain('placeOrToggleHatchAt(pos)');
  });

  it('should clamp placement and hinge toward the nearest outer edge', () => {
    const placementSource = scriptContent.match(/function getHatchPlacement\([\s\S]*?\n\}/)?.[0];
    expect(placementSource).toBeTruthy();
    const getHatchPlacement = new Function(`
      const HATCH_WIDTH = 112;
      ${placementSource}
      return getHatchPlacement;
    `)();

    const left = getHatchPlacement({ x:2, y:4 }, 390, 500);
    const right = getHatchPlacement({ x:388, y:498 }, 390, 500);
    expect(left).toMatchObject({ centerX:72, pivotX:16, pivotY:24, direction:1, closedAngle:0 });
    expect(left.openAngle).toBeCloseTo(Math.PI / 2);
    expect(right).toMatchObject({ centerX:318, pivotX:374, pivotY:420, direction:-1, closedAngle:0 });
    expect(right.openAngle).toBeCloseTo(-Math.PI / 2);
  });

  it('should move in capped steps and land exactly at each stop', () => {
    const stepSource = scriptContent.match(/function getHatchStep\([\s\S]*?\n\}/)?.[0];
    expect(stepSource).toBeTruthy();
    const getHatchStep = new Function(`
      const HATCH_SPEED = 0.12;
      ${stepSource}
      return getHatchStep;
    `)();

    expect(getHatchStep(0, Math.PI / 2)).toEqual({ angle:0.12, reached:false, direction:1 });
    expect(getHatchStep(0, -Math.PI / 2)).toEqual({ angle:-0.12, reached:false, direction:-1 });
    expect(getHatchStep(1.54, Math.PI / 2)).toEqual({ angle:Math.PI / 2, reached:true, direction:0 });
  });

  it('should create a real colliding static trapdoor and swing it around a fixed pivot', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const HATCH_WIDTH'),
      scriptContent.indexOf('const ELEVATOR_WIDTH')
    );
    expect(source).toContain("label:'hatch'");
    expect(source).toContain('isStatic:true');
    expect(scriptContent.match(/function createHatchBody\([\s\S]*?\n\}/)?.[0]).not.toContain('isSensor:true');
    expect(source).toContain('body.isHatch = true');
    expect(source).toContain('entry.targetAngle = opening ? entry.direction * Math.PI / 2 : 0');
    expect(source).toContain('Body.setPosition(entry.body, center, true)');
    expect(source).toContain('Body.setAngle(entry.body, angle, true)');
    expect(scriptContent).toContain('updateHatches(stepScale)');
  });

  it('should provide touch targeting, rendering, feedback, and cleanup', () => {
    expect(document.getElementById('hatch-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('Matter.Query.point(bodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 58');
    expect(scriptContent).toContain("if (tool !== 'hatch') resetHatchFeedback(true)");
    expect(scriptContent).toContain("case 'hatch':");
    expect(scriptContent).toContain('hatches = hatches.filter(entry => !removedBodyIds.has(entry.body.id))');
    expect(scriptContent).toContain('hatches = [];');
    expect(scriptContent).toContain('resetHatchFeedback(true);');
    expect(scriptContent).toContain("hatch: '#ffc857'");
  });
});

// ============================================
// RECYCLER TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Recycler Tool', () => {
  it('should keep Recycler selectable immediately before Hatch', () => {
    const recyclerBtn = document.querySelector('[data-tool="recycler"]');
    expect(recyclerBtn).not.toBeNull();
    expect(recyclerBtn?.getAttribute('aria-label')).toContain('scrap ball');
    expect(recyclerBtn?.previousElementSibling?.dataset.tool).toBe('elevator');
    expect(recyclerBtn?.nextElementSibling?.dataset.tool).toBe('hatch');
    expect(scriptContent).toContain("currentTool === 'recycler'");
    expect(scriptContent).toContain('placeOrEjectRecyclerAt(pos)');
  });

  it('should clamp placement and scale scrap balls within safe bounds', () => {
    const placementSource = scriptContent.match(/function getRecyclerPlacement\([\s\S]*?\n\}/)?.[0];
    const radiusSource = scriptContent.match(/function getRecyclerScrapRadius\([\s\S]*?\n\}/)?.[0];
    expect(placementSource).toBeTruthy();
    expect(radiusSource).toBeTruthy();
    const helpers = new Function(`
      const RECYCLER_WIDTH = 96;
      const RECYCLER_HEIGHT = 62;
      ${placementSource}
      ${radiusSource}
      return { getRecyclerPlacement, getRecyclerScrapRadius };
    `)();

    expect(helpers.getRecyclerPlacement({ x:2, y:4 }, 390, 500)).toEqual({ x:60, y:43 });
    expect(helpers.getRecyclerPlacement({ x:388, y:498 }, 390, 500)).toEqual({ x:330, y:435 });
    expect(helpers.getRecyclerScrapRadius(1)).toBe(15);
    expect(helpers.getRecyclerScrapRadius(9)).toBe(25);
    expect(helpers.getRecyclerScrapRadius(100)).toBe(28);
  });

  it('should consume loose standalone bodies and bank a capped scrap count', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const RECYCLER_WIDTH'),
      scriptContent.indexOf('function isRelayableBody(body)')
    );
    expect(source).toContain("label:'recycler'");
    expect(source).toContain('isSensor:true');
    expect(source).toContain('body.isRecycler = true');
    expect(source).toContain('body.parent === body');
    expect(source).toContain('body.parts?.length === 1');
    expect(source).toContain('entry.stored = Math.min(RECYCLER_MAX_STORED, entry.stored + 1)');
    expect(source).toContain('Composite.remove(world, body, true)');
    expect(scriptContent).toContain('recycleBodyWithRecycler(recyclerBody, inputBody)');
  });

  it('should eject one real dynamic scrap ball and reset stored scrap', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const RECYCLER_WIDTH'),
      scriptContent.indexOf('function isRelayableBody(body)')
    );
    expect(source).toContain("label:'recycler-scrap'");
    expect(source).toContain("render:{ type:'recycler-scrap'");
    expect(source).toContain('Body.setVelocity(scrap, { x:direction * 2.6, y:-8.6 })');
    expect(source).toContain('Composite.add(world, scrap)');
    expect(source).toContain('entry.stored = 0');
    expect(source).toContain('entry.nextDirection *= -1');
  });

  it('should provide touch targeting, visible feedback, rendering, and cleanup', () => {
    expect(document.getElementById('recycler-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('Matter.Query.point(bodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 58');
    expect(scriptContent).toContain("if (tool !== 'recycler') resetRecyclerFeedback(true)");
    expect(scriptContent).toContain("case 'recycler':");
    expect(scriptContent).toContain("case 'recycler-scrap':");
    expect(scriptContent).toContain('recyclers = recyclers.filter(entry => !removedBodyIds.has(entry.body.id))');
    expect(scriptContent).toContain('recyclers = [];');
    expect(scriptContent).toContain('resetRecyclerFeedback(true);');
    expect(scriptContent).toContain("recycler: '#62ffb0'");
  });
});

// ============================================
// ELEVATOR TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Elevator Tool', () => {
  it('should expose Elevator as the final selectable toolbar tool', () => {
    const elevatorBtn = document.querySelector('[data-tool="elevator"]');
    expect(elevatorBtn).not.toBeNull();
    expect(elevatorBtn?.getAttribute('aria-label')).toContain('up or down');
    expect(elevatorBtn?.previousElementSibling?.dataset.tool).toBe('domino-run');
    expect(elevatorBtn?.nextElementSibling?.dataset.tool).toBe('recycler');
    expect(scriptContent).toContain("currentTool === 'elevator'");
    expect(scriptContent).toContain('placeOrToggleElevatorAt(pos)');
  });

  it('should clamp placement and create two fixed vertical stops', () => {
    const placementSource = scriptContent.match(/function getElevatorPlacement\([\s\S]*?\n\}/)?.[0];
    expect(placementSource).toBeTruthy();
    const getElevatorPlacement = new Function(`
      const ELEVATOR_WIDTH = 112;
      const ELEVATOR_TRAVEL = 132;
      ${placementSource}
      return getElevatorPlacement;
    `)();

    expect(getElevatorPlacement({ x:2, y:4 }, 390, 500)).toEqual({ x:68, lowerY:168, upperY:36 });
    expect(getElevatorPlacement({ x:388, y:498 }, 390, 500)).toEqual({ x:322, lowerY:458, upperY:326 });
  });

  it('should move toward either stop without overshooting', () => {
    const stepSource = scriptContent.match(/function getElevatorStep\([\s\S]*?\n\}/)?.[0];
    expect(stepSource).toBeTruthy();
    const getElevatorStep = new Function(`
      const ELEVATOR_SPEED = 2.8;
      ${stepSource}
      return getElevatorStep;
    `)();

    expect(getElevatorStep(300, 168, 2.8)).toEqual({ y:297.2, reached:false, direction:-1 });
    expect(getElevatorStep(168, 300, 2.8)).toEqual({ y:170.8, reached:false, direction:1 });
    expect(getElevatorStep(169, 168, 2.8)).toEqual({ y:168, reached:true, direction:0 });
  });

  it('should create a real colliding platform and reverse its destination on repeat taps', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const ELEVATOR_WIDTH'),
      scriptContent.indexOf('function isRelayableBody(body)')
    );
    expect(source).toContain("label:'elevator'");
    expect(source).toContain('isStatic:true');
    expect(source).toContain("render:{ type:'elevator'");
    expect(source).toContain('entry.targetY = headingUp ? entry.upperY : entry.lowerY');
    expect(source).toContain('Body.setPosition(entry.body');
    expect(source).toContain('function isBodyOnElevator(body, entry');
    expect(source).toContain('Matter.Sleeping.set(body, false)');
    expect(source).toContain('Body.translate(body, { x:0, y:deltaY }, true, timeScale)');
    expect(scriptContent).toContain('updateElevators(stepScale)');
  });

  it('should provide touch targeting, feedback, rendering, Eraser cleanup, and Clear cleanup', () => {
    expect(document.getElementById('elevator-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('Matter.Query.point(bodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 58');
    expect(scriptContent).toContain("if (tool !== 'elevator') resetElevatorFeedback(true)");
    expect(scriptContent).toContain('drawElevatorTracks(timestamp);');
    expect(scriptContent).toContain("case 'elevator':");
    expect(scriptContent).toContain('elevators = elevators.filter(entry => !removedBodyIds.has(entry.body.id))');
    expect(scriptContent).toContain('elevators = [];');
    expect(scriptContent).toContain('resetElevatorFeedback(true);');
    expect(scriptContent).toContain("elevator: '#4de3ff'");
  });
});

// ============================================
// DOMINO RUN TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Domino Run Tool', () => {
  it('should keep Domino Run selectable immediately before Elevator', () => {
    const runBtn = document.querySelector('[data-tool="domino-run"]');
    expect(runBtn).not.toBeNull();
    expect(runBtn?.getAttribute('aria-label')).toContain('dragging');
    expect(runBtn?.previousElementSibling?.dataset.tool).toBe('cannon');
    expect(runBtn?.nextElementSibling?.dataset.tool).toBe('elevator');
    expect(scriptContent).toContain("currentTool === 'domino-run'");
    expect(scriptContent).toContain('placeDominoRun(dominoRunPath)');
  });

  it('should make a five-domino starter line for a tap', () => {
    const distanceSource = scriptContent.match(/function getDominoRunDistance\([\s\S]*?\n\}/)?.[0];
    const layoutSource = scriptContent.match(/function getDominoRunLayout\([\s\S]*?\n\}/)?.[0];
    expect(distanceSource).toBeTruthy();
    expect(layoutSource).toBeTruthy();
    const getDominoRunLayout = new Function(`
      const DOMINO_RUN_SPACING = 34;
      const DOMINO_RUN_HEIGHT = 54;
      const DOMINO_RUN_MIN_DRAG = 30;
      const DOMINO_RUN_MAX = 36;
      ${distanceSource}
      ${layoutSource}
      return getDominoRunLayout;
    `)();

    const layout = getDominoRunLayout([{ x:100, y:120 }], 390, 500);
    expect(layout).toHaveLength(5);
    expect(layout.map(point => point.x)).toEqual([32, 66, 100, 134, 168]);
    expect(layout.every(point => point.y === 120 && point.angle === 0)).toBe(true);
  });

  it('should sample a dragged path at stable spacing and orient each domino to the path', () => {
    const distanceSource = scriptContent.match(/function getDominoRunDistance\([\s\S]*?\n\}/)?.[0];
    const layoutSource = scriptContent.match(/function getDominoRunLayout\([\s\S]*?\n\}/)?.[0];
    const getDominoRunLayout = new Function(`
      const DOMINO_RUN_SPACING = 34;
      const DOMINO_RUN_HEIGHT = 54;
      const DOMINO_RUN_MIN_DRAG = 30;
      const DOMINO_RUN_MAX = 36;
      ${distanceSource}
      ${layoutSource}
      return getDominoRunLayout;
    `)();

    const horizontal = getDominoRunLayout([{ x:100, y:120 }, { x:202, y:120 }], 390, 500);
    expect(horizontal).toHaveLength(4);
    expect(horizontal.map(point => point.x)).toEqual([100, 134, 168, 202]);
    expect(horizontal.every(point => point.angle === 0)).toBe(true);

    const vertical = getDominoRunLayout([{ x:180, y:100 }, { x:180, y:168 }], 390, 500);
    expect(vertical).toHaveLength(3);
    expect(vertical[1].angle).toBeCloseTo(Math.PI / 2, 5);
  });

  it('should create real dynamic domino bodies for the full run', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const DOMINO_RUN_SPACING'),
      scriptContent.indexOf('function isRelayableBody(body)')
    );
    expect(source).toContain("label:'domino-run'");
    expect(source).toContain("render:{ type:'domino'");
    expect(source).toContain('body.isDominoRun = true');
    expect(source).toContain('Composite.add(world, bodies)');
    expect(source).toContain('RUN READY: ${bodies.length} DOMINOES');
  });

  it('should provide preview, status feedback, tool-change cleanup, and Clear cleanup', () => {
    expect(document.getElementById('domino-run-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawDominoRunPreview()');
    expect(scriptContent).toContain('drawDominoRunPreview();');
    expect(scriptContent).toContain("if (tool !== 'domino-run') resetDominoRun(true)");
    expect(scriptContent).toContain('dominoRunPath = [];');
    expect(scriptContent).toMatch(/function resetDominoRun[\s\S]*?pointerDown = false/);
    expect(scriptContent).toContain('resetDominoRun(true);');
    expect(scriptContent).toContain("'domino-run': '#ff9f43'");
  });
});

// ============================================
// CANNON TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Cannon Tool', () => {
  it('should keep Cannon selectable immediately before Domino Run', () => {
    const cannonBtn = document.querySelector('[data-tool="cannon"]');
    expect(cannonBtn).not.toBeNull();
    expect(cannonBtn?.getAttribute('aria-label')).toContain('reusable cannon');
    expect(cannonBtn?.previousElementSibling?.dataset.tool).toBe('basket');
    expect(cannonBtn?.nextElementSibling?.dataset.tool).toBe('domino-run');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'cannon'");
    expect(scriptContent).toContain('placeOrFireCannonAt(pos)');
  });

  it('should clamp placement and point each cannon toward the canvas center', () => {
    const placementSource = scriptContent.match(/function getCannonPlacement\([\s\S]*?\n\}/)?.[0];
    expect(placementSource).toBeTruthy();
    const getCannonPlacement = new Function(`
      const CANNON_WIDTH = 84;
      const CANNON_HEIGHT = 34;
      ${placementSource}
      return getCannonPlacement;
    `)();

    expect(getCannonPlacement({ x:2, y:4 }, 390, 500)).toEqual({ x:56, y:45, direction:1 });
    expect(getCannonPlacement({ x:388, y:498 }, 390, 500)).toEqual({ x:334, y:459, direction:-1 });
  });

  it('should calculate mirrored cannonball launch vectors', () => {
    const shotSource = scriptContent.match(/function getCannonShot\([\s\S]*?\n\}/)?.[0];
    expect(shotSource).toBeTruthy();
    const getCannonShot = new Function(`
      const CANNON_SHOT_SPEED = 14;
      ${shotSource}
      return getCannonShot;
    `)();
    const right = getCannonShot({ x:100, y:120 }, 1);
    const left = getCannonShot({ x:290, y:120 }, -1);

    expect(right.direction).toBe(1);
    expect(left.direction).toBe(-1);
    expect(right.muzzle.x).toBeCloseTo(153.74, 2);
    expect(left.muzzle.x).toBeCloseTo(236.26, 2);
    expect(right.muzzle.y).toBeCloseTo(left.muzzle.y, 5);
    expect(right.velocity.x).toBeCloseTo(-left.velocity.x, 5);
    expect(right.velocity.y).toBeCloseTo(left.velocity.y, 5);
  });

  it('should place one reusable launcher and fire dynamic cannonballs on repeat taps', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const CANNON_WIDTH'),
      scriptContent.indexOf('function isRelayableBody(body)')
    );
    expect(source).toContain("label:'cannon'");
    expect(source).toContain("render:{ type:'cannon'");
    expect(source).toContain('body.cannonDirection = placement.direction');
    expect(source).toContain("label:'cannonball'");
    expect(source).toContain("render:{ type:'cannonball'");
    expect(source).toContain('Body.setVelocity(ball, shot.velocity)');
    expect(source).toContain('Composite.add(world, ball)');
    expect(source).toContain('cannons.push(body)');
  });

  it('should provide touch targeting, feedback, rendering, and cleanup', () => {
    expect(document.getElementById('cannon-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('Matter.Query.point(cannons, pos)');
    expect(scriptContent).toContain('let nearestDist = 58');
    expect(scriptContent).toContain("if (tool !== 'cannon') resetCannonFeedback(true)");
    expect(scriptContent).toContain('cannons = [];');
    expect(scriptContent).toContain('cannons = cannons.filter(b => !removedBodyIds.has(b.id))');
    expect(scriptContent).toContain("case 'cannon':");
    expect(scriptContent).toContain("case 'cannonball':");
    expect(scriptContent).toContain("cannon: '#ff7043'");
  });
});

// ============================================
// BASKET TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Basket Tool', () => {
  it('should keep Basket selectable immediately before Cannon', () => {
    const basketBtn = document.querySelector('[data-tool="basket"]');
    expect(basketBtn).not.toBeNull();
    expect(basketBtn?.getAttribute('aria-label')).toContain('hop and tip');
    expect(basketBtn?.previousElementSibling?.dataset.tool).toBe('pinwheel');
    expect(basketBtn?.nextElementSibling?.dataset.tool).toBe('cannon');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'basket'");
    expect(scriptContent).toContain('placeOrTipBasketAt(pos)');
  });

  it('should clamp placement and alternate hop-tip directions', () => {
    const placementSource = scriptContent.match(/function getBasketPlacement\([\s\S]*?\n\}/)?.[0];
    const tipSource = scriptContent.match(/function getBasketTip\([\s\S]*?\n\}/)?.[0];
    expect(placementSource).toBeTruthy();
    expect(tipSource).toBeTruthy();
    const helpers = new Function(`
      const BASKET_WIDTH = 104;
      const BASKET_HEIGHT = 74;
      const BASKET_TIP_SPEED = 0.34;
      ${placementSource}
      ${tipSource}
      return { getBasketPlacement, getBasketTip };
    `)();

    expect(helpers.getBasketPlacement({ x:2, y:4 }, 390, 500)).toEqual({ x:62, y:47 });
    expect(helpers.getBasketPlacement({ x:388, y:498 }, 390, 500)).toEqual({ x:328, y:433 });
    expect(helpers.getBasketTip(1, { x:1, y:3 })).toEqual({
      angularVelocity:0.34,
      velocity:{ x:3.2, y:-4.2 },
      nextDirection:-1
    });
    expect(helpers.getBasketTip(-1, { x:-1, y:-6 })).toEqual({
      angularVelocity:-0.34,
      velocity:{ x:-3.2, y:-6 },
      nextDirection:1
    });
  });

  it('should create one open-top compound catcher and tip it on repeat taps', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const BASKET_WIDTH'),
      scriptContent.indexOf('function isRelayableBody(body)')
    );
    expect(source).toContain('parts:[bottom, left, right]');
    expect(source).toContain("label:'basket'");
    expect(source).toContain("render:{ type:'basket'");
    expect(source).toContain('body.render.offsetX = position.x - body.position.x');
    expect(source).toContain('body.basketNextDirection = 1');
    expect(source).toContain('Composite.add(world, body)');
    expect(source).toContain('baskets.push(body)');
    expect(source).toContain('Body.setAngularVelocity(existing, tip.angularVelocity)');
    expect(source).toContain('Body.setVelocity(existing, tip.velocity)');
  });

  it('should provide touch targeting, visible feedback, rendering, and cleanup', () => {
    expect(document.getElementById('basket-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('Matter.Query.point(baskets, pos)');
    expect(scriptContent).toContain('let nearestDist = 56');
    expect(scriptContent).toContain("if (tool !== 'basket') resetBasketFeedback(true)");
    expect(scriptContent).toContain('baskets = [];');
    expect(scriptContent).toContain('baskets = baskets.filter(b => !removedBodyIds.has(b.id))');
    expect(scriptContent).toContain("case 'basket':");
    expect(scriptContent).toContain("basket: '#ffb86b'");
  });
});

// ============================================
// PINWHEEL TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Pinwheel Tool', () => {
  it('should keep Pinwheel selectable immediately before Basket', () => {
    const pinwheelBtn = document.querySelector('[data-tool="pinwheel"]');
    expect(pinwheelBtn).not.toBeNull();
    expect(pinwheelBtn?.getAttribute('aria-label')).toContain('reverse its spin');
    expect(pinwheelBtn?.previousElementSibling?.dataset.tool).toBe('ramp');
    expect(pinwheelBtn?.nextElementSibling?.dataset.tool).toBe('basket');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'pinwheel'");
    expect(scriptContent).toContain('placeOrKickPinwheelAt(pos)');
  });

  it('should clamp placement and alternate equal opposite angular kicks', () => {
    const placementSource = scriptContent.match(/function getPinwheelPlacement\([\s\S]*?\n\}/)?.[0];
    const kickSource = scriptContent.match(/function getPinwheelKick\([\s\S]*?\n\}/)?.[0];
    expect(placementSource).toBeTruthy();
    expect(kickSource).toBeTruthy();
    const helpers = new Function(`
      const PINWHEEL_ARM_LENGTH = 104;
      const PINWHEEL_KICK_SPEED = 0.42;
      ${placementSource}
      ${kickSource}
      return { getPinwheelPlacement, getPinwheelKick };
    `)();

    expect(helpers.getPinwheelPlacement({ x:2, y:4 }, 390, 500)).toEqual({ x:62, y:62 });
    expect(helpers.getPinwheelPlacement({ x:388, y:498 }, 390, 500)).toEqual({ x:328, y:418 });
    expect(helpers.getPinwheelKick(1)).toEqual({ angularVelocity:0.42, nextDirection:-1 });
    expect(helpers.getPinwheelKick(-1)).toEqual({ angularVelocity:-0.42, nextDirection:1 });
  });

  it('should create one compound rotor pinned to the world and reverse it on tap', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const PINWHEEL_ARM_LENGTH'),
      scriptContent.indexOf('function isRelayableBody(body)')
    );
    expect(source).toContain('parts:[horizontal, vertical]');
    expect(source).toContain("label:'pinwheel'");
    expect(source).toContain("render:{ type:'pinwheel'");
    expect(source).toContain('const constraint = Constraint.create({');
    expect(source).toContain('pointA:{ x:position.x, y:position.y }');
    expect(source).toContain("render:{ visible:false, type:'pinwheel-pin' }");
    expect(source).toContain('Body.setAngularVelocity(existing.body, kick.angularVelocity)');
    expect(source).toContain('existing.body.pinwheelNextDirection = kick.nextDirection');
    expect(source).toContain('Composite.add(world, [assembly.body, assembly.constraint])');
    expect(source).toContain('pinwheels.push(assembly)');
  });

  it('should provide touch targeting, visible feedback, rendering, and cleanup', () => {
    expect(document.getElementById('pinwheel-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('Matter.Query.point(bodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 52');
    expect(scriptContent).toContain("if (tool !== 'pinwheel') resetPinwheelFeedback(true)");
    expect(scriptContent).toContain('pinwheels = [];');
    expect(scriptContent).toContain('pinwheels = pinwheels.filter(entry => !removedBodyIds.has(entry.body.id)');
    expect(scriptContent).toContain('prunePinwheels();');
    expect(scriptContent).toContain("case 'pinwheel':");
    expect(scriptContent).toContain("pinwheel: '#7dff7a'");
  });
});

// ============================================
// RAMP TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Ramp Tool', () => {
  it('should keep Ramp selectable immediately before Pinwheel', () => {
    const rampBtn = document.querySelector('[data-tool="ramp"]');
    expect(rampBtn).not.toBeNull();
    expect(rampBtn?.getAttribute('aria-label')).toContain('flip an existing ramp');
    expect(rampBtn?.previousElementSibling?.dataset.tool).toBe('web');
    expect(rampBtn?.nextElementSibling?.dataset.tool).toBe('pinwheel');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'ramp'");
    expect(scriptContent).toContain('placeOrFlipRampAt(pos)');
  });

  it('should build mirrored triangular slopes and clamp placement inside the canvas', () => {
    const verticesSource = scriptContent.match(/function getRampVertices\([\s\S]*?\n\}/)?.[0];
    const placementSource = scriptContent.match(/function getRampPlacement\([\s\S]*?\n\}/)?.[0];
    expect(verticesSource).toBeTruthy();
    expect(placementSource).toBeTruthy();
    const helpers = new Function(`
      const RAMP_WIDTH = 112;
      const RAMP_HEIGHT = 58;
      ${verticesSource}
      ${placementSource}
      return { getRampVertices, getRampPlacement };
    `)();

    expect(helpers.getRampVertices(1)).toEqual([
      { x:-56, y:29 }, { x:56, y:29 }, { x:56, y:-29 }
    ]);
    expect(helpers.getRampVertices(-1)).toEqual([
      { x:-56, y:-29 }, { x:-56, y:29 }, { x:56, y:29 }
    ]);
    expect(helpers.getRampPlacement({ x:4, y:8 }, 390, 500)).toEqual({ x:66, y:39 });
    expect(helpers.getRampPlacement({ x:386, y:496 }, 390, 500)).toEqual({ x:324, y:441 });
  });

  it('should create a real static physics ramp and replace it with the opposite slope on tap', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const RAMP_WIDTH'),
      scriptContent.indexOf('function isRelayableBody(body)')
    );
    expect(source).toContain('Bodies.fromVertices(position.x, position.y, getRampVertices(direction)');
    expect(source).toContain('isStatic:true');
    expect(source).toContain("label:'ramp'");
    expect(source).toContain('body.rampDirection = direction');
    expect(source).toContain('ramps.push(body)');
    expect(source).toContain('const direction = existing.rampDirection === -1 ? 1 : -1');
    expect(source).toContain('Composite.remove(world, existing, true)');
    expect(source).toContain('Composite.add(world, replacement)');
    expect(source).toContain('ramps[index] = replacement');
  });

  it('should provide touch-friendly targeting, visible feedback, rendering, and cleanup', () => {
    expect(document.getElementById('ramp-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('Matter.Query.point(ramps, pos)');
    expect(scriptContent).toContain('let nearestDist = 50');
    expect(scriptContent).toContain("if (tool !== 'ramp') resetRampFeedback(true)");
    expect(scriptContent).toContain('ramps = [];');
    expect(scriptContent).toContain('ramps = ramps.filter(b => !removedBodyIds.has(b.id))');
    expect(scriptContent).toContain("case 'ramp':");
    expect(scriptContent).toContain("ramp: '#ffe66d'");
  });
});

// ============================================
// WEB TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Web Tool', () => {
  it('should expose Web as the final selectable toolbar tool', () => {
    const webBtn = document.querySelector('[data-tool="web"]');
    expect(webBtn).not.toBeNull();
    expect(webBtn?.getAttribute('aria-label')).toContain('sticky web trap');
    expect(webBtn?.previousElementSibling?.dataset.tool).toBe('mirror');
    expect(webBtn?.nextElementSibling?.dataset.tool).toBe('ramp');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'web'");
    expect(scriptContent).toContain('placeOrReleaseWebAt(pos)');
  });

  it('should convert the collision point into stable local anchors for both bodies', () => {
    const localSource = scriptContent.match(/function getWebLocalPoint\([\s\S]*?\n\}/)?.[0];
    const attachmentSource = scriptContent.match(/function getWebAttachmentPoints\([\s\S]*?\n\}/)?.[0];
    expect(localSource).toBeTruthy();
    expect(attachmentSource).toBeTruthy();
    const getWebAttachmentPoints = new Function(`${localSource}; ${attachmentSource}; return getWebAttachmentPoints;`)();

    const points = getWebAttachmentPoints(
      { position:{ x:100, y:200 }, angle:0 },
      { position:{ x:120, y:170 }, angle:Math.PI / 2 },
      { x:110, y:190 }
    );
    expect(points.pointA).toEqual({ x:10, y:-10 });
    expect(points.pointB.x).toBeCloseTo(20);
    expect(points.pointB.y).toBeCloseTo(10);
  });

  it('should place a static trap and create one capped, collision-triggered physical attachment', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('const WEB_WIDTH'),
      scriptContent.indexOf('function isRelayableBody(body)')
    );
    expect(source).toContain('const WEB_MAX_CAPTURES = 3');
    expect(source).toContain("label:'web-trap'");
    expect(source).toContain('isStatic:true');
    expect(source).toContain('webTraps.push({ body, attachments:[] })');
    expect(source).toContain('function attachBodyToWeb(');
    expect(source).toContain('entry.attachments.length >= WEB_MAX_CAPTURES');
    expect(source).toContain('candidate.attachments.some(attachment => attachment.body === capturedBody)');
    expect(source).toContain('const constraint = Constraint.create({');
    expect(source).toContain("render:{ type:'web-attachment' }");
    expect(scriptContent).toContain('attachBodyToWeb(webBody, capturedBody, contact)');
  });

  it('should release captures on pad tap and clean state for Snip, Eraser, Clear, and tool changes', () => {
    expect(document.getElementById('web-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('if (existing) return { released:releaseWebTrap(existing), body:existing.body }');
    expect(scriptContent).toContain("if (tool !== 'web') resetWebFeedback(true)");
    expect(scriptContent).toContain('webTraps = [];');
    expect(scriptContent).toContain('entry.attachments = entry.attachments.filter(attachment => attachment.constraint !== constraint)');
    expect(scriptContent.match(/pruneWebTraps\(\)/g)?.length).toBeGreaterThanOrEqual(4);
    expect(scriptContent).toContain("case 'web-trap':");
    expect(scriptContent).toContain("c.render?.type === 'web-attachment'");
    expect(scriptContent).toContain("web: '#f58cff'");
  });
});

// ============================================
// MIRROR TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Mirror Tool', () => {
  it('should expose Mirror as the final selectable toolbar tool', () => {
    const mirrorBtn = document.querySelector('[data-tool="mirror"]');
    expect(mirrorBtn).not.toBeNull();
    expect(mirrorBtn?.getAttribute('aria-label')).toContain('canvas centerline');
    expect(mirrorBtn?.previousElementSibling?.dataset.tool).toBe('stack');
    expect(mirrorBtn?.nextElementSibling?.dataset.tool).toBe('web');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'mirror'");
    expect(scriptContent).toContain('mirrorBodyAt(pos)');
  });

  it('should reflect position, horizontal motion, orientation, and spin across the centerline', () => {
    const source = scriptContent.match(/function getMirroredTransform\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getMirroredTransform = new Function(`${source}; return getMirroredTransform;`)();
    const bounds = { min:{ x:70, y:90 }, max:{ x:130, y:130 } };

    expect(getMirroredTransform(
      { x:100, y:110 }, { x:8, y:-3 }, 0.4, 0.25, bounds, 600
    )).toEqual({
      position:{ x:500, y:110 },
      velocity:{ x:-8, y:-3 },
      angle:-0.4,
      angularVelocity:-0.25
    });
    expect(getMirroredTransform(
      { x:570, y:110 }, { x:-2, y:5 }, -0.3, -0.2, bounds, 600
    ).position).toEqual({ x:40, y:110 });
  });

  it('should use touch-friendly standalone targeting and apply only the mirrored transform', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isMirrorableBody(body)'),
      scriptContent.indexOf('const WEB_WIDTH')
    );
    expect(source).toContain("body.label === 'wall'");
    expect(source).toContain("body.label === 'chain-link'");
    expect(source).toContain('Composite.allConstraints(world).some');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Body.setPosition(target, transform.position)');
    expect(source).toContain('Body.setVelocity(target, transform.velocity)');
    expect(source).toContain('Body.setAngle(target, transform.angle)');
    expect(source).toContain('Body.setAngularVelocity(target, transform.angularVelocity)');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
  });

  it('should provide visible status and clean transient state on tool change, Eraser, and Clear', () => {
    expect(document.getElementById('mirror-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("if (tool !== 'mirror') resetMirrorFeedback(true)");
    expect(scriptContent).toContain('if (mirrorFlash && removedBodyIds.has(mirrorFlash.bodyId)) mirrorFlash = null');
    expect(scriptContent.match(/resetMirrorFeedback\(true\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(scriptContent).toContain('function drawMirrorFlash(timestamp)');
    expect(scriptContent).toContain('drawMirrorFlash(timestamp)');
    expect(scriptContent).toContain("mirror: '#67e8ff'");
  });
});

// ============================================
// STACK TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Stack Tool', () => {
  it('should keep Stack selectable immediately before Mirror', () => {
    const stackBtn = document.querySelector('[data-tool="stack"]');
    expect(stackBtn).not.toBeNull();
    expect(stackBtn?.getAttribute('aria-label')).toContain('neatly on top');
    expect(stackBtn?.previousElementSibling?.dataset.tool).toBe('tether');
    expect(stackBtn?.nextElementSibling?.dataset.tool).toBe('mirror');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'stack'");
    expect(scriptContent).toContain('stackBodiesAt(pos)');
  });

  it('should calculate a centered, canvas-safe position above the selected base', () => {
    const source = scriptContent.match(/function getStackPosition\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getStackPosition = new Function(`${source}; return getStackPosition;`)();

    const sourceBounds = { min:{ x:10, y:20 }, max:{ x:50, y:60 } };
    const targetBounds = { min:{ x:170, y:200 }, max:{ x:230, y:240 } };
    expect(getStackPosition(sourceBounds, targetBounds, 600, 500)).toEqual({ x:200, y:176 });
    expect(getStackPosition(sourceBounds, { min:{ x:-10, y:200 }, max:{ x:20, y:240 } }, 600, 500)).toEqual({ x:30, y:176 });
    expect(getStackPosition(sourceBounds, { min:{ x:170, y:40 }, max:{ x:230, y:80 } }, 600, 500)).toBeNull();
  });

  it('should select with touch-friendly targeting and move only the standalone source', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isStackSourceBody(body)'),
      scriptContent.indexOf('function isMirrorableBody(body)')
    );
    expect(source).toContain("body.label === 'wall'");
    expect(source).toContain('body.isStatic');
    expect(source).toContain('Composite.allConstraints(world).some');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Body.setPosition(source, destination)');
    expect(source).toContain('Body.setVelocity(source, inheritedVelocity)');
    expect(source).toContain('Body.setAngularVelocity(source, 0)');
    expect(source).not.toContain('Body.setPosition(target');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
  });

  it('should preserve a blocked selection and clean selection or feedback on cancellation, tool change, Eraser, and Clear', () => {
    expect(document.getElementById('stack-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("return 'blocked'");
    expect(scriptContent).toContain("return 'cancelled'");
    expect(scriptContent).toContain("return 'stacked'");
    expect(scriptContent).toContain("if (tool !== 'stack') resetStackSelection(true)");
    expect(scriptContent).toContain('if (stackFirstBody && removedBodyIds.has(stackFirstBody.id)) resetStackSelection(true)');
    expect(scriptContent.match(/resetStackSelection\(true\)/g)?.length).toBeGreaterThanOrEqual(3);
    expect(scriptContent).toContain('function drawStackMarker(timestamp)');
    expect(scriptContent).toContain('drawStackMarker(timestamp)');
    expect(scriptContent).toContain("stack: '#70ffb4'");
  });
});

// ============================================
// TWIST TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Twist Tool', () => {
  it('should keep Twist selectable immediately before Lift', () => {
    const twistBtn = document.querySelector('[data-tool="twist"]');
    expect(twistBtn).not.toBeNull();
    expect(twistBtn?.getAttribute('aria-label')).toContain('one-shot angular kick');
    expect(twistBtn?.nextElementSibling?.dataset.tool).toBe('lift');
    expect(twistBtn?.previousElementSibling?.dataset.tool).toBe('charge');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'twist'");
    expect(scriptContent).toContain('twistBodyAt(pos)');
  });

  it('should add a directional angular kick and clamp runaway spin', () => {
    const source = scriptContent.match(/function getTwistedAngularVelocity\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getTwistedAngularVelocity = new Function(`const TWIST_KICK = 0.32; const TWIST_MAX_SPEED = 0.6; ${source}; return getTwistedAngularVelocity;`)();

    expect(getTwistedAngularVelocity(0, 1)).toBeCloseTo(0.32);
    expect(getTwistedAngularVelocity(0, -1)).toBeCloseTo(-0.32);
    expect(getTwistedAngularVelocity(0.2, -1)).toBeCloseTo(-0.12);
    expect(getTwistedAngularVelocity(0.5, 1)).toBe(0.6);
    expect(getTwistedAngularVelocity(-0.5, -1)).toBe(-0.6);
    expect(getTwistedAngularVelocity(Number.NaN, 1)).toBeCloseTo(0.32);
  });

  it('should reverse direction when the selected Twist button is reselected', () => {
    expect(scriptContent).toContain("tool === 'twist' && currentTool === 'twist'");
    expect(scriptContent).toContain('twistDirection *= -1');
    expect(scriptContent).toContain("btn.querySelector('.twist-label').textContent = clockwise ? 'TWIST CW' : 'TWIST CCW'");
    expect(scriptContent).toContain("if (tool === 'twist')");
    expect(scriptContent).toContain('twistDirection = 1');
  });

  it('should target one touch-friendly dynamic part without translating it', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isTwistableBody(body)'),
      scriptContent.indexOf('function getPunchImpulse')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Body.setAngularVelocity(target, nextVelocity)');
    expect(source).toContain('getTwistedAngularVelocity(target.angularVelocity, twistDirection)');
    expect(source).not.toContain('Body.setPosition(target');
    expect(source).not.toContain('Body.setVelocity(target');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
  });

  it('should render feedback and reset transient state cleanly', () => {
    expect(document.getElementById('twist-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('twistFlash = { body:target, direction:twistDirection, startedAt:performance.now() }');
    expect(scriptContent).toContain('function drawTwistFlash(timestamp)');
    expect(scriptContent).toContain('drawTwistFlash(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'twist') resetTwistTool(true)");
    expect(scriptContent.match(/resetTwistTool\(true\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(scriptContent).toContain("twist: '#ffcf40'");
  });
});

// ============================================
// LIFT TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Lift Tool', () => {
  it('should keep Lift selectable immediately before Orbit', () => {
    const liftBtn = document.querySelector('[data-tool="lift"]');
    expect(liftBtn).not.toBeNull();
    expect(liftBtn?.getAttribute('aria-label')).toContain('inverted local gravity');
    expect(liftBtn?.nextElementSibling?.dataset.tool).toBe('orbit');
    expect(liftBtn?.previousElementSibling?.dataset.tool).toBe('twist');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'lift'");
    expect(scriptContent).toContain('toggleLiftAt(pos)');
  });

  it('should calculate a mass-scaled force that inverts the current scene gravity', () => {
    const source = scriptContent.match(/function getLiftForce\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getLiftForce = new Function(`${source}; return getLiftForce;`)();

    expect(getLiftForce({ mass:2 }, { x:0, y:1 }, 0.001)).toEqual({ x:-0, y:-0.004 });
    expect(getLiftForce({ mass:4 }, { x:-1, y:0 }, 0.001)).toEqual({ x:0.008, y:-0 });
    expect(getLiftForce({ mass:3 }, { x:0, y:-0.5 }, 0.002)).toEqual({ x:-0, y:0.006 });
    expect(getLiftForce({ mass:Number.POSITIVE_INFINITY }, { x:0, y:1 }, 0.001)).toEqual({ x:-0, y:-0 });
  });

  it('should toggle one touch-friendly dynamic part without moving or replacing it', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isLiftableBody(body)'),
      scriptContent.indexOf('function getPunchImpulse')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('liftedBodies.add(target)');
    expect(source).toContain('liftedBodies.delete(target)');
    expect(source).toContain('target.isLifted = true');
    expect(source).not.toContain('Body.setPosition(target');
    expect(source).not.toContain('Body.setVelocity(target');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
  });

  it('should remain connected, supersede Float, and apply persistent counter-gravity', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isLiftableBody(body)'),
      scriptContent.indexOf('function getPunchImpulse')
    );
    expect(source).not.toContain('Composite.allConstraints(world).some');
    expect(source).toContain('target.isFloating = false');
    expect(scriptContent).toContain('if (target.isFloating && liftedBodies.has(target))');
    expect(scriptContent).toContain('function applyLiftForces()');
    expect(scriptContent).toContain('Body.applyForce(body, body.position, getLiftForce(body, engine.gravity, engine.gravity.scale))');
    expect(scriptContent).toMatch(/applyLiftForces\(\);[\s\S]*Engine\.update\(engine/);
  });

  it('should render gravity-aware feedback and clean tracked state', () => {
    expect(document.getElementById('lift-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("showLiftFeedback(enabled)");
    expect(scriptContent).toContain('function drawLiftMarkers(timestamp)');
    expect(scriptContent).toContain('const liftAngle = gravityMagnitude > 0.001 ? Math.atan2(-gy, -gx) : -Math.PI / 2');
    expect(scriptContent).toContain('drawLiftMarkers(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'lift') resetLiftFeedback(true)");
    expect(scriptContent).toContain('liftedBodies.clear()');
    expect(scriptContent.match(/liftedBodies\.delete\(/g)?.length).toBeGreaterThanOrEqual(6);
    expect(scriptContent).toContain("lift: '#9d7cff'");
  });
});

// ============================================
// ORBIT TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Orbit Tool', () => {
  it('should keep Orbit selectable immediately before Weld', () => {
    const orbitBtn = document.querySelector('[data-tool="orbit"]');
    expect(orbitBtn).not.toBeNull();
    expect(orbitBtn?.getAttribute('aria-label')).toContain('persistent orbit');
    expect(orbitBtn?.nextElementSibling?.dataset.tool).toBe('weld');
    expect(orbitBtn?.previousElementSibling?.dataset.tool).toBe('lift');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'orbit'");
    expect(scriptContent).toContain('orbitBodyAt(pos)');
  });

  it('should calculate mass-scaled centripetal, tangential, and gravity-canceling force', () => {
    const speedSource = scriptContent.match(/function getOrbitTargetSpeed\([\s\S]*?\n\}/)?.[0];
    const forceSource = scriptContent.match(/function getOrbitForce\([\s\S]*?\n\}/)?.[0];
    expect(speedSource).toBeTruthy();
    expect(forceSource).toBeTruthy();
    const getOrbitForce = new Function(`
      const ORBIT_MIN_RADIUS = 70;
      const ORBIT_STEP_SQUARED = (1000 / 60) ** 2;
      ${speedSource}
      ${forceSource}
      return getOrbitForce;
    `)();
    const body = { mass:2, position:{ x:100, y:0 }, velocity:{ x:0, y:5 } };
    const orbit = { center:{ x:0, y:0 }, radius:100, direction:1 };
    const clockwise = getOrbitForce(body, orbit, { x:0, y:0 }, 0.001);
    const counterClockwise = getOrbitForce(body, { ...orbit, direction:-1 }, { x:0, y:0 }, 0.001);
    const heavy = getOrbitForce({ ...body, mass:4 }, orbit, { x:0, y:0 }, 0.001);

    expect(clockwise.x).toBeLessThan(0);
    expect(clockwise.y).toBeGreaterThan(0);
    expect(counterClockwise.y).toBeLessThan(0);
    expect(heavy.x).toBeCloseTo(clockwise.x * 2);
    expect(heavy.y).toBeCloseTo(clockwise.y * 2);
  });

  it('should select one touch-friendly dynamic part and lock a remote center', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isOrbitableBody(body)'),
      scriptContent.indexOf('function getPunchImpulse')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isFragment && !body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('if (rawRadius < ORBIT_MIN_RADIUS)');
    expect(source).toContain('const radius = Math.min(ORBIT_MAX_RADIUS, rawRadius)');
    expect(source).toContain('orbitingBodies.set(body, { center, radius, direction })');
    expect(source).toContain('Body.setVelocity(body, { x:tangent.x * targetSpeed, y:tangent.y * targetSpeed })');
    expect(source).not.toContain('Body.setPosition(');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
  });

  it('should apply persistent guidance, render its path, and clean state', () => {
    expect(document.getElementById('orbit-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('let orbitingBodies = new Map()');
    expect(scriptContent).toContain('function applyOrbitForces()');
    expect(scriptContent).toContain('Body.applyForce(body, body.position, getOrbitForce(body, orbit, engine.gravity, engine.gravity.scale))');
    expect(scriptContent).toMatch(/applyOrbitForces\(\);[\s\S]*Engine\.update\(engine/);
    expect(scriptContent).toContain('function drawOrbitMarkers(timestamp)');
    expect(scriptContent).toContain('drawOrbitMarkers(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'orbit') resetOrbitSelection(true)");
    expect(scriptContent).toContain('orbitingBodies.clear()');
    expect(scriptContent.match(/orbitingBodies\.delete\(/g)?.length).toBeGreaterThanOrEqual(6);
    expect(scriptContent).toContain("orbit: '#54f7ff'");
  });
});

// ============================================
// WELD TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Weld Tool', () => {
  it('should keep Weld selectable immediately before Tether', () => {
    const weldBtn = document.querySelector('[data-tool="weld"]');
    expect(weldBtn).not.toBeNull();
    expect(weldBtn?.getAttribute('aria-label')).toContain('rigid assembly');
    expect(weldBtn?.nextElementSibling?.dataset.tool).toBe('tether');
    expect(weldBtn?.previousElementSibling?.dataset.tool).toBe('orbit');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'weld'");
    expect(scriptContent).toContain('weldBodiesAt(pos)');
  });

  it('should converge relative rotation while preserving shared spin', () => {
    const normalizeSource = scriptContent.match(/function normalizeWeldAngle\([\s\S]*?\n\}/)?.[0];
    const velocitySource = scriptContent.match(/function getWeldAngularVelocities\([\s\S]*?\n\}/)?.[0];
    expect(normalizeSource).toBeTruthy();
    expect(velocitySource).toBeTruthy();
    const getWeldAngularVelocities = new Function(`${normalizeSource}\n${velocitySource}; return getWeldAngularVelocities;`)();

    const balanced = getWeldAngularVelocities(
      { angle:0, angularVelocity:0.4, inertia:2, isStatic:false },
      { angle:0.4, angularVelocity:-0.2, inertia:2, isStatic:false },
      0
    );
    expect(balanced.a).toBeGreaterThan(balanced.b);
    expect((balanced.a + balanced.b) / 2).toBeCloseTo(0.1);
    expect(balanced.angleError).toBeCloseTo(0.4);

    const anchored = getWeldAngularVelocities(
      { angle:0, angularVelocity:0, inertia:Infinity, isStatic:true },
      { angle:-0.3, angularVelocity:0.5, inertia:2, isStatic:false },
      0
    );
    expect(anchored.b).toBeGreaterThan(0);
    expect(anchored.b).toBeLessThanOrEqual(0.22);
  });

  it('should create one touch-friendly rigid seam that preserves the tapped distance', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isWeldableBody(body)'),
      scriptContent.indexOf('const SPRING_REST_RATIO')
    );
    expect(source).toContain("body.label === 'wall'");
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('pointA:first.point');
    expect(source).toContain('pointB');
    expect(source).toContain('const seamLength = getWeldSeamLength(first.body, first.point, hit.point)');
    expect(source).toContain('length:seamLength');
    expect(source).toContain('stiffness:0.96');
    expect(source).toContain("render:{ type:'weld' }");
    expect(source).toContain('angleOffset:normalizeWeldAngle(hit.body.angle - first.body.angle)');
    expect(source).toContain('welds.push(weld)');
  });

  it('should continuously lock rotation without replacing either body', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function applyWeldLocks()'),
      scriptContent.indexOf('const TETHER_REST_RATIO')
    );
    expect(source).toContain('getWeldAngularVelocities(weld.bodyA, weld.bodyB, weld.angleOffset)');
    expect(source).toContain('Body.setAngularVelocity(weld.bodyA, next.a)');
    expect(source).toContain('Body.setAngularVelocity(weld.bodyB, next.b)');
    expect(source).not.toContain('Body.setPosition(');
    expect(source).not.toContain('Composite.remove(world');
    expect(scriptContent).toMatch(/applyWeldLocks\(\);[\s\S]*Engine\.update\(engine/);
  });

  it('should render selection and seam feedback and clean tracked state', () => {
    expect(document.getElementById('weld-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawWeldMarker(timestamp)');
    expect(scriptContent).toContain('drawWeldMarker(timestamp)');
    expect(scriptContent).toContain("c.render?.type === 'weld'");
    expect(scriptContent).toContain("if (tool !== 'weld') resetWeldSelection(true)");
    expect(scriptContent).toContain('welds = welds.filter(weld => weld.constraint !== constraint)');
    expect(scriptContent).toContain('welds = []');
    expect(scriptContent).toContain("weld: '#ffb347'");
  });
});

// ============================================
// TETHER TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Tether Tool', () => {
  it('should keep Tether selectable immediately before Stack', () => {
    const tetherBtn = document.querySelector('[data-tool="tether"]');
    expect(tetherBtn).not.toBeNull();
    expect(tetherBtn?.getAttribute('aria-label')).toContain('elastic cord');
    expect(tetherBtn?.nextElementSibling?.dataset.tool).toBe('stack');
    expect(tetherBtn?.previousElementSibling?.dataset.tool).toBe('weld');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'tether'");
    expect(scriptContent).toContain('tetherBodyAt(pos)');
  });

  it('should calculate a shortened but safely bounded elastic rest length', () => {
    const source = scriptContent.match(/function getTetherRestLength\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getTetherRestLength = new Function(`
      const TETHER_REST_RATIO = 0.64;
      const TETHER_MIN_LENGTH = 42;
      const TETHER_MAX_LENGTH = 260;
      ${source}
      return getTetherRestLength;
    `)();

    expect(getTetherRestLength(40)).toBe(42);
    expect(getTetherRestLength(100)).toBe(64);
    expect(getTetherRestLength(500)).toBe(260);
  });

  it('should select one touch-friendly dynamic part and connect it to a remote world point', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isTetherableBody(body)'),
      scriptContent.indexOf('const SPRING_REST_RATIO')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isFragment');
    expect(source).toContain('!body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('if (distance < TETHER_MIN_ANCHOR_DISTANCE)');
    expect(source).toContain('pointA:anchor');
    expect(source).toContain('bodyB:selected.body');
    expect(source).toContain('pointB:selected.point');
    expect(source).toContain('length:getTetherRestLength(distance)');
    expect(source).toContain('stiffness:0.018');
    expect(source).toContain("render:{ visible:true, type:'tether' }");
    expect(source).toContain('tethers.push(tether)');
  });

  it('should release by tapping the tethered part and remain cuttable with Snip', () => {
    expect(scriptContent).toContain('const existing = getTetherForBody(hit.body)');
    expect(scriptContent).toContain('Composite.remove(world, existing.constraint, true)');
    expect(scriptContent).toContain("showTetherFeedback('TETHER RELEASED', '#65f7ff')");
    expect(scriptContent).toContain('(constraint.bodyA || constraint.bodyB)');
    expect(scriptContent).toContain('tethers = tethers.filter(tether => tether.constraint !== constraint)');
  });

  it('should render persistent cord feedback and clean every tracked state path', () => {
    expect(document.getElementById('tether-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawTethers(timestamp)');
    expect(scriptContent).toContain('drawTethers(timestamp)');
    expect(scriptContent).toContain("ctx.strokeStyle = '#ff7ad9'");
    expect(scriptContent).toContain("if (tool !== 'tether') resetTetherSelection(true)");
    expect(scriptContent).toContain('function pruneTethers()');
    expect(scriptContent).toContain('pruneTethers()');
    expect(scriptContent).toContain('tethers = tethers.filter(tether => !constraintsToRemove.has(tether.constraint))');
    expect(scriptContent).toContain('tethers = []');
    expect(scriptContent).toContain("tether: '#ff7ad9'");
  });
});

// ============================================
// CHARGE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Charge Tool', () => {
  it('should keep Charge selectable immediately before Twist', () => {
    const chargeBtn = document.querySelector('[data-tool="charge"]');
    expect(chargeBtn).not.toBeNull();
    expect(chargeBtn?.getAttribute('aria-label')).toContain('positive, negative, and neutral');
    expect(chargeBtn?.nextElementSibling?.dataset.tool).toBe('twist');
    expect(chargeBtn?.previousElementSibling?.dataset.tool).toBe('gyro');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'charge'");
    expect(scriptContent).toContain('cycleChargeAt(pos)');
  });

  it('should cycle positive, negative, and neutral charge', () => {
    const source = scriptContent.match(/function getNextChargeState\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getNextChargeState = new Function(`${source}; return getNextChargeState;`)();

    expect(getNextChargeState()).toBe(1);
    expect(getNextChargeState(1)).toBe(-1);
    expect(getNextChargeState(-1)).toBe(0);
    expect(getNextChargeState(0)).toBe(1);
  });

  it('should attract opposite charges, repel equal charges, and fade with distance', () => {
    const source = scriptContent.match(/function getChargePairForce\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getChargePairForce = new Function(`const CHARGE_MIN_DISTANCE = 16; const CHARGE_RANGE = 240; ${source}; return getChargePairForce;`)();

    const attract = getChargePairForce(1, -1, 100, 0, 100);
    const repel = getChargePairForce(1, 1, 100, 0, 100);
    expect(attract).toMatchObject({ interaction:'attract' });
    expect(attract?.x).toBeGreaterThan(0);
    expect(repel).toMatchObject({ interaction:'repel' });
    expect(repel?.x).toBeLessThan(0);
    expect(getChargePairForce(-1, -1, 0, 100, 100)?.y).toBeLessThan(0);
    expect(getChargePairForce(1, -1, 60, 0, 60)?.strength).toBeGreaterThan(attract?.strength);
    expect(getChargePairForce(1, -1, 240, 0, 240)).toBeNull();
    expect(getChargePairForce(0, -1, 100, 0, 100)).toBeNull();
  });

  it('should target one touch-friendly dynamic part and store charge on the body', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isChargeableBody(body)'),
      scriptContent.indexOf('function applyChargeForces()')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('target.electricCharge = nextCharge');
    expect(source).toContain('delete target.electricCharge');
    expect(source).not.toContain('Body.setPosition(target');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
  });

  it('should apply balanced pair forces, render polarity, and reset feedback cleanly', () => {
    expect(document.getElementById('charge-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function applyChargeForces()');
    expect(scriptContent).toContain('Body.applyForce(bodyA, bodyA.position, { x:force.x, y:force.y })');
    expect(scriptContent).toContain('Body.applyForce(bodyB, bodyB.position, { x:-force.x, y:-force.y })');
    expect(scriptContent).toMatch(/applyChargeForces\(\);[\s\S]*Engine\.update\(engine/);
    expect(scriptContent).toContain('function drawChargeMarkers(timestamp)');
    expect(scriptContent).toContain('drawChargeMarkers(timestamp)');
    expect(scriptContent).toContain("fillText(positive ? '+' : '−'");
    expect(scriptContent).toContain("if (tool !== 'charge') resetChargeFeedback(true)");
    expect(scriptContent.match(/resetChargeFeedback\(true\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(scriptContent).toContain('if (source.electricCharge) clone.electricCharge = source.electricCharge');
    expect(scriptContent).toContain("charge: '#ff4fd8'");
  });
});

// ============================================
// GYRO TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Gyro Tool', () => {
  it('should keep Gyro selectable immediately before Charge', () => {
    const gyroBtn = document.querySelector('[data-tool="gyro"]');
    expect(gyroBtn).not.toBeNull();
    expect(gyroBtn?.getAttribute('aria-label')).toContain('self-leveling gyroscope');
    expect(gyroBtn?.nextElementSibling?.dataset.tool).toBe('charge');
    expect(gyroBtn?.previousElementSibling?.dataset.tool).toBe('phase');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'gyro'");
    expect(scriptContent).toContain('toggleGyroAt(pos)');
  });

  it('should choose the nearest stable quarter-turn', () => {
    const source = scriptContent.match(/function getGyroTargetAngle\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getGyroTargetAngle = new Function(`${source}; return getGyroTargetAngle;`)();

    expect(getGyroTargetAngle(0.2)).toBe(0);
    expect(getGyroTargetAngle(1.2)).toBeCloseTo(Math.PI / 2);
    expect(getGyroTargetAngle(-1.4)).toBeCloseTo(-Math.PI / 2);
    expect(getGyroTargetAngle(8)).toBeCloseTo(Math.PI / 2);
    expect(getGyroTargetAngle(Number.NaN)).toBe(0);
  });

  it('should steer toward level with a capped angular velocity and settle cleanly', () => {
    const source = scriptContent.match(/function getGyroAngularVelocity\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getGyroAngularVelocity = new Function(`${source}; return getGyroAngularVelocity;`)();

    expect(getGyroAngularVelocity(0.5, 0)).toBeLessThan(0);
    expect(getGyroAngularVelocity(-0.5, 0)).toBeGreaterThan(0);
    expect(getGyroAngularVelocity(2, 0)).toBe(-0.14);
    expect(getGyroAngularVelocity(-2, 0)).toBe(0.14);
    expect(getGyroAngularVelocity(0.003, 0)).toBe(0);
  });

  it('should toggle one touch-friendly dynamic part without moving or replacing it', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isGyroableBody(body)'),
      scriptContent.indexOf('function getPunchImpulse')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('gyroBodies.set(target, targetAngle)');
    expect(source).toContain('gyroBodies.delete(target)');
    expect(source).toContain('target.isGyro = true');
    expect(source).not.toContain('Body.setPosition(target');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
  });

  it('should continuously stabilize, render persistent feedback, and clean tracked state', () => {
    expect(document.getElementById('gyro-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function applyGyroStabilizers()');
    expect(scriptContent).toContain('Body.setAngularVelocity(body, getGyroAngularVelocity(body.angle, targetAngle))');
    expect(scriptContent).toMatch(/applyGyroStabilizers\(\);[\s\S]*Engine\.update\(engine/);
    expect(scriptContent).toContain('function drawGyroMarkers(timestamp)');
    expect(scriptContent).toContain('drawGyroMarkers(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'gyro') resetGyroFeedback(true)");
    expect(scriptContent).toContain('gyroBodies.clear()');
    expect(scriptContent.match(/gyroBodies\.delete\(/g)?.length).toBeGreaterThanOrEqual(6);
    expect(scriptContent).toContain("gyro: '#c8ff3d'");
  });
});

// ============================================
// PHASE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Phase Tool', () => {
  it('should keep Phase selectable immediately before Gyro', () => {
    const phaseBtn = document.querySelector('[data-tool="phase"]');
    expect(phaseBtn).not.toBeNull();
    expect(phaseBtn?.getAttribute('aria-label')).toContain('collision-free phasing');
    expect(phaseBtn?.nextElementSibling?.dataset.tool).toBe('gyro');
    expect(phaseBtn?.previousElementSibling?.dataset.tool).toBe('thruster');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'phase'");
    expect(scriptContent).toContain('togglePhaseAt(pos)');
  });

  it('should disable every collision and restore the original filter', () => {
    const source = scriptContent.match(/function getPhasedCollisionFilter\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getPhasedCollisionFilter = new Function(`${source}; return getPhasedCollisionFilter;`)();
    const original = { category:4, mask:0x0007, group:-2 };

    expect(getPhasedCollisionFilter(original, true)).toEqual({ category:4, mask:0, group:0 });
    expect(getPhasedCollisionFilter(original, false)).toEqual(original);
    expect(original).toEqual({ category:4, mask:0x0007, group:-2 });
  });

  it('should toggle one touch-friendly dynamic part without moving or replacing it', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isPhaseableBody(body)'),
      scriptContent.indexOf('function getPunchImpulse')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('phaseBodies.set(target, { ...target.collisionFilter })');
    expect(source).toContain('phaseBodies.delete(target)');
    expect(source).toContain('target.isPhased = true');
    expect(source).not.toContain('Body.setPosition(target');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
  });

  it('should render persistent feedback and clean tracked state', () => {
    expect(document.getElementById('phase-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("showPhaseFeedback(enabled)");
    expect(scriptContent).toContain('function drawPhaseMarkers(timestamp)');
    expect(scriptContent).toContain('drawPhaseMarkers(timestamp)');
    expect(scriptContent).toContain('if (b.isPhased) ctx.globalAlpha = 0.42');
    expect(scriptContent).toContain("if (tool !== 'phase') resetPhaseFeedback(true)");
    expect(scriptContent).toContain('phaseBodies.clear()');
    expect(scriptContent.match(/phaseBodies\.delete\(/g)?.length).toBeGreaterThanOrEqual(5);
    expect(scriptContent).toContain("phase: '#d47cff'");
  });
});

// ============================================
// THRUSTER TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Thruster Tool', () => {
  it('should keep Thruster selectable immediately before Phase', () => {
    const thrusterBtn = document.querySelector('[data-tool="thruster"]');
    expect(thrusterBtn).not.toBeNull();
    expect(thrusterBtn?.getAttribute('aria-label')).toContain('body-facing thruster');
    expect(thrusterBtn?.nextElementSibling?.dataset.tool).toBe('phase');
    expect(thrusterBtn?.previousElementSibling?.dataset.tool).toBe('brake');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'thruster'");
    expect(scriptContent).toContain('toggleThrusterAt(pos)');
  });

  it('should calculate mass-scaled force along the body facing direction', () => {
    const source = scriptContent.match(/function getThrusterForce\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getThrusterForce = new Function(`${source}; return getThrusterForce;`)();

    expect(getThrusterForce(0, 2, 0.001)).toEqual({ x:0.002, y:0 });
    const downward = getThrusterForce(Math.PI / 2, 4, 0.001);
    expect(downward.x).toBeCloseTo(0);
    expect(downward.y).toBeCloseTo(0.004);
    expect(getThrusterForce(Math.PI, Number.POSITIVE_INFINITY, 0.001)).toEqual({ x:-0, y:0 });
  });

  it('should toggle one touch-friendly dynamic part without moving or replacing it', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isThrustableBody(body)'),
      scriptContent.indexOf('function getPunchImpulse')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('thrusterBodies.add(target)');
    expect(source).toContain('thrusterBodies.delete(target)');
    expect(source).toContain('target.isThruster = true');
    expect(source).not.toContain('Body.setPosition(target');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
  });

  it('should apply capped continuous force, render feedback, and clean tracked state', () => {
    expect(document.getElementById('thruster-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('const THRUSTER_MAX_SPEED = 24');
    expect(scriptContent).toContain('function applyThrusterForces()');
    expect(scriptContent).toContain('Body.applyForce(body, body.position, getThrusterForce(body.angle, body.mass))');
    expect(scriptContent).toContain('applyThrusterForces();');
    expect(scriptContent).toContain('function drawThrusterMarkers(timestamp)');
    expect(scriptContent).toContain('drawThrusterMarkers(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'thruster') resetThrusterFeedback(true)");
    expect(scriptContent).toContain('thrusterBodies.clear()');
    expect(scriptContent.match(/thrusterBodies\.delete\(/g)?.length).toBeGreaterThanOrEqual(4);
    expect(scriptContent).toContain("thruster: '#ff9f1c'");
  });
});

// ============================================
// BRAKE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Brake Tool', () => {
  it('should keep Brake selectable immediately before Thruster', () => {
    const brakeBtn = document.querySelector('[data-tool="brake"]');
    expect(brakeBtn).not.toBeNull();
    expect(brakeBtn?.getAttribute('aria-label')).toContain('without anchoring');
    expect(brakeBtn?.nextElementSibling?.dataset.tool).toBe('thruster');
    expect(brakeBtn?.previousElementSibling?.dataset.tool).toBe('swirl');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'brake'");
    expect(scriptContent).toContain('brakeBodyAt(pos)');
  });

  it('should reduce both linear and angular motion to zero', () => {
    const source = scriptContent.match(/function getBrakedMotion\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getBrakedMotion = new Function(`${source}; return getBrakedMotion;`)();

    expect(getBrakedMotion({ x:12, y:-5 }, -0.7)).toEqual({
      velocity:{ x:0, y:0 }, angularVelocity:0, speed:13, spin:0.7
    });
    expect(getBrakedMotion({ x:0, y:0 }, 0.5)).toEqual({
      velocity:{ x:0, y:0 }, angularVelocity:0, speed:0, spin:0.5
    });
    expect(getBrakedMotion({ x:0.05, y:0.02 }, 0.04)).toBeNull();
  });

  it('should use forgiving targeting and brake one dynamic part without anchoring or moving it', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isBrakeableBody(body)'),
      scriptContent.indexOf('function getPunchImpulse')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('!body.isTarget && !body.isStatic');
    expect(source).toContain('Matter.Query.point(candidates, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Matter.Sleeping.set(target, false)');
    expect(source).toContain('Body.setVelocity(target, braked.velocity)');
    expect(source).toContain('Body.setAngularVelocity(target, braked.angularVelocity)');
    expect(source).not.toContain('Body.setPosition(target');
    expect(source).not.toContain('Body.setStatic(target');
  });

  it('should render visible feedback and clear transient state on tool change or Clear', () => {
    expect(document.getElementById('brake-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("showBrakeFeedback('MOTION BRAKED')");
    expect(scriptContent).toContain('brakeFlash = { body:target, fromVelocity, fromAngularVelocity');
    expect(scriptContent).toContain('function drawBrakeFlash(timestamp)');
    expect(scriptContent).toContain('drawBrakeFlash(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'brake') resetBrakeFeedback(true)");
    expect(scriptContent.match(/resetBrakeFeedback\(true\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(scriptContent).toContain("brake: '#ff5f57'");
  });
});

// ============================================
// SWIRL TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Swirl Tool', () => {
  it('should keep Swirl selectable immediately before Brake', () => {
    const swirlBtn = document.querySelector('[data-tool="swirl"]');
    expect(swirlBtn).not.toBeNull();
    expect(swirlBtn?.getAttribute('aria-label')).toContain('clockwise');
    expect(swirlBtn?.nextElementSibling?.dataset.tool).toBe('brake');
    expect(swirlBtn?.previousElementSibling?.dataset.tool).toBe('curve');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'swirl'");
    expect(scriptContent).toContain('swirlAt(pos)');
  });

  it('should calculate perpendicular clockwise and counter-clockwise impulses with distance falloff', () => {
    const source = scriptContent.match(/function getSwirlVelocityDelta\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getSwirlVelocityDelta = new Function(`${source}; return getSwirlVelocityDelta;`)();

    expect(getSwirlVelocityDelta({ x:100, y:0 }, { x:0, y:0 }, 1, 200, 16)).toMatchObject({ x:-0, y:4, magnitude:4, falloff:0.5 });
    expect(getSwirlVelocityDelta({ x:100, y:0 }, { x:0, y:0 }, -1, 200, 16)).toMatchObject({ x:0, y:-4, magnitude:4, falloff:0.5 });
    expect(getSwirlVelocityDelta({ x:0, y:-50 }, { x:0, y:0 }, 1, 200, 16)?.x).toBeGreaterThan(0);
    expect(getSwirlVelocityDelta({ x:200, y:0 }, { x:0, y:0 }, 1, 200, 16)).toBeNull();
  });

  it('should wake and curl nearby dynamic bodies without creating, moving, or removing them', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function swirlAt(origin)'),
      scriptContent.indexOf('function getCurvedVelocity')
    );
    expect(scriptContent).toContain('const SWIRL_RADIUS = 220');
    expect(source).toContain("body.label === 'wall' || body.isTarget || body.isStatic");
    expect(source).toContain('getSwirlVelocityDelta(body.position, origin, swirlDirection)');
    expect(source).toContain('Matter.Sleeping.set(body, false)');
    expect(source).toContain('Body.setVelocity(body');
    expect(source).toContain('Body.setAngularVelocity(body');
    expect(source).toContain('const scale = speed > 34 ? 34 / speed : 1');
    expect(source).not.toContain('Composite.add(world');
    expect(source).not.toContain('Composite.remove(world');
    expect(source).not.toContain('Body.setPosition(body');
  });

  it('should toggle direction on reselection and render cleanup-safe feedback', () => {
    expect(document.getElementById('swirl-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("tool === 'swirl' && currentTool === 'swirl'");
    expect(scriptContent).toContain('swirlDirection *= -1');
    expect(scriptContent).toContain('swirlBursts.push({ x:origin.x, y:origin.y, hitCount:affected.length');
    expect(scriptContent).toContain('function drawSwirlBursts(timestamp)');
    expect(scriptContent).toContain('drawSwirlBursts(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'swirl') resetSwirlTool(true)");
    expect(scriptContent.match(/resetSwirlTool\(true\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(scriptContent).toContain("swirl: '#b86cff'");
  });
});

// ============================================
// CURVE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Curve Tool', () => {
  it('should keep Curve selectable immediately before Swirl', () => {
    const curveBtn = document.querySelector('[data-tool="curve"]');
    expect(curveBtn).not.toBeNull();
    expect(curveBtn?.getAttribute('aria-label')).toContain('90 degrees right');
    expect(curveBtn?.nextElementSibling?.dataset.tool).toBe('swirl');
    expect(curveBtn?.previousElementSibling?.dataset.tool).toBe('relay');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'curve'");
    expect(scriptContent).toContain('curveBodyAt(pos)');
  });

  it('should rotate momentum exactly 90 degrees left or right while preserving speed', () => {
    const source = scriptContent.match(/function getCurvedVelocity\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getCurvedVelocity = new Function(`${source}; return getCurvedVelocity;`)();

    expect(getCurvedVelocity({ x:12, y:-5 }, 1)).toEqual({ x:5, y:12, speed:13 });
    expect(getCurvedVelocity({ x:12, y:-5 }, -1)).toEqual({ x:-5, y:-12, speed:13 });
    expect(getCurvedVelocity({ x:0.2, y:0.1 }, 1)).toBeNull();
  });

  it('should use forgiving targeting and curve one dynamic body without replacing it', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function isCurvableBody(body)'),
      scriptContent.indexOf('const ROTATE_STEP')
    );
    expect(source).toContain("body.label !== 'wall'");
    expect(source).toContain('body.parent === body');
    expect(source).toContain('Matter.Query.point(curvableBodies, pos)');
    expect(source).toContain('let nearestDist = 46');
    expect(source).toContain('Matter.Sleeping.set(target, false)');
    expect(source).toContain('Body.setVelocity(target');
    expect(source).toContain('Body.setAngularVelocity(target');
    expect(source).not.toContain('Composite.remove(world, target)');
    expect(source).not.toContain('Body.setPosition(target');
  });

  it('should toggle direction on reselection and render readable cleanup-safe feedback', () => {
    expect(document.getElementById('curve-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("tool === 'curve' && currentTool === 'curve'");
    expect(scriptContent).toContain('curveDirection *= -1');
    expect(scriptContent).toContain('curveFlash = { body:target, direction:curveDirection');
    expect(scriptContent).toContain('function drawCurveFlash(timestamp)');
    expect(scriptContent).toContain('drawCurveFlash(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'curve') resetCurveTool(true)");
    expect(scriptContent.match(/resetCurveTool\(true\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(scriptContent).toContain("curve: '#59e3ff'");
  });
});

// ============================================
// RELAY TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Relay Tool', () => {
  it('should keep Relay selectable immediately before Curve', () => {
    const relayBtn = document.querySelector('[data-tool="relay"]');
    expect(relayBtn).not.toBeNull();
    expect(relayBtn?.getAttribute('aria-label')).toContain('two standalone objects');
    expect(relayBtn?.nextElementSibling?.dataset.tool).toBe('curve');
    expect(relayBtn?.previousElementSibling?.dataset.tool).toBe('pulse');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'relay'");
    expect(scriptContent).toContain('relayBodiesAt(pos)');
  });

  it('should exchange linear and angular motion exactly', () => {
    const source = scriptContent.match(/function getRelayedMotion\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getRelayedMotion = new Function(`${source}; return getRelayedMotion;`)();
    const firstVelocity = { x:12, y:-4 };
    const secondVelocity = { x:-3, y:8 };
    const motion = getRelayedMotion(firstVelocity, 0.35, secondVelocity, -0.6);

    expect(motion.first).toEqual({ velocity:{ x:-3, y:8 }, angularVelocity:-0.6 });
    expect(motion.second).toEqual({ velocity:{ x:12, y:-4 }, angularVelocity:0.35 });
    expect(motion.first.velocity).not.toBe(secondVelocity);
    expect(motion.second.velocity).not.toBe(firstVelocity);
  });

  it('should target only standalone dynamic bodies with a mobile-friendly fallback', () => {
    expect(scriptContent).toContain('function isRelayableBody(body)');
    expect(scriptContent).toContain("body.label === 'wall'");
    expect(scriptContent).toContain("body.label === 'chain-link'");
    expect(scriptContent).toContain('body.isStatic || body.isFragment || body.parent !== body');
    expect(scriptContent).toContain('Composite.allConstraints(world).some');
    expect(scriptContent).toContain('Matter.Query.point(relayableBodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
  });

  it('should wake both bodies, exchange motion, and leave their positions untouched', () => {
    const source = scriptContent.slice(
      scriptContent.indexOf('function relayBodiesAt(pos)'),
      scriptContent.indexOf('function getConstraintWorldPoint')
    );
    expect(source).toContain('relayFirstBody = target');
    expect(source.match(/Matter\.Sleeping\.set\(/g)?.length).toBe(2);
    expect(source.match(/Body\.setVelocity\(/g)?.length).toBe(2);
    expect(source.match(/Body\.setAngularVelocity\(/g)?.length).toBe(2);
    expect(source).not.toContain('Body.setPosition(');
    expect(source).toContain("return 'relayed'");
  });

  it('should render readable transfer feedback and clean state on tool change, Eraser, or Clear', () => {
    expect(document.getElementById('relay-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("showRelayFeedback('MOTION RELAYED!')");
    expect(scriptContent).toContain('relayFlash = { firstPosition, secondPosition');
    expect(scriptContent).toContain('function drawRelayMarker(timestamp)');
    expect(scriptContent).toContain('drawRelayMarker(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'relay') resetRelaySelection(true)");
    expect(scriptContent.match(/resetRelaySelection\(true\)/g)?.length).toBeGreaterThanOrEqual(3);
    expect(scriptContent).toContain("relay: '#ffcf40'");
  });
});

// ============================================
// PULSE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Pulse Tool', () => {
  it('should keep Pulse selectable immediately before Relay', () => {
    const pulseBtn = document.querySelector('[data-tool="pulse"]');
    expect(pulseBtn).not.toBeNull();
    expect(pulseBtn?.getAttribute('aria-label')).toContain('nearby dynamic objects');
    expect(pulseBtn?.nextElementSibling?.dataset.tool).toBe('relay');
    expect(pulseBtn?.previousElementSibling?.dataset.tool).toBe('squash');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'pulse'");
    expect(scriptContent).toContain('pulseAt(pos)');
  });

  it('should calculate an outward radial impulse with quadratic distance falloff', () => {
    const source = scriptContent.match(/function getPulseVelocityDelta\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getPulseVelocityDelta = new Function(`${source}; return getPulseVelocityDelta;`)();

    expect(getPulseVelocityDelta({ x:0, y:0 }, { x:0, y:0 }, 200, 15)).toMatchObject({ x:0, y:-15, magnitude:15, falloff:1 });
    expect(getPulseVelocityDelta({ x:100, y:0 }, { x:0, y:0 }, 200, 15)).toMatchObject({ x:3.75, y:0, magnitude:3.75, falloff:0.5 });
    expect(getPulseVelocityDelta({ x:-50, y:0 }, { x:0, y:0 }, 200, 16)?.x).toBeLessThan(0);
    expect(getPulseVelocityDelta({ x:200, y:0 }, { x:0, y:0 }, 200, 15)).toBeNull();
  });

  it('should wake and push only nearby dynamic canvas bodies while preserving objects', () => {
    const pulseSource = scriptContent.slice(
      scriptContent.indexOf('function pulseAt(origin)'),
      scriptContent.indexOf('const ROTATE_STEP')
    );
    expect(scriptContent).toContain('const PULSE_RADIUS = 200');
    expect(pulseSource).toContain("body.label === 'wall' || body.isTarget || body.isStatic");
    expect(pulseSource).toContain('getPulseVelocityDelta(body.position, origin)');
    expect(pulseSource).toContain('Matter.Sleeping.set(body, false)');
    expect(pulseSource).toContain('Body.setVelocity(body');
    expect(pulseSource).toContain('Body.setAngularVelocity(body');
    expect(pulseSource).toContain('const scale = speed > 34 ? 34 / speed : 1');
    expect(pulseSource).not.toContain('Composite.remove(world, body)');
  });

  it('should render readable feedback and clean it on tool change or Clear', () => {
    expect(document.getElementById('pulse-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('pulseBursts.push({ x:origin.x, y:origin.y, hitCount:affected.length');
    expect(scriptContent).toContain('function drawPulseBursts(timestamp)');
    expect(scriptContent).toContain('drawPulseBursts(timestamp)');
    expect(scriptContent).toContain("showPulseFeedback(`PULSE ×${affected.length}`)");
    expect(scriptContent).toContain("if (tool !== 'pulse') resetPulseFeedback(true)");
    expect(scriptContent.match(/resetPulseFeedback\(true\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(scriptContent).toContain("pulse: '#35f2ff'");
  });
});

// ============================================
// SQUASH TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Squash Tool', () => {
  it('should keep Squash selectable immediately before Pulse', () => {
    const squashBtn = document.querySelector('[data-tool="squash"]');
    expect(squashBtn).not.toBeNull();
    expect(squashBtn?.getAttribute('aria-label')).toContain('wide, tall, and original');
    expect(squashBtn?.nextElementSibling?.dataset.tool).toBe('pulse');
    expect(squashBtn?.previousElementSibling?.dataset.tool).toBe('blink');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'squash'");
    expect(scriptContent).toContain('squashBodyAt(pos)');
  });

  it('should cycle wide, tall, and original proportions while preserving area', () => {
    const source = scriptContent.match(/function getSquashTransition\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getSquashTransition = new Function(`${source}; return getSquashTransition;`)();
    const wide = getSquashTransition('normal');
    const tall = getSquashTransition(wide.mode);
    const original = getSquashTransition(tall.mode);

    expect([wide.mode, tall.mode, original.mode]).toEqual(['wide', 'tall', 'normal']);
    expect(wide.factorX * wide.factorY).toBeCloseTo(1);
    expect(tall.factorX * tall.factorY).toBeCloseTo(1);
    expect(original.factorX * original.factorY).toBeCloseTo(1);
    expect(wide.factorX * tall.factorX * original.factorX).toBeCloseTo(1);
    expect(wide.factorY * tall.factorY * original.factorY).toBeCloseTo(1);
  });

  it('should reshape only standalone dynamic bodies with touch targeting and preserved motion', () => {
    expect(scriptContent).toContain('function isSquashableBody(body)');
    expect(scriptContent).toContain("body.label === 'chain-link'");
    expect(scriptContent).toContain('body.isStatic');
    expect(scriptContent).toContain('body.parent !== body');
    expect(scriptContent).toContain('!Composite.allConstraints(world).some');
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('Body.setAngle(target, 0)');
    expect(scriptContent).toContain('Body.scale(target, transition.factorX, transition.factorY)');
    expect(scriptContent).toContain('Body.setPosition(target, getCanvasSafeBodyPosition');
    expect(scriptContent).toContain('Body.setVelocity(target, velocity)');
    expect(scriptContent).toContain('Body.setAngularVelocity(target, angularVelocity)');
  });

  it('should render reshaped custom art, show feedback, and clean transient state', () => {
    expect(document.getElementById('squash-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("showSquashFeedback(`SQUASH: ${transition.label}`");
    expect(scriptContent).toContain('const squashScaleX = b.squashScaleX || 1');
    expect(scriptContent).toContain('spawnScale * clearScale * resizeScale * squashScaleX');
    expect(scriptContent).toContain('function drawSquashFlash(timestamp)');
    expect(scriptContent).toContain('drawSquashFlash(timestamp)');
    expect(scriptContent).toContain('clone.squashMode = source.squashMode');
    expect(scriptContent).toContain("if (tool !== 'squash') resetSquashFeedback(true)");
    expect(scriptContent).toContain('if (squashFlash && removedBodyIds.has(squashFlash.body.id)) squashFlash = null');
    expect(scriptContent).toContain('resetSquashFeedback(true)');
    expect(scriptContent).toContain("squash: '#9cff57'");
  });
});

// ============================================
// BLINK TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Blink Tool', () => {
  it('should keep Blink selectable immediately before Squash', () => {
    const blinkBtn = document.querySelector('[data-tool="blink"]');
    expect(blinkBtn).not.toBeNull();
    expect(blinkBtn?.getAttribute('aria-label')).toContain('preserving motion');
    expect(blinkBtn?.nextElementSibling?.dataset.tool).toBe('squash');
    expect(blinkBtn?.previousElementSibling?.dataset.tool).toBe('punch');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'blink'");
    expect(scriptContent).toContain('blinkBodyAt(pos)');
  });

  it('should clamp teleport destinations so the whole object stays on canvas', () => {
    const source = scriptContent.match(/function getSafeBlinkPosition\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getSafeBlinkPosition = new Function(`${source}; return getSafeBlinkPosition;`)();
    const body = { bounds:{ min:{ x:80, y:70 }, max:{ x:120, y:130 } } };

    expect(getSafeBlinkPosition(body, { x:-20, y:-40 }, 500, 400)).toEqual({ x:30, y:40 });
    expect(getSafeBlinkPosition(body, { x:900, y:900 }, 500, 400)).toEqual({ x:470, y:342 });
    expect(getSafeBlinkPosition(body, { x:250, y:180 }, 500, 400)).toEqual({ x:250, y:180 });
  });

  it('should target standalone dynamic bodies with a touch fallback and preserve motion', () => {
    expect(scriptContent).toContain('function isBlinkableBody(body)');
    expect(scriptContent).toContain('!Composite.allConstraints(world).some');
    expect(scriptContent).toContain('function findBlinkableBodyAt(pos)');
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('const velocity = { x:selected.velocity.x, y:selected.velocity.y }');
    expect(scriptContent).toContain('Body.setPosition(selected, destination)');
    expect(scriptContent).toContain('Body.setVelocity(selected, velocity)');
    expect(scriptContent).toContain('Body.setAngularVelocity(selected, angularVelocity)');
    expect(scriptContent).toContain('Matter.Sleeping.set(selected, false)');
  });

  it('should render selection/teleport feedback and clean state on tool change, Eraser, or Clear', () => {
    expect(document.getElementById('blink-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("showBlinkFeedback('BLINK: TAP DESTINATION')");
    expect(scriptContent).toContain("showBlinkFeedback('BLINKED!')");
    expect(scriptContent).toContain('function drawBlinkMarker(timestamp)');
    expect(scriptContent).toContain('drawBlinkMarker(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'blink') resetBlinkSelection(true)");
    expect(scriptContent).toContain('if (blinkBody && removedBodyIds.has(blinkBody.id)) resetBlinkSelection(true)');
    expect(scriptContent).toContain('resetBlinkSelection(true)');
    expect(scriptContent).toContain("blink: '#66ffff'");
  });
});

// ============================================
// PUNCH TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Punch Tool', () => {
  it('should keep Punch selectable immediately before Blink', () => {
    const punchBtn = document.querySelector('[data-tool="punch"]');
    expect(punchBtn).not.toBeNull();
    expect(punchBtn?.getAttribute('aria-label')).toContain('off-center spin');
    expect(punchBtn?.nextElementSibling?.dataset.tool).toBe('blink');
    expect(punchBtn?.previousElementSibling?.dataset.tool).toBe('reverse');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'punch'");
    expect(scriptContent).toContain('punchBodyAt(pos)');
  });

  it('should create an upward mass-scaled impulse and opposite spin from left/right hits', () => {
    const source = scriptContent.match(/function getPunchImpulse\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getPunchImpulse = new Function(`${source}; return getPunchImpulse;`)();
    const body = {
      position:{ x:100, y:100 },
      bounds:{ min:{ x:80, y:80 }, max:{ x:120, y:120 } },
      mass:2
    };
    const left = getPunchImpulse(body, { x:82, y:100 });
    const right = getPunchImpulse(body, { x:118, y:100 });
    const center = getPunchImpulse(body, { x:100, y:100 });
    const leftTorque = (left.point.x - body.position.x) * left.force.y;
    const rightTorque = (right.point.x - body.position.x) * right.force.y;

    expect(center.force.x).toBeCloseTo(0);
    expect(center.force.y).toBeLessThan(0);
    expect(left.force.x).toBeGreaterThan(0);
    expect(right.force.x).toBeLessThan(0);
    expect(leftTorque).toBeGreaterThan(0);
    expect(rightTorque).toBeLessThan(0);
    expect(Math.hypot(left.force.x, left.force.y)).toBeCloseTo(0.09);
  });

  it('should target dynamic parts with a touch fallback, wake them, and apply force at the tap point', () => {
    expect(scriptContent).toContain('function isPunchableBody(body)');
    expect(scriptContent).toContain("body.label !== 'wall'");
    expect(scriptContent).toContain('!body.isStatic');
    expect(scriptContent).toContain('function findPunchableBodyAt(pos)');
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('Matter.Sleeping.set(target, false)');
    expect(scriptContent).toContain('Body.applyForce(target, impulse.point, impulse.force)');
  });

  it('should provide impact feedback and clean transient state on Eraser or Clear', () => {
    expect(document.getElementById('punch-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("showPunchFeedback('POW!')");
    expect(scriptContent).toContain("showPunchFeedback('PUNCH: NO OBJECT'");
    expect(scriptContent).toContain('function drawPunchFlash(timestamp)');
    expect(scriptContent).toContain('drawPunchFlash(timestamp)');
    expect(scriptContent).toContain('if (punchFlash && removedBodyIds.has(punchFlash.body.id)) punchFlash = null');
    expect(scriptContent).toContain("document.getElementById('punch-feedback').textContent = ''");
    expect(scriptContent).toContain("punch: '#ff8c42'");
  });
});

// ============================================
// REVERSE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Reverse Tool', () => {
  it('should keep Reverse selectable immediately before Punch', () => {
    const reverseBtn = document.querySelector('[data-tool="reverse"]');
    expect(reverseBtn).not.toBeNull();
    expect(reverseBtn?.getAttribute('aria-label')).toContain('linear and angular motion');
    expect(reverseBtn?.nextElementSibling?.dataset.tool).toBe('punch');
    expect(reverseBtn?.previousElementSibling?.dataset.tool).toBe('pivot');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'reverse'");
    expect(scriptContent).toContain('reverseBodyAt(pos)');
  });

  it('should invert linear and angular velocity exactly', () => {
    const source = scriptContent.match(/function getReversedMotion\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getReversedMotion = new Function(`${source}; return getReversedMotion;`)();

    expect(getReversedMotion({ velocity:{ x:7.5, y:-3 }, angularVelocity:0.24 }))
      .toEqual({ velocity:{ x:-7.5, y:3 }, angularVelocity:-0.24 });
  });

  it('should target dynamic parts with a touch-friendly fallback and wake them', () => {
    expect(scriptContent).toContain('function isReversibleBody(body)');
    expect(scriptContent).toContain("body.label !== 'wall'");
    expect(scriptContent).toContain('!body.isStatic');
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('Matter.Sleeping.set(target, false)');
    expect(scriptContent).toContain('Body.setVelocity(target, motion.velocity)');
    expect(scriptContent).toContain('Body.setAngularVelocity(target, motion.angularVelocity)');
  });

  it('should provide visible feedback and clean transient state on Eraser or Clear', () => {
    expect(document.getElementById('reverse-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("showReverseFeedback('MOTION REVERSED')");
    expect(scriptContent).toContain("showReverseFeedback('REVERSE: NO OBJECT'");
    expect(scriptContent).toContain('function drawReverseFlash(timestamp)');
    expect(scriptContent).toContain('drawReverseFlash(timestamp)');
    expect(scriptContent).toContain('if (reverseFlash && removedBodyIds.has(reverseFlash.body.id)) reverseFlash = null');
    expect(scriptContent).toContain("document.getElementById('reverse-feedback').textContent = ''");
    expect(scriptContent).toContain("reverse: '#ff6bff'");
  });
});

// ============================================
// PIVOT TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Pivot Tool', () => {
  it('should keep Pivot selectable immediately before Reverse', () => {
    const pivotBtn = document.querySelector('[data-tool="pivot"]');
    expect(pivotBtn).not.toBeNull();
    expect(pivotBtn?.getAttribute('aria-label')).toContain('rotating world pivot');
    expect(pivotBtn?.nextElementSibling?.dataset.tool).toBe('reverse');
    expect(pivotBtn?.previousElementSibling?.dataset.tool).toBe('float');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'pivot'");
    expect(scriptContent).toContain('togglePivotAt(pos)');
  });

  it('should convert the exact tapped world point into body-local coordinates', () => {
    const source = scriptContent.match(/function getPivotLocalPoint\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getPivotLocalPoint = new Function(`${source}; return getPivotLocalPoint;`)();
    const point = getPivotLocalPoint(
      { position:{ x:100, y:80 }, angle:Math.PI / 2 },
      { x:100, y:100 }
    );
    expect(point.x).toBeCloseTo(20);
    expect(point.y).toBeCloseTo(0);
  });

  it('should target dynamic build parts with a touch-friendly fallback', () => {
    expect(scriptContent).toContain('function isPivotableBody(body)');
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain("showPivotFeedback('PIVOT: NO OBJECT'");
    expect(scriptContent).toContain("return Boolean(getPivotForBody(body)) || !body.isStatic");
  });

  it('should create and toggle a zero-length world pivot without freezing rotation', () => {
    expect(scriptContent).toContain('const constraint = Constraint.create({');
    expect(scriptContent).toContain('pointA:worldPoint');
    expect(scriptContent).toContain('bodyB:hit.body');
    expect(scriptContent).toContain('pointB:localPoint');
    expect(scriptContent).toContain('length:0');
    expect(scriptContent).toContain('stiffness:1');
    expect(scriptContent).toContain("render:{ visible:false, type:'pivot' }");
    expect(scriptContent).toContain("showPivotFeedback('PIVOT PINNED')");
    expect(scriptContent).toContain("return 'released'");
    expect(scriptContent).not.toContain('Body.setStatic(hit.body, true)');
  });

  it('should render and clean Pivot state across Eraser and Clear', () => {
    expect(document.getElementById('pivot-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawPivotMarkers(timestamp)');
    expect(scriptContent).toContain('drawPivotMarkers(timestamp)');
    expect(scriptContent).toContain('function prunePivots()');
    expect(scriptContent).toContain('prunePivots()');
    expect(scriptContent).toContain('pivots = pivots.filter(pivot => !constraintsToRemove.has(pivot.constraint))');
    expect(scriptContent).toContain('pivots = []');
    expect(scriptContent).toContain("document.getElementById('pivot-feedback').textContent = ''");
    expect(scriptContent).toContain("pivot: '#ffd166'");
  });
});

// ============================================
// FLOAT TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Float Tool', () => {
  it('should keep Float selectable immediately before Pivot', () => {
    const floatBtn = document.querySelector('[data-tool="float"]');
    expect(floatBtn).not.toBeNull();
    expect(floatBtn?.getAttribute('aria-label')).toContain('local zero gravity');
    expect(floatBtn?.nextElementSibling?.dataset.tool).toBe('pivot');
    expect(floatBtn?.previousElementSibling?.dataset.tool).toBe('launch');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'float'");
    expect(scriptContent).toContain('toggleFloatAt(pos)');
  });

  it('should calculate exact gravity cancellation for any gravity direction', () => {
    const source = scriptContent.match(/function getFloatCounterForce\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getFloatCounterForce = new Function(`${source}; return getFloatCounterForce;`)();

    expect(getFloatCounterForce({ mass:4 }, { x:0, y:1 }, 0.001))
      .toEqual({ x:-0, y:-0.004 });
    expect(getFloatCounterForce({ mass:2 }, { x:-0.5, y:0.25 }, 0.002))
      .toEqual({ x:0.002, y:-0.001 });
  });

  it('should toggle only standalone dynamic bodies with touch-friendly targeting', () => {
    expect(scriptContent).toContain('function isFloatableBody(b)');
    expect(scriptContent).toContain("b.label === 'chain-link'");
    expect(scriptContent).toContain('Composite.allConstraints(world).some(c => c.bodyA === b || c.bodyB === b)');
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('target.isFloating = !target.isFloating');
    expect(scriptContent).toContain("return target.isFloating ? 'floating' : 'gravity'");
  });

  it('should apply counter-force during physics and show persistent zero-g feedback', () => {
    expect(document.getElementById('float-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('Body.applyForce(b, b.position, getFloatCounterForce(b, engine.gravity, engine.gravity.scale))');
    expect(scriptContent).toMatch(/applyFloatForces\(\);[\s\S]*applyThrusterForces\(\);[\s\S]*Engine\.update\(engine/);
    expect(scriptContent).toContain('function drawFloatMarkers(timestamp)');
    expect(scriptContent).toContain('drawFloatMarkers(timestamp)');
    expect(scriptContent).toContain("ctx.fillText('0G'");
    expect(scriptContent).toContain('clone.isFloating = Boolean(source.isFloating)');
    expect(scriptContent).toContain("float: '#7df9ff'");
    expect(scriptContent).toContain("document.getElementById('float-feedback').textContent = ''");
  });
});

// ============================================
// LAUNCH TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Launch Tool', () => {
  it('should keep Launch selectable immediately before Float', () => {
    const launchBtn = document.querySelector('[data-tool="launch"]');
    expect(launchBtn).not.toBeNull();
    expect(launchBtn?.getAttribute('aria-label')).toContain('tapped destination');
    expect(launchBtn?.nextElementSibling?.dataset.tool).toBe('float');
    expect(launchBtn?.previousElementSibling?.dataset.tool).toBe('spring');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'launch'");
    expect(scriptContent).toContain('launchBodyAt(pos)');
  });

  it('should calculate a bounded velocity toward the chosen destination', () => {
    const source = scriptContent.match(/function getLaunchVelocity\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getLaunchVelocity = new Function(`
      const LAUNCH_MIN_DISTANCE = 36;
      const LAUNCH_MIN_SPEED = 8;
      const LAUNCH_MAX_SPEED = 24;
      const LAUNCH_DISTANCE_PER_SPEED = 12;
      ${source};
      return getLaunchVelocity;
    `)();

    expect(getLaunchVelocity({ x:0, y:0 }, { x:120, y:0 }))
      .toMatchObject({ x:10, y:0, speed:10, distance:120 });
    expect(getLaunchVelocity({ x:0, y:0 }, { x:30, y:0 }).speed).toBe(0);
    expect(getLaunchVelocity({ x:0, y:0 }, { x:300, y:0 }).speed).toBe(24);
  });

  it('should select dynamic bodies with touch-friendly fallback targeting', () => {
    expect(scriptContent).toContain('function isLaunchableBody(b)');
    expect(scriptContent).toContain("b.label !== 'chain-link'");
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('launchBody = target');
    expect(scriptContent).toContain("showLaunchFeedback('LAUNCH: TAP TARGET')");
  });

  it('should launch the selected body and show visible vector feedback', () => {
    expect(scriptContent).toContain('const velocity = getLaunchVelocity(selected.position, pos)');
    expect(scriptContent).toContain('Body.setVelocity(selected, { x:velocity.x, y:velocity.y })');
    expect(scriptContent).toContain('launchFlash = { from, to:{ x:pos.x, y:pos.y }, startedAt:performance.now() }');
    expect(scriptContent).toContain('function drawLaunchMarker(timestamp)');
    expect(scriptContent).toContain('drawLaunchMarker(timestamp)');
    expect(scriptContent).toContain('LAUNCHED PWR');
  });

  it('should cancel short vectors and clean selection across tool changes, Eraser, and Clear', () => {
    expect(document.getElementById('launch-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("showLaunchFeedback('LAUNCH CANCELLED'");
    expect(scriptContent).toContain("if (tool !== 'launch') resetLaunchSelection(true)");
    expect(scriptContent).toContain('if (launchBody && removedBodyIds.has(launchBody.id)) resetLaunchSelection(true)');
    expect(scriptContent).toContain('launchBody = null');
    expect(scriptContent).toContain('launchAimPoint = null');
    expect(scriptContent).toContain('launchFlash = null');
    expect(scriptContent).toContain("launch: '#ff5c8a'");
  });
});

// ============================================
// SPRING TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Spring Tool', () => {
  it('should keep Spring selectable immediately before Launch', () => {
    const springBtn = document.querySelector('[data-tool="spring"]');
    expect(springBtn).not.toBeNull();
    expect(springBtn?.getAttribute('aria-label')).toContain('elastic connection');
    expect(springBtn?.nextElementSibling?.dataset.tool).toBe('launch');
    expect(springBtn?.previousElementSibling?.dataset.tool).toBe('hinge');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'spring'");
    expect(scriptContent).toContain('springBodiesAt(pos)');
  });

  it('should calculate a shortened, safely bounded rest length', () => {
    const source = scriptContent.match(/function getSpringRestLength\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getSpringRestLength = new Function(`
      const SPRING_REST_RATIO = 0.72;
      const SPRING_MIN_LENGTH = 32;
      const SPRING_MAX_LENGTH = 220;
      ${source};
      return getSpringRestLength;
    `)();

    expect(getSpringRestLength(200)).toBeCloseTo(144);
    expect(getSpringRestLength(20)).toBe(32);
    expect(getSpringRestLength(400)).toBe(220);
  });

  it('should select two touch-friendly parts and create an elastic constraint', () => {
    expect(scriptContent).toContain('function isSpringableBody(b)');
    expect(scriptContent).toContain("b.label === 'chain-link'");
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('springFirstBody = target');
    expect(scriptContent).toContain('const spring = Constraint.create({');
    expect(scriptContent).toContain('length:getSpringRestLength(distance)');
    expect(scriptContent).toContain('stiffness:0.01');
    expect(scriptContent).toContain('damping:0.08');
    expect(scriptContent).toContain("render:{ type:'spring' }");
    expect(scriptContent).toContain('springs.push(spring)');
  });

  it('should reject duplicates and allow tapping A again to cancel', () => {
    expect(scriptContent).toContain('function hasSpringBetween(bodyA, bodyB)');
    expect(scriptContent).toContain('target === springFirstBody');
    expect(scriptContent).toContain("showSpringFeedback('SPRING CANCELLED'");
    expect(scriptContent).toContain("showSpringFeedback('ALREADY SPRUNG'");
  });

  it('should render and clean spring state across tool changes, Snip, Eraser, and Clear', () => {
    expect(document.getElementById('spring-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("c.render?.type === 'spring'");
    expect(scriptContent).toContain('function drawSpringMarker(timestamp)');
    expect(scriptContent).toContain('drawSpringMarker(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'spring') resetSpringSelection(true)");
    expect(scriptContent).toContain('springs = springs.filter(spring => !constraintsToRemove.has(spring))');
    expect(scriptContent).toContain('springs = springs.filter(spring => spring !== constraint)');
    expect(scriptContent).toContain('function pruneSprings()');
    expect(scriptContent).toContain('pruneSprings()');
    expect(scriptContent).toContain('springs = []');
    expect(scriptContent).toContain('resetSpringSelection(true)');
    expect(scriptContent).toContain("spring: '#b6ff4a'");
  });
});

// ============================================
// HINGE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Hinge Tool', () => {
  it('should keep Hinge selectable immediately before Spring', () => {
    const hingeBtn = document.querySelector('[data-tool="hinge"]');
    expect(hingeBtn).not.toBeNull();
    expect(hingeBtn?.getAttribute('aria-label')).toContain('Hinge two build parts');
    expect(hingeBtn?.nextElementSibling?.dataset.tool).toBe('spring');
    expect(hingeBtn?.previousElementSibling?.dataset.tool).toBe('fusion');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'hinge'");
    expect(scriptContent).toContain('hingeBodiesAt(pos)');
  });

  it('should convert a tapped world pivot into stable body-local coordinates', () => {
    const source = scriptContent.match(/function getHingeLocalPoint\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getHingeLocalPoint = new Function(`${source}; return getHingeLocalPoint;`)();

    expect(getHingeLocalPoint({ position:{ x:10, y:20 }, angle:0 }, { x:14, y:27 }))
      .toEqual({ x:4, y:7 });
    const rotated = getHingeLocalPoint({ position:{ x:10, y:20 }, angle:Math.PI / 2 }, { x:10, y:30 });
    expect(rotated.x).toBeCloseTo(10);
    expect(rotated.y).toBeCloseTo(0);
  });

  it('should select two touch-friendly parts and create a true pin joint', () => {
    expect(scriptContent).toContain('function isHingeableBody(b)');
    expect(scriptContent).toContain("b.label === 'chain-link'");
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('hingeSelection = { body:target, point:getHingeLocalPoint(target, pos) }');
    expect(scriptContent).toContain('const hinge = Constraint.create({');
    expect(scriptContent).toContain('pointA:first.point');
    expect(scriptContent).toContain('pointB:getHingeLocalPoint(target, pos)');
    expect(scriptContent).toContain('length:0');
    expect(scriptContent).toContain('stiffness:1');
    expect(scriptContent).toContain("render:{ type:'hinge' }");
    expect(scriptContent).toContain('hinges.push(hinge)');
  });

  it('should reject duplicate hinges and allow tapping A again to cancel', () => {
    expect(scriptContent).toContain('function hasHingeBetween(bodyA, bodyB)');
    expect(scriptContent).toContain('target === hingeSelection.body');
    expect(scriptContent).toContain("showHingeFeedback('HINGE CANCELLED'");
    expect(scriptContent).toContain("showHingeFeedback('ALREADY HINGED'");
  });

  it('should render persistent joint and selection feedback with complete cleanup', () => {
    expect(document.getElementById('hinge-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("c.render?.type === 'hinge'");
    expect(scriptContent).toContain('function drawHingeMarker(timestamp)');
    expect(scriptContent).toContain('drawHingeMarker(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'hinge') resetHingeSelection(true)");
    expect(scriptContent).toContain('hinges = hinges.filter(hinge => !constraintsToRemove.has(hinge))');
    expect(scriptContent).toContain('hinges = hinges.filter(hinge => hinge !== constraint)');
    expect(scriptContent).toContain('function pruneHinges()');
    expect(scriptContent).toContain('pruneHinges()');
    expect(scriptContent).toContain('hinges = []');
    expect(scriptContent).toContain('resetHingeSelection(true)');
    expect(scriptContent).toContain("hinge: '#ffcc66'");
  });
});

// ============================================
// FUSION TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Fusion Tool', () => {
  it('should keep Fusion selectable immediately before Hinge', () => {
    const fusionBtn = document.querySelector('[data-tool="fusion"]');
    expect(fusionBtn).not.toBeNull();
    expect(fusionBtn?.getAttribute('aria-label')).toContain('Fuse two standalone objects');
    expect(fusionBtn?.nextElementSibling?.dataset.tool).toBe('hinge');
    expect(fusionBtn?.previousElementSibling?.dataset.tool).toBe('rotate');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'fusion'");
    expect(scriptContent).toContain('fuseBodiesAt(pos)');
  });

  it('should conserve mass-weighted position and momentum in a canvas-safe core', () => {
    const source = scriptContent.match(/function getFusionKinematics\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getFusionKinematics = new Function(`${source}; return getFusionKinematics;`)();
    const a = { mass:2, area:Math.PI * 100, position:{ x:20, y:40 }, velocity:{ x:6, y:0 }, angularVelocity:0.3 };
    const b = { mass:1, area:Math.PI * 300, position:{ x:80, y:70 }, velocity:{ x:0, y:9 }, angularVelocity:-0.3 };
    const result = getFusionKinematics(a, b, 500, 300);

    expect(result.mass).toBe(3);
    expect(result.radius).toBeCloseTo(20);
    expect(result.position).toEqual({ x:40, y:50 });
    expect(result.velocity).toEqual({ x:4, y:3 });
    expect(result.angularVelocity).toBeCloseTo(0.1);
  });

  it('should target two standalone bodies with forgiving touch support', () => {
    expect(scriptContent).toContain('function isFusionableBody(b)');
    expect(scriptContent).toContain("b.label === 'chain-link'");
    expect(scriptContent).toContain('b.isStatic || b.isFragment || b.parent !== b');
    expect(scriptContent).toContain('Composite.allConstraints(world).some');
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('fusionFirstBody = target');
    expect(scriptContent).toContain("return 'selected'");
  });

  it('should replace two bodies with one visibly distinct fusion core', () => {
    expect(document.getElementById('fusion-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("label:'fusion-core'");
    expect(scriptContent).toContain("render:{ type:'fusion-core'");
    expect(scriptContent).toContain('Body.setMass(fusionCore, kinematics.mass)');
    expect(scriptContent).toContain('Body.setVelocity(fusionCore, kinematics.velocity)');
    expect(scriptContent).toContain('megaBounceOriginal.has(first.id)');
    expect(scriptContent).toContain('megaBounceOriginal.set(fusionCore.id, restitution)');
    expect(scriptContent).toContain('Composite.remove(world, first, true)');
    expect(scriptContent).toContain('Composite.remove(world, target, true)');
    expect(scriptContent).toContain('Composite.add(world, fusionCore)');
    expect(scriptContent).toContain("case 'fusion-core':");
    expect(scriptContent).toContain("showFusionFeedback('FUSION COMPLETE')");
  });

  it('should render selection feedback and clean state on tool change, Eraser, or Clear', () => {
    expect(scriptContent).toContain('function drawFusionMarker(timestamp)');
    expect(scriptContent).toContain('drawFusionMarker(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'fusion') resetFusionSelection(true)");
    expect(scriptContent).toContain('if (fusionFirstBody && removedBodyIds.has(fusionFirstBody.id)) fusionFirstBody = null');
    expect(scriptContent).toContain('resetFusionSelection(true)');
    expect(scriptContent).toContain("fusion: '#ff66ff'");
  });
});

// ============================================
// ROTATE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Rotate Tool', () => {
  it('should keep Rotate selectable immediately before Fusion', () => {
    const rotateBtn = document.querySelector('[data-tool="rotate"]');
    expect(rotateBtn).not.toBeNull();
    expect(rotateBtn?.getAttribute('aria-label')).toContain('90 degrees clockwise');
    expect(rotateBtn?.nextElementSibling?.dataset.tool).toBe('fusion');
    expect(rotateBtn?.previousElementSibling?.dataset.tool).toBe('strut');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'rotate'");
    expect(scriptContent).toContain('rotateBodyAt(pos)');
  });

  it('should toggle clockwise and counter-clockwise modes on reselection', () => {
    const source = scriptContent.match(/function getNextRotateDirection\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getNextRotateDirection = new Function(`${source}; return getNextRotateDirection;`)();

    expect(getNextRotateDirection()).toBe(-1);
    expect(getNextRotateDirection(-1)).toBe(1);
    expect(scriptContent).toContain("tool === 'rotate' && currentTool === 'rotate'");
    expect(scriptContent).toContain('rotateDirection = getNextRotateDirection(rotateDirection)');
    expect(scriptContent).toContain("btn.querySelector('.rotate-label').textContent = clockwise ? 'TURN CW' : 'TURN CCW'");
  });

  it('should calculate exact quarter turns and canvas-safe positions', () => {
    const angleSource = scriptContent.match(/function getQuarterTurnAngle\([\s\S]*?\n\}/)?.[0];
    const positionSource = scriptContent.match(/function getCanvasSafeBodyPosition\([\s\S]*?\n\}/)?.[0];
    expect(angleSource).toBeTruthy();
    expect(positionSource).toBeTruthy();
    const getQuarterTurnAngle = new Function(`const ROTATE_STEP = Math.PI / 2; ${angleSource}; return getQuarterTurnAngle;`)();
    const getCanvasSafeBodyPosition = new Function(`${positionSource}; return getCanvasSafeBodyPosition;`)();

    expect(getQuarterTurnAngle(0, 1)).toBeCloseTo(Math.PI / 2);
    expect(getQuarterTurnAngle(Math.PI / 2, -1)).toBeCloseTo(0);
    const body = {
      position:{ x:495, y:295 },
      bounds:{ min:{ x:455, y:265 }, max:{ x:535, y:325 } }
    };
    expect(getCanvasSafeBodyPosition(body, 500, 300)).toEqual({ x:452, y:242 });
  });

  it('should target only standalone build parts with forgiving touch support', () => {
    expect(scriptContent).toContain('function isRotatableBody(b)');
    expect(scriptContent).toContain("b.label === 'chain-link'");
    expect(scriptContent).toContain('b.isFragment || b.parent !== b');
    expect(scriptContent).toContain('b.isStatic && !b.isAnchored');
    expect(scriptContent).toContain('Composite.allConstraints(world).some');
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
  });

  it('should apply one snapped turn with visible feedback and complete cleanup', () => {
    expect(document.getElementById('rotate-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('Body.setAngle(target, getQuarterTurnAngle(target.angle, direction))');
    expect(scriptContent).toContain('Body.setPosition(target, getCanvasSafeBodyPosition(target, canvas.width, canvas.height))');
    expect(scriptContent).toContain('Body.setAngularVelocity(target, 0)');
    expect(scriptContent).toContain('function addRotateBurst(body, direction)');
    expect(scriptContent).toContain('function drawRotateFlash(timestamp)');
    expect(scriptContent).toContain('drawRotateFlash(timestamp)');
    expect(scriptContent).toContain("showRotateFeedback('NO TURN', '#888888')");
    expect(scriptContent).toContain('resetRotateTool(true)');
    expect(scriptContent).toContain('if (rotateFlash && removedBodyIds.has(rotateFlash.body.id)) rotateFlash = null');
    expect(scriptContent).toContain("rotate: '#ff99ff'");
  });
});

// ============================================
// STRUT TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Strut Tool', () => {
  it('should keep Strut selectable immediately before Rotate', () => {
    const strutBtn = document.querySelector('[data-tool="strut"]');
    expect(strutBtn).not.toBeNull();
    expect(strutBtn?.getAttribute('aria-label')).toContain('stiff structural strut');
    expect(strutBtn?.nextElementSibling?.dataset.tool).toBe('rotate');
    expect(strutBtn?.previousElementSibling?.dataset.tool).toBe('alchemy');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'strut'");
    expect(scriptContent).toContain('strutBodiesAt(pos)');
  });

  it('should preserve the selected bodies current distance as the brace length', () => {
    const source = scriptContent.match(/function getStrutLength\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getStrutLength = new Function(`${source}; return getStrutLength;`)();
    const a = { position:{ x:10, y:20 } };
    const b = { position:{ x:40, y:60 } };

    expect(getStrutLength(a, b)).toBe(50);
    expect(getStrutLength(b, a)).toBe(50);
  });

  it('should select two touch-friendly build parts and create one stiff constraint', () => {
    expect(scriptContent).toContain('function isStruttableBody(b)');
    expect(scriptContent).toContain("b.label === 'chain-link'");
    expect(scriptContent).toContain('b.isFragment || b.parent !== b');
    expect(scriptContent).toContain('return !b.isStatic || b.isAnchored');
    expect(scriptContent).toContain('Matter.Query.point(candidates, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('strutFirstBody = target');
    expect(scriptContent).toContain('const strut = Constraint.create({');
    expect(scriptContent).toContain('length:getStrutLength(first, target)');
    expect(scriptContent).toContain('stiffness:0.92');
    expect(scriptContent).toContain("render:{ type:'strut' }");
    expect(scriptContent).toContain('struts.push(strut)');
  });

  it('should reject duplicate braces and allow tapping A again to cancel', () => {
    expect(scriptContent).toContain('function hasStrutBetween(bodyA, bodyB)');
    expect(scriptContent).toContain('target === strutFirstBody');
    expect(scriptContent).toContain("showStrutFeedback('STRUT CANCELLED'");
    expect(scriptContent).toContain("showStrutFeedback('ALREADY BRACED'");
  });

  it('should render persistent brace and selection feedback with complete cleanup', () => {
    expect(document.getElementById('strut-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("c.render?.type === 'strut'");
    expect(scriptContent).toContain('function drawStrutMarker(timestamp)');
    expect(scriptContent).toContain('drawStrutMarker(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'strut') resetStrutSelection(true)");
    expect(scriptContent).toContain('struts = struts.filter(strut => !constraintsToRemove.has(strut))');
    expect(scriptContent).toContain('struts = struts.filter(strut => strut !== constraint)');
    expect(scriptContent).toContain('function pruneStruts()');
    expect(scriptContent).toContain('liveBodies.has(strut.bodyA) && liveBodies.has(strut.bodyB)');
    expect(scriptContent).toContain('if (inWorld && !hasBothEnds) Composite.remove(world, strut, true)');
    expect(scriptContent).toContain('pruneStruts()');
    expect(scriptContent).toContain('struts = []');
    expect(scriptContent).toContain('clearTimeout(strutFeedbackTimer)');
    expect(scriptContent).toContain("document.getElementById('strut-feedback').textContent = ''");
    expect(scriptContent).toContain("strut: '#66ffff'");
  });
});

// ============================================
// ALCHEMY TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Alchemy Tool', () => {
  it('should keep Alchemy selectable immediately before Strut', () => {
    const alchemyBtn = document.querySelector('[data-tool="alchemy"]');
    expect(alchemyBtn).not.toBeNull();
    expect(alchemyBtn?.getAttribute('aria-label')).toContain("object's physics");
    expect(alchemyBtn?.nextElementSibling?.dataset.tool).toBe('strut');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'alchemy'");
    expect(scriptContent).toContain('transmuteBodyAt(pos)');
  });

  it('should cycle bouncy, heavy, slippery, then normal', () => {
    const source = scriptContent.match(/function getNextAlchemyMode\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getNextAlchemyMode = new Function(`${source}; return getNextAlchemyMode;`)();

    expect(getNextAlchemyMode()).toBe('bouncy');
    expect(getNextAlchemyMode('bouncy')).toBe('heavy');
    expect(getNextAlchemyMode('heavy')).toBe('slippery');
    expect(getNextAlchemyMode('slippery')).toBe('normal');
  });

  it('should alter real physics and restore the original material values', () => {
    const source = scriptContent.match(/function getAlchemyPhysics\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getAlchemyPhysics = new Function(`${source}; return getAlchemyPhysics;`)();
    const original = { density:0.001, restitution:0.5, friction:0.3, frictionStatic:0.5, frictionAir:0.01 };

    const bouncy = getAlchemyPhysics('bouncy', original);
    const heavy = getAlchemyPhysics('heavy', original);
    const slippery = getAlchemyPhysics('slippery', original);
    expect(bouncy.density).toBeCloseTo(0.00072);
    expect(bouncy).toMatchObject({ restitution:1.05, friction:0.04 });
    expect(heavy.density).toBeCloseTo(0.0032);
    expect(heavy).toMatchObject({ restitution:0.06, friction:0.9 });
    expect(slippery.density).toBeCloseTo(0.0009);
    expect(slippery).toMatchObject({ restitution:0.16, friction:0.001 });
    expect(getAlchemyPhysics('normal', original)).toEqual(original);
    expect(scriptContent).toContain('function getAlchemyOriginal(body)');
    expect(scriptContent).toContain('function getAlchemyPhysics(mode, original)');
    expect(scriptContent).toContain("restitution:1.05");
    expect(scriptContent).toContain('density:original.density * 3.2');
    expect(scriptContent).toContain('friction:0.001');
    expect(scriptContent).toContain('function applyAlchemyMode(body, mode)');
    expect(scriptContent).toContain('Body.setDensity(body, physics.density)');
    expect(scriptContent).toContain('body.friction = physics.friction');
    expect(scriptContent).toContain("if (mode === 'normal')");
    expect(scriptContent).toContain('delete body.alchemyOriginal');
  });

  it('should protect assemblies while keeping touch targeting forgiving', () => {
    expect(scriptContent).toContain('function isAlchemyBody(b)');
    expect(scriptContent).toContain("b.label === 'chain-link'");
    expect(scriptContent).toContain('b.isStatic || b.isFragment || b.parent !== b');
    expect(scriptContent).toContain('Composite.allConstraints(world).some');
    expect(scriptContent).toContain('Matter.Query.point(alchemyBodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
  });

  it('should render persistent state and clear transient feedback on reset', () => {
    expect(document.getElementById('alchemy-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function addAlchemyBurst(body, mode)');
    expect(scriptContent).toContain('function drawAlchemyMarkers(timestamp)');
    expect(scriptContent).toContain('drawAlchemyMarkers(timestamp)');
    expect(scriptContent).toContain("showAlchemyFeedback('normal', 'NO SUBJECT')");
    expect(scriptContent).toContain('clearTimeout(alchemyFeedbackTimer)');
    expect(scriptContent).toContain("document.getElementById('alchemy-feedback').textContent = ''");
    expect(scriptContent).toContain("alchemy: '#44ffcc'");
  });
});

// ============================================
// FISSION TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Fission Tool', () => {
  it('should keep Fission selectable immediately before Alchemy', () => {
    const fissionBtn = document.querySelector('[data-tool="fission"]');
    expect(fissionBtn).not.toBeNull();
    expect(fissionBtn?.getAttribute('aria-label')).toContain('two smaller twins');
    expect(fissionBtn?.nextElementSibling?.dataset.tool).toBe('alchemy');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'fission'");
    expect(scriptContent).toContain('fissionBodyAt(pos)');
  });

  it('should calculate separated, canvas-safe twin positions', () => {
    const source = scriptContent.match(/function getFissionLayout\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getFissionLayout = new Function(`${source}; return getFissionLayout;`)();
    const body = {
      angle: 0,
      position: { x: 100, y: 100 },
      bounds: { min: { x: 80, y: 90 }, max: { x: 120, y: 110 } }
    };
    const layout = getFissionLayout(body, 500, 300, Math.SQRT1_2);

    expect(layout.first.x).toBeCloseTo(83.2);
    expect(layout.second.x).toBeCloseTo(116.8);
    expect(layout.first.y).toBe(100);
    expect(layout.second.y).toBe(100);
    expect(layout.direction.x).toBe(1);
    expect(layout.direction.y).toBe(0);
  });

  it('should protect assemblies and tiny descendants while supporting touch targeting', () => {
    expect(scriptContent).toContain('function isFissionableBody(b)');
    expect(scriptContent).toContain("b.label === 'chain-link'");
    expect(scriptContent).toContain('b.isStatic || b.isFragment || b.parent !== b');
    expect(scriptContent).toContain('Math.min(width, height) < 12');
    expect(scriptContent).toContain('(b.fissionDepth || 0) >= MAX_FISSION_DEPTH');
    expect(scriptContent).toContain('Composite.allConstraints(world).some');
    expect(scriptContent).toContain('Matter.Query.point(fissionableBodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
  });

  it('should replace one body with two mass-conserving, outward-moving twins', () => {
    expect(scriptContent).toContain('const FISSION_SCALE = Math.SQRT1_2');
    expect(scriptContent).toContain('const halves = [layout.first, layout.second].map');
    expect(scriptContent).toContain('const half = createBodyClone(source, position)');
    expect(scriptContent).toContain('Body.scale(half, FISSION_SCALE, FISSION_SCALE)');
    expect(scriptContent).toContain('half.resizeScale = (source.resizeScale || 1) * FISSION_SCALE');
    expect(scriptContent).toContain('half.fissionDepth = sourceDepth + 1');
    expect(scriptContent).toContain('Body.setVelocity(half, {');
    expect(scriptContent).toContain('Composite.remove(world, source, true)');
    expect(scriptContent).toContain('Composite.add(world, halves)');
    expect(scriptContent).toContain("if (source.render?.type === 'rocket') rocketBodies.push(...halves)");
  });

  it('should provide visible feedback and reset transient state on Clear', () => {
    expect(document.getElementById('fission-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function addFissionBurst(position, color)');
    expect(scriptContent).toContain("showFissionFeedback('NO SPLIT', '#888888')");
    expect(scriptContent).toContain("message = 'FISSION ×2'");
    expect(scriptContent).toContain('clearTimeout(fissionFeedbackTimer)');
    expect(scriptContent).toContain("document.getElementById('fission-feedback').textContent = ''");
    expect(scriptContent).toContain("fission: '#b266ff'");
  });
});

// ============================================
// SNIP TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Snip Tool', () => {
  it('should expose Snip as the final selectable toolbar tool', () => {
    const snipBtn = document.querySelector('[data-tool="snip"]');
    expect(snipBtn).not.toBeNull();
    expect(snipBtn?.getAttribute('aria-label')).toContain('physical connection');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'snip'");
    expect(scriptContent).toContain('snipConstraintAt(pos)');
  });

  it('should measure taps against a connection segment', () => {
    const source = scriptContent.match(/function distancePointToSegment\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const distancePointToSegment = new Function(`${source}; return distancePointToSegment;`)();

    expect(distancePointToSegment({ x:50, y:20 }, { x:0, y:0 }, { x:100, y:0 })).toBe(20);
    expect(distancePointToSegment({ x:-10, y:0 }, { x:0, y:0 }, { x:100, y:0 })).toBe(10);
    expect(distancePointToSegment({ x:3, y:4 }, { x:0, y:0 }, { x:0, y:0 })).toBe(5);
  });

  it('should find visible body connections, including world tethers, with forgiving touch targeting', () => {
    expect(scriptContent).toContain('function isSnippableConstraint(constraint)');
    expect(scriptContent).toContain('(constraint.bodyA || constraint.bodyB) &&');
    expect(scriptContent).toContain("constraint.render?.visible !== false");
    expect(scriptContent).toContain("constraint.render?.type !== 'flipper-pin'");
    expect(scriptContent).toContain('function findSnippableConstraintAt(pos, maxDistance = 28)');
    expect(scriptContent).toContain('Composite.allConstraints(world).forEach');
    expect(scriptContent).toContain('distancePointToSegment(pos, ...segment)');
  });

  it('should remove only the tapped constraint and clean its tracked connection state', () => {
    expect(scriptContent).toContain('function snipConstraintAt(pos)');
    expect(scriptContent).toContain('Composite.remove(world, constraint, true)');
    expect(scriptContent).toContain('ropes = ropes.filter(rope => rope !== constraint)');
    expect(scriptContent).toContain('wreckingBalls = wreckingBalls.filter');
    expect(scriptContent).toContain('body.chainConnections = Math.max(0, body.chainConnections - 1)');
    expect(scriptContent).not.toContain('Composite.remove(world, constraint.bodyA)');
    expect(scriptContent).not.toContain('Composite.remove(world, constraint.bodyB)');
  });

  it('should render feedback and clear transient state on scene reset', () => {
    expect(document.getElementById('snip-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function addSnipBurst(point)');
    expect(scriptContent).toContain("showSnipFeedback('CONNECTION CUT!')");
    expect(scriptContent).toContain("showSnipFeedback('NO LINK', '#888888')");
    expect(scriptContent).toContain('clearTimeout(snipFeedbackTimer)');
    expect(scriptContent).toContain("document.getElementById('snip-feedback').textContent = ''");
    expect(scriptContent).toContain("snip: '#ffdd55'");
  });
});

// ============================================
// SWAP TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Swap Tool', () => {
  it('should expose Swap as the final selectable toolbar tool', () => {
    const swapBtn = document.querySelector('[data-tool="swap"]');
    expect(swapBtn).not.toBeNull();
    expect(swapBtn?.getAttribute('aria-label')).toContain('two standalone objects');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'swap'");
    expect(scriptContent).toContain('swapBodiesAt(pos)');
  });

  it('should clamp differently sized bodies to canvas-safe destinations', () => {
    const source = scriptContent.match(/function getSafeSwapPosition\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getSafeSwapPosition = new Function(`${source}; return getSafeSwapPosition;`)();
    const body = { bounds: { min: { x: 0, y: 0 }, max: { x: 80, y: 60 } } };

    expect(getSafeSwapPosition(body, { x: 5, y: 5 }, 500, 300)).toEqual({ x: 50, y: 40 });
    expect(getSafeSwapPosition(body, { x: 495, y: 295 }, 500, 300)).toEqual({ x: 450, y: 242 });
    expect(getSafeSwapPosition(body, { x: 250, y: 140 }, 500, 300)).toEqual({ x: 250, y: 140 });
  });

  it('should select two standalone dynamic bodies and exchange their positions', () => {
    expect(scriptContent).toContain('function isSwappableBody(b)');
    expect(scriptContent).toContain("b.label === 'wall'");
    expect(scriptContent).toContain('b.isStatic || b.isFragment || b.parent !== b');
    expect(scriptContent).toContain('Composite.allConstraints(world).some');
    expect(scriptContent).toContain('Matter.Query.point(swappableBodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('swapFirstBody = target');
    expect(scriptContent).toContain('Body.setPosition(first, firstDestination)');
    expect(scriptContent).toContain('Body.setPosition(target, secondDestination)');
    expect(scriptContent).toContain("return 'swapped'");
  });

  it('should render selection feedback and clean state on tool change, Eraser, or Clear', () => {
    expect(document.getElementById('swap-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawSwapMarker(timestamp)');
    expect(scriptContent).toContain('drawSwapMarker(timestamp)');
    expect(scriptContent).toContain("if (tool !== 'swap') resetSwapSelection(true)");
    expect(scriptContent).toContain('if (swapFirstBody && removedBodyIds.has(swapFirstBody.id)) swapFirstBody = null');
    expect(scriptContent).toContain("document.getElementById('swap-feedback').textContent = ''");
    expect(scriptContent).toContain("swap: '#00ffee'");
  });
});

// ============================================
// FLIPPER TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Flipper Tool', () => {
  it('should expose Flipper as the final selectable toolbar tool', () => {
    const flipperBtn = document.querySelector('[data-tool="flipper"]');
    expect(flipperBtn).not.toBeNull();
    expect(flipperBtn?.getAttribute('aria-label')).toContain('pinball flipper');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'flipper'");
    expect(scriptContent).toContain('placeOrActivateFlipperAt(pos)');
  });

  it('should alternate left and right placement with mirrored target angles', () => {
    const nextSource = scriptContent.match(/function getNextFlipperSide\([\s\S]*?\n\}/)?.[0];
    const angleSource = scriptContent.match(/function getFlipperAngles\([\s\S]*?\n\}/)?.[0];
    expect(nextSource).toBeTruthy();
    expect(angleSource).toBeTruthy();
    const getNextFlipperSide = new Function(`${nextSource}; return getNextFlipperSide;`)();
    const getFlipperAngles = new Function(`${angleSource}; return getFlipperAngles;`)();

    expect(getNextFlipperSide('left')).toBe('right');
    expect(getNextFlipperSide('right')).toBe('left');
    expect(getFlipperAngles('left')).toEqual({ rest: 0.18, active: -0.78 });
    expect(getFlipperAngles('right')).toEqual({ rest: -0.18, active: 0.78 });
  });

  it('should create a pinned paddle and fire it with touch-friendly targeting', () => {
    expect(scriptContent).toContain('function createFlipperAssembly(x, y, side)');
    expect(scriptContent).toContain("label: 'flipper'");
    expect(scriptContent).toContain("label: 'flipper-pivot'");
    expect(scriptContent).toContain('Constraint.create({');
    expect(scriptContent).toContain("type:'flipper-pin'");
    expect(scriptContent).toContain('let nextFlipperSide = \'left\'');
    expect(scriptContent).toContain('function activateFlipperAt(pos)');
    expect(scriptContent).toContain('Matter.Query.point(bodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('flipper.activeFrames = FLIPPER_ACTIVE_FRAMES');
    expect(scriptContent).toContain('getFlipperAngularVelocity(flipper.side, flipper.body.angle, true)');
  });

  it('should spring back, render feedback, and clean up through Eraser or Clear', () => {
    expect(document.getElementById('flipper-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain("case 'flipper':");
    expect(scriptContent).toContain("case 'flipper-pivot':");
    expect(scriptContent).toContain('const active = f.activeFrames > 0');
    expect(scriptContent).toContain('Body.setAngularVelocity(f.body, targetVelocity)');
    expect(scriptContent).toContain('if (f.body === target || f.pivot === target)');
    expect(scriptContent).toContain('flippers = [];');
    expect(scriptContent).toContain("nextFlipperSide = 'left';");
    expect(scriptContent).toContain("flipper: '#ff8800'");
  });
});

// ============================================
// MOTOR TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Motor Tool', () => {
  it('should expose Motor as the final selectable toolbar tool', () => {
    const motorBtn = document.querySelector('[data-tool="motor"]');
    expect(motorBtn).not.toBeNull();
    expect(motorBtn?.getAttribute('aria-label')).toContain('Motorize');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'motor'");
    expect(scriptContent).toContain('toggleMotorAt(pos)');
  });

  it('should cycle a motor clockwise, counter-clockwise, then off', () => {
    const source = scriptContent.match(/function getNextMotorDirection\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getNextMotorDirection = new Function(`${source}; return getNextMotorDirection;`)();

    expect(getNextMotorDirection(0)).toBe(1);
    expect(getNextMotorDirection(1)).toBe(-1);
    expect(getNextMotorDirection(-1)).toBe(0);
  });

  it('should motorize dynamic top-level bodies with touch-friendly targeting', () => {
    expect(scriptContent).toContain('let motorizedBodies = new Map()');
    expect(scriptContent).toContain('function isMotorableBody(b)');
    expect(scriptContent).toContain('!b.isStatic && b.parent === b');
    expect(scriptContent).toContain('Matter.Query.point(motorableBodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('motorizedBodies.set(target, direction)');
    expect(scriptContent).toContain('Body.setAngularVelocity(target, direction * 0.24)');
    expect(scriptContent).toContain('const targetSpeed = direction * 0.24');
  });

  it('should render motor state, announce changes, and clean up on erase or Clear', () => {
    expect(document.getElementById('motor-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('function drawMotorMarkers(timestamp)');
    expect(scriptContent).toContain('drawMotorMarkers(timestamp)');
    expect(scriptContent).toContain("direction === 1 ? '↻' : '↺'");
    expect(scriptContent).toContain('motorizedBodies.delete(b)');
    expect(scriptContent).toContain('motorizedBodies.clear()');
    expect(scriptContent).toContain("motor: '#ff66cc'");
  });
});

// ============================================
// CLONE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Clone Tool', () => {
  it('should expose Clone as the final selectable toolbar tool', () => {
    const cloneBtn = document.querySelector('[data-tool="clone"]');
    expect(cloneBtn).not.toBeNull();
    expect(cloneBtn?.getAttribute('aria-label')).toContain('Clone');
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'clone'");
    expect(scriptContent).toContain('cloneBodyAt(pos)');
  });

  it('should choose a bounded duplicate position on either side of the canvas', () => {
    const source = scriptContent.match(/function getClonePosition\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getClonePosition = new Function(`${source}; return getClonePosition;`)();
    const leftBody = { position: { x: 80, y: 100 }, bounds: { min: { x: 60, y: 80 }, max: { x: 100, y: 120 } } };
    const rightBody = { position: { x: 470, y: 285 }, bounds: { min: { x: 450, y: 265 }, max: { x: 490, y: 305 } } };

    expect(getClonePosition(leftBody, 500, 300)).toEqual({ x: 126, y: 86, direction: 1 });
    expect(getClonePosition(rightBody, 500, 300)).toEqual({ x: 424, y: 252, direction: -1 });
  });

  it('should clone standalone dynamic geometry, appearance, scale, and behavior flags', () => {
    expect(scriptContent).toContain('function isCloneableBody(b)');
    expect(scriptContent).toContain("b.label === 'chain-link'");
    expect(scriptContent).toContain('b.isStatic');
    expect(scriptContent).toContain('b.parent !== b');
    expect(scriptContent).toContain('Composite.allConstraints(world).some');
    expect(scriptContent).toContain('function createBodyClone(source, position)');
    expect(scriptContent).toContain('Bodies.fromVertices(position.x, position.y, localVertices');
    expect(scriptContent).toContain('render: { ...source.render }');
    expect(scriptContent).toContain('clone.resizeScale = source.resizeScale || 1');
    expect(scriptContent).toContain('clone.isBomb = Boolean(source.isBomb)');
    expect(scriptContent).toContain("if (clone.render?.type === 'rocket') rocketBodies.push(clone)");
  });

  it('should provide touch targeting, visible feedback, and Clear cleanup', () => {
    expect(scriptContent).toContain('Matter.Query.point(cloneableBodies, pos)');
    expect(scriptContent).toContain('let nearestDist = 46');
    expect(scriptContent).toContain('function addCloneBurst(source, clone)');
    expect(scriptContent).toContain('function showCloneFeedback()');
    expect(document.getElementById('clone-feedback')?.getAttribute('role')).toBe('status');
    expect(scriptContent).toContain('clearTimeout(cloneFeedbackTimer)');
    expect(scriptContent).toContain("document.getElementById('clone-feedback').textContent = ''");
    expect(scriptContent).toContain("clone: '#cc99ff'");
  });
});

// ============================================
// RESIZE TOOL TESTS (Code Analysis + Pure Logic)
// ============================================

describe('Resize Tool', () => {
  it('should wire Resize through selectable tool state and a one-button mode toggle', () => {
    const resizeBtn = document.querySelector('[data-tool="resize"]');
    expect(resizeBtn).not.toBeNull();
    expect(resizeBtn?.getAttribute('aria-label')).toContain('grow mode');
    expect(scriptContent).toContain("currentTool === 'resize'");
    expect(scriptContent).toContain("resizeMode = resizeMode === 'grow' ? 'shrink' : 'grow'");
    expect(scriptContent).toContain('function updateResizeButton()');
  });

  it('should keep resize steps within safe limits in both modes', () => {
    const source = scriptContent.match(/function getResizeStep\([\s\S]*?\n\}/)?.[0];
    expect(source).toBeTruthy();
    const getResizeStep = new Function(`${source}; return getResizeStep;`)();

    expect(getResizeStep(1, 'grow').nextScale).toBeCloseTo(1.35);
    expect(getResizeStep(1, 'shrink').nextScale).toBeCloseTo(1 / 1.35);
    expect(getResizeStep(3.3, 'grow')).toBeNull();
    expect(getResizeStep(0.4, 'shrink')).toBeNull();
  });

  it('should scale only standalone dynamic bodies and provide visible feedback', () => {
    expect(scriptContent).toContain('function isResizableBody(b)');
    expect(scriptContent).toContain("b.label === 'wall'");
    expect(scriptContent).toContain('b.isStatic');
    expect(scriptContent).toContain('b.parent !== b');
    expect(scriptContent).toContain('Composite.allConstraints(world).some');
    expect(scriptContent).toContain('function resizeBodyAt(pos)');
    expect(scriptContent).toContain('Matter.Query.point(resizableBodies, pos)');
    expect(scriptContent).toContain('Body.scale(target, step.factor, step.factor)');
    expect(scriptContent).toContain('target.resizeScale = step.nextScale');
    expect(scriptContent).toContain('function addResizeBurst(body, growing)');
    expect(scriptContent).toContain('function showResizeFeedback(scale, growing)');
    expect(document.getElementById('resize-feedback')?.getAttribute('role')).toBe('status');
  });

  it('should render at the transformed size and reset mode on Clear', () => {
    expect(scriptContent).toContain('const resizeScale = b.resizeScale || 1');
    expect(scriptContent).toContain('spawnScale * clearScale * resizeScale');
    expect(scriptContent).toContain("resizeMode = 'grow';\n  updateResizeButton();");
    expect(scriptContent).toContain("document.getElementById('resize-feedback').textContent = ''");
    expect(scriptContent).toContain("resize: '#66ff99'");
  });
});

describe('Dino Tool', () => {
  it('should cycle three dinosaur types from the same toolbar button', () => {
    const dinoBtn = document.querySelector('[data-tool="dino"]');
    expect(dinoBtn).not.toBeNull();
    expect(dinoBtn?.querySelector('.dino-label')?.textContent).toBe('REX');
    expect(dinoBtn?.getAttribute('aria-label')).toContain('T. rex');
    expect(scriptContent).toContain("const DINO_KIND_ORDER = ['trex', 'triceratops', 'sauropod']");
    expect(scriptContent).toContain("currentTool === 'dino'");
    expect(scriptContent).toContain('dinoKind = getNextDinoKind(dinoKind)');
    expect(scriptContent).toContain('function updateDinoButton()');
    expect(scriptContent).toContain("dinoKind = 'trex';\n        updateDinoButton();");
  });

  it('should keep the original T. rex hull as the default type', () => {
    expect(scriptContent).toContain('Original T. rex hull so default spawns and old saves stay the same.');
    expect(scriptContent).toContain('{x:0, y:-30}, {x:15, y:-30}, {x:20, y:-20}, {x:30, y:-20}');
    expect(scriptContent).toContain("{x:25, y:30}, {x:15, y:30}, {x:15, y:15}, {x:5, y:15}");
    expect(scriptContent).toContain("case 'triceratops':");
    expect(scriptContent).toContain("case 'sauropod':");
  });

  it('should persist the chosen type on the body and restore the toolbar from saves', () => {
    expect(scriptContent).toContain("render: { type:'dino', color, dinoKind: kind, dinoScale: scale }");
    expect(scriptContent).toContain('anchoredBodies, resizeMode, dinoKind, carKind, rocketKind, motorizedBodies');
    expect(scriptContent).toContain("game.state.dinoKind = 'trex'");
    expect(scriptContent).toContain('drawDinoSprite(ctx, b, color)');
    expect(scriptContent).toContain("dinoKind = 'trex';\n  updateDinoButton();");
  });
});

describe('Car Tool', () => {
  it('should cycle three car types from the same toolbar button without changing the emoji', () => {
    const carBtn = document.querySelector('[data-tool="car"]');
    expect(carBtn).not.toBeNull();
    expect(carBtn?.querySelector('.icon')?.textContent).toBe('🚗');
    expect(carBtn?.querySelector('.car-label')?.textContent).toBe('SPORT');
    expect(carBtn?.getAttribute('aria-label')).toContain('sports car');
    expect(scriptContent).toContain("const CAR_KIND_ORDER = ['sports', 'pickup', 'bus']");
    expect(scriptContent).toContain("currentTool === 'car'");
    expect(scriptContent).toContain('carKind = getNextCarKind(carKind)');
    expect(scriptContent).toContain('function updateCarButton()');
    expect(scriptContent).toContain("carKind = 'sports';\n        updateCarButton();");
    expect(scriptContent).not.toContain('car-icon');
  });

  it('should keep the original chassis and wheels as the default type', () => {
    expect(scriptContent).toContain('Original sports-car chassis so default spawns and old saves stay the same.');
    expect(scriptContent).toContain('const chassisW = 60, chassisH = 20');
    expect(scriptContent).toContain('const wheelR = 10');
    expect(scriptContent).toContain('Bodies.circle(x - 20, y + 15, wheelR');
    expect(scriptContent).toContain('Bodies.circle(x + 20, y + 15, wheelR');
    expect(scriptContent).toContain('function drawPickupCar(');
    expect(scriptContent).toContain('function drawBusCar(');
  });

  it('should persist the chosen type on the chassis and restore the toolbar from saves', () => {
    expect(scriptContent).toContain("render: { type:'car-body', color:'#0abdc6', carKind: kind }");
    expect(scriptContent).toContain("game.state.carKind = 'sports'");
    expect(scriptContent).toContain('drawCarSprite(ctx, b, color)');
    expect(scriptContent).toContain("carKind = 'sports';\n  updateCarButton();");
    expect(scriptContent).toContain('bodiesToClear.forEach(b => Composite.remove(world, b, true))');
  });
});

describe('Rocket Tool', () => {
  it('should cycle three rocket types from the same toolbar button without changing the emoji', () => {
    const rocketBtn = document.querySelector('[data-tool="rocket"]');
    expect(rocketBtn).not.toBeNull();
    expect(rocketBtn?.querySelector('.icon')?.textContent).toBe('🚀');
    expect(rocketBtn?.querySelector('.rocket-label')?.textContent).toBe('FIN');
    expect(rocketBtn?.getAttribute('aria-label')).toContain('finned rocket');
    expect(scriptContent).toContain("const ROCKET_KIND_ORDER = ['classic', 'shuttle', 'firework']");
    expect(scriptContent).toContain("currentTool === 'rocket'");
    expect(scriptContent).toContain('rocketKind = getNextRocketKind(rocketKind)');
    expect(scriptContent).toContain('function updateRocketButton()');
    expect(scriptContent).toContain("rocketKind = 'classic';\n        updateRocketButton();");
    expect(scriptContent).not.toContain('rocket-icon');
  });

  it('should keep the original 18x50 hull as the default type', () => {
    expect(scriptContent).toContain('Original 18x50 hull so default spawns and old saves stay the same.');
    expect(scriptContent).toContain('Bodies.rectangle(x, y, 18, 50');
    expect(scriptContent).toContain('function drawShuttleRocket(');
    expect(scriptContent).toContain('function drawFireworkRocket(');
  });

  it('should persist the chosen type on the body and restore the toolbar from saves', () => {
    expect(scriptContent).toContain("render: { type:'rocket', color:'#ff6600', rocketKind: kind }");
    expect(scriptContent).toContain("game.state.rocketKind = 'classic'");
    expect(scriptContent).toContain('drawRocketSprite(ctx, b, color)');
    expect(scriptContent).toContain("rocketKind = 'classic';\n  updateRocketButton();");
    expect(scriptContent).toContain('rocketBodies.push(body)');
  });
});

// ============================================
// ANCHOR TOOL TESTS (Code Analysis)
// ============================================

describe('Anchor Tool', () => {
  it('should wire Anchor through the shared selectable tool state', () => {
    const anchorBtn = document.querySelector('[data-tool="anchor"]');
    expect(anchorBtn).not.toBeNull();
    expect(anchorBtn?.classList.contains('tool-btn')).toBe(true);
    expect(scriptContent).toContain('currentTool = tool');
    expect(scriptContent).toContain("currentTool === 'anchor'");
  });

  it('should toggle tapped bodies between dynamic and static state', () => {
    expect(scriptContent).toContain('function toggleAnchorAt(pos)');
    expect(scriptContent).toContain('Matter.Query.point(anchorableBodies, pos)');
    expect(scriptContent).toContain('const anchored = !target.isAnchored');
    expect(scriptContent).toContain('Body.setStatic(target, true)');
    expect(scriptContent).toContain('Body.setStatic(target, false)');
    expect(scriptContent).toContain('anchoredBodies.add(target)');
    expect(scriptContent).toContain('anchoredBodies.delete(target)');
  });

  it('should provide visible feedback and reset Anchor state on Clear', () => {
    expect(scriptContent).toContain('function drawAnchorMarkers(timestamp)');
    expect(scriptContent).toContain('drawAnchorMarkers(timestamp)');
    expect(scriptContent).toContain("anchor: '#00e5ff'");
    expect(scriptContent).toContain('anchoredBodies.clear()');
    expect(scriptContent).toContain('!b.isStatic || b.isAnchored');
  });

  it('should exclude arena and static utility bodies while allowing anchored bodies to be released', () => {
    expect(scriptContent).toContain("b.label !== 'wall'");
    expect(scriptContent).toContain('(b.isAnchored || !b.isStatic)');
  });
});

// ============================================
// CHAOS BUTTON EXISTENCE TESTS
// ============================================

describe('Chaos Button Existence', () => {
  const chaosIds = [
    'btn-explode', 'btn-quake', 'btn-wind', 'btn-blackhole', 'btn-antigrav',
    'btn-timewarp', 'btn-rain', 'btn-gravflip', 'btn-megabounce', 'btn-vortex',
    'btn-tornado', 'btn-freeze', 'btn-popcorn', 'btn-shuffle', 'btn-target',
    'btn-ocean', 'btn-jenga', 'btn-ambient', 'btn-screenshot', 'btn-clear', 'btn-pause'
  ];

  chaosIds.forEach(id => {
    it(`should have chaos button with id '${id}'`, () => {
      const btn = document.getElementById(id);
      expect(btn).not.toBeNull();
      expect(btn.classList.contains('chaos-btn')).toBe(true);
    });
  });

  it('should have exactly 23 chaos bar buttons, including Save and Load', () => {
    const buttons = document.querySelectorAll('#chaos-bar .chaos-btn');
    expect(buttons.length).toBe(23);
  });

  it('should have clear and pause as safe buttons', () => {
    const clearBtn = document.getElementById('btn-clear');
    const pauseBtn = document.getElementById('btn-pause');
    expect(clearBtn.classList.contains('safe')).toBe(true);
    expect(pauseBtn.classList.contains('safe')).toBe(true);
  });
});

// ============================================
// GRAVITY/PLANET BUTTON TESTS
// ============================================

describe('Gravity/Planet Selection', () => {
  const planets = [
    { gravity: '1', name: 'Earth', emoji: '🌍' },
    { gravity: '0.166', name: 'Moon', emoji: '🌙' },
    { gravity: '0.38', name: 'Mars', emoji: '🔴' },
    { gravity: '2.53', name: 'Jupiter', emoji: '🟠' },
    { gravity: '0', name: 'Space', emoji: '🚀' },
  ];

  planets.forEach(({ gravity, name }) => {
    it(`should have ${name} button with gravity ${gravity}`, () => {
      const btn = document.querySelector(`[data-gravity="${gravity}"]`);
      expect(btn).not.toBeNull();
      expect(btn.dataset.name).toBe(name);
      expect(btn.classList.contains('planet-btn')).toBe(true);
    });
  });

  it('should have exactly 5 planet buttons', () => {
    const buttons = document.querySelectorAll('.planet-btn');
    expect(buttons.length).toBe(5);
  });

  it('should have Earth selected by default', () => {
    const earthBtn = document.querySelector('[data-gravity="1"]');
    expect(earthBtn.classList.contains('active')).toBe(true);
  });
});

// ============================================
// UI ELEMENT TESTS
// ============================================

describe('UI Elements', () => {
  it('should have canvas element with id "game"', () => {
    const canvas = document.getElementById('game');
    expect(canvas).not.toBeNull();
    expect(canvas.tagName.toLowerCase()).toBe('canvas');
  });

  it('should have object count display', () => {
    const objCount = document.getElementById('obj-count');
    expect(objCount).not.toBeNull();
    expect(objCount.textContent).toBe('0');
  });

  it('should have planet name display', () => {
    const planetName = document.getElementById('planet-name');
    expect(planetName).not.toBeNull();
    expect(planetName.textContent).toBe('EARTH');
  });

  it('should have toolbar toggle button', () => {
    const toggle = document.getElementById('toggle-toolbar');
    expect(toggle).not.toBeNull();
    expect(toggle.textContent).toContain('OBJECTS');
  });

  it('should have chaos bar toggle button', () => {
    const toggle = document.getElementById('toggle-chaos');
    expect(toggle).not.toBeNull();
    expect(toggle.textContent).toContain('CHAOS');
  });

  it('should have app container', () => {
    const app = document.getElementById('app');
    expect(app).not.toBeNull();
  });

  it('should have canvas wrap', () => {
    const wrap = document.getElementById('canvas-wrap');
    expect(wrap).not.toBeNull();
  });

  it('should have topbar', () => {
    const topbar = document.getElementById('topbar');
    expect(topbar).not.toBeNull();
  });

  it('should have toolbar', () => {
    const toolbar = document.getElementById('toolbar');
    expect(toolbar).not.toBeNull();
  });

  it('should have chaos-bar', () => {
    const chaosBar = document.getElementById('chaos-bar');
    expect(chaosBar).not.toBeNull();
  });

  it('should have gravity panel', () => {
    const gravPanel = document.getElementById('gravity-panel');
    expect(gravPanel).not.toBeNull();
  });
});

// ============================================
// CODE PATTERN TESTS (Static Analysis)
// ============================================

describe('Code Structure - spawnObject Function', () => {
  it('should have spawnObject function defined', () => {
    expect(scriptContent).toContain('function spawnObject(');
  });

  it('should have switch statement on currentTool', () => {
    expect(scriptContent).toContain('switch(currentTool)');
  });

  it('should have case for ball', () => {
    expect(scriptContent).toContain("case 'ball':");
  });

  it('should have case for block', () => {
    expect(scriptContent).toContain("case 'block':");
  });

  it('should have case for rocket', () => {
    expect(scriptContent).toContain("case 'rocket':");
  });

  it('should have case for car', () => {
    expect(scriptContent).toContain("case 'car':");
  });

  it('should have case for dino', () => {
    expect(scriptContent).toContain("case 'dino':");
  });

  it('should have case for bomb', () => {
    expect(scriptContent).toContain("case 'bomb':");
  });

  it('should have case for star', () => {
    expect(scriptContent).toContain("case 'star':");
  });

  it('should have case for balloon', () => {
    expect(scriptContent).toContain("case 'balloon':");
  });

  it('should have case for beachball', () => {
    expect(scriptContent).toContain("case 'beachball':");
  });

  it('should have case for duck', () => {
    expect(scriptContent).toContain("case 'duck':");
  });

  it('should have case for domino', () => {
    expect(scriptContent).toContain("case 'domino':");
  });

  it('should have case for anvil', () => {
    expect(scriptContent).toContain("case 'anvil':");
  });

  it('should have case for ragdoll', () => {
    expect(scriptContent).toContain("case 'ragdoll':");
  });

  it('should have case for trampoline', () => {
    expect(scriptContent).toContain("case 'trampoline':");
  });

  it('should have case for bumper', () => {
    expect(scriptContent).toContain("case 'bumper':");
  });

  it('should have case for wrecking', () => {
    expect(scriptContent).toContain("case 'wrecking':");
  });

  it('should have case for conveyor-left', () => {
    expect(scriptContent).toContain("case 'conveyor-left':");
  });

  it('should have case for conveyor-right', () => {
    expect(scriptContent).toContain("case 'conveyor-right':");
  });

  it('should have case for ice', () => {
    expect(scriptContent).toContain("case 'ice':");
  });

  it('should have case for fan', () => {
    expect(scriptContent).toContain("case 'fan':");
  });

  it('should have case for chain-link', () => {
    expect(scriptContent).toContain("case 'chain-link':");
  });
});

// ============================================
// CONVEYOR BUG FIX VERIFICATION
// ============================================

describe('Conveyor Bug Fix', () => {
  it('should use currentTool for conveyor direction check (BUG FIX)', () => {
    // The bug was: `const dir = tool === 'conveyor-right' ? 1 : -1;`
    // Fixed to: `const dir = currentTool === 'conveyor-right' ? 1 : -1;`
    
    // Check that the correct pattern exists
    expect(scriptContent).toContain("currentTool === 'conveyor-right'");
    
    // Make sure the buggy pattern is NOT present
    // The buggy line would have `tool ===` in the conveyor case
    const conveyorCaseMatch = scriptContent.match(
      /case 'conveyor-left':[\s\S]*?case 'conveyor-right':[\s\S]*?{[\s\S]*?const dir = (.*?);/
    );
    
    expect(conveyorCaseMatch).not.toBeNull();
    if (conveyorCaseMatch) {
      // The direction assignment should use currentTool, not tool
      expect(conveyorCaseMatch[1]).toContain('currentTool');
      expect(conveyorCaseMatch[1]).not.toMatch(/^tool\s*===/);
    }
  });

  it('should set conveyor dir to -1 for conveyor-left', () => {
    // Verify the logic: if currentTool is NOT 'conveyor-right', dir = -1
    expect(scriptContent).toContain("currentTool === 'conveyor-right' ? 1 : -1");
  });

  it('should have conveyor body properties', () => {
    expect(scriptContent).toContain('isStatic: true');
    expect(scriptContent).toContain("label: 'conveyor'");
    expect(scriptContent).toContain("type:'conveyor'");
    expect(scriptContent).toContain('body.isConveyor = true');
    expect(scriptContent).toContain('body.conveyorDir = dir');
    expect(scriptContent).toContain('body.conveyorSpeed = 3');
    expect(scriptContent).toContain('conveyors.push(body)');
  });
});

// ============================================
// OBJECT PROPERTIES TESTS (Code Analysis)
// ============================================

describe('Object Properties in Code', () => {
  it('should set bomb isBomb flag', () => {
    expect(scriptContent).toContain('body.isBomb = true');
  });

  it('should set balloon isBalloon flag', () => {
    expect(scriptContent).toContain('body.isBalloon = true');
  });

  it('should set duck isDuck flag', () => {
    expect(scriptContent).toContain('body.isDuck = true');
  });

  it('should set bumper isBumper flag', () => {
    expect(scriptContent).toContain('body.isBumper = true');
  });

  it('should set trampoline isTrampoline flag', () => {
    expect(scriptContent).toContain('body.isTrampoline = true');
  });

  it('should track rocket bodies', () => {
    expect(scriptContent).toContain('rocketBodies.push(body)');
  });

  it('should track bumpers', () => {
    expect(scriptContent).toContain('bumpers.push(body)');
  });

  it('should track wrecking balls', () => {
    expect(scriptContent).toContain('wreckingBalls.push(');
  });

  it('should set balloon density very low', () => {
    expect(scriptContent).toContain('density: 0.0002');
  });

  it('should set anvil density high', () => {
    expect(scriptContent).toContain('density: 0.02');
  });

  it('should set trampoline restitution to 2.0', () => {
    expect(scriptContent).toContain('restitution: 2.0');
  });

  it('should set bumper restitution to 1.5', () => {
    expect(scriptContent).toContain('restitution: 1.5');
  });

  it('should create and track chain links', () => {
    expect(scriptContent).toContain('let chainLinks = []');
    expect(scriptContent).toContain("label: 'chain-link'");
    expect(scriptContent).toContain("type:'chain-link'");
    expect(scriptContent).toContain('body.chainConnections = 0');
    expect(scriptContent).toContain('chainLinks.push(body)');
  });
});

// ============================================
// BALLOON POPPING TESTS
// ============================================

describe('Balloon Popping', () => {
  function extractSection(startText, endText) {
    const start = scriptContent.indexOf(startText);
    expect(start).toBeGreaterThan(-1);
    const end = scriptContent.indexOf(endText, start);
    expect(end).toBeGreaterThan(start);
    return scriptContent.slice(start, end);
  }

  it('should define balloon pop threshold and feedback constants', () => {
    expect(scriptContent).toContain('const BALLOON_POP_REL_VELOCITY = 5');
    expect(scriptContent).toContain('const BALLOON_POP_BURST_PARTICLES = 18');
    expect(scriptContent).toContain('const BALLOON_POP_STRING_PARTICLES = 4');
    expect(scriptContent).toContain('const BALLOON_POP_DESTRUCTION_BONUS = 50');
  });

  it('should pop balloons with color-matched confetti, string remnants, and sound', () => {
    const popSection = extractSection('function popBalloon(', '// ── WALLS ──');
    expect(popSection).toContain('balloonBody.balloonPopped = true');
    expect(popSection).toContain('balloonBody.render?.color');
    expect(popSection).toContain('i < BALLOON_POP_BURST_PARTICLES');
    expect(popSection).toContain('ChaosParticles.CONFETTI');
    expect(popSection).toContain('i < BALLOON_POP_STRING_PARTICLES');
    expect(popSection).toContain('ChaosParticles.STRING');
    expect(popSection).toContain('playSound(1200 + Math.random() * 400');
    expect(popSection).toContain('playSound(300, 0.04');
    expect(popSection).toContain('hapticThrottled([8], 40)');
    expect(popSection).toContain('destructionMeter += BALLOON_POP_DESTRUCTION_BONUS');
  });

  it('should remove popped balloons and clean related interaction state', () => {
    const popSection = extractSection('function popBalloon(', '// ── WALLS ──');
    expect(popSection).toContain('Composite.allConstraints(world).forEach');
    expect(popSection).toContain('connectedConstraints.add(c)');
    expect(popSection).toContain('Composite.remove(world, c)');
    expect(popSection).toContain('Composite.remove(world, balloonBody)');
    expect(popSection).toContain('shatterDebounce.delete(balloonBody.id)');
    expect(popSection).toContain('portalCooldowns.delete(balloonBody.id)');
    expect(popSection).toContain('megaBounceOriginal.delete(balloonBody.id)');
    expect(popSection).toContain('ropes = ropes.filter');
    expect(popSection).toContain('if (grabBody === balloonBody)');
  });

  it('should trigger balloon pops only from hard non-static collisions', () => {
    const collisionSection = extractSection('// Balloon pop on hard impact', '// Pixel dust cloud on hard wall/floor impact');
    expect(collisionSection).toContain('const balloonBody = pair.bodyA.isBalloon');
    expect(collisionSection).toContain('!balloonHitter.isStatic');
    expect(collisionSection).toContain('const balloonRelVel = pair.impactSpeed ?? getRelativeVelocity(balloonBody, balloonHitter)');
    expect(collisionSection).toContain('balloonRelVel > BALLOON_POP_REL_VELOCITY');
    expect(collisionSection).toContain('popBalloon(balloonBody, balloonRelVel)');
    expect(collisionSection).toContain('return;');
  });

  it('should pop balloons caught in bomb blasts', () => {
    const bombSection = extractSection('// Apply force to nearby bodies', '// Chain reaction: check for nearby bombs and trigger them with stagger');
    expect(bombSection).toContain('if (b.isBalloon && popBalloon(b, BALLOON_POP_REL_VELOCITY + 3)) return;');
  });

  it('should draw balloon string particles as falling curls', () => {
    expect(scriptContent).toContain('} else if (mode === STRING) {');
    expect(scriptContent).toContain('ctx.quadraticCurveTo(s, 0, 0, s * 3)');
  });
});

// ============================================
// CHAOS FUNCTION TESTS (Code Analysis)
// ============================================

describe('Chaos Functions in Code', () => {
  it('should have randomExplosion function', () => {
    expect(scriptContent).toContain('function randomExplosion()');
  });

  it('should have explodeBomb function', () => {
    expect(scriptContent).toContain('function explodeBomb(');
  });

  it('should have placePortal function', () => {
    expect(scriptContent).toContain('function placePortal(');
  });

  it('should have createCar function', () => {
    expect(scriptContent).toContain('function createCar(');
    expect(scriptContent).toContain('function drawCarSprite(');
    expect(scriptContent).toContain('function updateCarButton()');
  });

  it('should have createRocket function', () => {
    expect(scriptContent).toContain('function createRocket(');
    expect(scriptContent).toContain('function drawRocketSprite(');
    expect(scriptContent).toContain('function updateRocketButton()');
  });

  it('should have createDino function', () => {
    expect(scriptContent).toContain('function createDino(');
    expect(scriptContent).toContain('function getDinoVertices(');
    expect(scriptContent).toContain('function drawDinoSprite(');
    expect(scriptContent).toContain('function updateDinoButton()');
  });

  it('should have createRagdoll function', () => {
    expect(scriptContent).toContain('function createRagdoll(');
  });

  it('should have connectChainLink function', () => {
    expect(scriptContent).toContain('function connectChainLink(');
    expect(scriptContent).toContain("render: { type:'chain-link-constraint' }");
    expect(scriptContent).toContain('Composite.add(world, constraint)');
  });

  it('should have wind force handling', () => {
    expect(scriptContent).toContain('windForce');
    expect(scriptContent).toContain('windTimer');
  });

  it('should have black hole handling', () => {
    expect(scriptContent).toContain('blackHoleActive');
    expect(scriptContent).toContain('blackHoleTimer');
    expect(scriptContent).toContain('blackHolePos');
  });

  it('should have anti-gravity handling', () => {
    expect(scriptContent).toContain('antiGravActive');
    expect(scriptContent).toContain('antiGravTimer');
  });

  it('should have time warp handling', () => {
    expect(scriptContent).toContain('timeWarpActive');
    expect(scriptContent).toContain('timeWarpTimer');
  });

  it('should have tornado handling', () => {
    expect(scriptContent).toContain('tornadoActive');
    expect(scriptContent).toContain('tornadoTimer');
  });

  it('should have freeze handling', () => {
    expect(scriptContent).toContain('freezeActive');
    expect(scriptContent).toContain('freezeTimer');
  });

  it('should have vortex handling', () => {
    expect(scriptContent).toContain('vortexActive');
    expect(scriptContent).toContain('vortexTimer');
  });

  it('should have mega bounce handling', () => {
    expect(scriptContent).toContain('megaBounceActive');
    expect(scriptContent).toContain('megaBounceTimer');
  });

  it('should have popcorn handling', () => {
    expect(scriptContent).toContain('popcornActive');
    expect(scriptContent).toContain('popcornTimer');
  });
});

// ============================================
// RENDERING TESTS (Code Analysis)
// ============================================

describe('Rendering Types in Code', () => {
  const renderTypes = [
    'ball', 'block', 'rocket', 'bomb', 'balloon', 'star', 'beachball',
    'duck', 'domino', 'anvil', 'trampoline', 'conveyor', 'bumper',
    'dino', 'car-body', 'wheel', 'drawn', 'wrecking-anchor', 'wrecking-ball',
    'ragdoll-head', 'ragdoll-torso', 'ragdoll-limb', 'ice', 'fan', 'chain-link'
  ];

  renderTypes.forEach(type => {
    it(`should have render case for '${type}'`, () => {
      expect(scriptContent).toContain(`case '${type}':`);
    });
  });
});

// ============================================
// COLLISION HEATMAP TESTS
// ============================================

describe('Collision Heatmap Overlay', () => {
  it('should define heatmap grid state and constants', () => {
    expect(scriptContent).toContain('const HEAT_CELL = 24');
    expect(scriptContent).toContain('const HEAT_DECAY_PER_FRAME = 0.992');
    expect(scriptContent).toContain('let heatGrid = []');
    expect(scriptContent).toContain('let heatCanvas = null');
  });

  it('should initialize heatmap dimensions on resize', () => {
    expect(scriptContent).toContain('function initCollisionHeatmap()');
    expect(scriptContent).toContain('initCollisionHeatmap();');
    expect(scriptContent).toContain('new Float32Array(heatCols)');
  });

  it('should record collision heat from relative velocity impacts', () => {
    expect(scriptContent).toContain('function recordCollisionHeat(');
    expect(scriptContent).toContain('recordCollisionHeat(px, py, relVel)');
    expect(scriptContent).toContain('heatGrid[row][col] = Math.min(1');
  });

  it('should draw the heatmap under objects in the render loop', () => {
    expect(scriptContent).toContain('function drawCollisionHeatmap(dt)');
    expect(scriptContent).toContain("ctx.globalCompositeOperation = 'screen'");
    expect(scriptContent).toContain("ctx.filter = 'blur(10px)'");
    expect(scriptContent).toMatch(/drawGrid\(\);[\s\S]*drawCollisionHeatmap\(dt\);[\s\S]*drawRipples\(dt\);/);
  });

  it('should clear heatmap state during scene reset', () => {
    expect(scriptContent).toContain('function resetCollisionHeatmap()');
    expect(scriptContent).toContain('resetCollisionHeatmap();');
  });
});

// ============================================
// EVENT HANDLER TESTS (Code Analysis)
// ============================================

describe('Event Handlers in Code', () => {
  it('should have tool button click handlers', () => {
    expect(scriptContent).toContain("document.querySelectorAll('.tool-btn')");
    expect(scriptContent).toContain("addEventListener('click'");
  });

  it('should have planet button click handlers', () => {
    expect(scriptContent).toContain("document.querySelectorAll('.planet-btn')");
  });

  it('should have canvas mouse/touch handlers', () => {
    expect(scriptContent).toContain("canvas.addEventListener('mousedown'");
    expect(scriptContent).toContain("canvas.addEventListener('mousemove'");
    expect(scriptContent).toContain("canvas.addEventListener('mouseup'");
    expect(scriptContent).toContain("canvas.addEventListener('touchstart'");
    expect(scriptContent).toContain("canvas.addEventListener('touchmove'");
    expect(scriptContent).toContain("canvas.addEventListener('touchend'");
  });

  it('should have resize handler', () => {
    expect(scriptContent).toContain("window.addEventListener('resize'");
  });

  it('should have collision event handler', () => {
    expect(scriptContent).toContain("Events.on(engine, 'collisionStart'");
  });
});

// ============================================
// KEYBOARD SHORTCUT TESTS
// ============================================

describe('Keyboard Shortcuts', () => {
  it('should define desktop shortcut maps for tools and chaos actions', () => {
    expect(scriptContent).toContain('const TOOL_SHORTCUTS = {');
    expect(scriptContent).toContain("'1': 'ball'");
    expect(scriptContent).toContain("'2': 'block'");
    expect(scriptContent).toContain("'3': 'bomb'");
    expect(scriptContent).toContain("d: 'draw'");
    expect(scriptContent).toContain("g: 'grab'");
    expect(scriptContent).toContain("y: 'chain-link'");
    expect(scriptContent).toContain("delete: 'eraser'");
    expect(scriptContent).toContain('const CHAOS_SHORTCUTS = {');
    expect(scriptContent).toContain("e: 'btn-explode'");
    expect(scriptContent).toContain("q: 'btn-quake'");
    expect(scriptContent).toContain("x: 'btn-blackhole'");
    expect(scriptContent).toContain("z: 'btn-freeze'");
    expect(scriptContent).toContain("l: 'btn-rain'");
  });

  it('should route shortcuts through existing buttons with flash feedback', () => {
    expect(scriptContent).toContain('function isEditableShortcutTarget(');
    expect(scriptContent).toContain('function flashShortcutButton(');
    expect(scriptContent).toContain('function triggerShortcutButton(');
    expect(scriptContent).toContain('function handleKeyboardShortcut(');
    expect(scriptContent).toContain('btn.click()');
    expect(scriptContent).toContain("btn.classList.add('shortcut-flash')");
    expect(scriptContent).toContain("document.querySelector(`.tool-btn[data-tool=\"${tool}\"]`)");
    expect(scriptContent).toContain("document.getElementById('btn-pause')");
    expect(scriptContent).toContain("document.getElementById('btn-clear')");
  });

  it('should ignore editable targets and preserve the Konami listener', () => {
    const shortcutIdx = scriptContent.indexOf('function handleKeyboardShortcut(');
    const konamiIdx = scriptContent.indexOf('konamiBuffer.push(e.key)');
    const shortcutCallIdx = scriptContent.lastIndexOf('handleKeyboardShortcut(e)');
    expect(shortcutIdx).toBeGreaterThan(-1);
    expect(konamiIdx).toBeGreaterThan(-1);
    expect(shortcutCallIdx).toBeGreaterThan(konamiIdx);
    expect(scriptContent).toContain("tag === 'INPUT'");
    expect(scriptContent).toContain("tag === 'TEXTAREA'");
    expect(scriptContent).toContain("tag === 'SELECT'");
  });
});

// ============================================
// PHYSICS ENGINE SETUP TESTS
// ============================================

describe('Physics Engine Setup', () => {
  it('should initialize the Rapier engine', () => {
    expect(scriptContent).toContain('Engine.create(');
    expect(html).toContain('ChaosPhysics.initialize(Rapier, readBodyMotion)');
  });

  it('should set up walls', () => {
    expect(scriptContent).toContain('function rebuildWalls()');
    expect(scriptContent).toContain('walls = [');
  });

  it('should have main loop', () => {
    expect(scriptContent).toContain('function loop(');
    expect(scriptContent).toContain('requestAnimationFrame(loop)');
  });

  it('should update physics engine', () => {
    expect(scriptContent).toContain('Engine.update(engine');
  });

  it('should have gravity direction support', () => {
    expect(scriptContent).toContain('gravityAngle');
    expect(scriptContent).toContain('gravityTarget');
  });
});

// ============================================
// AUDIO TESTS (Code Analysis)
// ============================================

describe('Audio Functions', () => {
  it('should have playSound function', () => {
    expect(scriptContent).toContain('function playSound(');
  });

  it('should have playBoom function', () => {
    expect(scriptContent).toContain('function playBoom()');
  });

  it('should have playBounce function', () => {
    expect(scriptContent).toContain('function playBounce()');
  });

  it('should have playSqueak function', () => {
    expect(scriptContent).toContain('function playSqueak()');
  });

  it('should have playSpawn function', () => {
    expect(scriptContent).toContain('function playSpawn()');
  });

  it('should quantize collision audio to pentatonic notes', () => {
    expect(scriptContent).toContain('const PENTATONIC_IMPACT_SCALE = [');
    expect(scriptContent).toContain('130.81, 146.83, 164.81, 196.00, 220.00');
    expect(scriptContent).toContain('523.25, 587.33, 659.25, 783.99, 880.00');
    expect(scriptContent).toContain('const IMPACT_MATERIAL_OCTAVES = {');
    expect(scriptContent).toContain('function randomPentatonicNote(');
    expect(scriptContent).toContain('function musicalImpactFreq(');
    expect(scriptContent).toContain('function musicalImpactHarmony(');
    expect(scriptContent).toContain('playSound(randomPentatonicNote(5), 0.08');
    expect(scriptContent).toContain("const freq = musicalImpactFreq('metal', intensity)");
    expect(scriptContent).toContain("const freq = musicalImpactFreq('rubber', intensity)");
    expect(scriptContent).toContain("const freq = musicalImpactFreq('wood', intensity)");
    expect(scriptContent).toContain("const freq = musicalImpactFreq('plastic', intensity)");
    expect(scriptContent).toContain("playSound(musicalImpactFreq('default', intensity), 0.08");
  });
});

// ============================================
// HAPTIC FEEDBACK TESTS (Code Analysis)
// ============================================

describe('Haptic Feedback', () => {
  it('should define safe haptic helpers', () => {
    expect(scriptContent).toContain('let lastHapticTime = -Infinity');
    expect(scriptContent).toContain('function haptic(pattern)');
    expect(scriptContent).toContain("typeof navigator !== 'undefined'");
    expect(scriptContent).toContain('navigator.vibrate(pattern)');
    expect(scriptContent).toContain('function hapticThrottled(pattern, minInterval = 50)');
    expect(scriptContent).toContain('performance.now()');
  });

  it('should add haptic pulses to tactile user actions', () => {
    const expectedPatterns = [
      'haptic([30, 20, 60])',
      'haptic([50, 30, 80])',
      'haptic([20, 10, 20, 10, 40, 10, 60])',
      'haptic([10, 5, 10, 5, 10, 5, 30])',
      'haptic([25])',
      'haptic([20, 10, 40])',
      'haptic([10, 10, 10, 10, 10])',
      'haptic([15])',
    ];

    expectedPatterns.forEach(pattern => {
      expect(scriptContent).toContain(pattern);
    });
  });

  it('should throttle hard collision haptics', () => {
    expect(scriptContent).toContain('if (relVel > 8 && impactBursts < (crowded ? 4 : 32))');
    expect(scriptContent).toContain('hapticThrottled(impactHaptic)');
  });
});

// ============================================
// IMPACT COMBO TESTS
// ============================================

describe('Impact Combo System', () => {
  function extractSection(startText, endText) {
    const start = scriptContent.indexOf(startText);
    expect(start).toBeGreaterThan(-1);
    const end = scriptContent.indexOf(endText, start);
    expect(end).toBeGreaterThan(start);
    return scriptContent.slice(start, end);
  }

  it('should define combo timing, threshold, and session-best state', () => {
    expect(scriptContent).toContain('const COMBO_WINDOW = 90');
    expect(scriptContent).toContain('const COMBO_MIN_REL_VELOCITY = 5');
    expect(scriptContent).toContain('const COMBO_MILESTONES = [5, 10, 20, 50]');
    expect(scriptContent).toContain('let comboCount = 0');
    expect(scriptContent).toContain('let comboTimer = 0');
    expect(scriptContent).toContain('let comboBest = 0');
    expect(scriptContent).toContain('let comboFlash = 0');
  });

  it('should register rapid hard impacts with escalating feedback', () => {
    const comboSection = extractSection('function registerImpactCombo(', 'function getRelativeVelocity(');
    expect(comboSection).toContain('if (relVel <= COMBO_MIN_REL_VELOCITY) return;');
    expect(comboSection).toContain('comboCount = comboTimer > 0 ? comboCount + 1 : 1');
    expect(comboSection).toContain('comboTimer = COMBO_WINDOW');
    expect(comboSection).toContain('comboBest = Math.max(comboBest, comboCount)');
    expect(comboSection).toContain('if (comboCount < 3) return;');
    expect(comboSection).toContain('playSound(pitch, 0.07');
    expect(comboSection).toContain('ChaosParticles.CONFETTI');
    expect(comboSection).toContain('COMBO_MILESTONES.includes(comboCount)');
    expect(comboSection).toContain('hapticThrottled([8, 20, 8], 80)');
    expect(comboSection).toContain('playBoom()');
  });

  it('should hook combos into collision energy and decay them over time', () => {
    expect(scriptContent).toContain('registerImpactCombo(relVel, px, py, comboBudget > 0)');
    expect(scriptContent).toContain('if (wallTick && comboTimer > 0) {');
    expect(scriptContent).toContain('comboTimer--');
    expect(scriptContent).toContain('if (comboTimer <= 0) comboCount = 0');
    expect(scriptContent).toContain('comboFlash = Math.max(0, comboFlash - dt * 3)');
  });

  it('should render a temporary combo HUD and clear active combo state', () => {
    expect(scriptContent).toContain('if (comboCount >= 3 && comboTimer > 0)');
    expect(scriptContent).toContain("ctx.fillText(comboCount + 'x COMBO'");
    expect(scriptContent).toContain("ctx.fillText('BEST ' + comboBest + 'x'");
    expect(scriptContent).toContain('comboCount = 0');
    expect(scriptContent).toContain('comboTimer = 0');
    expect(scriptContent).toContain('comboFlash = 0');
  });
});

// ============================================
// DRAWING MODE TESTS (Code Analysis)
// ============================================

describe('Drawing Mode', () => {
  it('should track draw mode state', () => {
    expect(scriptContent).toContain('let drawMode = false');
    expect(scriptContent).toContain('let drawPoints = []');
  });

  it('should have simplifyPath function', () => {
    expect(scriptContent).toContain('function simplifyPath(');
  });

  it('should create static bodies from drawn paths', () => {
    expect(scriptContent).toContain("label: 'drawn'");
  });
});

// ============================================
// ERASER TOOL TESTS (Code Analysis)
// ============================================

describe('Eraser Tool', () => {
  it('should have eraser tool button', () => {
    const eraserBtn = document.querySelector('[data-tool="eraser"]');
    expect(eraserBtn).not.toBeNull();
    expect(eraserBtn.textContent).toContain('Erase');
  });

  it('should include eraser accent color for tap feedback', () => {
    expect(scriptContent).toContain("eraser: '#ff4444'");
  });

  it('should define eraser helpers', () => {
    expect(scriptContent).toContain('function isErasableBody(');
    expect(scriptContent).toContain('function addErasePoof(');
    expect(scriptContent).toContain('function eraseBodyAt(');
  });

  it('should not erase boundary walls or target-practice targets', () => {
    expect(scriptContent).toContain("b.label !== 'wall'");
    expect(scriptContent).toContain('!b.isTarget');
  });

  it('should remove connected constraints and cleanup tracked state', () => {
    expect(scriptContent).toContain('Composite.allConstraints(world).forEach');
    expect(scriptContent).toContain('constraintsToRemove.add(c)');
    expect(scriptContent).toContain('Composite.remove(world, c)');
    expect(scriptContent).toContain('Composite.remove(world, b)');
    expect(scriptContent).toContain('rocketBodies = rocketBodies.filter');
    expect(scriptContent).toContain('bumpers = bumpers.filter');
    expect(scriptContent).toContain('conveyors = conveyors.filter');
    expect(scriptContent).toContain('magnets = magnets.filter');
    expect(scriptContent).toContain('chainLinks = chainLinks.filter');
  });

  it('should route eraser taps before bomb click handling', () => {
    const eraserIdx = scriptContent.indexOf("currentTool === 'eraser'");
    const bombClickIdx = scriptContent.indexOf('// Check if clicking a bomb');
    expect(eraserIdx).toBeGreaterThan(-1);
    expect(bombClickIdx).toBeGreaterThan(-1);
    expect(eraserIdx).toBeLessThan(bombClickIdx);
  });

  it('should give eraser visual, audio, and haptic feedback', () => {
    expect(scriptContent).toContain('particles.emit(');
    expect(scriptContent).toContain('haptic([8])');
    expect(scriptContent).toContain("playSound(650, 0.1, 'sine', 0.08)");
    expect(scriptContent).toContain("playSound(280, 0.08, 'triangle', 0.05)");
  });
});

// ============================================
// SLINGSHOT TESTS (Code Analysis)
// ============================================

describe('Slingshot Mechanics', () => {
  it('should track sling start position', () => {
    expect(scriptContent).toContain('let slingStart = null');
    expect(scriptContent).toContain('let slingCurrent = null');
  });

  it('should have getPointerPos function', () => {
    expect(scriptContent).toContain('function getPointerPos(');
  });

  it('should have drawSlingshot function', () => {
    expect(scriptContent).toContain('function drawSlingshot()');
  });

  it('should calculate launch power from drag distance', () => {
    // Power calculation: const power = Math.min(dist / 15, 25);
    expect(scriptContent).toContain('Math.min(dist / 15, 25)');
  });

  it('should draw a gravity-aware trajectory preview while aiming', () => {
    expect(scriptContent).toContain('const TRAJECTORY_DOT_COUNT = 12');
    expect(scriptContent).toContain('const TRAJECTORY_STEP_FRAMES = 6');
    expect(scriptContent).toContain('function getSlingshotLaunch(');
    expect(scriptContent).toContain('function getTrajectoryPoint(');
    expect(scriptContent).toContain('function drawTrajectoryPreview(');
    expect(scriptContent).toContain('engine.gravity.x || 0');
    expect(scriptContent).toContain('engine.gravity.y || 0');
    expect(scriptContent).toContain('drawTrajectoryPreview(slingStart, launch)');
  });
});

// ============================================
// PORTAL SYSTEM TESTS (Code Analysis)
// ============================================

describe('Portal System', () => {
  it('should track portals array', () => {
    expect(scriptContent).toContain('let portals = []');
  });

  it('should track portal cooldowns', () => {
    expect(scriptContent).toContain('let portalCooldowns = new Map()');
  });

  it('should link portal pairs', () => {
    expect(scriptContent).toContain('portals[0].partner = 1');
    expect(scriptContent).toContain('portals[1].partner = 0');
  });

  it('should teleport bodies between portals', () => {
    expect(scriptContent).toContain('Body.setPosition(b,');
    expect(scriptContent).toContain('portalCooldowns.set(b.id');
  });
});

// ============================================
// VISUAL EFFECTS TESTS (Code Analysis)
// ============================================

describe('Visual Effects', () => {
  it('should track particles', () => {
    expect(scriptContent).toContain('const particles = new ChaosParticles.ParticlePool()');
  });

  it('should track explosions', () => {
    expect(scriptContent).toContain('let explosions = []');
  });

  it('should track trails', () => {
    expect(scriptContent).toContain('const trails = new ChaosParticles.ParticlePool()');
  });

  it('should track tap ripples', () => {
    expect(scriptContent).toContain('let ripples = []');
  });

  it('should have screen shake', () => {
    expect(scriptContent).toContain('let shakeIntensity = 0');
    expect(scriptContent).toContain('shakeOffset');
  });

  it('should have chromatic aberration', () => {
    expect(scriptContent).toContain('let chromaticAberration = 0');
  });

  it('should have destruction meter', () => {
    expect(scriptContent).toContain('let destructionMeter = 0');
    expect(scriptContent).toContain('let destructionFlash = 0');
  });

  it('should celebrate destruction meter level-ups', () => {
    expect(scriptContent).toContain('let lastDestructionLevel = 0');
    expect(scriptContent).toContain('let destructionLevelBanner = null');
    expect(scriptContent).toContain('const DESTRUCTION_LEVEL_NAMES = [');
    expect(scriptContent).toContain('function getDestructionLevel(');
    expect(scriptContent).toContain('function celebrateDestructionLevel(');
    expect(scriptContent).toContain('if (destructionLevel > lastDestructionLevel)');
    expect(scriptContent).toContain('celebrateDestructionLevel(destructionLevel)');
    expect(scriptContent).toContain("text: 'LEVEL UP: ' + DESTRUCTION_LEVEL_NAMES[level]");
    expect(scriptContent).toContain('ChaosParticles.CONFETTI');
    expect(scriptContent).toContain('setTimeout(() => playSound(baseFreq * 1.25');
    expect(scriptContent).toContain('lastDestructionLevel = 0');
    expect(scriptContent).toContain('destructionLevelBanner = null');
  });

  it('should draw particles', () => {
    expect(scriptContent).toContain('function drawParticles(');
  });

  it('should add and draw tap ripples', () => {
    expect(scriptContent).toContain('function addRipple(');
    expect(scriptContent).toContain('function drawRipples(');
    expect(scriptContent).toContain('addRipple(pos.x, pos.y)');
    expect(scriptContent).toContain('drawRipples(dt)');
  });

  it('should animate spawned bodies with a pop scale-in', () => {
    expect(scriptContent).toContain('const SPAWN_POP_MS = 150');
    expect(scriptContent).toContain('function getSpawnPopScale(');
    expect(scriptContent).toContain('function markSpawnPop(');
    expect(scriptContent).toContain('function updateSpawnPopAnimations(');
    expect(scriptContent).toContain('b.spawnTime = now');
    expect(scriptContent).toContain('b.spawnScale = 0.05');
    expect(scriptContent).toContain('b.spawnScale = getSpawnPopScale(elapsed)');
    expect(scriptContent).toContain('spawnScale * clearScale * resizeScale * squashScaleX');
    expect(scriptContent).toContain('spawnScale * clearScale * resizeScale * squashScaleY');
  });

  it('should mark simple and composite spawns for pop animation', () => {
    expect(scriptContent).toContain('markSpawnPop(body)');
    expect(scriptContent).toContain('markSpawnPop([anchor, wBall])');
    expect(scriptContent).toContain('markSpawnPop([plank, pivot])');
  });

  it('should animate scene clearing with a vortex drain', () => {
    expect(scriptContent).toContain('const CLEAR_VORTEX_MS = 600');
    expect(scriptContent).toContain('let clearAnimating = false');
    expect(scriptContent).toContain('let clearVortex = null');
    expect(scriptContent).toContain('function startClearVortex(');
    expect(scriptContent).toContain('function updateClearVortex(');
    expect(scriptContent).toContain('function drawClearVortex(');
    expect(scriptContent).toContain('function finishClear(playFeedback = true)');
    expect(scriptContent).toContain('playClearVortexSound()');
    expect(scriptContent).toContain('r.clearScale || 1');
    expect(scriptContent).toContain('spawnScale * clearScale * resizeScale * squashScaleX');
    expect(scriptContent).toContain('spawnScale * clearScale * resizeScale * squashScaleY');
    expect(scriptContent).toContain('updateClearVortex(timestamp, stepScale)');
    expect(scriptContent).toContain('drawClearVortex(timestamp)');
  });

  it('should guard interactions and support force-completing clear animation', () => {
    expect(scriptContent).toContain('if (clearAnimating) return;');
    expect(scriptContent).toContain('if (clearAnimating) {\n    finishClear();');
    expect(scriptContent).toContain('startClearVortex(bodiesToClear)');
    expect(scriptContent).toContain('if (t >= 1) finishClear(false)');
  });

  it('should draw explosions', () => {
    expect(scriptContent).toContain('function drawExplosions(');
  });

  it('should draw grid', () => {
    expect(scriptContent).toContain('function drawGrid()');
  });

  it('should draw walls', () => {
    expect(scriptContent).toContain('function drawWalls()');
  });

  it('should draw bodies', () => {
    expect(scriptContent).toContain('function drawBody(');
  });

  it('should draw constraints', () => {
    expect(scriptContent).toContain('function drawConstraints()');
  });

  it('should draw chain-link constraints as chain links', () => {
    expect(scriptContent).toContain("c.render?.type === 'chain-link-constraint'");
    expect(scriptContent).toContain('#99ccff');
  });
});

// ============================================
// KONAMI CODE EASTER EGG TEST
// ============================================

describe('Easter Eggs', () => {
  it('should have Konami code buffer', () => {
    expect(scriptContent).toContain('konamiBuffer');
  });

  it('should have Konami code sequence', () => {
    expect(scriptContent).toContain('konamiCode');
    expect(scriptContent).toContain('ArrowUp');
    expect(scriptContent).toContain('ArrowDown');
    expect(scriptContent).toContain('ArrowLeft');
    expect(scriptContent).toContain('ArrowRight');
  });

  it('should have ultra chaos mode', () => {
    expect(scriptContent).toContain('ultraChaosActive');
    expect(scriptContent).toContain('ultraChaosTimer');
  });
});

// ============================================
// STYLE VERIFICATION
// ============================================

describe('CSS Styles', () => {
  it('loads the same bundled VT323 face in the sandbox and puzzle bench', () => {
    const face = 'vendor/VT323-Regular.woff2';
    expect(html).toMatch(/@font-face\s*\{\s*font-family:\s*'VT323'/);
    expect(html).toContain("url('" + face + "')");
    const bench = fs.readFileSync(path.resolve('one-part-missing/bench.css'), 'utf8');
    expect(bench).toContain("url('../" + face + "')");
    expect(fs.readFileSync(path.resolve(face)).toString('ascii', 0, 4)).toBe('wOF2');
  });

  it('should have CRT aesthetic (scanline overlay)', () => {
    // The CSS has a SCANLINE OVERLAY comment and repeating-linear-gradient for scan lines
    expect(html).toContain('SCANLINE OVERLAY');
    expect(html).toContain('repeating-linear-gradient');
  });

  it('should have mobile responsive styles', () => {
    expect(html).toContain('@media(max-width:600px)');
  });

  it('should have tablet responsive styles', () => {
    expect(html).toContain('@media(min-width:601px)');
  });
});

// ============================================
// MATTER.JS INTEGRATION
// ============================================

describe('Physics runtime integration', () => {
  it('loads the offline Rapier entry for the sandbox and the pinned engine for authored puzzle replays', () => {
    expect(document.querySelector('script[src*="matter-"]')).toBeNull();
    expect(html).toContain("from './vendor/rapier-0.19.3.js'");
    const legacy = 'vendor/matter-0.20.0.min.js';
    const bench = fs.readFileSync(path.resolve('one-part-missing/index.html'), 'utf8');
    expect(bench).toContain(`src="../${legacy}"`);
    expect(fs.readFileSync(path.resolve(legacy)).equals(
      fs.readFileSync(require.resolve('matter-js/build/matter.min.js'))
    )).toBe(true);
  });
});

// ============================================
// LESSON MODE API TESTS (Code Analysis)
// ============================================

describe('Lesson Mode API', () => {
  it('should expose window.ChaosEngine', () => {
    expect(scriptContent).toContain('window.ChaosEngine = {');
  });

  it('should have loadLesson method', () => {
    expect(scriptContent).toContain('loadLesson(config)');
  });

  it('should clear synchronously before loading lesson fixtures', () => {
    const loadLessonMatch = scriptContent.match(/loadLesson\(config\) \{[\s\S]*?lessonState\.active = true;/);
    expect(loadLessonMatch).not.toBeNull();
    expect(loadLessonMatch?.[0]).toContain('finishClear(false)');
  });

  it('should have onEvent method', () => {
    expect(scriptContent).toContain('onEvent(callback)');
  });

  it('should have getState method', () => {
    expect(scriptContent).toContain('getState()');
  });

  it('should have endLesson method', () => {
    expect(scriptContent).toContain('endLesson()');
  });

  it('should have checkGoals method', () => {
    expect(scriptContent).toContain('checkGoals:');
  });

  it('should have setPaused method', () => {
    expect(scriptContent).toContain('setPaused(val)');
  });

  it('should have version property', () => {
    expect(scriptContent).toContain("version: '1.1.0-lesson-api'");
  });

  it('should have gravity presets', () => {
    expect(scriptContent).toContain('const gravityPresets = {');
    expect(scriptContent).toContain('earth: 1');
    expect(scriptContent).toContain('moon: 0.166');
    expect(scriptContent).toContain('mars: 0.38');
    expect(scriptContent).toContain('jupiter: 2.53');
    expect(scriptContent).toContain('space: 0');
  });

  it('should track lesson state', () => {
    expect(scriptContent).toContain('const lessonState = {');
    expect(scriptContent).toContain('active: false');
    expect(scriptContent).toContain('config: null');
    expect(scriptContent).toContain('goals: []');
  });

  it('should emit lesson events', () => {
    expect(scriptContent).toContain('function emitLessonEvent(');
    expect(scriptContent).toContain("emitLessonEvent('lesson-loaded'");
    expect(scriptContent).toContain("emitLessonEvent('goal-reached'");
    expect(scriptContent).toContain("emitLessonEvent('all-goals-reached'");
    expect(scriptContent).toContain("emitLessonEvent('collision'");
  });

  it('should check lesson goals', () => {
    expect(scriptContent).toContain('function checkLessonGoals()');
  });

  it('should support goal types', () => {
    expect(scriptContent).toContain("case 'count-placed':");
    expect(scriptContent).toContain("case 'count-exact':");
    expect(scriptContent).toContain("case 'height-reached':");
    expect(scriptContent).toContain("case 'all-objects-below':");
    expect(scriptContent).toContain("case 'collision-count':");
  });

  it('should spawn fixtures from config', () => {
    expect(scriptContent).toContain("config.simulation?.fixtures");
  });

  it('should spawn objects from config', () => {
    expect(scriptContent).toContain("config.simulation?.spawnObjects");
  });

  it('should support hiding controls in lesson mode', () => {
    expect(scriptContent).toContain('config.hideControls');
  });
});

// ============================================
// ZERO-SIZE CANVAS DRAWIMAGE GUARD TESTS
// ============================================

describe('Zero-size canvas drawImage guards', () => {
  function createRenderHarness(size = { width: 1024, height: 600 }) {
    const codec = fs.readFileSync(path.join(process.cwd(), 'save-codec.js'), 'utf8');
    const examples = fs.readFileSync(path.join(process.cwd(), 'examples/chaos-examples.js'), 'utf8');
    const dom = new JSDOM(html, { url: 'http://localhost', runScripts: 'outside-only' });
    const { window } = dom;
    const drawImageCalls = [];
    const gradient = { addColorStop() {} };
    const context = new Proxy({}, {
      get: (_, key) => {
        if (key === 'drawImage') {
          return (img, ...args) => {
            if (!img || img.width === 0 || img.height === 0) {
              throw new window.DOMException(
                "Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The image argument is a canvas element with a width or height of 0.",
                'InvalidStateError'
              );
            }
            drawImageCalls.push({ width: img.width, height: img.height, args });
          };
        }
        if (key === 'createImageData') {
          return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        }
        if (key.startsWith('create')) return () => gradient;
        return () => {};
      }
    });
    window.HTMLCanvasElement.prototype.getContext = () => context;
    Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { get: () => size.width });
    Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { get: () => size.height });
    window.requestAnimationFrame = () => 1;
    installSandboxPhysics(window);
    window.eval(examples);
    window.eval(codec);
    window.eval(scriptContent + '\nwindow.__runRenderTest = code => eval(code);');
    const run = code => window.__runRenderTest(code);
    releaseSandboxOnClose(window, run);
    return { window, drawImageCalls, run };
  }

  it('skips drawImage in drawCollisionHeatmap and chromatic aberration when canvas or heatCanvas is 0x0', () => {
    const size = { width: 0, height: 0 };
    const harness = createRenderHarness(size);
    try {
      harness.run('recordCollisionHeat(0, 0, 10); chromaticAberration = 6; loop(16);');
      expect(harness.drawImageCalls).toHaveLength(0);

      size.width = 1024;
      size.height = 600;
      harness.run('resize(); recordCollisionHeat(24, 24, 10); heatCanvas.width = 0; drawCollisionHeatmap(0.016);');
      expect(harness.drawImageCalls).toHaveLength(0);

      harness.run('resize(); recordCollisionHeat(24, 24, 10); chromaticAberration = 6; loop(32);');
      expect(harness.drawImageCalls.length).toBeGreaterThanOrEqual(3);
    } finally {
      harness.window.close();
    }
  });
});
