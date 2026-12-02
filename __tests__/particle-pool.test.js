import { describe, expect, it } from 'vitest';
import '../engine/particles.js';

const { ParticlePool, CONFETTI } = globalThis.ChaosParticles;

describe('sandbox particle pool', () => {
  it('keeps at least 50,000 live particles with bounded storage and records overflow', () => {
    const pool = new ParticlePool();
    for (let i = 0; i < pool.capacity; i++) {
      pool.emit(i, 1, 3, 2, 1, '#fff', 2);
    }
    expect(pool.length).toBeGreaterThanOrEqual(50000);
    expect(pool.emit(0, 0, 0, 0, 1, '#fff', 1)).toBe(false);
    expect(pool.dropped).toBe(1);
    expect(pool.color[0]).toBe(0xffffffff);
  });

  it('swap-removes an expired slot including its style, coordinates and color', () => {
    const pool = new ParticlePool(8);
    pool.emit(50, 5, 0, 0, 0.01, '#0f0', 2);
    pool.emit(70, 6, 0, 0, 0.8, '#0abdc6', 3, CONFETTI, 1);
    pool.update(1 / 60);
    expect(pool.length).toBe(1);
    expect(pool.x[0]).toBe(70);
    expect(pool.size[0]).toBe(3);
    expect(pool.color[0]).toBe(0x0abdc6ff);
    expect(pool.style[0]).toBe(CONFETTI);
    expect(pool.spin[0]).toBeCloseTo(1.15, 4);
  });

  it('reuses every typed array and backing buffer through repeated spawn and update cycles', () => {
    const pool = new ParticlePool(1024);
    const fields = pool.fields.map(field => ({ field, buffer: field.buffer }));
    for (let step = 0; step < 50; step++) {
      for (let i = 0; i < 500; i++) pool.emit(i, 3, 0, 0, 0.001, '#fff', 3);
      pool.update(1 / 60);
    }
    expect(pool.length).toBe(0);
    expect(pool.dropped).toBe(0);
    fields.forEach(({ field, buffer }, i) => {
      expect(pool.fields[i]).toBe(field);
      expect(pool.fields[i].buffer).toBe(buffer);
    });
  });
});
