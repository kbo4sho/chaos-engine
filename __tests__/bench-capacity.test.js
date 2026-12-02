import { describe, expect, it } from 'vitest';
import { parseArgs, summarize } from '../scripts/bench-capacity.mjs';

describe('capacity benchmark scenarios', () => {
  it('defaults to the whole body and particle matrix', () => {
    expect(parseArgs([])).toEqual({
      build: 'head', runs: 3, timeout: 20000,
      bodies: [80, 500, 1000, 2000, 4000], particles: [0, 10000, 50000], summary: null
    });
  });

  it('selects a subset, baseline build and run count', () => {
    expect(parseArgs(['--build', 'main', '--runs', '2', '--bodies', '80,4000', '--particles', '50000']))
      .toMatchObject({ build: 'main', runs: 2, bodies: [80, 4000], particles: [50000] });
  });

  it('accepts a summary file path and excludes runs without any measured physics steps', () => {
    expect(parseArgs(['--summary', 'bench/results/before-main.summary.json']).summary)
      .toBe('bench/results/before-main.summary.json');
    expect(summarize([{ samples: [{ frameMs: 1 }], physicsSteps: 0, errors: [], spawned: 80, bodyScale: 1 }],
      { bodies: 80, particles: 0, vsync: false }))
      .toMatchObject({ bodyScale: 1, valid: false, validRuns: 0, zeroStepRuns: 1, fps: null, frameMedianMs: null });
  });

  it.each([
    ['--bodies', '80,80'], ['--particles', '100'], ['--runs', '0'], ['--build', 'other'],
    ['--bodies', '80,'], ['--timeout'], ['--port', '3003']
  ])('rejects invalid flags or scenario values (%s %s)', (...args) => {
    expect(() => parseArgs(args)).toThrow();
  });
});
