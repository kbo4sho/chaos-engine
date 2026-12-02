import { describe, it, expect, vi, afterEach } from 'vitest';
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'node:fs';
import { installSandboxPhysics, releaseSandboxOnClose } from './helpers/rapier-sandbox.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const codec = fs.readFileSync(new URL('../save-codec.js', import.meta.url), 'utf8');
const liveHarnesses = [];

// Execute the real game with Rapier2D WASM. Only browser rendering, audio and
// scheduling are stubbed; bodies, constraints, registries and storage are real.
function gameHarness(stored = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(html, { url:'http://localhost', runScripts:'outside-only', virtualConsole });
  const { window } = dom;
  installSandboxPhysics(window);
  const gradient = { addColorStop() {} };
  const context = new Proxy({}, { get:(_, key) => {
    if (key === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
    return key.startsWith('create') ? () => gradient : () => {};
  } });
  window.HTMLCanvasElement.prototype.getContext = () => context;
  Object.defineProperty(window.HTMLElement.prototype, 'clientWidth', { get:() => 1024 });
  Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { get:() => 600 });
  const timers = [];
  window.setTimeout = callback => { timers.push(callback); return timers.length; };
  window.clearTimeout = () => {};
  window.setInterval = () => 1;
  window.requestAnimationFrame = () => 1;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
  for (const [key, value] of Object.entries(stored)) window.localStorage.setItem(key, value);
  window.eval(codec);
  window.eval(script + '\nwindow.__runGame = code => eval(code);');
  const run = code => window.__runGame(code);
  releaseSandboxOnClose(window, run);
  const click = id => window.document.getElementById(id).click();
  const feedback = () => window.document.getElementById('save-feedback').textContent;
  const api = { window, run, click, feedback, errors, timers };
  liveHarnesses.push(api);
  return api;
}

afterEach(() => {
  while (liveHarnesses.length) liveHarnesses.pop().window.close();
});

const key = 'chaos-engine-save-1';

describe('Clutch spin coupling with Rapier2D physics', () => {
  const active=[];
  afterEach(() => { active.splice(0).forEach(api=>api.window.close()); });
  function setup() {
    const api=gameHarness(); active.push(api);
    api.run(`paused=true; engine.gravity.y=0;
      window.a=Bodies.rectangle(240,240,40,40,{frictionAir:0});
      window.b=Bodies.rectangle(460,240,60,30,{frictionAir:0}); Composite.add(world,[a,b]);`);
    const select=tool=>api.window.document.querySelector('[data-tool="'+tool+'"]').click();
    const connect=()=>api.run('clutchAt(a.position); window.link=clutchAt(b.position)');
    const tick=(delta=1000/60)=>api.run(`updateClutches({delta:${delta}})`);
    return {...api,select,connect,tick};
  }
  it('keeps the accessible Clutch button and routes actual canvas input after Draw',()=>{
    const api=setup(),button=api.window.document.querySelector('#toolbar > :last-child');
    expect(button.dataset.tool).toBe('bank'); expect(button.previousElementSibling.dataset.tool).toBe('trim');
    const clutchButton=api.window.document.querySelector('[data-tool=clutch]');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(clutchButton.getAttribute('aria-label')).toContain('share spin'); expect(clutchButton.title).toContain('tap either end');
    api.select('draw'); clutchButton.click(); expect(api.run('[currentTool,drawMode]')).toEqual(['clutch',false]);
    expect(clutchButton.classList.contains('active')).toBe(true);
    const canvas=api.window.document.querySelector('canvas'); canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    const tap=(x,y)=>canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:x,clientY:y,bubbles:true}));
    tap(700,100); expect(api.run('[clutches.length,clutchSelection,pointerDown]')).toEqual([0,null,false]);
    expect(api.window.document.getElementById('clutch-feedback').textContent).toContain('TAP A TURNING PART');
    tap(240,240); expect(api.run('clutchSelection===a')).toBe(true); tap(460,240);
    expect(api.run('[clutches.length,clutchSelection,pointerDown]')).toEqual([1,null,false]);
    expect(api.window.document.getElementById('clutch-feedback').getAttribute('role')).toBe('status');
    tap(460,240); expect(api.run('[clutches.length,captureGameState().bodies.length]')).toEqual([0,2]);
  });
  it.each([0.4,-0.4])('shares spin %s in the same direction while conserving angular momentum',spin=>{
    const api=setup();api.connect();api.run(`Body.setAngularVelocity(a,${spin}); Body.setAngularVelocity(b,${-spin/2});
      Body.setVelocity(a,{x:3,y:2}); Body.setVelocity(b,{x:-2,y:4});
      window.momentum=()=>a.inertia*a.angularVelocity+b.inertia*b.angularVelocity;
      window.energy=()=>0.5*(a.inertia*a.angularVelocity**2+b.inertia*b.angularVelocity**2);
      window.initial=momentum(); window.props=[a.mass,b.mass,a.inertia,b.inertia,a.area,b.area,a.friction,b.restitution]`);
    let energy=api.run('energy()');
    for(let i=0;i<40;i++) { api.tick();const next=api.run('energy()');expect(next).toBeLessThanOrEqual(energy+1e-9);energy=next;expect(api.run('momentum()')).toBeCloseTo(api.run('initial'),9); }
    expect(api.run('a.angularVelocity')).toBeCloseTo(api.run('b.angularVelocity'),5);
    expect(api.run('[a.velocity.x,a.velocity.y,b.velocity.x,b.velocity.y]')).toEqual([3,2,-2,4]);
    expect(api.run('[a.mass,b.mass,a.inertia,b.inertia,a.area,b.area,a.friction,b.restitution]')).toEqual(api.run('props'));
    expect(api.run('[link.stiffness,link.damping]')).toEqual([0,0]);
  });
  it('back-drives either endpoint without constraining distance or angle',()=>{
    const api=setup();api.connect();api.run('Body.setAngularVelocity(b,0.3); Body.setVelocity(b,{x:2,y:0}); for(let i=0;i<20;i++) Engine.update(engine,1000/60)');
    expect(api.run('a.angle')).toBeGreaterThan(0.5);expect(api.run('b.position.x')).toBeGreaterThan(490);
    expect(api.run('a.position.x')).toBeCloseTo(240,8);
  });
  it('scales damping with timestep and ignores zero delta',()=>{
    const a=setup(),b=setup();a.connect();b.connect();a.run('Body.setAngularVelocity(a,0.4)');b.run('Body.setAngularVelocity(a,0.4)');
    a.tick(0);expect(a.run('b.angularVelocity')).toBe(0);a.tick();b.tick(1000/120);b.tick(1000/120);
    for(const part of ['a','b']) expect(a.run(part+'.angularVelocity')).toBeCloseTo(b.run(part+'.angularVelocity'),10);
  });
  it.each(['a','b'])('uses anchored endpoint %s as a brake, ignoring stale static spin',part=>{
    const api=setup();api.connect();api.run(`Body.setAngularVelocity(a,0.4); Body.setAngularVelocity(b,0.4); Body.setStatic(${part},true); window.angle=${part}.angle`);api.tick();
    expect(api.run(`${part==='a'?'b':'a'}.angularVelocity`)).toBeGreaterThan(0);
    expect(api.run(`${part==='a'?'b':'a'}.angularVelocity`)).toBeLessThan(0.4);expect(api.run(part+'.angle')).toBe(api.run('angle'));
  });
  it('supports an anchored second endpoint at connection time',()=>{
    const api=setup();api.run('Body.setStatic(b,true); b.isAnchored=true');api.connect();expect(api.run('clutches.length')).toBe(1);
  });
  it('wakes a sleeping receiver when spin transfers',()=>{
    const api=setup();api.connect();api.run('Matter.Sleeping.set(b,true); Body.setAngularVelocity(a,0.4)');api.tick();expect(api.run('b.isSleeping')).toBe(false);expect(api.run('b.angularVelocity')).toBeGreaterThan(0);
  });
  it.each(['a.isSensor=true','b.isSensor=true','phaseBodies.set(a,{})','phaseBodies.set(b,{})','Body.setStatic(a,true); Body.setStatic(b,true)'])('suspends coupling for %s',mutation=>{
    const api=setup();api.connect();api.run('Body.setAngularVelocity(a,0.4);'+mutation+';window.spin=[a.angularVelocity,b.angularVelocity]');api.tick();expect(api.run('[a.angularVelocity,b.angularVelocity]')).toEqual(api.run('spin'));
  });
  it('allows cancellation, rejects invalid/occupied endpoints and clears pending selection on tool changes',()=>{
    const api=setup();expect(api.run('clutchAt(a.position)')).toBe('selected');expect(api.run('clutchAt(a.position)')).toBe('cancelled');
    api.run('clutchAt(a.position); clutchAt({x:700,y:100})');expect(api.run('clutchSelection===a')).toBe(true);
    api.select('ball');expect(api.run('clutchSelection')).toBe(null);expect(api.window.document.getElementById('clutch-feedback').textContent).toBe('');
    api.connect();api.run('window.c=Bodies.circle(700,240,20);Composite.add(world,c);clutchAt(c.position)');expect(api.run('clutchAt(b.position)')).toBe(false);
    api.select('draw');expect(api.run('clutchSelection')).toBe(null);
    api.run('Body.setStatic(c,true);c.isAnchored=true');expect(api.run('clutchAt(c.position)')).toBe(false);
  });
  it('rejects too-close parts and a first endpoint changed after selection',()=>{
    const api=setup();api.run('Body.scale(b,0.3,0.3);Body.setPosition(b,{x:270,y:240});clutchAt(a.position)');expect(api.run('clutchAt(b.position)')).toBe(false);
    api.run('Body.setPosition(b,{x:460,y:240}); Body.setStatic(a,true)');expect(api.run('clutchAt(b.position)')).toBe(false);expect(api.run('clutchSelection')).toBe(null);
  });
  it.each(['a','b'])('disengages endpoint %s even while phased, retaining both parts and their motion',part=>{
    const api=setup();api.connect();api.run(`phaseBodies.set(${part},{});Body.setAngularVelocity(a,0.3);Body.setAngularVelocity(b,-0.2);clutchAt(${part}.position)`);
    expect(api.run('[clutches.length,captureGameState().bodies.length,a.angularVelocity,b.angularVelocity]')).toEqual([0,2,0.3,-0.2]);
  });
  it('supports compound parents once and renders attached, slipping, idle and pending states',()=>{
    const api=setup();api.run(`Composite.remove(world,a);a=Body.create({parts:[Bodies.rectangle(220,240,30,20),Bodies.rectangle(255,240,30,20)]});Composite.add(world,a)`);api.connect();expect(api.run('clutches.length')).toBe(1);
    api.run('drawClutches();Body.setAngularVelocity(a,0.4);drawClutches();phaseBodies.set(a,{});drawClutches();clutchAt(a.position);phaseBodies.delete(a);clutchAt(a.position)');api.select('clutch');api.run('drawClutches();drawConstraints()');expect(api.errors).toEqual([]);
  });
  it('cleans Snip, Eraser, externally removed links/parts, pending removal and Clear',()=>{
    const api=setup();api.connect();api.run('snipConstraintAt({x:350,y:240})');expect(api.run('clutches.length')).toBe(0);
    api.connect();api.run('eraseBodyAt(a.position)');expect(api.run('[clutches.length,Composite.allConstraints(world).length]')).toEqual([0,0]);
    api.run('Composite.add(world,a)');api.connect();api.run('Composite.remove(world,b);pruneClutches()');expect(api.run('[clutches.length,Composite.allConstraints(world).length]')).toEqual([0,0]);
    api.run('Composite.add(world,b)');api.connect();api.run('Composite.remove(world,link);pruneClutches()');expect(api.run('clutches.length')).toBe(0);
    api.run('clutchAt(a.position);Composite.remove(world,a);pruneClutches()');expect(api.run('clutchSelection')).toBe(null);
    api.run('Composite.add(world,a)');api.connect();api.run('finishClear(false)');expect(api.run('[clutches.length,clutchSelection]')).toEqual([0,null]);
  });
  it('round-trips identities and selected tool, then resumes physical spin transfer',()=>{
    const api=setup();api.connect();api.select('clutch');api.run(`window.ids=[a.id,b.id];restoreGameState(readGameSave(serializeGameState()));window.link=clutches[0];window.a=link.bodyA;window.b=link.bodyB;Body.setAngularVelocity(a,0.4)`);api.tick();
    expect(api.run('[currentTool,clutches.length,a.id,b.id]')).toEqual(['clutch',1,...api.run('ids')]);expect(api.run('b.angularVelocity')).toBeGreaterThan(0);
    expect(api.run('Composite.get(world,link.id,"constraint")===link')).toBe(true);
  });
  it('migrates older saves with no clutch registry',()=>{
    const api=setup();api.run(`const game=captureGameState();delete game.state.clutches;const graph=ChaosSaveCodec.encode(game);restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),checksum:ChaosSaveCodec.checksum(graph),graph})))`);expect(api.run('clutches.length')).toBe(0);
  });
  it.each(['clutches.push(link)','link.bodyB=link.bodyA','link.length=20','link.stiffness=0.1','link.damping=0.1','link.pointA.x=2','link.render.type="rack"','Composite.remove(world,link)','clutches=[]','a.isFragment=true'])('rejects malformed saves without mutating the world: %s',mutation=>{
    const api=setup();api.connect();api.run(mutation);expect(()=>api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved clutch');expect(api.run('Composite.allBodies(world).includes(a)')).toBe(true);
  });
});

describe('Latch contact catches with Rapier2D physics', () => {
  let active;
  afterEach(() => { active?.window.close(); active=null; });
  function setup() {
    const api=active=gameHarness();
    api.run(`paused=true; engine.gravity.y=0;
      window.a=Bodies.rectangle(240,240,40,40,{frictionAir:0,restitution:0});
      window.b=Bodies.rectangle(340,240,40,40,{frictionAir:0,restitution:0});
      Composite.add(world,[a,b]);`);
    const select=tool=>api.window.document.querySelector('[data-tool="'+tool+'"]').click();
    const step=(count=1)=>api.run(`for(let i=0;i<${count};i++) Engine.update(engine,1000/60)`);
    const catchPart=()=>{api.run('latchAt(a.position); Body.setPosition(b,{x:278,y:240})');step();};
    return {...api,select,step,catchPart};
  }

  it('keeps the accessible Latch button and routes real canvas taps after Draw', () => {
    const api=setup(), button=api.window.document.querySelector('[data-tool=latch]');
    expect(button.dataset.tool).toBe('latch'); expect(button.previousElementSibling.dataset.tool).toBe('rack');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(button.getAttribute('aria-label')).toContain('contact latch'); expect(button.title).toContain('Tap either end to release');
    api.select('draw'); button.click(); expect(api.run('[currentTool,drawMode]')).toEqual(['latch',false]);
    expect(button.classList.contains('active')).toBe(true);
    const canvas=api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    const tap=(x,y)=>canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:x,clientY:y,bubbles:true}));
    tap(700,100); expect(api.run('[latchArmed.size,latches.length,pointerDown]')).toEqual([0,0,false]);
    expect(api.window.document.getElementById('latch-feedback').textContent).toContain('TAP A MOVABLE PART');
    tap(240,240); expect(api.run('[latchArmed.has(a),pointerDown]')).toEqual([true,false]);
    expect(api.window.document.getElementById('latch-feedback').getAttribute('role')).toBe('status');
    tap(240,240); expect(api.run('latchArmed.size')).toBe(0);
  });

  it('arms without changing geometry, motion, mass or material and disarms on a second tap', () => {
    const api=setup(); api.run(`Body.setVelocity(a,{x:3,y:2}); Body.setAngularVelocity(a,0.1);
      window.props=()=>[a.position.x,a.position.y,a.angle,a.velocity.x,a.velocity.y,a.angularVelocity,a.mass,a.area,a.friction,a.restitution]; window.before=props()`);
    expect(api.run('latchAt(a.position)')).toBe('armed'); expect(api.run('props()')).toEqual(api.run('before'));
    expect(api.run('latches.length')).toBe(0); expect(api.run('latchAt(a.position)')).toBe('disarmed');
  });

  it('catches only on actual contact and consumes the arm after one swiveling joint', () => {
    const api=setup(); api.run('latchAt(a.position); Body.setPosition(b,{x:282,y:240})'); api.step();
    expect(api.run('latches.length')).toBe(0); api.run('Body.setPosition(b,{x:278,y:240})'); api.step();
    expect(api.run('[latches.length,latchArmed.size]')).toEqual([1,0]);
    expect(api.run('[latches[0].bodyA===a,latches[0].bodyB===b,latches[0].length,latches[0].stiffness,latches[0].damping]')).toEqual([true,true,0,0.9,0.12]);
    expect(api.run('Vector.magnitude(Vector.sub(Constraint.pointAWorld(latches[0]),Constraint.pointBWorld(latches[0])))')).toBeLessThan(0.001);
    api.step(30); expect(api.run('latches.length')).toBe(1);
    expect(api.window.document.getElementById('latch-feedback').textContent).toContain('CAUGHT');
  });

  it('physically holds pulled parts together at the seam without anchoring or freezing spin', () => {
    const api=setup(); api.catchPart(); api.run('Body.setVelocity(a,{x:-3,y:-1}); Body.setVelocity(b,{x:3,y:1}); Body.setAngularVelocity(a,0.04)');
    api.step(60);
    expect(api.run('Vector.magnitude(Vector.sub(Constraint.pointAWorld(latches[0]),Constraint.pointBWorld(latches[0])))')).toBeLessThan(2);
    expect(api.run('[a.isStatic,b.isStatic]')).toEqual([false,false]);
    expect(api.run('Math.abs(a.angle)+Math.abs(b.angle)')).toBeGreaterThan(0.1);
  });

  it('uses matching local anchors for rotated parts without a first-frame jump', () => {
    const api=setup(); api.run('Body.setAngle(a,0.6); Body.setAngle(b,-0.4); latchAt(a.position); Body.setPosition(b,{x:278,y:240})'); api.step();
    expect(api.run('latches.length')).toBe(1); api.run('window.before=[a.position.x,a.position.y,b.position.x,b.position.y]'); api.step();
    expect(api.run('Math.max(...[a.position.x,a.position.y,b.position.x,b.position.y].map((x,i)=>Math.abs(x-before[i])))')).toBeLessThan(3);
    api.run('window.link=latches[0]; window.point=Constraint.pointAWorld(link)');
    expect(api.run('findSnippableConstraintAt(point).constraint===link')).toBe(true);
    expect(api.run('snipConstraintAt(point)')).toBe(true); expect(api.run('latches.length')).toBe(0);
  });

  it('catches an existing active contact even after switching away from Latch', () => {
    const api=setup(); api.run('Body.setPosition(b,{x:278,y:240})'); api.step();
    api.run('latchAt(a.position)'); api.select('ball'); api.step();
    expect(api.run('[latches.length,latchArmed.size,currentTool]')).toEqual([1,0,'ball']);
  });

  it('accepts an anchored receiver and wakes a sleeping payload', () => {
    const api=setup(); api.run('Body.setStatic(b,true); b.isAnchored=true; latchAt(a.position); Matter.Sleeping.set(b,true); Body.setPosition(b,{x:278,y:240})'); api.step();
    expect(api.run('latches.length')).toBe(1); expect(api.run('b.isStatic')).toBe(true);
    api.run('Body.setStatic(b,false); b.isAnchored=false; Matter.Sleeping.set(a,true); latchAt(b.position)');
    expect(api.run('[latches.length,a.isSleeping]')).toEqual([0,false]);
  });

  it('normalizes compound contacts to one parent and supports 46px touch targeting', () => {
    const api=setup(); api.run(`Composite.remove(world,a); window.a=Body.create({parts:[Bodies.rectangle(230,240,20,40),Bodies.rectangle(250,240,20,40)]}); Composite.add(world,a);
      latchAt({x:240,y:198}); Body.setPosition(b,{x:278,y:240})`); api.step();
    expect(api.run('[latches.length,[latches[0].bodyA,latches[0].bodyB].includes(a),latchArmed.size]')).toEqual([1,true,0]);
  });

  it('consumes both armed endpoints and catches at most one recipient per endpoint', () => {
    const api=setup(); api.run('latchAt(a.position); latchAt(b.position); Body.setPosition(b,{x:278,y:240})'); api.step();
    expect(api.run('[latches.length,latchArmed.size]')).toEqual([1,0]);
    api.run('window.c=Bodies.rectangle(240,202,40,40); Composite.add(world,c); latchAt(c.position)'); api.step(10);
    expect(api.run('[latches.length,latchArmed.has(c)]')).toEqual([1,true]);
  });

  it.each(['a.isSensor=true','phaseBodies.set(a,{}); a.isSensor=true','Body.setStatic(a,true)',
    'a.label="wall"','a.label="chain-link"','a.isTarget=true','a.isFragment=true'])('refuses to arm an ineligible part: %s', mutation => {
    const api=setup(); api.run(mutation); expect(api.run('latchAt(a.position)')).toBe(false); expect(api.run('latchArmed.size')).toBe(0);
  });

  it.each(['b.isSensor=true','phaseBodies.set(b,{})','b.label="wall"','b.label="chain-link"',
    'b.isTarget=true','b.isFragment=true','Body.setStatic(b,true)', 'b.collisionFilter.mask=0'])('ignores ineligible contact and keeps the catch armed: %s', mutation => {
    const api=setup(); api.run(mutation); api.catchPart(); expect(api.run('[latches.length,latchArmed.has(a)]')).toEqual([0,true]);
  });

  it('suspends an anchored or phased catcher and resumes after release', () => {
    const api=setup(); api.run('latchAt(a.position); Body.setStatic(a,true); a.isAnchored=true; Body.setPosition(b,{x:278,y:240})'); api.step();
    expect(api.run('[latches.length,latchArmed.has(a)]')).toEqual([0,true]);
    api.run('Body.setStatic(a,false); a.isAnchored=false; phaseBodies.set(a,{})'); api.step(); expect(api.run('latches.length')).toBe(0);
    api.run('phaseBodies.delete(a)'); api.step(); expect(api.run('latches.length')).toBe(1);
  });

  it('does not duplicate an existing connection or consume its pending arm', () => {
    const api=setup(); api.run('Composite.add(world,Constraint.create({bodyA:a,bodyB:b,length:38})); latchAt(a.position); Body.setPosition(b,{x:278,y:240})'); api.step();
    expect(api.run('[latches.length,latchArmed.has(a),Composite.allConstraints(world).length]')).toEqual([0,true,1]);
  });

  it('ignores zero delta and a contact after the bodies separate', () => {
    const api=setup(); api.catchPart(); api.run('latchAt(a.position); latchAt(a.position); updateLatches({delta:0})');
    expect(api.run('[latches.length,latchArmed.has(a)]')).toEqual([0,true]);
    api.run('Body.setPosition(b,{x:500,y:240}); updateLatches({delta:1000/60})'); expect(api.run('latches.length')).toBe(0);
  });

  it.each(['a','b'])('releases from endpoint %s, preserving parts and avoiding immediate recapture', endpoint => {
    const api=setup(); api.catchPart(); api.run(`Body.setStatic(${endpoint},true); phaseBodies.set(${endpoint},{}); latchAt(${endpoint}.position)`); api.step(3);
    expect(api.run('[latches.length,latchArmed.size,captureGameState().bodies.length,Composite.allConstraints(world).length]')).toEqual([0,0,2,0]);
  });

  it('cleans up Eraser, removed parts/links, disarmed transforms and Clear', () => {
    const api=setup(); api.catchPart(); api.run('eraseBodyAt(a.position)'); expect(api.run('[latches.length,Composite.allConstraints(world).length]')).toEqual([0,0]);
    api.run('Composite.add(world,a)'); api.catchPart(); api.run('Composite.remove(world,b); pruneLatches()'); expect(api.run('[latches.length,Composite.allConstraints(world).length]')).toEqual([0,0]);
    api.run('Composite.add(world,b)'); api.catchPart(); api.run('Composite.remove(world,latches[0]); pruneLatches()'); expect(api.run('latches.length')).toBe(0);
    api.run('latchAt(a.position); Composite.remove(world,a); pruneLatches()'); expect(api.run('latchArmed.size')).toBe(0);
    api.run('Composite.add(world,a); latchAt(a.position)'); api.select('draw'); expect(api.window.document.getElementById('latch-feedback').textContent).toBe('');
    api.run('finishClear(false)'); expect(api.run('[latches.length,latchArmed.size]')).toEqual([0,0]);
  });

  it('saves pending arms and caught identity/anchors with selected tool and resumes real physics', () => {
    const api=setup(); api.catchPart(); api.select('latch'); api.run(`window.c=Bodies.circle(600,240,15); Composite.add(world,c); latchAt(c.position);
      window.ids=[a.id,b.id,c.id]; restoreGameState(readGameSave(serializeGameState()));
      window.link=latches[0]; window.a=link.bodyA; window.b=link.bodyB; window.c=[...latchArmed][0]`);
    expect(api.run('[currentTool,latches.length,latchArmed.size,a.id,b.id,c.id]')).toEqual(['latch',1,1,...api.run('ids')]);
    expect(api.run('[Composite.get(world,a.id,"body")===a,Composite.get(world,link.id,"constraint")===link]')).toEqual([true,true]);
    api.run('Body.setVelocity(a,{x:-3,y:0}); Body.setVelocity(b,{x:3,y:0})'); api.step(30);
    expect(api.run('Vector.magnitude(Vector.sub(Constraint.pointAWorld(link),Constraint.pointBWorld(link)))')).toBeLessThan(2);
    api.run('latchAt(a.position)'); expect(api.run('[latches.length,latchArmed.size]')).toEqual([0,1]);
  });

  it('migrates saves predating Latch', () => {
    const api=setup(); api.run(`const game=captureGameState(); delete game.state.latchArmed; delete game.state.latches; const graph=ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),checksum:ChaosSaveCodec.checksum(graph),graph})))`);
    expect(api.run('[latchArmed.size,latches.length]')).toEqual([0,0]);
  });

  it.each(['latches.push(link)','link.bodyB=link.bodyA','link.length=20','link.stiffness=0','link.damping=NaN',
    'link.angleA=NaN','link.render.type="hinge"','latchArmed.add(a)','Composite.remove(world,link)',
    'latches=[]','a.isTarget=true','latchArmed.add(Bodies.circle(800,100,10))'])('rejects malformed saves before changing the world: %s', mutation => {
    const api=setup(); api.catchPart(); api.run('window.link=latches[0];'+mutation);
    expect(()=>api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved latch'); expect(api.run('Composite.allBodies(world).includes(a)')).toBe(true);
  });

  it('renders pending, idle, caught and rotated seams without runtime errors', () => {
    const api=setup(); api.select('latch'); api.run('latchAt(a.position); drawLatches(); Body.setStatic(a,true); drawLatches(); Body.setStatic(a,false); latchAt(a.position)');
    api.catchPart(); api.run('drawLatches(); drawConstraints(); Body.setAngle(a,1); drawLatches()'); expect(api.errors).toEqual([]);
  });
});

describe('Rack transmission with Rapier2D physics', () => {
  function setup() {
    const api = gameHarness();
    api.run(`paused=true; engine.gravity.y=0;
      window.a=Bodies.rectangle(240,240,40,40,{frictionAir:0,restitution:0});
      window.b=Bodies.rectangle(460,240,40,40,{frictionAir:0,restitution:0});
      Composite.add(world,[a,b]);`);
    const select = tool => api.window.document.querySelector('[data-tool="'+tool+'"]').click();
    const connect = () => api.run('rackAt(a.position); window.link=rackAt(b.position)');
    const tick = delta => api.run(`updateRacks({delta:${delta ?? 1000/60}})`);
    return {...api,select,connect,tick};
  }

  it('keeps the accessible Rack button and routes canvas taps after leaving Draw', () => {
    const api=setup(), button=api.window.document.querySelector('[data-tool=rack]');
    expect(button.dataset.tool).toBe('rack'); expect(button.previousElementSibling.dataset.tool).toBe('hopper');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(button.getAttribute('aria-label')).toContain('spin into sideways travel'); expect(button.title).toContain('tap either end to release');
    api.select('draw'); button.click(); expect(api.run('[currentTool,drawMode]')).toEqual(['rack',false]);
    expect(button.classList.contains('active')).toBe(true);
    const canvas=api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    const tap=(x,y)=>canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:x,clientY:y,bubbles:true}));
    tap(700,100); expect(api.run('[racks.length,rackSelection,pointerDown]')).toEqual([0,null,false]);
    expect(api.window.document.getElementById('rack-feedback').textContent).toContain('TAP A TURNING PART');
    tap(240,240); expect(api.run('rackSelection===a')).toBe(true); tap(460,240);
    expect(api.run('[racks.length,rackSelection,pointerDown]')).toEqual([1,null,false]);
    expect(api.window.document.getElementById('rack-feedback').getAttribute('role')).toBe('status');
    expect(api.window.document.getElementById('rack-feedback').textContent).toContain('RACK SET');
    tap(460,240); expect(api.run('[racks.length,captureGameState().bodies.length]')).toEqual([0,2]);
  });

  it.each([0.3,-0.3])('converts spin %s to relative sideways travel without changing vertical speed or second spin', spin => {
    const api=setup(); api.connect();
    api.run(`Body.setAngularVelocity(a,${spin}); Body.setAngularVelocity(b,0.2);
      Body.setVelocity(a,{x:0,y:2}); Body.setVelocity(b,{x:0,y:3});
      window.properties=[a.mass,b.mass,a.inertia,b.inertia,a.friction,b.restitution,a.area,b.area]`);
    for(let i=0;i<30;i++) api.tick();
    expect(api.run(`Math.sign(b.velocity.x-a.velocity.x)`)).toBe(Math.sign(spin));
    expect(api.run('b.velocity.x-a.velocity.x')).toBeCloseTo(api.run('link.rackRadius*a.angularVelocity'),5);
    expect(api.run('[a.velocity.y,b.velocity.y,b.angularVelocity]')).toEqual([2,3,0.2]);
    expect(api.run('[a.mass,b.mass,a.inertia,b.inertia,a.friction,b.restitution,a.area,b.area]')).toEqual(api.run('properties'));
    expect(api.run('[link.stiffness,link.damping]')).toEqual([0,0]);
  });

  it('conserves linear momentum and never adds kinetic energy while removing slip', () => {
    const api=setup(); api.connect();
    api.run(`Body.setVelocity(a,{x:-3,y:2}); Body.setVelocity(b,{x:7,y:-1}); Body.setAngularVelocity(a,-0.4);
      window.momentum=()=>a.mass*a.velocity.x+b.mass*b.velocity.x;
      window.energy=()=>0.5*(a.mass*(a.velocity.x**2+a.velocity.y**2)+b.mass*(b.velocity.x**2+b.velocity.y**2)+a.inertia*a.angularVelocity**2);
      window.initialMomentum=momentum()`);
    let energy=api.run('energy()');
    for(let i=0;i<20;i++) {
      api.tick(); const next=api.run('energy()'); expect(next).toBeLessThanOrEqual(energy+1e-9); energy=next;
      expect(api.run('momentum()')).toBeCloseTo(api.run('initialMomentum'),9);
    }
  });

  it('back-drives the first part from the second part’s horizontal motion', () => {
    const api=setup(); api.connect(); api.run('Body.setVelocity(b,{x:6,y:0})'); api.tick();
    expect(api.run('a.angularVelocity')).toBeGreaterThan(0); expect(api.run('a.velocity.x')).toBeGreaterThan(0);
    expect(api.run('b.velocity.x')).toBeLessThan(6);
  });

  it('moves real parts through the registered physics update and reverses the drive', () => {
    const api=setup(); api.connect(); api.run('Body.setAngularVelocity(a,0.3); for(let i=0;i<30;i++) Engine.update(engine,1000/60)');
    expect(api.run('b.position.x')).toBeGreaterThan(475);
    expect(api.run('a.position.x')).toBeLessThan(225);
    expect(api.run('a.angle')).toBeGreaterThan(0.1);
    api.run('Body.setVelocity(a,{x:0,y:0}); Body.setVelocity(b,{x:0,y:0}); Body.setAngularVelocity(a,-0.3)'); api.tick();
    expect(api.run('b.velocity.x')).toBeLessThan(0);
  });

  it('scales isolated slip damping with timestep and ignores zero delta', () => {
    const full=setup(), half=setup(); full.connect(); half.connect();
    full.run('Body.setAngularVelocity(a,0.3)'); half.run('Body.setAngularVelocity(a,0.3)');
    full.tick(0); expect(full.run('b.velocity.x')).toBe(0);
    full.tick(1000/60); half.tick(1000/120); half.tick(1000/120);
    for(const value of ['a.velocity.x','b.velocity.x','a.angularVelocity']) expect(full.run(value)).toBeCloseTo(half.run(value),10);
  });

  it('transmits into a sleeping receiver and can roll against an anchored second part', () => {
    const api=setup(); api.connect(); api.run('Matter.Sleeping.set(b,true); Body.setAngularVelocity(a,0.3)'); api.tick();
    expect(api.run('b.isSleeping')).toBe(false); expect(api.run('b.velocity.x')).toBeGreaterThan(0);
    api.run('Body.setStatic(b,true); window.fixedX=b.position.x; window.staleSpeed=b.velocity.x; Body.setVelocity(a,{x:0,y:0}); Body.setAngularVelocity(a,0.3)'); api.tick();
    expect(api.run('b.velocity.x')).toBe(api.run('staleSpeed')); expect(api.run('a.velocity.x')).toBeLessThan(0);
    api.run('for(let i=0;i<20;i++) Engine.update(engine,1000/60)'); expect(api.run('b.position.x')).toBe(api.run('fixedX'));
  });

  it.each(['Body.setStatic(a,true)','a.isSensor=true','b.isSensor=true','phaseBodies.set(a,{})','phaseBodies.set(b,{})'])('suspends without losing the transmission: %s', mutation => {
    const api=setup(); api.connect(); api.run('Body.setAngularVelocity(a,0.3); Body.setVelocity(b,{x:6,y:2})'); api.run(mutation); api.run('window.before=[a.velocity.x,b.velocity.x,a.angularVelocity]'); api.tick();
    expect(api.run('[a.velocity.x,b.velocity.x,a.angularVelocity]')).toEqual(api.run('before')); expect(api.run('racks.length')).toBe(1);
  });

  it('targets the compound parent with shared 46px touch tolerance', () => {
    const api=setup(); api.run(`Composite.remove(world,a); a=Body.create({parts:[Bodies.rectangle(230,240,20,40),Bodies.rectangle(250,240,20,40)]}); Composite.add(world,a);
      rackAt({x:240,y:199}); rackAt(b.position)`);
    expect(api.run('[racks.length,racks[0].bodyA===a]')).toEqual([1,true]);
    api.run('Body.setAngularVelocity(a,0.3)'); api.tick(); expect(api.run('b.velocity.x')).toBeGreaterThan(0);
  });

  it('handles cancellation, empty second taps, short links, and already connected endpoints', () => {
    const api=setup(); expect(api.run('rackAt(a.position); rackAt(a.position)')).toBe('cancelled');
    api.run('rackAt(a.position); rackAt({x:700,y:100})'); expect(api.run('rackSelection===a')).toBe(true);
    api.run('Body.setPosition(b,{x:270,y:240}); rackAt(b.position)'); expect(api.run('racks.length')).toBe(0);
    api.run('Body.setPosition(b,{x:460,y:240}); rackAt(b.position)'); expect(api.run('racks.length')).toBe(1);
    api.run('window.c=Bodies.rectangle(700,240,40,40); Composite.add(world,c); rackAt(c.position); rackAt(a.position)');
    expect(api.run('[racks.length,rackSelection===c]')).toEqual([1,true]);
    expect(api.window.document.getElementById('rack-feedback').textContent).toContain('RELEASE THAT PART FIRST');
  });

  it.each(['Body.setStatic(a,true); a.isAnchored=true','a.isSensor=true','phaseBodies.set(a,{})','Body.setInertia(a,Infinity)'])('rejects an unsuitable first part: %s', mutation => {
    const api=setup(); api.run(mutation); api.run('rackAt(a.position)'); expect(api.run('rackSelection')).toBe(null);
  });

  it('revalidates the first endpoint before connecting', () => {
    const api=setup(); api.run('rackAt(a.position); Body.setStatic(a,true); rackAt(b.position)');
    expect(api.run('[racks.length,rackSelection]')).toEqual([0,null]);
  });

  it('cleans Snip, Eraser, external body/constraint removal, Draw, tool changes and Clear', () => {
    const api=setup(); api.connect(); api.run('snipConstraintAt({x:350,y:240})');
    expect(api.run('[racks.length,Composite.allConstraints(world).length,captureGameState().bodies.length]')).toEqual([0,0,2]);
    api.connect(); api.run('eraseBodyAt(a.position)'); expect(api.run('[racks.length,Composite.allConstraints(world).length]')).toEqual([0,0]);
    api.run('Composite.add(world,a)'); api.connect(); api.run('Composite.remove(world,b); pruneRacks()');
    expect(api.run('[racks.length,Composite.allConstraints(world).length]')).toEqual([0,0]);
    api.run('Composite.add(world,b)'); api.connect(); api.run('Composite.remove(world,link); pruneRacks()'); expect(api.run('racks.length')).toBe(0);
    api.run('rackAt(a.position); Composite.remove(world,a); pruneRacks()'); expect(api.run('rackSelection')).toBe(null);
    api.run('Composite.add(world,a); rackAt(a.position)'); api.select('draw'); expect(api.run('rackSelection')).toBe(null);
    api.run('rackAt(a.position)'); api.select('ball'); expect(api.window.document.getElementById('rack-feedback').textContent).toBe('');
    api.connect(); api.run('finishClear(false)'); expect(api.run('[racks.length,rackSelection]')).toEqual([0,null]);
  });

  it('preserves selected tool, radius, graph identity and working physics through save/load', () => {
    const api=setup(); api.select('rack'); api.connect(); api.run('Body.setAngularVelocity(a,0.3); restoreGameState(readGameSave(serializeGameState())); window.link=racks[0]; window.a=link.bodyA; window.b=link.bodyB');
    expect(api.run('[currentTool,racks.length]')).toEqual(['rack',1]);
    expect(api.run('Composite.allBodies(world).includes(a) && Composite.allConstraints(world).includes(link)')).toBe(true);
    expect(api.run('link.rackRadius')).toBeCloseTo(Math.sqrt(1600/Math.PI)); api.tick(); expect(api.run('b.velocity.x')).toBeGreaterThan(0);
  });

  it('migrates older saves without Rack state', () => {
    const api=setup(); api.run(`const game=captureGameState(); delete game.state.racks; const graph=ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),graph,checksum:ChaosSaveCodec.checksum(graph)})))`);
    expect(api.run('racks.length')).toBe(0);
  });

  it.each(['link.rackRadius=NaN','link.rackRadius=0','link.rackRadius=65','link.stiffness=1','link.damping=0.1',
    'link.bodyB=link.bodyA','racks.push(link)','link.pointA.x=1','Composite.remove(world,link)',
    'link.length=0','link.render.type="spring"'])('rejects invalid saved Rack state before changing the world: %s', mutation => {
    const api=setup(); api.connect(); api.run(mutation);
    expect(()=>api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved rack'); expect(api.run('Composite.allBodies(world).includes(a)')).toBe(true);
  });

  it('renders the selection, pinion, slide teeth and idle state without runtime errors', () => {
    const api=setup(); api.select('rack'); api.run('rackAt(a.position); drawRacks(); rackAt(b.position); drawRacks(); drawConstraints(); Body.setStatic(a,true); drawRacks()');
    expect(api.errors).toEqual([]);
  });
});

describe('Hopper tool with Rapier2D physics', () => {
  function setup() {
    const api=gameHarness();
    api.run(`paused=true; engine.gravity.y=1;
      window.part=Bodies.rectangle(300,300,30,30,{frictionAir:0,restitution:0});
      window.ground=Bodies.rectangle(300,325,300,22,{isStatic:true}); Composite.add(world,[part,ground]);`);
    const select=tool=>api.window.document.querySelector('[data-tool="'+tool+'"]').click();
    const step=(count=1)=>api.run(`for(let i=0;i<${count};i++) Engine.update(engine,1000/60)`);
    const tick=()=>api.run('updateHoppers({delta:1000/60})');
    return {...api,select,step,tick};
  }

  it('keeps the accessible Hopper button and routes actual canvas taps through Draw', () => {
    const api=setup(), button=api.window.document.querySelector('[data-tool=hopper]');
    expect(button.dataset.tool).toBe('hopper'); expect(button.previousElementSibling.dataset.tool).toBe('cam');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(button.getAttribute('aria-label')).toContain('automatically jumps'); expect(button.title).toContain('tap again');
    api.select('draw'); button.click();
    expect(api.run('[currentTool,drawMode]')).toEqual(['hopper',false]); expect(button.classList.contains('active')).toBe(true);
    const canvas=api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    const tap=(x,y)=>canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:x,clientY:y,bubbles:true}));
    tap(700,100); expect(api.run('hopperBodies.size')).toBe(0);
    expect(api.window.document.getElementById('hopper-feedback').textContent).toContain('TAP A MOVABLE PART');
    tap(300,300); expect(api.run('[hopperBodies.has(part),pointerDown]')).toEqual([true,false]);
    expect(api.window.document.getElementById('hopper-feedback').getAttribute('role')).toBe('status');
    tap(300,300); expect(api.run('hopperBodies.size')).toBe(0);
    expect(api.run('Composite.allBodies(world).includes(part)')).toBe(true);
  });

  it('jumps from real support while preserving tangential travel, spin and material', () => {
    const api=setup(); api.run(`Body.setVelocity(part,{x:2,y:3}); Body.setAngularVelocity(part,0.15);
      window.mass=part.mass; window.inertia=part.inertia; toggleHopperAt(part.position)`); api.tick();
    expect(api.run('part.velocity.x')).toBeCloseTo(2); expect(api.run('part.velocity.y')).toBeCloseTo(-8);
    expect(api.run('part.angularVelocity')).toBeCloseTo(0.15);
    expect(api.run('[part.mass,part.inertia]')).toEqual([api.run('mass'),api.run('inertia')]);
    expect(api.run('hopperBodies.get(part).readyAt')).toBe(700);
    api.run('drawHopperMarkers()'); expect(api.errors).toEqual([]);
  });

  it('produces repeated physical hops after landings instead of air pulses', () => {
    const api=setup(); api.run('toggleHopperAt(part.position)'); let highest=300, hops=0, lastReady=0;
    for(let i=0;i<240;i++) {
      api.step(); highest=Math.min(highest,api.run('part.position.y'));
      const ready=api.run('hopperBodies.get(part).readyAt'); if(ready>lastReady) { hops++; lastReady=ready; }
    }
    expect(highest).toBeLessThan(210); expect(hops).toBeGreaterThanOrEqual(3);
    expect(api.run('part.position.x')).toBeCloseTo(300,3);
  });

  it.each([[1,0,325,300,-8,0],[-1,0,275,300,8,0],[0,-1,300,275,0,8]])(
    'jumps against gravity (%s,%s) from the matching support', (gx,gy,x,y,vx,vy) => {
      const api=setup(); api.run(`engine.gravity.x=${gx}; engine.gravity.y=${gy};
        Composite.remove(world,ground); ground=Bodies.rectangle(${x},${y},${gx ? 22 : 300},${gx ? 300 : 22},{isStatic:true}); Composite.add(world,ground);
        toggleHopperAt(part.position)`); api.tick();
      expect(api.run('part.velocity.x')).toBeCloseTo(vx); expect(api.run('part.velocity.y')).toBeCloseTo(vy);
    });

  it('respects Lift local inversion and detects the ceiling as support', () => {
    const api=setup(); api.run(`Body.setPosition(ground,{x:300,y:275}); liftedBodies.add(part); toggleHopperAt(part.position)`); api.tick();
    expect(api.run('part.velocity.y')).toBeCloseTo(8);
  });

  it.each(['Body.setPosition(ground,{x:600,y:325})','Body.setPosition(ground,{x:300,y:275})',
    'Body.setPosition(ground,{x:300,y:100}); Composite.add(world,Bodies.rectangle(325,300,22,300,{isStatic:true}))',
    'ground.isSensor=true','ground.collisionFilter.mask=0','part.collisionFilter.mask=0',
    'phaseBodies.set(ground,{})','phaseBodies.set(part,{})','Body.setStatic(part,true)','part.isSensor=true',
    'engine.gravity.y=0','engine.gravity.scale=0'])('does not jump without eligible support: %s', mutation => {
    const api=setup(); api.run('toggleHopperAt(part.position)'); api.run(mutation); api.tick();
    expect(api.run('part.velocity')).toEqual({x:0,y:0});
  });

  it('uses simulation cooldown and does not fire on zero delta or twice from sustained contact', () => {
    const api=setup(); api.run('toggleHopperAt(part.position); updateHoppers({delta:0})');
    expect(api.run('part.velocity.y')).toBe(0); api.tick();
    api.run('Body.setVelocity(part,{x:0,y:0}); engine.timing.timestamp=699'); api.tick();
    expect(api.run('part.velocity.y')).toBe(0);
    api.run('engine.timing.timestamp=700'); api.tick(); expect(api.run('part.velocity.y')).toBeCloseTo(-8);
  });

  it('wakes sleeping support riders and targets one compound parent with a 46px touch fallback', () => {
    const api=setup(); api.run(`Composite.remove(world,part); part=Body.create({parts:[Bodies.rectangle(290,300,20,30),Bodies.rectangle(310,300,20,30)]});
      Composite.add(world,part); toggleHopperAt({x:300,y:260}); Matter.Sleeping.set(part,true)`); api.tick();
    expect(api.run('[hopperBodies.size,hopperBodies.has(part),part.isSleeping]')).toEqual([1,true,false]);
    expect(api.run('part.velocity.y')).toBeCloseTo(-8);
  });

  it('detaches while anchored and leaves the current motion alone', () => {
    const api=setup(); api.run('toggleHopperAt(part.position); Body.setStatic(part,true); toggleHopperAt(part.position)');
    expect(api.run('[hopperBodies.size,part.isStatic]')).toEqual([0,true]);
    api.run('Body.setStatic(part,false); toggleHopperAt(part.position)'); api.tick();
    api.run('toggleHopperAt(part.position)'); expect(api.run('part.velocity.y')).toBeCloseTo(-8);
  });

  it('cleans Eraser, external removals, tool changes, Draw and Clear', () => {
    const api=setup(); api.run('toggleHopperAt(part.position); eraseBodyAt(part.position)');
    expect(api.run('[hopperBodies.size,Composite.allBodies(world).includes(ground)]')).toEqual([0,true]);
    api.run('Composite.add(world,part); toggleHopperAt(part.position); Composite.remove(world,part)'); api.step();
    expect(api.run('hopperBodies.size')).toBe(0);
    api.select('ball'); expect(api.window.document.getElementById('hopper-feedback').textContent).toBe('');
    api.run('Composite.add(world,part); toggleHopperAt(part.position)'); api.select('draw');
    expect(api.window.document.getElementById('hopper-feedback').textContent).toBe('');
    api.run('finishClear(false)'); expect(api.run('hopperBodies.size')).toBe(0);
  });

  it('preserves selected tool, cooldown, velocity and body identity through save/load', () => {
    const api=setup(); api.select('hopper'); api.run('toggleHopperAt(part.position)'); api.tick();
    api.run('restoreGameState(readGameSave(serializeGameState()))');
    expect(api.run('[currentTool,hopperBodies.size]')).toEqual(['hopper',1]);
    expect(api.run('Composite.allBodies(world).includes([...hopperBodies.keys()][0])')).toBe(true);
    expect(api.run('[...hopperBodies.values()][0].readyAt')).toBe(700);
    expect(api.run('[...hopperBodies.keys()][0].velocity.y')).toBeCloseTo(-8);
  });

  it('migrates older saves without Hopper state', () => {
    const api=setup(); api.run(`const game=captureGameState(); delete game.state.hopperBodies; const graph=ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),graph,checksum:ChaosSaveCodec.checksum(graph)})))`);
    expect(api.run('hopperBodies.size')).toBe(0);
  });

  it.each(['hopperBodies.set({}, {readyAt:0})','hopperBodies.set(part,{readyAt:NaN})',
    'hopperBodies.set(part,{readyAt:-1})','hopperBodies.set(part,null)','part.label="wall"'])('rejects invalid Hopper saves: %s', mutation => {
    const api=setup(); api.run('toggleHopperAt(part.position)'); api.run(mutation);
    expect(()=>api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved hopper');
    expect(api.run('Composite.allBodies(world).includes(part)')).toBe(true);
  });
});

describe('Cam tool with Rapier2D physics', () => {
  function setup() {
    const api=gameHarness(); api.run('paused=true; engine.gravity.y=0;');
    const select=tool=>api.window.document.querySelector('[data-tool="'+tool+'"]').click();
    const step=(count=1)=>api.run(`for(let i=0;i<${count};i++) Engine.update(engine,1000/60)`);
    return {...api,select,step};
  }

  it('keeps its accessible button, exits Draw and routes actual canvas taps', () => {
    const api=setup(), button=api.window.document.querySelector('[data-tool=cam]');
    expect(button.dataset.tool).toBe('cam');
    expect(button.previousElementSibling.dataset.tool).toBe('keel');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(button.getAttribute('aria-label')).toContain('eccentric cam');
    expect(button.title).toContain('stop or resume');
    api.select('draw'); button.click();
    expect(api.run('[currentTool,drawMode]')).toEqual(['cam',false]);
    expect(button.classList.contains('active')).toBe(true);
    expect(api.window.document.querySelector('[data-tool=draw]').classList.contains('active')).toBe(false);
    const canvas=api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    const tap=()=>canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:300,clientY:300,bubbles:true}));
    tap(); expect(api.run('[cams.length,pointerDown,captureGameState().bodies.length]')).toEqual([1,false,1]);
    const feedback=api.window.document.getElementById('cam-feedback');
    expect(feedback.getAttribute('role')).toBe('status');
    expect(feedback.textContent).toContain('CAM ON');
    tap(); expect(api.run('[cams.length,cams[0].camRunning]')).toEqual([1,false]);
    expect(feedback.textContent).toContain('CAM STOPPED');
    tap(); expect(api.run('cams[0].camRunning')).toBe(true);
    api.run('drawBody(cams[0]); drawCamLabels()'); expect(api.errors).toEqual([]);
  });

  it.each([[0,0],[1024,600],[-100,-100],[2000,2000]])('clamps the entire swept rim and label at %s,%s', (x,y) => {
    const api=setup(); api.run(`window.cam=placeOrToggleCamAt({x:${x},y:${y}})`);
    const a=api.run('cam.camAnchor');
    expect(a.x-62).toBeGreaterThanOrEqual(12); expect(a.x+62).toBeLessThanOrEqual(1012);
    expect(a.y-62).toBeGreaterThanOrEqual(12); expect(a.y+78).toBeLessThanOrEqual(590);
  });

  it('keeps a fixed eccentric axle through complete cycles with solid collision geometry', () => {
    const api=setup(); api.run('window.cam=placeOrToggleCamAt({x:300,y:300})');
    const start=api.run('cam.angle'); api.step(280);
    expect(api.run('[cam.isStatic,cam.isSensor,cam.collisionFilter.mask!==0,cam.circleRadius]')).toEqual([true,false,true,42]);
    expect(api.run('cam.angle')).toBeCloseTo((start+280*0.025)%(2*Math.PI),9);
    expect(api.run('Math.hypot(cam.position.x-cam.camAnchor.x,cam.position.y-cam.camAnchor.y)')).toBeCloseTo(20,9);
    expect(api.run('cam.camAnchor')).toEqual({x:300,y:300});
    expect(api.run('cam.velocity')).toEqual({x:0,y:0});
  });

  it('scales rotation with physics time and zero delta does not move', () => {
    const api=setup(); api.run(`window.cam=placeOrToggleCamAt({x:300,y:300}); window.start=cam.angle;
      updateCams({delta:0}); window.zero=cam.angle;
      updateCams({delta:1000/30}); window.double=cam.angle-start;
      Body.setAngle(cam,start); Body.setPosition(cam,getCamPosition(cam.camAnchor,start));
      updateCams({delta:1000/60}); updateCams({delta:1000/60});`);
    expect(api.run('zero')).toBe(api.run('start'));
    expect(api.run('double')).toBeCloseTo(0.05,10);
    expect(api.run('cam.angle-start')).toBeCloseTo(0.05,10);
  });

  it('physically lifts a free follower by the eccentric stroke and lets it descend', () => {
    const api=setup(); api.run(`engine.gravity.y=1; window.cam=placeOrToggleCamAt({x:300,y:300});
      window.load=Bodies.rectangle(300,266,120,20,{friction:0,frictionStatic:0,restitution:0,inertia:Infinity});
      Composite.add(world,load);`);
    api.step(126);
    expect(api.run('load.position.y')).toBeLessThan(235);
    expect(api.run('load.isStatic')).toBe(false);
    expect(api.run('load.position.x')).toBeCloseTo(300,1);
    api.step(126); expect(api.run('load.position.y')).toBeGreaterThan(260);
    expect(api.run('cam.camAnchor')).toEqual({x:300,y:300});
  });

  it('stops at the current pose and resumes without jumping phase or duplicating', () => {
    const api=setup(); api.run('window.cam=placeOrToggleCamAt({x:300,y:300})'); api.step(30);
    api.run('placeOrToggleCamAt(cam.camAnchor); window.angle=cam.angle; window.pos={...cam.position}'); api.step(60);
    expect(api.run('[cam.angle,cam.position,cams.length]')).toEqual([api.run('angle'),api.run('pos'),1]);
    api.run('placeOrToggleCamAt(cam.camAnchor)'); api.step();
    expect(api.run('cam.angle-angle')).toBeCloseTo(0.025,10);
  });

  it('uses the full rim and stationary axle as touch targets at every phase', () => {
    const api=setup(); api.run('window.cam=placeOrToggleCamAt({x:300,y:300})');
    for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2]) {
      api.run(`Body.setAngle(cam,${angle}); Body.setPosition(cam,getCamPosition(cam.camAnchor,cam.angle));
        placeOrToggleCamAt(cam.camAnchor); placeOrToggleCamAt({x:cam.position.x+35,y:cam.position.y});`);
      expect(api.run('[cams.length,cam.camRunning]')).toEqual([1,true]);
    }
  });

  it('wakes a sleeping nearby load but preserves sleepers away from the mechanism', () => {
    const api=setup(); api.run(`window.cam=placeOrToggleCamAt({x:300,y:300});
      window.load=Bodies.rectangle(300,270,20,20); window.far=Bodies.circle(700,100,10);
      Composite.add(world,[load,far]); Matter.Sleeping.set(load,true); Matter.Sleeping.set(far,true);
      updateCams({delta:1000/60});`);
    expect(api.run('[load.isSleeping,far.isSleeping]')).toEqual([false,true]);
  });

  it('does not wake phased or sensor loads', () => {
    const api=setup(); api.run(`window.cam=placeOrToggleCamAt({x:300,y:300});
      window.load=Bodies.rectangle(300,270,20,20); Composite.add(world,load);
      phaseBodies.set(load,{}); Matter.Sleeping.set(load,true); updateCams({delta:1000/60});`);
    expect(api.run('load.isSleeping')).toBe(true);
    api.run('phaseBodies.delete(load); load.isSensor=true; updateCams({delta:1000/60})');
    expect(api.run('load.isSleeping')).toBe(true);
  });

  it('Eraser removes the mechanism and retains an independent payload', () => {
    const api=setup(); api.run(`window.cam=placeOrToggleCamAt({x:300,y:300});
      window.load=Bodies.circle(600,100,10); Composite.add(world,load); eraseBodyAt(cam.camAnchor);`);
    expect(api.run('[cams.length,Composite.allBodies(world).includes(cam),Composite.allBodies(world).includes(load)]')).toEqual([0,false,true]);
  });

  it('prunes externally removed cams and clears feedback on tool changes and Clear', () => {
    const api=setup(); api.run('window.cam=placeOrToggleCamAt({x:300,y:300}); Composite.remove(world,cam)'); api.step();
    expect(api.run('cams.length')).toBe(0);
    api.select('ball'); expect(api.window.document.getElementById('cam-feedback').textContent).toBe('');
    api.select('cam'); api.run('placeOrToggleCamAt({x:300,y:300})'); api.select('draw');
    expect(api.window.document.getElementById('cam-feedback').textContent).toBe('');
    api.run('finishClear(false)'); expect(api.run('cams.length')).toBe(0);
    expect(api.window.document.getElementById('cam-feedback').textContent).toBe('');
  });

  it('restores the running/stopped state, phase, axle, selected tool and body identity', () => {
    const api=setup(); api.select('cam'); api.run('placeOrToggleCamAt({x:300,y:300}); placeOrToggleCamAt({x:600,y:300})'); api.step(30);
    api.run(`placeOrToggleCamAt(cams[1].camAnchor); window.angle=cams[0].angle;
      restoreGameState(readGameSave(serializeGameState()));`);
    expect(api.run('[currentTool,cams.length,cams[0].camRunning,cams[1].camRunning]')).toEqual(['cam',2,true,false]);
    expect(api.run('cams.every(body=>Composite.allBodies(world).includes(body))')).toBe(true);
    expect(api.run('cams[0].angle')).toBe(api.run('angle'));
    api.step(); expect(api.run('cams[0].angle-angle')).toBeCloseTo(0.025,10);
    expect(api.run('cams[1].angle')).toBe(api.run('angle'));
  });

  it('migrates older saves with no Cam registry', () => {
    const api=setup(); api.run(`const game=captureGameState(); delete game.state.cams; const graph=ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),graph,checksum:ChaosSaveCodec.checksum(graph)})))`);
    expect(api.run('cams')).toEqual([]);
  });

  it.each(['cams.push(cam)','cams.push({})','cam.isStatic=false','cam.isSensor=true',
    'cam.camRunning=1','cam.camAnchor.x=NaN','cam.render.radius=5','cam.position.x+=100'])('rejects invalid saves before modifying the world: %s', mutation => {
    const api=setup(); api.run('window.cam=placeOrToggleCamAt({x:300,y:300})'); api.run(mutation);
    expect(()=>api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved cam');
    expect(api.run('Composite.allBodies(world).includes(cam)')).toBe(true);
  });
});

describe('Keel tool with Rapier2D physics', () => {
  function setup() {
    const api=gameHarness();
    api.run(`paused=true; engine.gravity.y=0;
      window.payload=Bodies.rectangle(300,300,24,36,{frictionAir:0}); Composite.add(world,payload);`);
    const select=tool=>api.window.document.querySelector('[data-tool="'+tool+'"]').click();
    const step=(count=1)=>api.run(`for(let i=0;i<${count};i++) Engine.update(engine,1000/60)`);
    return {...api,select,step};
  }

  it('keeps its accessible button, exits Draw and handles real canvas taps without spawning', () => {
    const api=setup(), button=api.window.document.querySelector('[data-tool=keel]');
    expect(button.dataset.tool).toBe('keel');
    expect(button.previousElementSibling.dataset.tool).toBe('syrup');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(button.getAttribute('aria-label')).toContain('keel');
    expect(button.title).toContain('sideways');
    api.select('draw'); button.click();
    expect(api.run('[currentTool,drawMode]')).toEqual(['keel',false]);
    expect(button.classList.contains('active')).toBe(true);
    expect(api.window.document.querySelector('[data-tool=draw]').classList.contains('active')).toBe(false);
    const canvas=api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    const tap=()=>canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:300,clientY:300,bubbles:true}));
    tap();
    expect(api.run('[keelBodies.has(payload),pointerDown,captureGameState().bodies.length]')).toEqual([true,false,1]);
    const feedback=api.window.document.getElementById('keel-feedback');
    expect(feedback.getAttribute('role')).toBe('status');
    expect(feedback.textContent).toContain('KEEL ON');
    api.run('drawKeelMarkers()');
    tap(); expect(api.run('keelBodies.size')).toBe(0);
    expect(feedback.textContent).toContain('KEEL OFF');
    expect(api.errors).toEqual([]);
  });

  it('damps sideways velocity while preserving axial speed, spin, mass and material', () => {
    const api=setup();
    api.run(`toggleKeelAt(payload.position); window.mass=payload.mass;
      Body.setVelocity(payload,{x:6,y:8}); Body.setAngularVelocity(payload,0.2);
      updateKeels({delta:1000/60});`);
    expect(api.run('payload.velocity.x')).toBeCloseTo(6,10);
    expect(api.run('payload.velocity.y')).toBeCloseTo(8*Math.exp(-0.24),10);
    expect(api.run('[payload.mass===mass,payload.frictionAir,payload.isStatic]')).toEqual([true,0,false]);
    expect(api.run('payload.angularVelocity')).toBeCloseTo(0.2,10);
    api.run('Body.setAngularVelocity(payload,0)'); api.step(20);
    expect(api.run('payload.velocity.x')).toBeCloseTo(6,10);
    expect(api.run('payload.velocity.y')).toBeLessThan(0.06);
  });

  it.each([0,Math.PI/4,Math.PI/2,Math.PI,Math.PI*1.7])('uses the rotating body axis and dissipates energy at angle %s', angle => {
    const api=setup();
    api.run(`window.result=getKeelVelocity({x:6,y:-8},${angle},1000/60)`);
    const v=api.run('result'), t={x:Math.cos(angle),y:Math.sin(angle)};
    expect(v.x*t.x+v.y*t.y).toBeCloseTo(6*t.x-8*t.y,10);
    expect(Math.hypot(v.x,v.y)).toBeLessThanOrEqual(10+1e-10);
    api.run(`toggleKeelAt(payload.position); Body.setAngle(payload,${angle}); Body.setVelocity(payload,{x:6,y:-8}); updateKeels({delta:1000/60})`);
    expect(api.run('payload.velocity.x')).toBeCloseTo(v.x,10);
    expect(api.run('payload.velocity.y')).toBeCloseTo(v.y,10);
  });

  it('rotates the grip axis immediately when the part is turned', () => {
    const api=setup(); api.run(`toggleKeelAt(payload.position); Body.setAngle(payload,Math.PI/2);
      Body.setVelocity(payload,{x:8,y:-6}); updateKeels({delta:1000/60})`);
    expect(api.run('payload.velocity.x')).toBeCloseTo(8*Math.exp(-0.24),10);
    expect(api.run('payload.velocity.y')).toBeCloseTo(-6,10);
  });

  it('scales grip by time, bounds long frames and leaves zero time unchanged', () => {
    const api=setup();
    expect(api.run('getKeelVelocity({x:4,y:9},0,0)')).toEqual({x:4,y:9});
    expect(api.run('getKeelVelocity({x:4,y:9},0,-20)')).toEqual({x:4,y:9});
    api.run(`window.half=getKeelVelocity({x:4,y:9},0,1000/120);
      window.twice=getKeelVelocity(half,0,1000/120);`);
    expect(api.run('twice.y')).toBeCloseTo(api.run('getKeelVelocity({x:4,y:9},0,1000/60).y'),10);
    expect(api.run('getKeelVelocity({x:4,y:9},0,100000).y')).toBeCloseTo(9*Math.exp(-0.72),10);
  });

  it('never creates thrust at rest and lets gravity carry a part downward', () => {
    const api=setup(); api.run('toggleKeelAt(payload.position); updateKeels({delta:1000/60})');
    expect(api.run('[payload.velocity.x,payload.velocity.y]')).toEqual([0,0]);
    api.run('engine.gravity.y=1'); api.step(20);
    expect(api.run('payload.position.y')).toBeGreaterThan(310);
    expect(api.run('payload.velocity.y')).toBeGreaterThan(0.5);
    expect(api.run('engine.gravity.y')).toBe(1);
  });

  it('removes the fin without changing current motion and restores free sideways travel', () => {
    const api=setup(); api.run(`toggleKeelAt(payload.position); Body.setVelocity(payload,{x:0,y:7});
      Body.setAngularVelocity(payload,0.2); toggleKeelAt(payload.position)`);
    expect(api.run('[keelBodies.size,payload.velocity.y,payload.angularVelocity]')).toEqual([0,7,0.2]);
    api.step(5); expect(api.run('payload.velocity.y')).toBeCloseTo(7,10);
  });

  it('suspends grip while phased or anchored, resumes after release, and can detach while anchored', () => {
    const api=setup(); api.run(`toggleKeelAt(payload.position); Body.setVelocity(payload,{x:0,y:8}); phaseBodies.set(payload,{}); updateKeels({delta:1000/60})`);
    expect(api.run('payload.velocity.y')).toBe(8);
    api.run('phaseBodies.delete(payload); updateKeels({delta:1000/60})');
    expect(api.run('payload.velocity.y')).toBeCloseTo(8*Math.exp(-0.24),10);
    api.run('Body.setStatic(payload,true); updateKeels({delta:1000/60}); drawKeelMarkers()');
    expect(api.run('keelBodies.has(payload)')).toBe(true);
    api.run('Body.setStatic(payload,false); Body.setVelocity(payload,{x:0,y:8}); updateKeels({delta:1000/60})');
    expect(api.run('payload.velocity.y')).toBeCloseTo(8*Math.exp(-0.24),10);
    api.run('Body.setStatic(payload,true)');
    expect(api.run('toggleKeelAt(payload.position)')).toBe('removed');
    expect(api.errors).toEqual([]);
  });

  it('ignores sleeping and sensor bodies during simulation', () => {
    const api=setup(); api.run('toggleKeelAt(payload.position); Matter.Sleeping.set(payload,true); updateKeels({delta:1000/60})');
    expect(api.run('payload.isSleeping')).toBe(true);
    api.run('Matter.Sleeping.set(payload,false); payload.isSensor=true; Body.setVelocity(payload,{x:0,y:8}); updateKeels({delta:1000/60})');
    expect(api.run('payload.velocity.y')).toBe(8);
  });

  it('gives empty guidance and ignores walls, targets, fixed scenery and sensors', () => {
    const api=setup(); api.run('Composite.remove(world,payload)');
    expect(api.run('toggleKeelAt({x:300,y:300})')).toBe(false);
    expect(api.window.document.getElementById('keel-feedback').textContent).toContain('TAP A MOVABLE PART');
    api.run(`window.fixed=Bodies.rectangle(300,300,20,20,{isStatic:true});
      window.sensor=Bodies.circle(400,300,15,{isSensor:true});
      window.target=Bodies.circle(500,300,15); target.isTarget=true;
      window.wall=Bodies.circle(600,300,15,{label:'wall'}); Composite.add(world,[fixed,sensor,target,wall])`);
    for(const x of [300,400,500,600]) expect(api.run(`toggleKeelAt({x:${x},y:300})`)).toBe(false);
    expect(api.run('keelBodies.size')).toBe(0);
  });

  it('offers 46px touch targeting and applies grip once to a compound parent', () => {
    const api=setup(); expect(api.run('toggleKeelAt({x:344,y:300})')).toBe('attached');
    api.run(`finishClear(false); window.compound=Body.create({parts:[Bodies.rectangle(300,300,20,20),Bodies.rectangle(330,300,20,20)],frictionAir:0});
      Composite.add(world,compound); toggleKeelAt({x:330,y:300}); Body.setVelocity(compound,{x:5,y:8}); updateKeels({delta:1000/60})`);
    expect(api.run('[keelBodies.size,keelBodies.has(compound)]')).toEqual([1,true]);
    expect(api.run('compound.velocity.y')).toBeCloseTo(8*Math.exp(-0.24),10);
  });

  it.each(['ball','draw'])('clears feedback but keeps an installed fin when switching to %s', tool => {
    const api=setup(); api.select('keel'); api.run('toggleKeelAt(payload.position)'); api.select(tool);
    expect(api.run('keelBodies.size')).toBe(1);
    expect(api.window.document.getElementById('keel-feedback').textContent).toBe('');
  });

  it('cleans Eraser, external body removal and Clear without stale attachments', () => {
    const api=setup(); api.run('toggleKeelAt(payload.position); eraseBodyAt(payload.position)');
    expect(api.run('keelBodies.size')).toBe(0);
    api.run('Composite.add(world,payload); toggleKeelAt(payload.position); Composite.remove(world,payload); updateKeels({delta:1000/60})');
    expect(api.run('keelBodies.size')).toBe(0);
    api.run('Composite.add(world,payload); toggleKeelAt(payload.position); finishClear(false)');
    expect(api.run('[keelBodies.size,captureGameState().bodies.length]')).toEqual([0,0]);
    expect(api.window.document.getElementById('keel-feedback').textContent).toBe('');
  });

  it('does not remove Keel when an independent Ratchet is switched off', () => {
    const api=setup(); api.run('toggleKeelAt(payload.position); cycleRatchetAt(payload.position)');
    api.run('cycleRatchetAt(payload.position); cycleRatchetAt(payload.position)');
    expect(api.run('keelBodies.has(payload)')).toBe(true);
  });

  it('restores selection, body identity and sideways grip through save/load', () => {
    const api=setup(); api.select('keel'); api.run(`toggleKeelAt(payload.position); Body.setAngle(payload,Math.PI/2);
      Body.setVelocity(payload,{x:8,y:6}); restoreGameState(readGameSave(serializeGameState())); window.payload=[...keelBodies][0]`);
    expect(api.run('[currentTool,keelBodies.size,Composite.allBodies(world).includes(payload)]')).toEqual(['keel',1,true]);
    expect(api.window.document.querySelector('[data-tool=keel]').classList.contains('active')).toBe(true);
    api.step(); expect(api.run('payload.velocity.x')).toBeCloseTo(8*Math.exp(-0.24),10);
    expect(api.run('payload.velocity.y')).toBeCloseTo(6,10);
    api.run('drawKeelMarkers()'); expect(api.errors).toEqual([]);
  });

  it('migrates old saves with no fin registry', () => {
    const api=setup(); api.run(`const game=captureGameState(); delete game.state.keelBodies; const graph=ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),graph,checksum:ChaosSaveCodec.checksum(graph)})))`);
    expect(api.run('keelBodies.size')).toBe(0);
  });

  it.each(['keelBodies.add({})','payload.isTarget=true','payload.label="wall"','keelBodies.add(payload.parts[1])'])('rejects malformed attachment saves: %s', mutation => {
    const api=setup(); api.run('toggleKeelAt(payload.position)'); api.run(mutation);
    expect(()=>api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved keel');
    expect(api.run('Composite.allBodies(world).includes(payload)')).toBe(true);
  });
});

describe('Syrup tool with Rapier2D physics', () => {
  function setup() {
    const api=gameHarness();
    api.run(`paused=true; engine.gravity.y=0;
      window.pool=placeOrDrainSyrupAt({x:300,y:300});
      window.payload=Bodies.rectangle(300,300,20,30,{frictionAir:0}); Composite.add(world,payload);`);
    const select=tool=>api.window.document.querySelector('[data-tool="'+tool+'"]').click();
    const step=(count=1)=>api.run(`for(let i=0;i<${count};i++) Engine.update(engine,1000/60)`);
    return {...api,select,step};
  }

  it('keeps the Syrup button after Torsion, selects through Draw and routes real canvas taps', () => {
    const api=gameHarness(),button=api.window.document.querySelector('[data-tool=syrup]');
    expect(button.dataset.tool).toBe('syrup');
    expect(button.previousElementSibling.dataset.tool).toBe('torsion');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(button.getAttribute('aria-label')).toContain('syrup pool');
    expect(button.title).toContain('drain');
    api.window.document.querySelector('[data-tool=draw]').click(); button.click();
    expect(api.run('[currentTool,drawMode]')).toEqual(['syrup',false]);
    expect(button.classList.contains('active')).toBe(true);
    expect(api.window.document.querySelector('[data-tool=draw]').classList.contains('active')).toBe(false);
    const canvas=api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:300,clientY:300,bubbles:true}));
    expect(api.run('[syrupPools.length,pointerDown]')).toEqual([1,false]);
    const feedback=api.window.document.getElementById('syrup-feedback');
    expect(feedback.getAttribute('role')).toBe('status');
    expect(feedback.textContent).toContain('POURED');
    canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:370,clientY:300,bubbles:true}));
    expect(api.run('syrupPools.length')).toBe(0);
    expect(feedback.textContent).toContain('DRAINED');
    expect(api.errors).toEqual([]);
  });

  it('places a non-solid pool and clamps it into desktop and small canvases', () => {
    const api=setup();
    expect(api.run('[pool.isStatic,pool.isSensor,pool.collisionFilter.mask,pool.render.radius]')).toEqual([true,true,0,74]);
    api.run('window.edge=placeOrDrainSyrupAt({x:-100,y:-100})');
    expect(api.run('[edge.position.x,edge.position.y]')).toEqual([84,84]);
    api.run('finishClear(false); canvas.width=100; canvas.height=90; window.small=placeOrDrainSyrupAt({x:500,y:500})');
    expect(api.run('[small.render.radius,small.position.x,small.position.y]')).toEqual([35,55,45]);
  });

  it('dissipates linear and angular energy without changing direction, mass or friction', () => {
    const api=setup();
    api.run('window.mass=payload.mass; Body.setVelocity(payload,{x:6,y:8}); Body.setAngularVelocity(payload,0.3); updateSyrupPools({delta:1000/60})');
    expect(api.run('payload.velocity.x')).toBeCloseTo(6*Math.exp(-0.2),10);
    expect(api.run('payload.velocity.y')).toBeCloseTo(8*Math.exp(-0.2),10);
    expect(api.run('payload.angularVelocity')).toBeCloseTo(0.3*Math.exp(-0.2),10);
    expect(api.run('[payload.mass===mass,payload.frictionAir,engine.gravity.y]')).toEqual([true,0,0]);
    api.step(20);
    expect(api.run('payload.speed')).toBeLessThan(0.3);
    expect(api.run('Math.abs(payload.angularVelocity)')).toBeLessThan(0.01);
  });

  it('has a smooth rim and leaves outside parts untouched', () => {
    const api=setup();
    api.run('Body.setPosition(payload,{x:364,y:300}); Body.setVelocity(payload,{x:10,y:0}); updateSyrupPools({delta:1000/60})');
    expect(api.run('payload.velocity.x')).toBeCloseTo(10*Math.exp(-0.1),10);
    api.run('Body.setPosition(payload,{x:375,y:300}); Body.setVelocity(payload,{x:10,y:0}); updateSyrupPools({delta:1000/60})');
    expect(api.run('payload.velocity.x')).toBe(10);
  });

  it('lets gravity carry parts through the pool without a solid collision or freezing them', () => {
    const api=setup();
    api.run("window.poolContacts=0; Events.on(engine, 'collisionStart', ({pairs}) => { poolContacts += pairs.length; }); engine.gravity.y=1");
    api.step(20);
    expect(api.run('payload.position.y')).toBeGreaterThan(315);
    expect(api.run('payload.velocity.y')).toBeGreaterThan(1);
    expect(api.run('payload.velocity.y')).toBeLessThan(2);
    expect(api.run('poolContacts')).toBe(0);
    expect(api.run('[payload.isStatic,payload.isSleeping]')).toEqual([false,false]);
  });

  it('restores free motion immediately on drainage while preserving the payload', () => {
    const api=setup();
    expect(api.run('placeOrDrainSyrupAt(pool.position)')).toBe('drained');
    api.run('Body.setVelocity(payload,{x:5,y:0}); Body.setAngularVelocity(payload,0.2)'); api.step(10);
    expect(api.run('payload.velocity.x')).toBeCloseTo(5,10);
    expect(api.run('payload.angularVelocity')).toBeCloseTo(0.2,10);
    expect(api.run('[syrupPools.length,captureGameState().bodies.length]')).toEqual([0,1]);
  });

  it('uses timestep-scaled drag, with zero delta leaving motion intact', () => {
    const api=setup();
    api.run('Body.setVelocity(payload,{x:10,y:0}); updateSyrupPools({delta:0})');
    expect(api.run('payload.velocity.x')).toBe(10);
    api.run('updateSyrupPools({delta:1000/120}); updateSyrupPools({delta:1000/120})');
    expect(api.run('payload.velocity.x')).toBeCloseTo(10*Math.exp(-0.2),10);
  });

  it('uses the strongest overlapping pool once instead of compounding drag', () => {
    const api=setup();
    api.run('placeOrDrainSyrupAt({x:390,y:300}); Body.setPosition(payload,{x:345,y:300}); Body.setVelocity(payload,{x:10,y:0}); updateSyrupPools({delta:1000/60})');
    expect(api.run('syrupPools.length')).toBe(2);
    expect(api.run('payload.velocity.x')).toBeCloseTo(10*Math.exp(-0.2),10);
  });

  it.each(['payload.isSensor=true','togglePhaseAt(payload.position)','toggleAnchorAt(payload.position)'])('respects immovable or intangible parts: %s', prepare => {
    const api=setup(); api.run('Body.setVelocity(payload,{x:5,y:0}); Body.setAngularVelocity(payload,0.2); '+prepare);
    const before=api.run('[payload.velocity.x,payload.angularVelocity]');
    api.run('updateSyrupPools({delta:1000/60})');
    expect(api.run('[payload.velocity.x,payload.angularVelocity]')).toEqual(before);
  });

  it.each(['ball','draw'])('clears feedback on switching to %s and retains placed pools', tool => {
    const api=setup(); api.select('syrup'); api.select(tool);
    expect(api.window.document.getElementById('syrup-feedback').textContent).toBe('');
    expect(api.run('syrupPools.length')).toBe(1);
  });

  it('cleans Eraser, externally removed pools and Clear without retaining drag', () => {
    const api=setup(); api.run('eraseBodyAt({x:350,y:300})');
    expect(api.run('[syrupPools.length,captureGameState().bodies.length]')).toEqual([0,1]);
    api.run('window.pool=placeOrDrainSyrupAt({x:300,y:300}); Composite.remove(world,pool); updateSyrupPools({delta:1000/60})');
    expect(api.run('syrupPools.length')).toBe(0);
    api.run('placeOrDrainSyrupAt({x:300,y:300}); finishClear(false)');
    expect(api.run('[syrupPools.length,captureGameState().bodies.length]')).toEqual([0,0]);
    expect(api.window.document.getElementById('syrup-feedback').textContent).toBe('');
  });

  it('restores pool identity, tool selection and working drag through save/load', () => {
    const api=setup(); api.select('syrup');
    api.run('Body.setVelocity(payload,{x:5,y:0}); restoreGameState(readGameSave(serializeGameState())); window.payload=captureGameState().bodies.find(b=>!b.isStatic)');
    expect(api.run('[currentTool,syrupPools.length,Composite.allBodies(world).includes(syrupPools[0])]')).toEqual(['syrup',1,true]);
    expect(api.window.document.querySelector('[data-tool=syrup]').classList.contains('active')).toBe(true);
    api.step(); expect(api.run('payload.velocity.x')).toBeCloseTo(5*Math.exp(-0.2),10);
    api.run('drawBody(syrupPools[0])'); expect(api.errors).toEqual([]);
  });

  it('migrates older saves with no syrup registry', () => {
    const api=gameHarness();
    api.run(`const game=captureGameState(); delete game.state.syrupPools; const graph=ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),graph,checksum:ChaosSaveCodec.checksum(graph)})))`);
    expect(api.run('syrupPools.length')).toBe(0);
  });

  it.each(['pool.render.radius=NaN','pool.render.radius=1000','pool.isSensor=false','pool.isStatic=false','pool.collisionFilter.mask=1','syrupPools.push(pool)','syrupPools.push(payload)'])('rejects malformed saves before touching the live world: %s', mutation => {
    const api=setup(); api.run(mutation);
    expect(()=>api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved syrup pool');
    expect(api.run('captureGameState().bodies.length')).toBe(2);
  });
});

describe('Torsion tool with Rapier2D physics', () => {
  function setup() {
    const api = gameHarness();
    api.run(`paused=true; engine.gravity.y=0;
      window.a=Bodies.rectangle(200,200,24,40,{frictionAir:0});
      window.b=Bodies.rectangle(400,200,30,50,{frictionAir:0});
      Composite.add(world,[a,b]);`);
    const select = tool => api.window.document.querySelector('[data-tool="'+tool+'"]').click();
    const join = () => api.run('torsionAt(a.position); window.link=torsionAt(b.position); link');
    const step = (count=1,delta=1000/60) => api.run(`for(let i=0;i<${count};i++) Engine.update(engine,${delta})`);
    return {...api, select, join, step};
  }

  it('keeps Torsion after One-way, selects by the shared handler and routes real canvas taps', () => {
    const api=setup(),button=api.window.document.querySelector('[data-tool=torsion]');
    expect(button.dataset.tool).toBe('torsion');
    expect(button.previousElementSibling.dataset.tool).toBe('oneway');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(button.getAttribute('aria-label')).toContain('torsion spring');
    expect(button.title).toContain('Snip');
    api.select('draw'); button.click();
    expect(api.run('[currentTool,drawMode]')).toEqual(['torsion',false]);
    expect(button.classList.contains('active')).toBe(true);
    expect(api.window.document.querySelector('[data-tool=draw]').classList.contains('active')).toBe(false);
    const canvas=api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    for(const x of [200,400]) canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:x,clientY:200,bubbles:true}));
    expect(api.run('[torsions.length,torsionSelection,pointerDown]')).toEqual([1,null,false]);
    expect(api.window.document.getElementById('torsion-feedback').getAttribute('role')).toBe('status');
    expect(api.window.document.getElementById('torsion-feedback').textContent).toContain('TWIST EITHER END');
    expect(api.errors).toEqual([]);
  });

  it('records arbitrary starting relative angle without a placement impulse or positional coupling', () => {
    const api=setup();
    api.run('Body.setAngle(a,0.3); Body.setAngle(b,1.2)'); api.join(); api.step(12);
    expect(api.run('link.torsionRestAngle')).toBeCloseTo(0.9,10);
    expect(api.run('[link.stiffness,link.damping,link.length,link.render.type]')).toEqual([0,0,200,'torsion']);
    expect(api.run('[a.angularVelocity,b.angularVelocity,a.position.x,b.position.x]')).toEqual([0,0,200,400]);
    api.run('Body.setPosition(b,{x:600,y:300}); Body.setVelocity(b,{x:3,y:4})'); api.step();
    expect(api.run('[a.position.x,a.position.y,b.velocity.x,b.velocity.y]')).toEqual([200,200,3,4]);
  });

  it('uses equal and opposite angular impulses weighted by real inertia', () => {
    const api=setup(); api.join();
    api.run('Body.setAngle(b,1); updateTorsions({delta:1000/60})');
    expect(api.run('a.angularVelocity')).toBeGreaterThan(0);
    expect(api.run('b.angularVelocity')).toBeLessThan(0);
    expect(api.run('a.inertia*a.angularVelocity+b.inertia*b.angularVelocity')).toBeCloseTo(0,10);
    expect(api.run('a.angularVelocity-b.angularVelocity')).toBeCloseTo(0.012,10);
    expect(api.run('[a.velocity.x,a.velocity.y,b.velocity.x,b.velocity.y]')).toEqual([0,0,0,0]);
  });

  it('winds under the existing Twist tool, oscillates and settles at the original relative angle', () => {
    const api=setup(); api.join(); api.select('twist');
    api.run('twistBodyAt(b.position)');
    const initial=api.run('b.angularVelocity'); expect(initial).toBeGreaterThan(0);
    api.step(16);
    expect(api.run('Math.abs(b.angle-a.angle-link.torsionRestAngle)')).toBeGreaterThan(0.2);
    expect(api.run('a.angularVelocity')).toBeGreaterThan(0);
    api.step(300);
    expect(api.run('Math.abs(b.angle-a.angle-link.torsionRestAngle)')).toBeLessThan(0.001);
    expect(api.run('Math.abs(b.angularVelocity-a.angularVelocity)')).toBeLessThan(0.001);
    expect(api.run('(a.inertia*a.angularVelocity+b.inertia*b.angularVelocity)/(a.inertia+b.inertia)')).toBeCloseTo(initial*api.run('b.inertia/(a.inertia+b.inertia)'),7);
  });

  it('supports an anchored end and returns a displaced angle instead of rigidly locking it', () => {
    const api=setup(); api.run('toggleAnchorAt(a.position)'); api.join();
    api.run('Body.setAngle(b,1)'); api.step(5);
    expect(api.run('b.angle')).toBeGreaterThan(0.5);
    expect(api.run('b.angle')).toBeLessThan(1);
    expect(api.run('[a.angle,a.angularVelocity,a.position.x,a.position.y]')).toEqual([0,0,200,200]);
    api.step(300); expect(api.run('Math.abs(b.angle)')).toBeLessThan(0.001);
  });

  it('retains multiple turns of winding and bounds extreme angular correction', () => {
    const api=setup(); api.join();
    api.run('Body.setAngle(b,Math.PI*8); updateTorsions({delta:1000/60})');
    expect(api.run('a.angularVelocity-b.angularVelocity')).toBeCloseTo(0.045,10);
    api.step(180); expect(api.run('b.angle-a.angle')).toBeLessThan(Math.PI*8-1);
    expect(api.run('[a.angle,b.angle,a.angularVelocity,b.angularVelocity].every(Number.isFinite)')).toBe(true);
  });

  it('scales the spring impulse with the physics timestep and does nothing at zero delta', () => {
    const api=setup(); api.join();
    api.run('Body.setAngle(b,0.5); updateTorsions({delta:0})');
    expect(api.run('[a.angularVelocity,b.angularVelocity]')).toEqual([0,0]);
    api.run('updateTorsions({delta:1000/120})');
    expect(api.run('a.angularVelocity-b.angularVelocity')).toBeCloseTo(0.003,10);
  });

  it('wakes sleeping endpoints when the spring is wound', () => {
    const api=setup(); api.join();
    api.run('Body.setAngle(b,1); Matter.Sleeping.set(a,true); Matter.Sleeping.set(b,true); updateTorsions({delta:1000/60})');
    expect(api.run('[a.isSleeping,b.isSleeping]')).toEqual([false,false]);
  });

  it('offers empty guidance, fingertip targeting, same-part cancellation and duplicate protection', () => {
    const api=setup();
    expect(api.run('torsionAt({x:900,y:500})')).toBe(false);
    expect(api.window.document.getElementById('torsion-feedback').textContent).toContain('TAP A PART');
    expect(api.run('torsionAt({x:240,y:200})')).toBe('selected');
    expect(api.run('torsionSelection===a')).toBe(true);
    expect(api.run('torsionAt(a.position)')).toBe('cancelled');
    api.join();
    api.run('torsionAt(b.position)'); expect(api.run('torsionAt(a.position)')).toBe(false);
    expect(api.run('[torsions.length,torsionSelection]')).toEqual([1,null]);
  });

  it('rejects walls, short links and pairs with no rotational freedom', () => {
    const api=setup();
    expect(api.run('torsionAt({x:5,y:5})')).toBe(false);
    api.run('Body.setPosition(b,{x:230,y:200}); torsionAt(a.position)');
    expect(api.run('torsionAt(b.position)')).toBe(false);
    api.run('Body.setPosition(b,{x:400,y:200}); toggleAnchorAt(a.position); toggleAnchorAt(b.position)');
    expect(api.run('torsionAt(b.position)')).toBe(false);
    expect(api.run('torsions.length')).toBe(0);
    expect(api.window.document.getElementById('torsion-feedback').textContent).toContain('ONE PART MUST TURN');
  });

  it.each(['ball','draw'])('clears pending selection and feedback when switching to %s', tool => {
    const api=setup(); api.select('torsion'); api.run('torsionAt(a.position)'); api.select(tool);
    expect(api.run('torsionSelection')).toBe(null);
    expect(api.window.document.getElementById('torsion-feedback').textContent).toBe('');
  });

  it('Snip disconnects angular coupling and keeps both payloads', () => {
    const api=setup(); api.join(); api.run('snipConstraintAt({x:300,y:200}); Body.setAngle(b,1)'); api.step();
    expect(api.run('[torsions.length,Composite.allConstraints(world).length,captureGameState().bodies.length]')).toEqual([0,0,2]);
    expect(api.run('[a.angularVelocity,b.angularVelocity]')).toEqual([0,0]);
  });

  it('cleans Eraser, removed bodies or constraints, pending selection, and Clear', () => {
    const api=setup(); api.join(); api.run('eraseBodyAt(a.position)');
    expect(api.run('[torsions.length,Composite.allConstraints(world).length,captureGameState().bodies.length]')).toEqual([0,0,1]);
    const other=setup(); other.join(); other.run('Composite.remove(world,link); pruneTorsions()');
    expect(other.run('torsions.length')).toBe(0);
    other.join(); other.run('Composite.remove(world,a); updateTorsions({delta:1000/60})');
    expect(other.run('[torsions.length,Composite.allConstraints(world).length]')).toEqual([0,0]);
    other.run('torsionAt(b.position); Composite.remove(world,b); pruneTorsions()');
    expect(other.run('torsionSelection')).toBe(null);
    const clear=setup(); clear.join(); clear.run('torsionAt(a.position); finishClear(false)');
    expect(clear.run('[torsions.length,torsionSelection,captureGameState().bodies.length]')).toEqual([0,null,0]);
    expect(clear.window.document.getElementById('torsion-feedback').textContent).toBe('');
  });

  it('restores constraint identity, winding, selected tool and angular spring physics', () => {
    const api=setup(); api.join(); api.select('torsion');
    api.run(`Body.setAngle(b,1); restoreGameState(readGameSave(serializeGameState()));
      window.link=torsions[0]; window.a=link.bodyA; window.b=link.bodyB;`);
    expect(api.run('[currentTool,link.torsionRestAngle,b.angle,torsionSelection]')).toEqual(['torsion',0,1,null]);
    expect(api.run('Composite.allConstraints(world).includes(link)&&Composite.allBodies(world).includes(a)&&Composite.allBodies(world).includes(b)')).toBe(true);
    api.step(); expect(api.run('a.angularVelocity')).toBeGreaterThan(0);
    expect(api.run('b.angularVelocity')).toBeLessThan(0);
    expect(api.errors).toEqual([]);
  });

  it('migrates older version 1 saves with an empty torsion registry', () => {
    const api=setup();
    api.run(`const game=captureGameState(); delete game.state.torsions; const graph=ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),graph,checksum:ChaosSaveCodec.checksum(graph)})))`);
    expect(api.run('torsions.length')).toBe(0);
    expect(api.run('captureGameState().bodies.length')).toBe(2);
  });

  it.each(['link.torsionRestAngle=NaN','link.stiffness=1','link.bodyB=link.bodyA','torsions.push(link)','link.pointA.x=1'])('rejects malformed saves before replacing the running world: %s', mutation => {
    const api=setup(); api.join(); api.run(mutation);
    expect(()=>api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved torsion');
    expect(api.run('captureGameState().bodies.length')).toBe(2);
  });

  it('renders the pending part, coil, winding readout and endpoint spokes', () => {
    const api=setup(); api.select('torsion');
    api.run('torsionAt(a.position); drawTorsions(); torsionAt(b.position); drawTorsions(); Body.setAngle(b,1); drawTorsions(); drawConstraints()');
    expect(api.errors).toEqual([]);
  });
});

describe('One-way gate with Rapier2D physics', () => {
  function setup(bodyCode = 'Bodies.rectangle(300,200,20,20,{frictionAir:0})') {
    const api = gameHarness();
    api.run(`paused=true; engine.gravity.y=0;
      window.gate=placeOrReverseOnewayAt({x:300,y:300});
      window.payload=${bodyCode}; Composite.add(world,payload);`);
    const select = tool => api.window.document.querySelector('[data-tool="'+tool+'"]').click();
    const step = (count=1) => api.run(`for(let i=0;i<${count};i++) Engine.update(engine,1000/60)`);
    return {...api, select, step};
  }

  it('keeps One-way after Pulley and routes real canvas taps through shared selection', () => {
    const api=gameHarness(), button=api.window.document.querySelector('[data-tool=oneway]');
    expect(button.dataset.tool).toBe('oneway');
    expect(button.previousElementSibling.dataset.tool).toBe('pulley');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(button.getAttribute('aria-label')).toContain('one-way gate');
    expect(button.title).toContain('reverse');
    button.click();
    expect(api.run('[currentTool,drawMode]')).toEqual(['oneway',false]);
    expect(button.classList.contains('active')).toBe(true);
    expect(api.window.document.querySelector('[data-tool=ball]').classList.contains('active')).toBe(false);
    const canvas=api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:300,clientY:300,bubbles:true}));
    expect(api.run('[onewayGates.length,onewayGates[0].onewayDirection,pointerDown]')).toEqual([1,-1,false]);
    canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:365,clientY:325,bubbles:true}));
    expect(api.run('[onewayGates.length,onewayGates[0].onewayDirection]')).toEqual([1,1]);
    const status=api.window.document.getElementById('oneway-feedback');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('PASS DOWN');
    expect(api.errors).toEqual([]);
  });

  it('creates clamped static gates, including on a narrow canvas', () => {
    const api=setup();
    api.run('window.edge=placeOrReverseOnewayAt({x:-500,y:9000})');
    expect(api.run('[edge.position.x,edge.position.y,edge.render.width]')).toEqual([86,556,156]);
    expect(api.run('[edge.isStatic,edge.isSensor,edge.collisionFilter.mask]')).toEqual([true,true,0]);
    api.run('canvas.width=120; window.narrow=placeOrReverseOnewayAt({x:800,y:-100})');
    expect(api.run('[narrow.position.x,narrow.position.y,narrow.render.width]')).toEqual([68,44,88]);
  });

  it('passes upward through a gate and later settles on its top under real gravity', () => {
    const api=setup();
    api.run('Body.setPosition(payload,{x:300,y:350}); Body.setVelocity(payload,{x:0,y:-13}); engine.gravity.y=1');
    api.step(17);
    expect(api.run('getOnewayBounds(payload).maxY')).toBeLessThan(300);
    api.step(100);
    expect(api.run('getOnewayBounds(payload).maxY')).toBeCloseTo(300,7);
    expect(api.run('payload.velocity.y')).toBe(0);
    expect(api.run('onewayGates.length')).toBe(1);
  });

  it('stops only blocked vertical motion, preserving horizontal speed and spin', () => {
    const api=setup();
    api.run('Body.setPosition(payload,{x:300,y:280}); Body.setVelocity(payload,{x:3,y:20}); Body.setAngularVelocity(payload,0.2)');
    api.step();
    expect(api.run('getOnewayBounds(payload).maxY')).toBeCloseTo(300,7);
    expect(api.run('[payload.velocity.x,payload.velocity.y]')).toEqual([3,0]);
    expect(api.run('payload.angularVelocity')).toBeCloseTo(0.2,8);
    expect(api.run('payload.position.x')).toBeCloseTo(303,3);
    expect(api.run('gate.onewayHitUntil')).toBeGreaterThan(0);
  });

  it('reverses to catch upward motion while letting downward travel pass', () => {
    const api=setup();
    api.run('placeOrReverseOnewayAt({x:370,y:325}); Body.setPosition(payload,{x:300,y:330}); Body.setVelocity(payload,{x:0,y:-30})');
    api.step();
    expect(api.run('getOnewayBounds(payload).minY')).toBeCloseTo(300,7);
    expect(api.run('payload.velocity.y')).toBe(0);
    api.run('Body.setPosition(payload,{x:300,y:260}); Body.setVelocity(payload,{x:0,y:60})');
    api.step();
    expect(api.run('payload.position.y')).toBeCloseTo(320,3);
    expect(api.run('payload.velocity.y')).toBeCloseTo(60,7);
  });

  it('supports a reversed gate under inverted gravity', () => {
    const api=setup();
    api.run('placeOrReverseOnewayAt(gate.position); Body.setPosition(payload,{x:300,y:400}); engine.gravity.y=-1');
    api.step(90);
    expect(api.run('getOnewayBounds(payload).minY')).toBeCloseTo(300,7);
    expect(api.run('payload.velocity.y')).toBe(0);
  });

  it.each(['reverse','erase','external removal'])('wakes a resting payload after gate %s', action => {
    const api=setup();
    api.run('engine.gravity.y=1'); api.step(180);
    expect(api.run('payload.isSleeping')).toBe(true);
    expect(api.run('getOnewayBounds(payload).maxY')).toBeCloseTo(300,7);
    if(action==='reverse') api.run('placeOrReverseOnewayAt(gate.position)');
    else if(action==='erase') api.run('eraseBodyAt({x:370,y:300})');
    else api.run('Composite.remove(world,gate); pruneOnewayGates()');
    expect(api.run('payload.isSleeping')).toBe(false);
    api.step(20);
    expect(api.run('payload.position.y')).toBeGreaterThan(310);
  });

  it('catches fast crossings with a swept geometry check', () => {
    const api=setup();
    api.run('Body.setVelocity(payload,{x:0,y:160})');
    api.step();
    expect(api.run('getOnewayBounds(payload).maxY')).toBeCloseTo(300,7);
    expect(api.run('payload.velocity.y')).toBe(0);
  });

  it('lets parts miss either end and does not pull a straddling part onto the gate', () => {
    const api=setup();
    api.run('Body.setPosition(payload,{x:500,y:200}); Body.setVelocity(payload,{x:0,y:160})');
    api.step();
    expect(api.run('payload.position.y')).toBeCloseTo(360,3);
    api.run('Body.setPosition(payload,{x:300,y:300}); Body.setVelocity(payload,{x:0,y:10})');
    api.step();
    expect(api.run('payload.position.y')).toBeCloseTo(310,3);
  });

  it('tests horizontal overlap at the crossing rather than at the end of the step', () => {
    const api=setup();
    api.run('Body.setPosition(payload,{x:150,y:260}); Body.setVelocity(payload,{x:120,y:80})');
    api.step();
    expect(api.run('payload.velocity.y')).toBe(80); // entered the span only after crossing
    api.run('Body.setPosition(payload,{x:300,y:260}); Body.setVelocity(payload,{x:160,y:80})');
    api.step();
    expect(api.run('payload.velocity.y')).toBe(0); // crossed before leaving the span
  });

  it.each(['payload.isPhased=true','payload.isSensor=true'])('respects non-colliding payload state: %s', state => {
    const api=setup();
    api.run(state+'; Body.setVelocity(payload,{x:0,y:160})');
    api.step();
    expect(api.run('payload.position.y')).toBeCloseTo(360,3);
    expect(api.run('payload.velocity.y')).toBe(160);
  });

  it('supports real compound collision geometry', () => {
    const api=setup('Body.create({parts:[Bodies.rectangle(290,200,20,20),Bodies.rectangle(310,215,20,20)],frictionAir:0})');
    api.run('Body.setVelocity(payload,{x:0,y:120})'); api.step();
    expect(api.run('getOnewayBounds(payload).maxY')).toBeCloseTo(300,7);
    expect(api.run('payload.velocity.y')).toBe(0);
  });

  it('clears feedback on tool changes while preserving gates and supports Eraser, pruning and Clear', () => {
    const api=setup();
    for(const tool of ['ball','draw']) {
      api.select('oneway'); api.run('showOnewayFeedback(gate)'); api.select(tool);
      expect(api.window.document.getElementById('oneway-feedback').textContent).toBe('');
      expect(api.run('onewayGates.length')).toBe(1);
    }
    api.run('eraseBodyAt(gate.position)');
    expect(api.run('onewayGates.length')).toBe(0);
    expect(api.run('Composite.allBodies(world).includes(payload)')).toBe(true);
    api.run('window.gate=placeOrReverseOnewayAt({x:300,y:300}); Composite.remove(world,gate); pruneOnewayGates()');
    expect(api.run('onewayGates.length')).toBe(0);
    api.run('placeOrReverseOnewayAt({x:300,y:300}); sampleOnewayBodies(); finishClear(false)');
    expect(api.run('[onewayGates.length,onewayPreviousBounds.size,captureGameState().bodies.length]')).toEqual([0,0,0]);
    expect(api.window.document.getElementById('oneway-feedback').textContent).toBe('');
  });

  it('restores gate identity, direction and physics with save/load', () => {
    const api=setup(); api.select('oneway');
    api.run('placeOrReverseOnewayAt(gate.position); restoreGameState(readGameSave(serializeGameState())); window.gate=onewayGates[0]; window.payload=captureGameState().bodies.find(b=>!b.isStatic)');
    expect(api.run('[currentTool,gate.onewayDirection,onewayPreviousBounds.size]')).toEqual(['oneway',1,0]);
    expect(api.run('Composite.allBodies(world).includes(gate)')).toBe(true);
    api.run('Body.setPosition(payload,{x:300,y:330}); Body.setVelocity(payload,{x:0,y:-40})'); api.step();
    expect(api.run('getOnewayBounds(payload).minY')).toBeCloseTo(300,7);
    expect(api.run('payload.velocity.y')).toBe(0);
  });

  it('migrates older saves and rejects malformed gates without replacing the world', () => {
    const api=gameHarness();
    api.run(`const game=captureGameState(); delete game.state.onewayGates; const graph=ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),graph,checksum:ChaosSaveCodec.checksum(graph)})))`);
    expect(api.run('onewayGates.length')).toBe(0);
    api.run('window.gate=placeOrReverseOnewayAt({x:300,y:300})');
    for(const mutation of ['gate.onewayDirection=0','gate.onewayDirection=-1; gate.render.width=NaN','gate.render.width=156; gate.isStatic=false','gate.isStatic=true; onewayGates.push(gate)']) {
      api.run(mutation);
      expect(()=>api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved one-way gate');
      expect(api.run('captureGameState().bodies.length')).toBe(1);
    }
  });

  it('renders both arrow directions and contact feedback', () => {
    const api=setup();
    api.run('drawBody(gate); gate.onewayHitUntil=performance.now()+180; drawBody(gate); placeOrReverseOnewayAt(gate.position); drawBody(gate)');
    expect(api.errors).toEqual([]);
  });
});

describe('Pulley tool with Rapier2D physics', () => {
  function setup() {
    const api = gameHarness();
    api.run(`
      paused = true;
      window.a = Bodies.circle(300,200,14,{frictionAir:0});
      window.b = Bodies.circle(300,400,14,{frictionAir:0});
      Composite.add(world,[a,b]); engine.gravity.y = 0;
    `);
    const select = tool => api.window.document.querySelector('[data-tool="' + tool + '"]').click();
    const join = () => api.run('pulleyAt(a.position); pulleyAt(b.position); window.link = pulleyAt({x:300,y:50}); link;');
    return {...api, select, join};
  }

  it('keeps Pulley after Damper, selects it, and routes all three real canvas taps', () => {
    const api = setup();
    const button = api.window.document.querySelector('[data-tool=pulley]');
    expect(button.dataset.tool).toBe('pulley');
    expect(button.previousElementSibling.dataset.tool).toBe('damper');
    expect(api.window.document.querySelectorAll('#toolbar .tool-btn')).toHaveLength(105);
    expect(button.getAttribute('aria-label')).toContain('counterweight pulley');
    expect(button.title).toContain('Snip');
    api.select('pulley');
    expect(api.run('currentTool')).toBe('pulley');
    expect(button.classList.contains('active')).toBe(true);
    expect(api.window.document.querySelector('[data-tool=ball]').classList.contains('active')).toBe(false);
    const canvas = api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({left:0,top:0,width:canvas.width,height:canvas.height});
    for (const y of [200,400,50]) canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:300,clientY:y,bubbles:true}));
    expect(api.run('[pulleys.length, pulleySelection.length, pointerDown]')).toEqual([1,0,false]);
    expect(api.window.document.getElementById('pulley-feedback').getAttribute('role')).toBe('status');
    expect(api.errors).toEqual([]);
  });

  it('creates one inert world constraint with routed cable geometry and no placement kick', () => {
    const api = setup();
    api.join();
    expect(api.run('[link.length, link.stiffness, link.damping]')).toEqual([500,0,0]);
    expect(api.run('link.pulleyAnchor')).toEqual({x:300,y:50});
    expect(api.run('Composite.allConstraints(world)[0] === link')).toBe(true);
    expect(api.run('[a.position.y,b.position.y,a.speed,b.speed]')).toEqual([200,400,0,0]);
  });

  it('shares radial motion by inverse mass, lifts the other end, and dissipates energy', () => {
    const api = setup();
    api.join();
    api.run('Body.setMass(a,2); Body.setMass(b,6); Body.setVelocity(b,{x:0,y:12}); updatePulleys()');
    expect(api.run('a.velocity.y')).toBeCloseTo(-9,8);
    expect(api.run('b.velocity.y')).toBeCloseTo(9,8);
    expect(api.run('a.velocity.y + b.velocity.y')).toBeCloseTo(0,8);
    expect(api.run('0.5*a.mass*a.speed**2 + 0.5*b.mass*b.speed**2')).toBeLessThan(432);
  });

  it('lets gravity lower a heavy counterweight and lift the lighter real body', () => {
    const api = setup();
    api.join();
    api.run('Body.setMass(a,1); Body.setMass(b,4); engine.gravity.y = 1; for(let i=0;i<15;i++) Engine.update(engine,1000/60)');
    expect(api.run('a.position.y')).toBeLessThan(190);
    expect(api.run('b.position.y')).toBeGreaterThan(410);
    expect(api.run('a.position.y+b.position.y-100')).toBeCloseTo(500,7);
    expect(api.run('a.velocity.y')).toBeLessThan(0);
    expect(api.run('b.velocity.y')).toBeGreaterThan(0);
  });

  it('preserves tangential travel and spin without driving resting parts', () => {
    const api = setup();
    api.join();
    api.run('Body.setVelocity(a,{x:7,y:0}); Body.setVelocity(b,{x:-3,y:0}); Body.setAngularVelocity(a,0.2); Body.setAngularVelocity(b,-0.1); updatePulleys()');
    expect(api.run('[a.velocity.x,b.velocity.x,a.angularVelocity,b.angularVelocity]')).toEqual([7,-3,0.2,-0.1]);
    api.run('Body.setVelocity(a,{x:0,y:0}); Body.setVelocity(b,{x:0,y:0}); for(let i=0;i<5;i++) Engine.update(engine,1000/60)');
    expect(api.run('[a.position.y,b.position.y,a.velocity.y,b.velocity.y]')).toEqual([200,400,0,0]);
  });

  it('permits slack and inward motion instead of pushing the endpoints apart', () => {
    const api = setup();
    api.join();
    api.run('Body.setPosition(a,{x:300,y:150}); Body.setPosition(b,{x:300,y:300}); Body.setVelocity(a,{x:0,y:-5}); Body.setVelocity(b,{x:0,y:4}); updatePulleys()');
    expect(api.run('[a.position.y,b.position.y,a.velocity.y,b.velocity.y]')).toEqual([150,300,-5,4]);
    api.run('Body.setPosition(a,{x:300,y:200}); Body.setPosition(b,{x:300,y:400}); Body.setVelocity(b,{x:0,y:-4}); updatePulleys()');
    expect(api.run('[a.velocity.y,b.velocity.y]')).toEqual([-5,-4]);
  });

  it('supports an anchored end, suspends safely when both ends are anchored, and stays finite at the wheel', () => {
    const api = setup();
    api.join();
    api.run('Body.setStatic(a,true); Body.setVelocity(b,{x:0,y:12}); Engine.update(engine,1000/60)');
    expect(api.run('[a.position.y,b.position.y,b.velocity.y]')).toEqual([200,400,0]);
    api.run('Body.setStatic(b,true); updatePulleys(); Body.setStatic(b,false); Body.setPosition(b,link.pulleyAnchor); updatePulleys()');
    expect(api.run('[a.position.x,a.position.y,b.position.x,b.position.y,b.velocity.y].every(Number.isFinite)')).toBe(true);
  });

  it('tightens extreme extension without projecting a short leg through the wheel', () => {
    const api = setup(); api.join();
    api.run('Body.setMass(a,0.1); Body.setMass(b,100); Body.setPosition(a,{x:300,y:60}); Body.setPosition(b,{x:300,y:1000}); updatePulleys()');
    expect(api.run('a.position.y')).toBeGreaterThanOrEqual(50);
    expect(api.run('Math.abs(a.position.y-50)+Math.abs(b.position.y-50)')).toBeCloseTo(500,7);
    api.run('Body.setPosition(b,{x:300,y:1000}); updatePulleys()');
    expect(api.run('b.position.y')).toBeCloseTo(550,7);
  });

  it('guards empty taps, duplicate endpoints, shared attachments, short legs, and static pairs', () => {
    const api = setup();
    expect(api.run('pulleyAt({x:50,y:50})')).toBe(false);
    api.run('pulleyAt(a.position)');
    expect(api.run('pulleyAt(a.position)')).toBe('cancelled');
    expect(api.run('pulleySelection.length')).toBe(0);
    api.run('pulleyAt({x:340,y:200}); pulleyAt(b.position)'); // 40px touch fallback
    expect(api.run('pulleySelection.length')).toBe(2);
    expect(api.run('pulleyAt({x:300,y:447})')).toBe(false);
    expect(api.window.document.getElementById('pulley-feedback').textContent).toContain('AWAY');
    api.run('window.link = pulleyAt({x:300,y:50})');
    expect(api.run('pulleyAt(a.position)')).toBe(false);
    expect(api.run('pulleySelection.length')).toBe(0);
    api.run('snipConstraintAt({x:300,y:100}); Body.setStatic(a,true); a.isAnchored=true; Body.setStatic(b,true); b.isAnchored=true; pulleyAt(a.position)');
    expect(api.run('pulleyAt(b.position)')).toBe(false);
    expect(api.run('pulleySelection.length')).toBe(1);
  });

  it('clamps the wheel inside the canvas', () => {
    const api = setup();
    api.run('pulleyAt(a.position); pulleyAt(b.position); window.link = pulleyAt({x:-100,y:9000})');
    expect(api.run('link.pulleyAnchor')).toEqual({x:24,y:576});
  });

  it.each(['A','B'])('Snip cuts routed leg %s while preserving both payloads', side => {
    const api = setup();
    api.run('Body.setPosition(a,{x:200,y:300}); Body.setPosition(b,{x:500,y:300})');
    api.join();
    const point = api.run(`({x:(link.body${side}.position.x+link.pulleyAnchor.x)/2,y:(link.body${side}.position.y+link.pulleyAnchor.y)/2})`);
    expect(api.run('findSnippableConstraintAt({x:350,y:300})')).toBe(null); // no phantom straight cable
    expect(api.run(`snipConstraintAt(${JSON.stringify(point)})`)).toBe(true);
    expect(api.run('[pulleys.length,Composite.allConstraints(world).length,captureGameState().bodies.length]')).toEqual([0,0,2]);
  });

  it('cancels pending state on tool changes including Draw and keeps installed cables', () => {
    const api = setup();
    api.join();
    api.run('window.c = Bodies.circle(600,300,14); Composite.add(world,c)');
    for (const tool of ['block','draw']) {
      api.select('pulley'); api.run('pulleyAt(c.position)'); api.select(tool);
      expect(api.run('pulleySelection.length')).toBe(0);
      expect(api.window.document.getElementById('pulley-feedback').textContent).toBe('');
      expect(api.run('pulleys.length')).toBe(1);
    }
  });

  it('cleans removed endpoints, externally cut cables, Eraser, pending selections and Clear', () => {
    const api = setup();
    api.join();
    api.run('Composite.remove(world,link); prunePulleys()');
    expect(api.run('pulleys.length')).toBe(0);
    api.join(); api.run('eraseBodyAt(a.position)');
    expect(api.run('[pulleys.length,Composite.allConstraints(world).length]')).toEqual([0,0]);
    api.run('window.a = Bodies.circle(300,200,14); Composite.add(world,a)'); api.join();
    api.run('Composite.remove(world,a); prunePulleys()');
    expect(api.run('[pulleys.length,Composite.allConstraints(world).length]')).toEqual([0,0]);
    api.run('pulleyAt(b.position); Composite.remove(world,b); prunePulleys()');
    expect(api.run('pulleySelection.length')).toBe(0);
    api.run('finishClear(false)');
    expect(api.run('[pulleys.length,pulleySelection.length,captureGameState().bodies.length]')).toEqual([0,0,0]);
    expect(api.window.document.getElementById('pulley-feedback').textContent).toBe('');
  });

  it('restores pulley identity, anchor, cable length, selection and real motion after save/load', () => {
    const api = setup(); api.select('pulley'); api.join();
    api.run('restoreGameState(readGameSave(serializeGameState()))');
    expect(api.run('Composite.allConstraints(world)[0] === pulleys[0]')).toBe(true);
    expect(api.run('pulleys[0].bodyA === captureGameState().bodies[0]')).toBe(true);
    expect(api.run('[currentTool,pulleys[0].length,pulleys[0].stiffness]')).toEqual(['pulley',500,0]);
    expect(api.run('pulleys[0].pulleyAnchor')).toEqual({x:300,y:50});
    api.run('Body.setVelocity(pulleys[0].bodyB,{x:0,y:12}); Engine.update(engine,1000/60)');
    expect(api.run('pulleys[0].bodyA.velocity.y')).toBeLessThan(0);
    expect(api.errors).toEqual([]);
  });

  it('migrates old saves and rejects malformed cable state before replacing the game', () => {
    const api = setup();
    api.run(`const game=captureGameState(); delete game.state.pulleys; const graph=ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),graph,checksum:ChaosSaveCodec.checksum(graph)})));
      window.a=captureGameState().bodies[0]; window.b=captureGameState().bodies[1];`);
    expect(api.run('pulleys.length')).toBe(0);
    api.join();
    for (const mutation of ['link.pulleyAnchor.x=NaN','link.pulleyAnchor.x=300; link.length=20','link.length=500; link.stiffness=1','link.stiffness=0; pulleys.push(link)']) {
      api.run(mutation);
      expect(() => api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved pulley');
      expect(api.run('captureGameState().bodies.length')).toBe(2);
    }
  });

  it('renders both selected endpoints, taut, slack and coincident wheel states', () => {
    const api = setup(); api.select('pulley');
    api.run('pulleyAt(a.position); drawPulleys(); pulleyAt(b.position); drawPulleys(); pulleyAt({x:300,y:50}); drawPulleys(); Body.setPosition(b,{x:300,y:250}); drawPulleys(); Body.setPosition(a,pulleys[0].pulleyAnchor); updatePulleys(); drawPulleys()');
    expect(api.errors).toEqual([]);
  });
});

describe('Damper tool with Rapier2D physics', () => {
  function setup() {
    const api = gameHarness();
    api.run(`
      paused = true;
      window.a = Bodies.circle(200, 200, 14, { frictionAir:0 });
      window.b = Bodies.circle(400, 200, 14, { frictionAir:0 });
      Composite.add(world, [a, b]);
      engine.gravity.y = 0;
    `);
    const select = tool => api.window.document.querySelector('[data-tool="' + tool + '"]').click();
    const join = () => api.run('dampBodiesAt(a.position); window.link = dampBodiesAt(b.position); link;');
    return { ...api, select, join };
  }

  it('selects Damper and connects through the real canvas input handler', () => {
    const api = setup();
    const button = api.window.document.querySelector('[data-tool=damper]');
    expect(button.dataset.tool).toBe('damper');
    expect(button.previousElementSibling.dataset.tool).toBe('breaklink');
    expect(button.getAttribute('aria-label')).toContain('shock absorber');
    expect(button.title).toContain('Snip');
    api.select('damper');
    expect(api.run('currentTool')).toBe('damper');
    expect(button.classList.contains('active')).toBe(true);
    expect(api.window.document.querySelector('[data-tool="ball"]').classList.contains('active')).toBe(false);
    const canvas = api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left:0, top:0, width:canvas.width, height:canvas.height });
    for (const x of [200, 400]) canvas.dispatchEvent(new api.window.MouseEvent('mousedown', { clientX:x, clientY:200, bubbles:true }));
    expect(api.run('dampers.length')).toBe(1);
    expect(api.run('[damperSelection, pointerDown]')).toEqual([null, false]);
    expect(api.window.document.getElementById('damper-feedback').getAttribute('role')).toBe('status');
    expect(api.errors).toEqual([]);
  });

  it('creates a passive zero-stiffness joint without changing position or velocity', () => {
    const api = setup();
    const link = api.join();
    expect(link.bodyA).toBe(api.window.a);
    expect(link.bodyB).toBe(api.window.b);
    expect(link.length).toBe(200);
    expect(link.stiffness).toBe(0);
    expect(link.damping).toBe(0.18);
    expect(api.run('Composite.allConstraints(world).includes(link)')).toBe(true);
    expect(api.run('[a.position.x, b.position.x, a.speed, b.speed]')).toEqual([200, 400, 0, 0]);
  });

  it.each([12, -12])('dissipates relative axial motion (%s) and conserves total momentum', speed => {
    const api = setup();
    api.join();
    api.run(`
      Body.setMass(a, 2); Body.setMass(b, 5);
      Body.setAngularVelocity(a, 0.1); Body.setAngularVelocity(b, -0.2);
      Body.setVelocity(a, {x:${speed}, y:0}); Body.setVelocity(b, {x:0, y:0});
      window.energyBefore = 0.5 * a.mass * a.speed ** 2;
      Engine.update(engine, 1000 / 60);
    `);
    expect(Math.abs(api.run('a.velocity.x - b.velocity.x'))).toBeLessThan(Math.abs(speed) * 0.7);
    expect(api.run('a.mass * a.velocity.x + b.mass * b.velocity.x')).toBeCloseTo(2 * speed, 8);
    expect(api.run('0.5 * a.mass * a.speed ** 2 + 0.5 * b.mass * b.speed ** 2')).toBeLessThan(api.window.energyBefore);
    expect(api.run('[a.angularVelocity, b.angularVelocity]')).toEqual([0.1, -0.2]);
    expect(api.run('captureGameState().bodies.length')).toBe(2);
  });

  it('adds no restoring force after extension or compression at rest', () => {
    const api = setup();
    api.join();
    for (const x of [280, 600]) {
      api.run(`Body.setPosition(b, {x:${x}, y:200}); for (let i = 0; i < 60; i++) Engine.update(engine, 1000 / 60)`);
      expect(api.run('[a.position.x, b.position.x, a.speed, b.speed]')).toEqual([200, x, 0, 0]);
    }
  });

  it('leaves tangential velocity and common translation free', () => {
    const api = setup();
    api.join();
    // The integrated line is horizontal: tangential travel must not be damped.
    api.run(`
      Body.setPosition(a, {x:200, y:196}); Body.setPosition(b, {x:400, y:204});
      Body.setVelocity(a, {x:3, y:4}); Body.setVelocity(b, {x:3, y:-4});
      Engine.update(engine, 1000 / 60);
    `);
    expect(api.run('[a.velocity.x, b.velocity.x, a.velocity.y, b.velocity.y]')).toEqual([3, 3, 4, -4]);
  });

  it('supports a static anchor and releases motion when Snip cuts the damper', () => {
    const api = setup();
    api.run('Body.setStatic(a, true); a.isAnchored = true; anchoredBodies.add(a)');
    api.join();
    api.run('Body.setVelocity(b, {x:12, y:0}); Engine.update(engine, 1000 / 60)');
    expect(api.run('b.velocity.x')).toBeLessThan(8);
    expect(api.run('a.position.x')).toBe(200);
    expect(api.run('snipConstraintAt({x:(a.position.x + b.position.x)/2, y:200})')).toBe(true);
    expect(api.run('[dampers.length, Composite.allConstraints(world).length]')).toEqual([0, 0]);
    api.run('Body.setVelocity(b, {x:12, y:0}); Engine.update(engine, 1000 / 60)');
    expect(api.run('b.velocity.x')).toBeCloseTo(12, 8);
  });

  it('uses touch targeting, cancellation, duplicate guards and clear failure feedback', () => {
    const api = setup();
    expect(api.run('dampBodiesAt({x:50, y:50})')).toBe(false);
    expect(api.window.document.getElementById('damper-feedback').textContent).toBe('DAMPER: TAP A PART');
    expect(api.run('dampBodiesAt({x:240, y:200})')).toBe('selected');
    expect(api.run('dampBodiesAt(a.position)')).toBe('cancelled');
    api.join();
    api.run('dampBodiesAt(b.position)');
    expect(api.run('dampBodiesAt(a.position)')).toBe(false);
    expect(api.run('dampers.length')).toBe(1);
    expect(api.run('damperSelection')).toBe(null);
    api.run('Body.setPosition(b, {x:225, y:200}); dampBodiesAt(a.position)');
    expect(api.run('dampBodiesAt(b.position)')).toBe(false);
    // Use fresh bodies to test short spacing independently of duplicate guarding.
    api.run('finishClear(false); window.a = Bodies.circle(200,200,5); window.b = Bodies.circle(225,200,5); Composite.add(world,[a,b]); dampBodiesAt(a.position)');
    expect(api.run('dampBodiesAt(b.position)')).toBe(false);
    expect(api.window.document.getElementById('damper-feedback').textContent).toBe('DAMPER: PARTS TOO CLOSE');
    api.run('Body.setPosition(b,{x:400,y:200}); Body.setStatic(a,true); Body.setStatic(b,true); a.isAnchored = b.isAnchored = true');
    expect(api.run('dampBodiesAt(b.position)')).toBe(false);
    expect(api.window.document.getElementById('damper-feedback').textContent).toBe('DAMPER: ONE PART MUST MOVE');
  });

  it('cancels pending selection on tool changes including Draw while retaining installed dampers', () => {
    const api = setup();
    api.select('damper');
    api.join();
    for (const tool of ['block', 'draw']) {
      api.select('damper');
      api.run('dampBodiesAt(a.position)');
      api.select(tool);
      expect(api.run('damperSelection')).toBe(null);
      expect(api.window.document.getElementById('damper-feedback').textContent).toBe('');
      expect(api.run('dampers.length')).toBe(1);
    }
  });

  it('cleans up Eraser, removed bodies, removed constraints, pending parts and Clear', () => {
    const api = setup();
    api.join();
    api.run('dampBodiesAt(a.position); eraseBodyAt(a.position)');
    expect(api.run('[dampers.length, damperSelection, Composite.allConstraints(world).length]')).toEqual([0, null, 0]);
    api.run('window.a = Bodies.circle(200,200,14); Composite.add(world,a)');
    api.join();
    api.run('Composite.remove(world,link); pruneDampers()');
    expect(api.run('dampers.length')).toBe(0);
    api.join();
    api.run('dampBodiesAt(a.position); Composite.remove(world,a); pruneDampers()');
    expect(api.run('[dampers.length, damperSelection, Composite.allConstraints(world).length]')).toEqual([0, null, 0]);
    api.run('dampBodiesAt(b.position); finishClear(false)');
    expect(api.run('[dampers.length, damperSelection, captureGameState().bodies.length]')).toEqual([0, null, 0]);
    expect(api.window.document.getElementById('damper-feedback').textContent).toBe('');
  });

  it('round-trips constraint identity and passive physics through save/load', () => {
    const api = setup();
    api.join();
    api.run('restoreGameState(readGameSave(serializeGameState()))');
    expect(api.run('Composite.allConstraints(world)[0] === dampers[0]')).toBe(true);
    expect(api.run('dampers[0].bodyA === captureGameState().bodies[0]')).toBe(true);
    expect(api.run('[dampers[0].stiffness, dampers[0].damping]')).toEqual([0, 0.18]);
    api.run('Body.setVelocity(dampers[0].bodyB,{x:12,y:0}); Engine.update(engine,1000/60)');
    expect(Math.abs(api.run('dampers[0].bodyB.velocity.x - dampers[0].bodyA.velocity.x'))).toBeLessThan(8);
    expect(api.errors).toEqual([]);
  });

  it('migrates earlier saves and rejects active or malformed dampers before changing the world', () => {
    const api = setup();
    api.run(`
      const game = captureGameState(); delete game.state.dampers;
      const graph = ChaosSaveCodec.encode(game);
      restoreGameState(readGameSave(JSON.stringify({version:1,savedAt:new Date().toISOString(),graph,checksum:ChaosSaveCodec.checksum(graph)})));
      window.a = captureGameState().bodies[0]; window.b = captureGameState().bodies[1];
    `);
    expect(api.run('dampers.length')).toBe(0);
    api.join();
    for (const mutation of ['link.stiffness = 0.5', 'link.stiffness = 0; link.damping = -1', 'link.damping = 0.18; link.bodyB = link.bodyA']) {
      api.run(mutation);
      expect(() => api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved damper');
      expect(api.run('captureGameState().bodies.length')).toBe(2);
    }
  });

  it('renders selected, stationary, moving and coincident states without runtime errors', () => {
    const api = setup();
    api.select('damper');
    api.run('dampBodiesAt(a.position); drawDampers(); dampBodiesAt(b.position); drawDampers()');
    api.run('Body.setVelocity(b,{x:12,y:0}); drawDampers(); Body.setPosition(b,a.position); drawDampers()');
    expect(api.errors).toEqual([]);
  });
});

describe('Breaklink tool with Rapier2D physics', () => {
  function setup() {
    const api = gameHarness();
    api.run(`
      paused = true;
      window.a = Bodies.circle(200, 200, 14, { frictionAir:0 });
      window.b = Bodies.circle(380, 200, 14, { frictionAir:0 });
      Composite.add(world, [a, b]);
      engine.gravity.y = 0;
    `);
    const select = tool => api.window.document.querySelector('[data-tool="' + tool + '"]').click();
    const join = () => api.run('breaklinkBodiesAt(a.position); window.link = breaklinkBodiesAt(b.position); link;');
    return { ...api, select, join };
  }

  it('selects Breaklink through the shared listener and connects through canvas events', () => {
    const api = setup();
    const button = api.window.document.querySelector('[data-tool="breaklink"]');
    expect(button.dataset.tool).toBe('breaklink');
    expect(button.previousElementSibling.dataset.tool).toBe('ratchet');
    expect(button.getAttribute('aria-label')).toContain('snaps under tension');
    expect(button.title).toContain('Snip');
    api.select('breaklink');
    expect(api.run('currentTool')).toBe('breaklink');
    expect(button.classList.contains('active')).toBe(true);
    expect(api.window.document.querySelector('[data-tool="ball"]').classList.contains('active')).toBe(false);
    const canvas = api.window.document.querySelector('canvas');
    canvas.getBoundingClientRect = () => ({ left:0, top:0, width:canvas.width, height:canvas.height });
    for (const x of [200, 380]) canvas.dispatchEvent(new api.window.MouseEvent('mousedown', { clientX:x, clientY:200, bubbles:true }));
    expect(api.run('breaklinks.length')).toBe(1);
    expect(api.run('[breaklinkSelection, pointerDown]')).toEqual([null, false]);
    expect(api.run('captureGameState().bodies.length')).toBe(2);
    expect(api.window.document.getElementById('breaklink-feedback').getAttribute('role')).toBe('status');
    expect(api.errors).toEqual([]);
  });

  it('creates a real constraint with a fixed threshold without moving either body', () => {
    const api = setup();
    const link = api.join();
    expect(link.bodyA).toBe(api.window.a);
    expect(link.bodyB).toBe(api.window.b);
    expect(link.length).toBe(180);
    expect(link.breakDistance).toBe(234);
    expect(link.stiffness).toBe(0.006);
    expect(api.run('Composite.allConstraints(world).includes(link)')).toBe(true);
    expect(api.run('[a.position.x, b.position.x, a.speed, b.speed]')).toEqual([200, 380, 0, 0]);
    expect(api.run('getBreaklinkLimit(36)')).toBe(64);
    expect(api.run('getBreaklinkStrain(link)')).toBe(0);
    api.run('Body.setPosition(b, {x:407, y:200})');
    expect(api.run('getBreaklinkStrain(link)')).toBe(0.5);
  });

  it('holds at rest and under compression through actual physics steps', () => {
    const api = setup();
    api.join();
    api.run('for (let i = 0; i < 120; i++) Engine.update(engine, 1000 / 60)');
    expect(api.run('breaklinks.length')).toBe(1);
    expect(api.run('getStrutLength(a, b)')).toBeCloseTo(180, 8);
    api.run('Body.setPosition(b, {x:320, y:200}); updateBreaklinks()');
    expect(api.run('getBreaklinkStrain(link)')).toBe(0);
    expect(api.run('breaklinks.length')).toBe(1);
  });

  it('snaps from real integrated movement before solving and keeps both payloads alive', () => {
    const api = setup();
    api.join();
    api.run('Body.setVelocity(b, {x:70, y:0}); Engine.update(engine, 1000 / 60)');
    expect(api.run('breaklinks.length')).toBe(0);
    expect(api.run('Composite.allConstraints(world).length')).toBe(0);
    expect(api.run('captureGameState().bodies.length')).toBe(2);
    expect(api.run('b.velocity.x')).toBeCloseTo(70, 8);
    expect(api.run('link.stiffness')).toBe(0); // Disable the cached solver entry in the snap frame.
    expect(api.window.document.getElementById('breaklink-feedback').textContent).toBe('BREAKLINK SNAPPED!');
    expect(api.run('particles.length > 0 && explosions.length > 0')).toBe(true);
  });

  it('keeps the link below its limit and snaps at the exact extension threshold', () => {
    const api = setup();
    api.join();
    api.run('Body.setPosition(b, {x:433.99, y:200}); updateBreaklinks()');
    expect(api.run('breaklinks.length')).toBe(1);
    api.run('Body.setPosition(b, {x:434, y:200}); updateBreaklinks()');
    expect(api.run('breaklinks.length')).toBe(0);
  });

  it('supports 46px touch targeting, cancellation, empty taps and duplicate prevention', () => {
    const api = setup();
    expect(api.run('breaklinkBodiesAt({x:155, y:200})')).toBe('selected');
    expect(api.run('breaklinkSelection === a')).toBe(true);
    expect(api.run('breaklinkBodiesAt({x:700, y:400})')).toBe(false);
    expect(api.run('breaklinkSelection === a')).toBe(true);
    expect(api.run('breaklinkBodiesAt(a.position)')).toBe('cancelled');
    expect(api.run('breaklinkBodiesAt({x:153, y:200})')).toBe(false);
    api.join();
    expect(api.run('breaklinkBodiesAt(b.position); breaklinkBodiesAt(a.position)')).toBe(false);
    expect(api.run('breaklinks.length')).toBe(1);
  });

  it('rejects walls and too-close parts while keeping a recoverable selection', () => {
    const api = setup();
    api.run('breaklinkBodiesAt({x:0, y:0})');
    expect(api.run('breaklinkSelection')).toBeNull();
    api.run('Body.setPosition(b, {x:230, y:200}); breaklinkBodiesAt(a.position)');
    expect(api.run('breaklinkBodiesAt(b.position)')).toBe(false);
    expect(api.run('breaklinkSelection === a')).toBe(true);
    api.run('Body.setPosition(b, {x:380, y:200}); breaklinkBodiesAt(b.position)');
    expect(api.run('breaklinks.length')).toBe(1);
  });

  it('reuses anchored build parts and clears pending state on tool changes while retaining links', () => {
    const api = setup();
    api.run('toggleAnchorAt(a.position)');
    expect(api.window.a.isStatic).toBe(true);
    api.join();
    api.select('breaklink');
    api.run('breaklinkBodiesAt(a.position)');
    api.select('block');
    expect(api.run('breaklinkSelection')).toBeNull();
    expect(api.run('breaklinks.length')).toBe(1);
    expect(api.window.document.getElementById('breaklink-feedback').textContent).toBe('');
    api.select('breaklink');
    api.run('breaklinkBodiesAt(b.position)');
    api.select('draw');
    expect(api.run('breaklinkSelection')).toBeNull();
  });

  it('supports Snip, Eraser, missing-body pruning and Clear cleanup', () => {
    const api = setup();
    api.join();
    expect(api.run('snipConstraintAt({x:290, y:200})')).toBe(true);
    expect(api.run('breaklinks.length')).toBe(0);
    api.join();
    api.run('eraseBodyAt(a.position)');
    expect(api.run('breaklinks.length')).toBe(0);
    expect(api.run('Composite.allConstraints(world).length')).toBe(0);
    api.run('window.a = Bodies.circle(200, 200, 14); Composite.add(world, a)');
    api.join();
    api.run('breaklinkBodiesAt(a.position); Composite.remove(world, a); pruneBreaklinks()');
    expect(api.run('[breaklinks.length, breaklinkSelection, Composite.allConstraints(world).length]')).toEqual([0, null, 0]);
    api.run('breaklinkBodiesAt(b.position); finishClear(false)');
    expect(api.run('[breaklinks.length, breaklinkSelection, captureGameState().bodies.length]')).toEqual([0, null, 0]);
    expect(api.window.document.getElementById('breaklink-feedback').textContent).toBe('');
  });

  it('round-trips live constraint identity and threshold through save/load then still snaps', () => {
    const api = setup();
    api.join();
    api.run('window.saved = serializeGameState(); restoreGameState(readGameSave(window.saved))');
    expect(api.run('Composite.allConstraints(world)[0] === breaklinks[0]')).toBe(true);
    expect(api.run('breaklinks[0].bodyA === captureGameState().bodies[0]')).toBe(true);
    expect(api.run('breaklinks[0].breakDistance')).toBe(234);
    api.run('Body.setPosition(breaklinks[0].bodyB, {x:440, y:200}); Engine.update(engine, 1000 / 60)');
    expect(api.run('breaklinks.length')).toBe(0);
    expect(api.errors).toEqual([]);
  });

  it('migrates earlier version 1 saves without Breaklink and rejects invalid thresholds', () => {
    const api = setup();
    api.run(`
      const game = captureGameState();
      delete game.state.breaklinks;
      const graph = ChaosSaveCodec.encode(game);
      window.oldSave = JSON.stringify({version:1, savedAt:new Date().toISOString(), graph, checksum:ChaosSaveCodec.checksum(graph)});
      restoreGameState(readGameSave(window.oldSave));
    `);
    expect(api.run('breaklinks.length')).toBe(0);
    expect(api.run('captureGameState().bodies.length')).toBe(2);
    api.run('const bodies = captureGameState().bodies; breaklinkBodiesAt(bodies[0].position); breaklinkBodiesAt(bodies[1].position); breaklinks[0].breakDistance = 0;');
    expect(() => api.run('readGameSave(serializeGameState())')).toThrow('Invalid saved breaklink');
    expect(api.run('captureGameState().bodies.length')).toBe(2);
  });

  it('renders selection, low/high strain and snapped states without runtime errors', () => {
    const api = setup();
    api.select('breaklink');
    api.run('breaklinkBodiesAt(a.position); drawBreaklinks()');
    api.run('breaklinkBodiesAt(b.position); drawBreaklinks(); Body.setPosition(b, {x:430, y:200}); drawBreaklinks()');
    api.run('Body.setPosition(b, {x:450, y:200}); updateBreaklinks(); drawBreaklinks()');
    expect(api.errors).toEqual([]);
  });
});

describe('Game save and load', () => {
  it('round-trips actual Matter bodies, compound geometry, nested composites and constraints', () => {
    const api = gameHarness();
    api.run(`
      paused = true;
      for (const tool of ['ball','block','car','ragdoll','basket','seesaw','wrecking','ramp','draw','magnet','rocket','dino']) {
        currentTool = tool;
        spawnObject(300, 200, 2, -3);
      }
      Body.setAngle(Composite.allBodies(world).find(b => !b.isStatic), 0.7);
      window.before = captureGameState();
      window.saved = serializeGameState();
      restoreGameState(readGameSave(window.saved));
    `);
    const before = api.window.before;
    const after = api.run('captureGameState()');
    expect(after.bodies.length).toBe(before.bodies.length);
    expect(after.constraints.length).toBe(before.constraints.length);
    expect(after.bodies.map(b => [b.id, b.position.x, b.position.y, b.angle, b.velocity.x, b.velocity.y, b.render.type]))
      .toEqual(before.bodies.map(b => [b.id, b.position.x, b.position.y, b.angle, b.velocity.x, b.velocity.y, b.render.type]));
    const parts = new Set(after.bodies.flatMap(b => b.parts));
    for (const body of after.bodies) {
      expect(body.parent).toBe(body);
      for (const part of body.parts) {
        expect(parts.has(part.parent)).toBe(true);
        for (const vertex of part.vertices) expect(vertex.body).toBe(part);
      }
    }
    for (const connection of after.constraints) {
      if (connection.bodyA) expect(parts.has(connection.bodyA)).toBe(true);
      if (connection.bodyB) expect(parts.has(connection.bodyB)).toBe(true);
    }
    expect(api.run('walls.length')).toBe(4);
    expect(api.run('new Set(Composite.allBodies(world).flatMap(b => b.parts).map(b => b.id)).size')).toBe(parts.size + 4);
    expect(() => api.run('Engine.update(engine, 1000 / 60)')).not.toThrow();
    expect(api.errors).toEqual([]);
  });

  it('preserves tool Map/Set identity, portal links, gravity, pause, slow motion and score', () => {
    const api = gameHarness();
    api.run(`
      currentTool = 'ball'; const savedBall = spawnObject(200, 200);
      motorizedBodies.set(savedBall, -1);
      ratchetBodies.set(savedBall, { direction:-1, stopAngle:0, blockedUntil:0 });
      thrusterBodies.add(savedBall);
      anchoredBodies.add(savedBall);
      Body.setStatic(savedBall, true);
      placePortal(200, 100); placePortal(700, 100);
      paused = true; sloMoActive = true; gravityTarget = 0.38;
      engine.gravity.x = 0.38; engine.gravity.y = 0; gravityAngle = 1;
      destructionMeter = 1234; comboBest = 15; targetScore = 42;
      window.saved = serializeGameState();
      finishClear(false);
      restoreGameState(readGameSave(window.saved));
    `);
    expect(api.run('motorizedBodies.has(Composite.allBodies(world).find(b => b.render.type === "ball"))')).toBe(true);
    expect(api.run('[...thrusterBodies][0] === [...anchoredBodies][0]')).toBe(true);
    expect(api.run('ratchetBodies.has([...thrusterBodies][0])')).toBe(true);
    expect(api.run('portals[0].partner === 1 && portals[1].partner === 0')).toBe(true);
    expect(api.run('[paused, sloMoActive, gravityTarget, gravityAngle, destructionMeter, comboBest, targetScore]')).toEqual([true, true, 0.38, 1, 1234, 15, 42]);
    expect(api.run('[engine.gravity.x, engine.gravity.y]')).toEqual([0.38, 0]);
    expect(api.window.document.getElementById('btn-pause').textContent).toContain('PLAY');
  });

  it('keeps three independent saves across a fresh page and can save an empty game', () => {
    const api = gameHarness();
    api.click('btn-save');
    const empty = api.window.localStorage.getItem(key);
    api.run("currentTool = 'ball'; spawnObject(200, 200); paused = true;");
    api.window.document.getElementById('save-slot').value = '2';
    api.click('btn-save');
    const populated = api.window.localStorage.getItem('chaos-engine-save-2');
    expect(api.window.localStorage.getItem(key)).toBe(empty);
    const fresh = gameHarness({ [key]:empty, 'chaos-engine-save-2':populated });
    fresh.window.document.getElementById('save-slot').value = '2';
    fresh.click('btn-load'); fresh.click('save-accept');
    expect(fresh.run('captureGameState().bodies.length')).toBe(1);
    expect(fresh.run('paused')).toBe(true);
    fresh.window.document.getElementById('save-slot').value = '1';
    fresh.click('btn-load'); fresh.click('save-accept');
    expect(fresh.run('captureGameState().bodies.length')).toBe(0);
    expect(fresh.run('walls.length')).toBe(4);
  });

  it('requires confirmation before replacing a save or the current game, and cancel preserves both', () => {
    const api = gameHarness();
    api.click('btn-save');
    const first = api.window.localStorage.getItem(key);
    api.run('spawnObject(250, 200);');
    api.click('btn-save');
    expect(api.window.document.getElementById('save-confirm').open).toBe(true);
    api.click('save-cancel');
    expect(api.window.localStorage.getItem(key)).toBe(first);
    api.click('btn-load'); api.click('save-cancel');
    expect(api.run('captureGameState().bodies.length')).toBe(1);
    api.click('btn-save'); api.click('save-accept');
    expect(api.window.localStorage.getItem(key)).not.toBe(first);
    expect(api.feedback()).toContain('SAVED TO SLOT 1');
  });

  it('handles empty slots, unavailable storage and quota failures without losing the world or previous save', () => {
    const api = gameHarness();
    api.run('spawnObject(200, 200);');
    api.click('btn-load');
    expect(api.feedback()).toContain('IS EMPTY');
    api.click('btn-save');
    const previous = api.window.localStorage.getItem(key);
    const spy = vi.spyOn(api.window.Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    api.click('btn-save'); api.click('save-accept');
    expect(api.feedback()).toContain('SAVE FAILED');
    expect(api.window.localStorage.getItem(key)).toBe(previous);
    spy.mockRestore();
    const getSpy = vi.spyOn(api.window.Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    api.click('btn-load');
    expect(api.feedback()).toContain('LOAD FAILED');
    getSpy.mockRestore();
    expect(api.run('captureGameState().bodies.length')).toBe(1);
    expect(api.errors).toEqual([]);
  });

  it('rejects corrupt and future saves before changing the running game', () => {
    const api = gameHarness();
    api.run('spawnObject(200, 200);');
    for (const raw of ['not json', '{}', '{"version":999}', '{"version":1,"savedAt":"2026-10-16T12:00:00Z","graph":{"entry":{"ref":999},"nodes":[]}}']) {
      api.window.localStorage.setItem(key, raw);
      api.click('btn-load');
      expect(api.feedback()).toContain('CANNOT BE LOADED');
      expect(api.run('captureGameState().bodies.length')).toBe(1);
    }
    expect(api.errors).toEqual([]);
  });

  it('rejects damaged payloads, invalid connections and unsafe graph keys without mutating the game', () => {
    const api = gameHarness();
    api.run('spawnObject(200, 200);');
    api.click('btn-save');
    const saved = api.window.localStorage.getItem(key);
    const damaged = JSON.parse(saved);
    damaged.graph.nodes.pop();
    api.window.localStorage.setItem(key, JSON.stringify(damaged));
    api.click('btn-load');
    expect(api.feedback()).toContain('CANNOT BE LOADED');
    expect(api.run('captureGameState().bodies.length')).toBe(1);
    expect(() => api.run(`ChaosSaveCodec.decode({entry:{ref:0}, nodes:[{kind:'object',values:[['__proto__', null]]}]})`)).toThrow('Invalid save key');
    api.run(`
      const invalid = captureGameState();
      invalid.constraints.push({ type:'constraint', bodyA:{}, pointA:{x:0,y:0}, pointB:{x:0,y:0}, length:5, stiffness:1 });
      const graph = ChaosSaveCodec.encode(invalid);
      window.invalidSave = JSON.stringify({version:1, savedAt:new Date().toISOString(), graph, checksum:ChaosSaveCodec.checksum(graph)});
    `);
    expect(() => api.run('readGameSave(window.invalidSave)')).toThrow('Invalid saved connection');
    expect(api.run('captureGameState().bodies.length')).toBe(1);
  });

  it('restores reusable machines and keeps their registries linked to live bodies', () => {
    const api = gameHarness();
    api.run(`
      for (const place of [placeOrTipBasketAt, placeOrFlipRampAt, placeOrKickPinwheelAt,
        placeOrFireCannonAt, placeOrToggleElevatorAt, placeOrEjectRecyclerAt,
        placeOrToggleHatchAt, placeOrTogglePistonAt, placeOrReverseSawAt,
        placeOrRotateFunnelAt, placeOrFireCatapultAt, placeOrTogglePressAt, placeOrCycleSieveAt]) {
        place({ x:300, y:250 });
      }
      window.saved = serializeGameState();
      restoreGameState(readGameSave(window.saved));
    `);
    expect(api.run('[baskets, ramps, pinwheels, cannons, elevators, recyclers, hatches, pistons, saws, funnels, catapults, presses, sieves].every(list => list.length > 0)')).toBe(true);
    expect(api.run('[...baskets, ...ramps, ...cannons].every(body => Composite.get(world, body.id, "body") === body)')).toBe(true);
    expect(() => api.run('loop(performance.now() + 16)')).not.toThrow();
    expect(api.errors).toEqual([]);
  });

  it('restores in-flight rain and delayed bomb work and discards work from the replaced scene', () => {
    const api = gameHarness();
    api.click('btn-rain');
    api.run(`
      currentTool = 'bomb'; const bomb = spawnObject(200, 200);
      schedulePhysicsAction('bomb', { body:bomb }, 500);
      window.saved = serializeGameState();
      finishClear(false);
      schedulePhysicsAction('rain', {}, 10000);
      restoreGameState(readGameSave(window.saved));
    `);
    expect(api.run('pendingPhysicsActions.length')).toBe(21);
    expect(api.run('pendingPhysicsActions.find(a => a.kind === "bomb").body === captureGameState().bodies[0]')).toBe(true);
    api.run('runPendingPhysicsActions(performance.now() + 2000)');
    expect(api.run('pendingPhysicsActions.length')).toBe(0);
    expect(api.run('captureGameState().bodies.length')).toBe(20);
    expect(api.errors).toEqual([]);
  });

  it('blocks saving during Clear and stops the world and shortcuts while confirming', () => {
    const api = gameHarness();
    api.run('spawnObject(200, 200);');
    api.click('btn-save'); api.click('btn-clear'); api.click('btn-save');
    expect(api.feedback()).toContain('WAIT BEFORE SAVING');
    api.run('finishClear(false)');
    api.click('btn-load');
    const state = api.run('[paused, destructionMeter, engine.timing.timestamp]');
    api.run('loop(performance.now() + 1000)');
    expect(api.run('captureGameState().bodies.length')).toBe(0);
    api.window.document.dispatchEvent(new api.window.KeyboardEvent('keydown', { key:'e', bubbles:true }));
    expect(api.run('explosions.length')).toBe(0);
    api.click('save-cancel');
    expect(api.window.document.getElementById('save-confirm').open).toBe(false);
    expect(api.run('[paused, destructionMeter, engine.timing.timestamp]')).toEqual(state);
  });

  it('saves an active lesson even when the host config includes callbacks', () => {
    const api = gameHarness();
    api.run(`
      ChaosEngine.loadLesson({
        id: 'sample-lesson',
        hideControls: false,
        setup() {},
        onTick() {},
        simulation: {
          gravity: 'earth',
          goals: [{ type: 'count-placed', target: 1 }],
          spawnObjects: [{ type: 'circle', x: 220, y: 140, count: 1, label: 'sample-ball' }]
        }
      });
    `);
    expect(api.run('lessonState.active')).toBe(true);
    expect(api.run('typeof lessonState.config.setup')).toBe('function');
    api.click('btn-save');
    expect(api.feedback()).toContain('SAVED TO SLOT 1');
    const raw = api.window.localStorage.getItem(key);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw);
    expect(parsed.version).toBe(1);
    expect(api.run('const save = JSON.parse(localStorage.getItem("chaos-engine-save-1")); save.checksum === ChaosSaveCodec.checksum(save.graph)')).toBe(true);
    api.run('finishClear(false); ChaosEngine.endLesson(); spawnObject(400, 200);');
    expect(api.run('[lessonState.active, captureGameState().bodies.length]')).toEqual([false, 1]);
    api.click('btn-load');
    api.click('save-accept');
    expect(api.feedback()).toContain('LOADED SLOT 1');
    expect(api.run('lessonState.active')).toBe(true);
    expect(api.run('lessonState.config.id')).toBe('sample-lesson');
    expect(api.run('typeof lessonState.config.setup')).not.toBe('function');
    expect(api.run('lessonState.goals.length')).toBe(1);
    expect(api.run('captureGameState().bodies.some(body => body.lessonLabel === "sample-ball")')).toBe(true);
    expect(api.errors).toEqual([]);
  });

  it('keeps sleeping and static bodies valid after a reload from localStorage', () => {
    const api = gameHarness();
    api.run(`
      currentTool = 'ball';
      const ball = spawnObject(240, 180);
      Matter.Sleeping.set(ball, true);
      placeOrFlipRampAt({ x:420, y:260 });
      discoMode = true;
      discoTimer = Infinity;
      window.saved = serializeGameState();
    `);
    const persisted = api.window.localStorage;
    persisted.setItem(key, api.window.saved);
    const fresh = gameHarness({ [key]: persisted.getItem(key) });
    fresh.click('btn-load');
    fresh.click('save-accept');
    expect(fresh.run('discoTimer === Infinity')).toBe(true);
    expect(fresh.run('discoMode')).toBe(true);
    expect(fresh.run('captureGameState().bodies.some(body => !body.isStatic && body.isSleeping)')).toBe(true);
    expect(fresh.run('captureGameState().bodies.some(body => body.isStatic && body.mass === Infinity && body.render.type === "ramp")')).toBe(true);
    expect(() => fresh.run('Engine.update(engine, 1000 / 60)')).not.toThrow();
    expect(fresh.errors).toEqual([]);
  });

  it('tells the player when the save module is missing instead of blaming storage', () => {
    const api = gameHarness();
    api.run('spawnObject(200, 200); delete globalThis.ChaosSaveCodec;');
    api.click('btn-save');
    expect(api.feedback()).toContain('RELOAD THE PAGE');
    expect(api.window.localStorage.getItem(key)).toBeNull();
    expect(api.run('captureGameState().bodies.length')).toBe(1);
  });
});

describe('Deflect quarter-turn tool', () => {
  it('does not cancel noncancelable pointer events while retaining cancelable input protection', () => {
    const api=gameHarness(), canvas=api.window.document.querySelector('#game');
    api.window.document.querySelector('[data-tool=deflect]').click();
    for (const type of ['mousedown','mousemove','mouseup']) {
      for (const cancelable of [false,true]) {
        const event=new api.window.MouseEvent(type,{clientX:200,clientY:150,cancelable});
        const prevent=vi.spyOn(event,'preventDefault');
        canvas.dispatchEvent(event);
        expect(prevent).toHaveBeenCalledTimes(cancelable ? 1 : 0);
      }
    }
  });

  it('selects after Draw and routes canvas input while preserving speed, spin and geometry', () => {
    const api=gameHarness();
    api.run(`paused=true; window.part=Bodies.rectangle(240,240,40,30); Composite.add(world,part);
      Body.setVelocity(part,{x:3,y:4}); Body.setAngularVelocity(part,0.2); window.initialAngle=part.angle;`);
    api.window.document.querySelector('[data-tool=draw]').click();
    const button=api.window.document.querySelector('[data-tool=deflect]');button.click();
    expect(api.run('[currentTool,drawMode]')).toEqual(['deflect',false]);
    expect(button.classList.contains('active')).toBe(true);
    const canvas=api.window.document.querySelector('#game');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:240,clientY:240}));
    expect(api.run('[part.velocity.x,part.velocity.y,part.angularVelocity,part.angle,pointerDown]')).toEqual([-4,3,0.2,0,false]);
    api.run('deflectBodyAt(part.position);deflectBodyAt(part.position);deflectBodyAt(part.position)');
    expect(api.run('[part.velocity.x,part.velocity.y]')).toEqual([3,4]);
    expect(api.window.document.getElementById('deflect-feedback').textContent).toContain('90°');
    api.click('btn-clear'); api.click('btn-clear');
    expect(api.run('captureGameState().bodies.length')).toBe(0);
    expect(api.window.document.getElementById('deflect-feedback').textContent).toBe('');
  });
  it('gives guidance without moving still, static, sensor, phased or absent parts',()=>{
    const api=gameHarness();
    api.run('window.part=Bodies.circle(240,240,20); Composite.add(world,part); deflectBodyAt(part.position)');
    expect(api.window.document.getElementById('deflect-feedback').textContent).toContain('STILL');
    for(const setup of ['part.isSensor=true','part.isSensor=false;phaseBodies.set(part,{})','phaseBodies.clear();Body.setStatic(part,true)']) {
      api.run(setup+';deflectBodyAt(part.position)');
      expect(api.run('[part.velocity.x,part.velocity.y]')).toEqual([0,0]);
    }
    api.run('deflectBodyAt({x:800,y:100})');
    expect(api.window.document.getElementById('deflect-feedback').textContent).toContain('TAP A PART');
    api.window.document.querySelector('[data-tool=ball]').click();
    expect(api.window.document.getElementById('deflect-feedback').textContent).toBe('');
  });
});

describe('Trim spin tool', () => {
  it('selects after Draw and routes canvas input while stopping spin and preserving travel and geometry', () => {
    const api=gameHarness();
    api.run(`paused=true; window.part=Bodies.rectangle(240,240,40,30); Composite.add(world,part);
      Body.setVelocity(part,{x:3,y:4}); Body.setAngularVelocity(part,0.2); window.initialAngle=part.angle;`);
    api.window.document.querySelector('[data-tool=draw]').click();
    const button=api.window.document.querySelector('[data-tool=trim]');button.click();
    expect(api.run('[currentTool,drawMode]')).toEqual(['trim',false]);
    expect(button.classList.contains('active')).toBe(true);
    const canvas=api.window.document.querySelector('#game');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:240,clientY:240}));
    expect(api.run('[part.velocity.x,part.velocity.y,part.angularVelocity,part.angle,pointerDown]')).toEqual([3,4,0,0,false]);
    expect(api.run('[part.velocity.x,part.velocity.y]')).toEqual([3,4]);
    expect(api.window.document.getElementById('trim-feedback').textContent).toContain('SPIN STOPPED');
    api.click('btn-clear'); api.click('btn-clear');
    expect(api.run('captureGameState().bodies.length')).toBe(0);
    expect(api.window.document.getElementById('trim-feedback').textContent).toBe('');
  });
  it('leaves static, phased and sensor parts untouched, and clears guidance on tool change', () => {
    const api=gameHarness();
    api.run('window.part=Bodies.rectangle(240,240,40,30); Composite.add(world,part); Body.setVelocity(part,{x:3,y:4}); Body.setAngularVelocity(part,0.2)');
    for (const setup of ['part.isSensor=true','part.isSensor=false;phaseBodies.set(part,{})','phaseBodies.clear();Body.setStatic(part,true)']) {
      api.run(setup+';window.before=[part.velocity.x,part.velocity.y,part.angularVelocity,part.angle];trimBodyAt(part.position)');
      expect(api.run('[part.velocity.x,part.velocity.y,part.angularVelocity,part.angle]')).toEqual(api.run('before'));
      expect(api.window.document.getElementById('trim-feedback').textContent).toContain('TAP A PART');
    }
    api.run('trimBodyAt({x:800,y:100})');
    expect(api.window.document.getElementById('trim-feedback').textContent).toContain('TAP A PART');
    api.window.document.querySelector('[data-tool=ball]').click();
    expect(api.window.document.getElementById('trim-feedback').textContent).toBe('');
    expect(api.errors).toEqual([]);
  });
  it('trims a sleeping compound parent without changing mass, material, geometry or orientation', () => {
    const api=gameHarness();
    api.run(`window.part=Body.create({parts:[Bodies.rectangle(240,240,30,20),Bodies.circle(265,240,12)]});
      Composite.add(world,part); Body.setAngle(part,0.7); Matter.Sleeping.set(part,true);
      Body.setVelocity(part,{x:-3,y:4}); Body.setAngularVelocity(part,-0.2);
      window.before=JSON.stringify({mass:part.mass,inertia:part.inertia,friction:part.friction,vertices:part.vertices.map(v=>[v.x,v.y]),angle:part.angle});
      trimBodyAt(part.parts[1].position);`);
    expect(api.run('[part.angularVelocity,part.velocity.x,part.velocity.y,part.isSleeping]')).toEqual([0,-3,4,false]);
    expect(api.run('JSON.stringify({mass:part.mass,inertia:part.inertia,friction:part.friction,vertices:part.vertices.map(v=>[v.x,v.y]),angle:part.angle})')).toBe(api.run('before'));
    api.run('trimBodyAt(part.position)');
    expect(api.window.document.getElementById('trim-feedback').textContent).toContain('NO SPIN');
  });
  it('persists selected Trim and the resulting motion through the real save codec', () => {
    const api=gameHarness();
    api.run('spawnObject(240,240);window.part=Composite.allBodies(world).find(b=>b.label!=="wall");Body.setVelocity(part,{x:3,y:4});Body.setAngularVelocity(part,0.2)');
    api.window.document.querySelector('[data-tool=trim]').click();
    api.run('trimBodyAt(part.position)');api.click('btn-save');
    const saved=api.window.localStorage.getItem(key);
    const restored=gameHarness({[key]:saved});restored.click('btn-load');restored.click('save-accept');
    expect(restored.run('currentTool')).toBe('trim');
    expect(restored.run('Composite.allBodies(world).filter(b=>b.label!=="wall").map(b=>[b.velocity.x,b.velocity.y,b.angularVelocity])')).toEqual([[3,4,0]]);
  });

});

describe('Bank local-axis reflection tool', () => {
  it('routes canvas input after Draw and reflects travel while preserving spin, speed and geometry', () => {
    const api=gameHarness();
    api.run(`paused=true; window.part=Bodies.rectangle(240,240,40,30); Composite.add(world,part);
      Body.setAngle(part,Math.PI/4); Body.setVelocity(part,{x:3,y:4}); Body.setAngularVelocity(part,0.2);
      window.shape=JSON.stringify(part.vertices.map(v=>[v.x,v.y]));`);
    api.window.document.querySelector('[data-tool=draw]').click();
    const button=api.window.document.querySelector('[data-tool=bank]');button.click();
    expect(api.run('[currentTool,drawMode]')).toEqual(['bank',false]);
    expect(button.classList.contains('active')).toBe(true);
    expect(button.previousElementSibling.dataset.tool).toBe('trim');
    const canvas=api.window.document.querySelector('#game');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:canvas.width,height:canvas.height});
    canvas.dispatchEvent(new api.window.MouseEvent('mousedown',{clientX:240,clientY:240}));
    expect(api.run('part.velocity.x')).toBeCloseTo(4,10);
    expect(api.run('part.velocity.y')).toBeCloseTo(3,10);
    expect(api.run('part.angularVelocity')).toBeCloseTo(0.2,12);
    expect(api.run('[part.angle,pointerDown]')).toEqual([Math.PI/4,false]);
    expect(api.run('JSON.stringify(part.vertices.map(v=>[v.x,v.y]))')).toBe(api.run('shape'));
    expect(api.window.document.querySelector('#bank-feedback').textContent).toContain('TRAVEL BANKED');
    api.run('bankBodyAt(part.position)');
    expect(api.run('part.velocity.x')).toBeCloseTo(3,10);
    expect(api.run('part.velocity.y')).toBeCloseTo(4,10);
    api.click('btn-clear');api.click('btn-clear');
    expect(api.run('captureGameState().bodies.length')).toBe(0);
    expect(api.window.document.querySelector('#bank-feedback').textContent).toBe('');
  });
  it('rejects static, phased, sensor and empty targets with guidance that clears on tool change', () => {
    const api=gameHarness();
    api.run('window.part=Bodies.rectangle(240,240,40,30);Composite.add(world,part);Body.setVelocity(part,{x:3,y:4})');
    for(const setup of ['part.isSensor=true','part.isSensor=false;phaseBodies.set(part,{})','phaseBodies.clear();Body.setStatic(part,true)']) {
      api.run(setup+';window.before=[part.velocity.x,part.velocity.y];bankBodyAt(part.position)');
      expect(api.run('[part.velocity.x,part.velocity.y]')).toEqual(api.run('before'));
      expect(api.window.document.querySelector('#bank-feedback').textContent).toContain('TAP A PART');
    }
    api.run('bankBodyAt({x:800,y:100})');
    api.window.document.querySelector('[data-tool=ball]').click();
    expect(api.window.document.querySelector('#bank-feedback').textContent).toBe('');
    expect(api.errors).toEqual([]);
  });
  it('handles still and sleeping compound parents and persists resulting motion and selection', () => {
    const api=gameHarness();
    api.run(`window.part=Body.create({parts:[Bodies.rectangle(240,240,30,20),Bodies.circle(265,240,12)]});Composite.add(world,part);bankBodyAt(part.position)`);
    expect(api.window.document.querySelector('#bank-feedback').textContent).toContain('STILL');
    api.run('Matter.Sleeping.set(part,true);Body.setVelocity(part,{x:3,y:4});bankBodyAt(part.parts[1].position)');
    expect(api.run('[part.velocity.x,part.velocity.y,part.isSleeping]')).toEqual([3,-4,false]);
    api.window.document.querySelector('[data-tool=bank]').click();api.click('btn-save');
    const restored=gameHarness({[key]:api.window.localStorage.getItem(key)});restored.click('btn-load');restored.click('save-accept');
    expect(restored.run('currentTool')).toBe('bank');
    expect(restored.run('Composite.allBodies(world).find(b=>b.label!=="wall").velocity.y')).toBe(-4);
  });
});

describe('Imported puzzle boundaries', () => {
  it('updates a legacy saved machine and its pending phase filter while retaining native wall collisions', () => {
    const api = gameHarness();
    api.run(`
      const importedLoad = Bodies.circle(120, 80, 12, {label:'marble'});
      importedLoad.render.machineUnits = true;
      importedLoad.render.machineShape = {kind:'marble',x:120,y:80,r:12};
      const nativeBlock = Bodies.rectangle(300, 40, 18, 18, {label:'sample-block'});
      Composite.add(world, [importedLoad,nativeBlock]);
      phaseBodies.set(importedLoad, {...importedLoad.collisionFilter});
      importedLoad.collisionFilter.mask = 0;
      restoreGameState(readGameSave(serializeGameState()));
      window.oldLoad = Composite.allBodies(world).find(b=>b.label==='marble');
      window.block = Composite.allBodies(world).find(b=>b.label==='sample-block');
    `);
    expect(api.run('oldLoad.collisionFilter.mask')).toBe(0);
    expect(api.run('phaseBodies.get(oldLoad).mask')).not.toBe(0);
    expect(api.run('Matter.Detector.canCollide(phaseBodies.get(oldLoad),walls[0].collisionFilter)')).toBe(false);
    expect(api.run('Matter.Detector.canCollide(block.collisionFilter,walls[0].collisionFilter)')).toBe(true);
    expect(api.run('Matter.Detector.canCollide(block.collisionFilter,phaseBodies.get(oldLoad))')).toBe(true);
  });
});

describe('Dino type switch', () => {
  it('spawns T. rex by default and cycles triceratops then sauropod from the same button', () => {
    const api = gameHarness();
    api.run('paused = true;');
    const button = api.window.document.querySelector('[data-tool="dino"]');
    button.click();
    expect(api.run('[currentTool, dinoKind]')).toEqual(['dino', 'trex']);
    expect(button.querySelector('.dino-label').textContent).toBe('REX');
    api.run('window.rex = spawnObject(200, 220);');
    expect(api.run('rex.render.type')).toBe('dino');
    expect(api.run('rex.render.dinoKind')).toBe('trex');
    expect(api.run('rex.restitution')).toBe(0.4);
    expect(api.run('rex.friction')).toBe(0.5);
    button.click();
    expect(api.run('dinoKind')).toBe('triceratops');
    expect(button.querySelector('.dino-label').textContent).toBe('TRI');
    api.run('window.tri = spawnObject(320, 220);');
    expect(api.run('tri.render.dinoKind')).toBe('triceratops');
    button.click();
    expect(api.run('dinoKind')).toBe('sauropod');
    expect(button.querySelector('.dino-label').textContent).toBe('LONG');
    api.run('window.long = spawnObject(440, 220);');
    expect(api.run('long.render.dinoKind')).toBe('sauropod');
    button.click();
    expect(api.run('dinoKind')).toBe('trex');
    expect(api.run('Composite.allBodies(world).filter(b => b.render?.type === "dino").map(b => b.render.dinoKind)')).toEqual(['trex', 'triceratops', 'sauropod']);
  });

  it('round-trips dinosaur kinds through save/load and defaults missing kinds to T. rex', () => {
    const api = gameHarness();
    api.run('paused = true;');
    const button = api.window.document.querySelector('[data-tool="dino"]');
    button.click();
    api.run('spawnObject(200, 220);');
    button.click();
    api.run('spawnObject(320, 220);');
    button.click();
    api.run('spawnObject(440, 220);');
    api.run(`
      window.saved = serializeGameState();
      window.beforeKinds = captureGameState().bodies.filter(b => b.render?.type === 'dino').map(b => b.render.dinoKind);
    `);
    expect(api.window.beforeKinds).toEqual(['trex', 'triceratops', 'sauropod']);
    api.run('restoreGameState(readGameSave(window.saved));');
    expect(api.run('dinoKind')).toBe('sauropod');
    expect(api.window.document.querySelector('.dino-label').textContent).toBe('LONG');
    expect(api.run("captureGameState().bodies.filter(b => b.render?.type === 'dino').map(b => b.render.dinoKind)")).toEqual(['trex', 'triceratops', 'sauropod']);

    api.run(`
      const game = captureGameState();
      delete game.state.dinoKind;
      game.bodies.filter(b => b.render?.type === 'dino').forEach(b => { delete b.render.dinoKind; delete b.render.dinoScale; });
      const graph = ChaosSaveCodec.encode(game);
      window.oldSave = JSON.stringify({version:1, savedAt:new Date().toISOString(), graph, checksum:ChaosSaveCodec.checksum(graph)});
      restoreGameState(readGameSave(window.oldSave));
    `);
    expect(api.run('dinoKind')).toBe('trex');
    expect(api.run("captureGameState().bodies.filter(b => b.render?.type === 'dino').every(b => normalizeDinoKind(b.render.dinoKind) === 'trex')")).toBe(true);
    expect(() => api.run('Engine.update(engine, 1000 / 60)')).not.toThrow();
    expect(api.errors).toEqual([]);
  });
});

describe('Car type switch', () => {
  it('spawns a sports car by default and cycles pickup then bus from the same button', () => {
    const api = gameHarness();
    api.run('paused = true;');
    const button = api.window.document.querySelector('[data-tool="car"]');
    button.click();
    expect(api.run('[currentTool, carKind]')).toEqual(['car', 'sports']);
    expect(button.querySelector('.icon').textContent).toBe('🚗');
    expect(button.querySelector('.car-label').textContent).toBe('SPORT');
    api.run('window.sport = spawnObject(200, 220);');
    expect(api.run('sport.bodies.find(b => b.render.type === "car-body").render.carKind')).toBe('sports');
    expect(api.run('sport.bodies.filter(b => b.render.type === "wheel").length')).toBe(2);
    expect(api.run('sport.bodies.filter(b => b.render.type === "wheel").every(w => w.friction === 0.8)')).toBe(true);
    expect(api.run('sport.bodies.find(b => b.render.type === "car-body").friction')).toBe(0.5);
    button.click();
    expect(api.run('carKind')).toBe('pickup');
    expect(button.querySelector('.car-label').textContent).toBe('TRUCK');
    expect(button.querySelector('.icon').textContent).toBe('🚗');
    api.run('window.truck = spawnObject(320, 220);');
    expect(api.run('truck.bodies.find(b => b.render.type === "car-body").render.carKind')).toBe('pickup');
    expect(api.run('truck.bodies.filter(b => b.render.type === "wheel").length')).toBe(2);
    button.click();
    expect(api.run('carKind')).toBe('bus');
    expect(button.querySelector('.car-label').textContent).toBe('BUS');
    api.run('window.bus = spawnObject(440, 220);');
    expect(api.run('bus.bodies.find(b => b.render.type === "car-body").render.carKind')).toBe('bus');
    expect(api.run('bus.bodies.filter(b => b.render.type === "wheel").length')).toBe(2);
    button.click();
    expect(api.run('carKind')).toBe('sports');
    expect(api.run('Composite.allBodies(world).filter(b => b.render?.type === "car-body").map(b => b.render.carKind)')).toEqual(['sports', 'pickup', 'bus']);
    api.click('btn-clear');
    api.run('finishClear(false);');
    expect(api.run('Composite.allBodies(world).filter(b => b.label !== "wall").length')).toBe(0);
    expect(api.run('world.composites.length')).toBe(0);
  });

  it('round-trips car kinds through save/load and defaults missing kinds to sports', () => {
    const api = gameHarness();
    api.run('paused = true;');
    const button = api.window.document.querySelector('[data-tool="car"]');
    button.click();
    api.run('spawnObject(200, 220);');
    button.click();
    api.run('spawnObject(320, 220);');
    button.click();
    api.run('spawnObject(440, 220);');
    api.run(`
      window.saved = serializeGameState();
      window.beforeKinds = captureGameState().bodies.filter(b => b.render?.type === 'car-body').map(b => b.render.carKind);
    `);
    expect(api.window.beforeKinds).toEqual(['sports', 'pickup', 'bus']);
    api.run('restoreGameState(readGameSave(window.saved));');
    expect(api.run('carKind')).toBe('bus');
    expect(api.window.document.querySelector('.car-label').textContent).toBe('BUS');
    expect(api.window.document.querySelector('[data-tool="car"] .icon').textContent).toBe('🚗');
    expect(api.run("captureGameState().bodies.filter(b => b.render?.type === 'car-body').map(b => b.render.carKind)")).toEqual(['sports', 'pickup', 'bus']);
    expect(api.run("captureGameState().bodies.filter(b => b.render?.type === 'wheel').length")).toBe(6);

    api.run(`
      const game = captureGameState();
      delete game.state.carKind;
      game.bodies.filter(b => b.render?.type === 'car-body').forEach(b => { delete b.render.carKind; });
      const graph = ChaosSaveCodec.encode(game);
      window.oldSave = JSON.stringify({version:1, savedAt:new Date().toISOString(), graph, checksum:ChaosSaveCodec.checksum(graph)});
      restoreGameState(readGameSave(window.oldSave));
    `);
    expect(api.run('carKind')).toBe('sports');
    expect(api.run("captureGameState().bodies.filter(b => b.render?.type === 'car-body').every(b => normalizeCarKind(b.render.carKind) === 'sports')")).toBe(true);
    expect(() => api.run('Engine.update(engine, 1000 / 60)')).not.toThrow();
    expect(api.errors).toEqual([]);
  });
});

describe('Rocket type switch', () => {
  it('spawns a finned rocket by default and cycles shuttle then firework from the same button', () => {
    const api = gameHarness();
    api.run('paused = true;');
    const button = api.window.document.querySelector('[data-tool="rocket"]');
    button.click();
    expect(api.run('[currentTool, rocketKind]')).toEqual(['rocket', 'classic']);
    expect(button.querySelector('.icon').textContent).toBe('🚀');
    expect(button.querySelector('.rocket-label').textContent).toBe('FIN');
    api.run('window.fin = spawnObject(200, 220);');
    expect(api.run('fin.render.type')).toBe('rocket');
    expect(api.run('fin.render.rocketKind')).toBe('classic');
    expect(api.run('fin.restitution')).toBe(0.1);
    expect(api.run('fin.friction')).toBe(0.3);
    expect(api.run('fin.frictionAir')).toBe(0.02);
    expect(api.run('rocketBodies.includes(fin)')).toBe(true);
    button.click();
    expect(api.run('rocketKind')).toBe('shuttle');
    expect(button.querySelector('.rocket-label').textContent).toBe('SHUT');
    expect(button.querySelector('.icon').textContent).toBe('🚀');
    api.run('window.shut = spawnObject(320, 220);');
    expect(api.run('shut.render.rocketKind')).toBe('shuttle');
    expect(api.run('rocketBodies.includes(shut)')).toBe(true);
    button.click();
    expect(api.run('rocketKind')).toBe('firework');
    expect(button.querySelector('.rocket-label').textContent).toBe('SPARK');
    api.run('window.spark = spawnObject(440, 220);');
    expect(api.run('spark.render.rocketKind')).toBe('firework');
    expect(api.run('rocketBodies.includes(spark)')).toBe(true);
    button.click();
    expect(api.run('rocketKind')).toBe('classic');
    expect(api.run('Composite.allBodies(world).filter(b => b.render?.type === "rocket").map(b => b.render.rocketKind)')).toEqual(['classic', 'shuttle', 'firework']);
  });

  it('keeps thrust on every rocket type and defaults missing kinds to classic', () => {
    const api = gameHarness();
    api.run('paused = true; engine.gravity.y = 0; engine.gravity.scale = 0;');
    const button = api.window.document.querySelector('[data-tool="rocket"]');
    button.click();
    api.run('spawnObject(200, 300);');
    button.click();
    api.run('spawnObject(320, 300);');
    button.click();
    api.run('spawnObject(440, 300);');
    api.run(`
      window.beforeY = Composite.allBodies(world).filter(b => b.render?.type === 'rocket').map(b => b.velocity.y);
      rocketBodies.forEach(r => Body.applyForce(r, r.position, {
        x: Math.sin(r.angle) * 0.002,
        y: -Math.cos(r.angle) * 0.002
      }));
      Engine.update(engine, 1000 / 60);
      window.afterY = Composite.allBodies(world).filter(b => b.render?.type === 'rocket').map(b => b.velocity.y);
      window.kinds = Composite.allBodies(world).filter(b => b.render?.type === 'rocket').map(b => b.render.rocketKind);
    `);
    expect(api.window.kinds).toEqual(['classic', 'shuttle', 'firework']);
    expect(api.window.afterY.every((y, i) => y < api.window.beforeY[i])).toBe(true);

    api.run(`
      window.saved = serializeGameState();
      window.beforeKinds = captureGameState().bodies.filter(b => b.render?.type === 'rocket').map(b => b.render.rocketKind);
    `);
    expect(api.window.beforeKinds).toEqual(['classic', 'shuttle', 'firework']);
    api.run('restoreGameState(readGameSave(window.saved));');
    expect(api.run('rocketKind')).toBe('firework');
    expect(api.window.document.querySelector('.rocket-label').textContent).toBe('SPARK');
    expect(api.run("captureGameState().bodies.filter(b => b.render?.type === 'rocket').map(b => b.render.rocketKind)")).toEqual(['classic', 'shuttle', 'firework']);
    expect(api.run("rocketBodies.map(b => b.render.rocketKind)")).toEqual(['classic', 'shuttle', 'firework']);

    api.run(`
      const game = captureGameState();
      delete game.state.rocketKind;
      game.bodies.filter(b => b.render?.type === 'rocket').forEach(b => { delete b.render.rocketKind; });
      const graph = ChaosSaveCodec.encode(game);
      window.oldSave = JSON.stringify({version:1, savedAt:new Date().toISOString(), graph, checksum:ChaosSaveCodec.checksum(graph)});
      restoreGameState(readGameSave(window.oldSave));
    `);
    expect(api.run('rocketKind')).toBe('classic');
    expect(api.run("captureGameState().bodies.filter(b => b.render?.type === 'rocket').every(b => normalizeRocketKind(b.render.rocketKind) === 'classic')")).toBe(true);
    expect(() => api.run('Engine.update(engine, 1000 / 60)')).not.toThrow();
    expect(api.errors).toEqual([]);
  });
});

describe('Version 1 scene migration from Matter.js', () => {
  it('loads original body and constraint geometry through the slot controls', async () => {
    const { default: Legacy } = await import('matter-js');
    const api = gameHarness();
    const payload = Legacy.Bodies.rectangle(300, 180, 50, 22, {
      angle: 0.55, restitution: 0.35, render: { type: 'block', color: '#00ff41', size: 50 }
    });
    Legacy.Body.setVelocity(payload, { x: 3, y: 0 });
    const link = Legacy.Constraint.create({ pointA: { x: 278, y: 159 }, bodyB: payload,
      pointB: { x: -22, y: -21 }, length: 0, stiffness: 0.8 });
    payload.id = 9001;
    link.id = 9002;
    api.window.legacyPayload = payload;
    api.window.legacyLink = link;
    api.run(`
      const state = captureGameState();
      state.bodies.push(legacyPayload);
      state.constraints.push(legacyLink);
      state.counters.nextId = 9003;
      const graph = ChaosSaveCodec.encode(state);
      localStorage.setItem('chaos-engine-save-1', JSON.stringify({
        version: 1, savedAt: new Date().toISOString(), checksum: ChaosSaveCodec.checksum(graph), graph
      }));
    `);
    api.click('btn-load');
    api.click('save-accept');
    expect(api.feedback()).toContain('LOADED SLOT 1');
    expect(api.run('Composite.get(world, 9001, "body").position')).toEqual({ x: 300, y: 180 });
    expect(api.run('Composite.get(world, 9002, "constraint").bodyB === Composite.get(world, 9001, "body")')).toBe(true);
    expect(api.run(`
      Vector.magnitude(Vector.sub(Constraint.pointAWorld(Composite.get(world, 9002, "constraint")),
        Constraint.pointBWorld(Composite.get(world, 9002, "constraint"))))
    `)).toBeLessThan(0.001);
    api.run('for (let i = 0; i < 30; i++) Engine.update(engine, Matter.STEP_MS)');
    expect(api.run('Math.abs(Composite.get(world, 9001, "body").angle - 0.55)')).toBeGreaterThan(0.05);
  });
});
