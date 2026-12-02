import { afterEach, describe, expect, it } from 'vitest';
import Rapier, { readBodyMotion } from '../vendor/rapier-0.19.3.js';
import '../engine/physics.js';

await Rapier.init();
const { Engine, Bodies, Body, Composite, Constraint, Events, Query, Sleeping, Vector, STEP_MS, MAX_STEPS, CROWD_SIZE } =
  globalThis.ChaosPhysics;
globalThis.ChaosPhysics.initialize(Rapier, readBodyMotion);

const engines = [];
function create() {
  const engine = Engine.create();
  engines.push(engine);
  return engine;
}
function floor(engine) {
  const body = Bodies.rectangle(300, 300, 600, 20, { isStatic: true });
  Composite.add(engine.world, body);
  return body;
}
function ticks(engine, count) {
  for (let i = 0; i < count; i++) Engine.update(engine, STEP_MS);
}
afterEach(() => {
  for (const engine of engines.splice(0)) Engine.dispose(engine);
});

describe('Rapier sandbox integration', () => {
  it('takes deterministic fixed ticks across uneven elapsed-time chunks and bounds catch-up', () => {
    const regular = create(), uneven = create();
    const a = Bodies.circle(200, 100, 10), b = Bodies.circle(200, 100, 10);
    Composite.add(regular.world, a);
    Composite.add(uneven.world, b);
    Body.setVelocity(a, { x: 3, y: 0 });
    Body.setVelocity(b, { x: 3, y: 0 });
    for (let i = 0; i < 8; i++) {
      ticks(regular, 3);
      for (const scale of [0.25, 1.5, 1.25]) Engine.update(uneven, STEP_MS * scale);
    }
    expect(regular.stepCount).toBe(24);
    expect(uneven.stepCount).toBe(24);
    expect(b.position).toEqual(a.position);
    expect(b.velocity).toEqual(a.velocity);
    expect(Engine.update(uneven, 5000)).toBe(MAX_STEPS);
    expect(Engine.update(uneven, 0)).toBe(0);
    uneven.timing.timeScale = 2;
    expect(Engine.update(uneven, STEP_MS)).toBe(2);
  });

  it.each([1, 0.2])('moves a falling body every slow-motion update at %sx elapsed', elapsedScale => {
    const engine = create();
    const ball = Bodies.circle(200, 100, 10);
    Composite.add(engine.world, ball);
    engine.timing.timeScale = 0.2;
    const delta = Math.max(STEP_MS * 0.1, STEP_MS * elapsedScale * 0.2);
    let updates = 0;
    Events.on(engine, 'afterUpdate', event => {
      expect(event.delta).toBeCloseTo(delta, 8);
      updates++;
    });
    for (let frame = 0; frame < 60; frame++) {
      const previousY = ball.position.y;
      expect(Engine.update(engine, STEP_MS * elapsedScale)).toBe(1);
      expect(ball.position.y).toBeGreaterThan(previousY);
      expect(engine.backend.timestep).toBeCloseTo(STEP_MS / 1000, 8);
    }
    expect(updates).toBe(60);
    expect(engine.timing.timestamp).toBeCloseTo(delta * 60, 8);
  });

  it('covers the same falling distance over one second at 0.2x as 0.2 seconds at 1x', () => {
    const slow = create(), regular = create();
    const a = Bodies.circle(200, 100, 10), b = Bodies.circle(200, 100, 10);
    Composite.add(slow.world, a);
    Composite.add(regular.world, b);
    slow.timing.timeScale = 0.2;
    ticks(slow, 60);
    ticks(regular, 12);
    expect(slow.timing.timestamp).toBeCloseTo(regular.timing.timestamp, 8);
    expect(Math.abs(a.position.y - b.position.y)).toBeLessThan(1);
    expect(Math.abs(a.velocity.y - b.velocity.y)).toBeLessThan(0.02);
  });

  it('keeps impact speed in launch units during a slow-motion bounce', () => {
    const engine = create();
    floor(engine);
    const ball = Bodies.circle(300, 270, 10, { restitution: 0.82, frictionAir: 0 });
    Composite.add(engine.world, ball);
    Body.setVelocity(ball, { x: 0, y: 12 });
    engine.timing.timeScale = 0.2;
    let hits = 0, impactSpeed = 0;
    Events.on(engine, 'collisionStart', ({ pairs, delta }) => {
      hits += pairs.length;
      impactSpeed = pairs[0].impactSpeed;
      expect(delta).toBeCloseTo(STEP_MS * 0.2, 8);
    });
    ticks(engine, 11);
    expect(hits).toBe(1);
    expect(impactSpeed).toBeGreaterThan(12);
    expect(ball.velocity.y).toBeLessThan(-7);
  });

  it('bounces a dropped ball under gravity and reports pre-impact speed', () => {
    const engine = create();
    const boundary = floor(engine);
    const ball = Bodies.circle(300, 140, 10, { restitution: 0.82, frictionAir: 0.001 });
    Composite.add(engine.world, ball);
    const hits = [];
    Events.on(engine, 'collisionStart', ({ pairs }) => {
      for (const pair of pairs) {
        hits.push({ ids: [pair.bodyA.id, pair.bodyB.id], speed: pair.impactSpeed });
      }
    });
    let rise = 0;
    for (let frame = 0; frame < 65; frame++) {
      Engine.update(engine, STEP_MS);
      if (hits.length) rise = Math.max(rise, 280 - ball.position.y);
    }
    expect(hits[0].ids).toEqual(expect.arrayContaining([ball.id, boundary.id]));
    expect(hits[0].speed).toBeGreaterThan(7);
    expect(rise).toBeGreaterThan(70);
    expect(rise).toBeLessThan(135);
  });

  it('sleeps a resting part and wakes it on commanded motion', () => {
    const engine = create();
    floor(engine);
    const box = Bodies.rectangle(220, 260, 20, 20);
    Composite.add(engine.world, box);
    ticks(engine, 420);
    expect(box.isSleeping).toBe(true);
    const x = box.position.x;
    Sleeping.set(box, false);
    Body.setVelocity(box, { x: 5, y: -10 });
    ticks(engine, 5);
    expect(box.isSleeping).toBe(false);
    expect(box.position.x).toBeGreaterThan(x + 15);
  });

  it('keeps render instances current and compacts them when a connected body is removed', () => {
    const engine = create();
    const a = Bodies.circle(100, 20, 10), b = Bodies.rectangle(200, 20, 25, 25);
    const joint = Constraint.create({ bodyA: a, bodyB: b, length: 100 });
    Composite.add(engine.world, [a, b, joint]);
    ticks(engine, 1);
    const render = Engine.renderState(engine);
    expect(render.count).toBe(2);
    expect(render.shape.slice(0, 2)).toEqual(Uint8Array.of(1, 2));
    expect(render.halfX.slice(0, 2)).toEqual(Float32Array.of(10, 12.5));
    Body.setVelocity(b, { x: 6, y: 0 });
    expect(render.vx[1]).toBe(6);
    Composite.remove(engine.world, a, true);
    expect(Composite.get(engine.world, a.id, 'body')).toBeNull();
    expect(Composite.allConstraints(engine.world)).toEqual([]);
    expect(Engine.renderState(engine)).toBe(render);
    expect(render.count).toBe(1);
    expect(render.x[0]).toBeCloseTo(b.position.x, 4);
    expect(Query.point(Composite.allBodies(engine.world), b.position)).toEqual([b]);
  });

  it('notifies a world listener after adding and removing a body', () => {
    const { world } = create();
    const body = Bodies.circle(100, 20, 10);
    const changes = [];
    Events.on(world, 'afterAdd afterRemove', event => {
      changes.push([event.name, Composite.get(world, body.id, 'body')]);
    });
    Composite.add(world, body);
    Composite.remove(world, body);
    expect(changes).toEqual([['afterAdd', body], ['afterRemove', null]]);
  });

  it('finds edited and moving bodies in tap order at their current positions', () => {
    const engine = create();
    engine.gravity.y = 0;
    const a = Bodies.circle(100, 100, 4), b = Bodies.rectangle(100, 100, 8, 8);
    const point = { x: 100, y: 100 };
    const hitsAt = point => Query.point(Query.nearby(engine.world, point, 0), point);
    Composite.add(engine.world, [a, b]);
    expect(hitsAt(point)).toEqual([a, b]);
    Body.setPosition(b, { x: 300, y: 100 });
    Body.scale(b, 2, 2);
    expect(hitsAt(point)).toEqual([a]);
    expect(hitsAt({ x: 307, y: 100 })).toEqual([b]);

    Body.setVelocity(b, { x: 12, y: 0 });
    ticks(engine, 2);
    expect(hitsAt(b.position)).toEqual([b]);
    expect(hitsAt({ x: 307, y: 100 })).toEqual([]);
    Composite.remove(engine.world, b);
    expect(hitsAt(b.position)).toEqual([]);
  });

  it('holds a revolute anchor while leaving rotation free', () => {
    const engine = create();
    engine.gravity.y = 0;
    const arm = Bodies.rectangle(200, 125, 50, 16);
    const pin = Constraint.create({ pointA: { x: 175, y: 125 }, bodyB: arm, pointB: { x: -25, y: 0 }, length: 0 });
    Composite.add(engine.world, [arm, pin]);
    Body.setVelocity(arm, { x: 0, y: 6 });
    Body.setAngularVelocity(arm, 0.2);
    ticks(engine, 12);
    expect(Math.abs(arm.angle)).toBeGreaterThan(0.4);
    expect(Vector.magnitude(Vector.sub(Constraint.pointAWorld(pin), Constraint.pointBWorld(pin)))).toBeLessThan(1);
  });

  it('returns a stretched spring toward its configured rest length', () => {
    const engine = create();
    engine.gravity.y = 0;
    const ball = Bodies.circle(230, 120, 10);
    const spring = Constraint.create({ pointA: { x: 100, y: 120 }, bodyB: ball, length: 70, stiffness: 0.035, damping: 0.12 });
    Composite.add(engine.world, [ball, spring]);
    ticks(engine, 95);
    expect(ball.position.x).toBeCloseTo(170, 0);
  });

  it('passes masked contacts and stops a fast body with CCD when its mask is set', () => {
    const engine = create();
    engine.gravity.y = 0;
    const barrier = Bodies.rectangle(160, 150, 3, 200, {
      isStatic: true, collisionFilter: { category: 2, mask: 1 }
    });
    const ball = Bodies.circle(120, 150, 6, { collisionFilter: { mask: 0 } });
    Composite.add(engine.world, [barrier, ball]);
    let impacts = 0;
    Events.on(engine, 'collisionStart', () => impacts++);
    Body.setVelocity(ball, { x: 60, y: 0 });
    ticks(engine, 2);
    expect(ball.position.x).toBeGreaterThan(170);
    expect(impacts).toBe(0);
    Body.setPosition(ball, { x: 120, y: 150 });
    ball.collisionFilter.mask = 2;
    Body.setVelocity(ball, { x: 60, y: 0 });
    ticks(engine, 4);
    expect(ball.position.x).toBeLessThan(160);
    expect(impacts).toBe(1);
  });

  it('retains the launch clamp and fast projectile collision in a crowd', () => {
    const engine = create();
    engine.gravity.y = 0;
    const barrier = Bodies.rectangle(160, 150, 3, 200, { isStatic: true });
    const ball = Bodies.circle(120, 150, 6, { restitution: 0.82 });
    Composite.add(engine.world, [barrier, ball]);
    for (let i = 2; i < CROWD_SIZE; i++) {
      Composite.add(engine.world, Bodies.circle(300 + i * 10, 0, 4, { isSleeping: true }));
    }

    Body.setVelocity(ball, { x: 500, y: 0 });
    expect(ball.speed).toBe(180);
    ticks(engine, 3);
    expect(ball.position.x).toBeLessThan(160);
    expect(ball.velocity.x).toBeLessThan(0);
  });
});
