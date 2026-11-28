import { describe, expect, it } from 'vitest';
import { LOADER_CONFIG } from '../config/loader.ts';
import { approach, ProgressTracker } from './progress.ts';

describe('ProgressTracker', () => {
  it('reports weighted progress and reaches exactly 1', () => {
    const tracker = new ProgressTracker({ a: 1, b: 3 });
    expect(tracker.fraction).toBe(0);
    expect(tracker.complete('b')).toBe(0.75);
    expect(tracker.complete('b')).toBe(0.75);
    expect(tracker.complete('a')).toBe(1);
  });

  it('covers every boot task in the loader config', () => {
    const tracker = new ProgressTracker(LOADER_CONFIG.weights);
    for (const task of Object.keys(
      LOADER_CONFIG.weights,
    ) as (keyof typeof LOADER_CONFIG.weights)[]) {
      tracker.complete(task);
    }
    expect(tracker.fraction).toBe(1);
  });

  it('rejects an empty weight set', () => {
    expect(() => new ProgressTracker({ a: 0 })).toThrow();
  });
});

describe('approach', () => {
  it('moves towards the target without overshooting and snaps at the end', () => {
    let value = 0;
    for (let i = 0; i < 300; i += 1) {
      value = approach(value, 1, LOADER_CONFIG.displayCatchUp, 1 / 60);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(value).toBe(1);
  });

  it('is frame-rate independent', () => {
    const oneStep = approach(0, 1, 5, 0.1);
    let twoSteps = approach(0, 1, 5, 0.05);
    twoSteps = approach(twoSteps, 1, 5, 0.05);
    expect(twoSteps).toBeCloseTo(oneStep, 10);
  });
});
