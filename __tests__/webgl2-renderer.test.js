import { afterEach, describe, expect, it, vi } from 'vitest';
import '../engine/particles.js';
import '../engine/webgl2-renderer.js';

const { Batch, BALL, BOX, create, backingSize, packBody } = globalThis.ChaosWorldRenderer;
afterEach(() => vi.unstubAllGlobals());

function surface() {
  const gl = {
    FLOAT: 5126, UNSIGNED_BYTE: 5121, UNSIGNED_INT: 5125,
    getProgramParameter: () => true, getExtension: () => null
  };
  const device = new Proxy(gl, {
    get(target, key) {
      if (!(key in target)) target[key] = vi.fn();
      return target[key];
    }
  });
  const canvas = Object.assign(new EventTarget(), {
    style: {}, getContext: vi.fn(() => device), setAttribute: vi.fn(), remove: vi.fn()
  });
  const overlay = {
    ownerDocument: { createElement: () => canvas },
    before: vi.fn(), classList: { add: vi.fn(), remove: vi.fn() }
  };
  vi.stubGlobal('window', { devicePixelRatio: 2 });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  return { overlay, gl: device, canvas };
}

describe('world instance streams', () => {
  it('retains all RGBA bits across growth and reuses storage between frames', () => {
    const batch = new Batch(1);
    batch.put(10, 20, 2, 4, 1, BALL, 0xffc12345, .5, 2, .2);
    const first = batch.words;
    batch.line(2, 3, 2, 13, 4, 0x00ff41ff);
    expect(batch.words).not.toBe(first);
    expect(batch.words[8]).toBe(0xffc12345);
    expect(Array.from(batch.floats.slice(12, 16))).toEqual([2, 8, 7, 2]);
    const grown = batch.floats;
    batch.count = 0;
    batch.reserve(2);
    expect(batch.floats).toBe(grown);
  });

  it('packs physical extents, phased opacity and a decaying impact independently of physics', () => {
    const batch = new Batch(2);
    const state = { x:[20], y:[30], angle:[0], halfX:[12], halfY:[5], color:[0xffcc00ff], shape:[2] };
    const record = { body:{ render:{ type:'block' }, isPhased:true, resizeScale:.5 }, hitTime:5, hitStrength:1 };
    expect(packBody(batch, state, 0, record, 5)).toBe(true);
    expect(batch.floats[2]).toBeGreaterThan(12);
    expect(batch.floats[3]).toBeLessThan(5);
    expect(batch.floats[5]).toBe(BOX);
    expect(batch.floats[6]).toBeCloseTo(.42);
    packBody(batch, state, 0, record, 125);
    expect(Array.from(batch.floats.slice(14, 16))).toEqual([12, 5]);
    expect(batch.words[20]).toBe(0xffcc00ff);
    record.body.render.type = 'rocket';
    expect(packBody(batch, state, 0, record, 125)).toBe(false);
    expect(batch.count).toBe(2);
  });

  it('packs an arbitrary convex fan and outlines only its outer edges', () => {
    const points = Array.from({length:21}, (_,i) => ({ x:12*Math.cos(i*2*Math.PI/21), y:9*Math.sin(i*2*Math.PI/21) }));
    const record = {body:{render:{}, physicsShape:{points}}};
    const state = {x:[9], y:[4], angle:[Math.PI/2], shape:[3], color:[0xffaa88ff]};
    const batch = new Batch(1);
    expect(packBody(batch, state, 0, record, 0)).toBe(true);
    expect(batch.count).toBe(points.length * 2);
    expect(batch.floats[9]).toBeCloseTo(0);
    expect(batch.floats[10]).toBeCloseTo(12);
  });

  it('rounds CSS pixels to physical pixels at fractional and mobile DPR', () => {
    expect(backingSize(389.5, 2)).toBe(779);
    expect(backingSize(101, 1.25)).toBe(126);
    expect(backingSize(100, NaN)).toBe(100);
    expect(backingSize(0, 2)).toBe(1);
  });

  it('honors Canvas selection without probing GL and survives a missing or broken device', () => {
    const {overlay, canvas, gl} = surface();
    expect(create(overlay, '?renderer=canvas')).toBeNull();
    expect(canvas.getContext).not.toHaveBeenCalled();
    canvas.getContext.mockReturnValueOnce(null);
    expect(create(overlay, '')).toBeNull();
    gl.getProgramParameter = () => false;
    expect(create(overlay, '')).toBeNull();
    expect(gl.deleteProgram).toHaveBeenCalledTimes(1);
    expect(overlay.before).not.toHaveBeenCalled();
  });

  it('uploads only live SoA prefixes, restores all device objects and disposes them', () => {
    const {gl, overlay, canvas} = surface();
    const renderer = create(overlay, '');
    renderer.resize(390, 240, 195, 120, 2);
    expect([canvas.width, canvas.height]).toEqual([390, 240]);
    renderer.begin(3, -2, false, 0);
    renderer.scene.line(0, 0, 20, 30, 2, 0xffffffff);
    renderer.draw(renderer.scene);
    const pool = new globalThis.ChaosParticles.ParticlePool(128);
    pool.emit(5, 2, 0, 0, .3, '#00ff41', 3);
    renderer.drawPool(pool);
    expect(gl.bufferSubData.mock.calls[0].slice(2)).toEqual([renderer.scene.words, 0, 12]);
    expect(gl.bufferSubData.mock.calls[1].slice(2)).toEqual([pool.x, 0, 1]);
    expect(gl.bufferSubData.mock.calls[8].slice(2)).toEqual([pool.style, 0, 1]);
    expect(renderer.stats).toMatchObject({drawCalls:3, instances:2, renderer:'webgl2'});
    const stats = renderer.stats;
    const lost = new Event('webglcontextlost', {cancelable:true});
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(renderer.active).toBe(false);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(renderer.stats).toBe(stats);
    expect(stats.renderer).toBe('webgl2');
    renderer.dispose();
    expect(gl.deleteProgram).toHaveBeenCalledTimes(3);
    expect(gl.deleteBuffer).toHaveBeenCalledTimes(9);
    expect(gl.deleteVertexArray).toHaveBeenCalledTimes(2);
    expect(gl.deleteTexture).toHaveBeenCalledTimes(1);
    expect(canvas.remove).toHaveBeenCalledTimes(1);
  });
});
