import { describe, expect, it } from 'vitest';
import { DISASSEMBLY_CONFIG } from '../config/disassembly.ts';
import { dragGoal, stepOrbit, turnsOrbit, type OrbitOffset } from './drag-orbit.ts';

const CONFIG = DISASSEMBLY_CONFIG.orbit;
const ZERO: OrbitOffset = { azimuth: 0, elevation: 0 };

/** Steps the orbit for `ms` in frames of `frameMs`. */
function run(start: OrbitOffset, goal: OrbitOffset | null, ms: number, frameMs: number) {
  let offset = start;
  for (let i = 0; i < Math.round(ms / frameMs); i += 1) {
    offset = stepOrbit(offset, goal, frameMs, CONFIG);
  }
  return offset;
}

describe('exploded view mouse orbit', () => {
  it('keeps the drag within its limits', () => {
    const far = dragGoal(ZERO, 1e5, -1e5, CONFIG);
    expect(far).toEqual({ azimuth: CONFIG.maxAzimuth, elevation: -CONFIG.maxElevation });
    const near = dragGoal(ZERO, 10, 5, CONFIG);
    expect(near.azimuth).toBeCloseTo(10 * CONFIG.degreesPerPixel, 9);
    expect(near.elevation).toBeCloseTo(5 * CONFIG.degreesPerPixel, 9);
  });

  it('follows the drag and springs back on release', () => {
    const goal = dragGoal(ZERO, 120, 40, CONFIG);
    const held = run(ZERO, goal, CONFIG.followMs * 8, 16);
    expect(held.azimuth).toBeCloseTo(goal.azimuth, 2);
    expect(held.elevation).toBeCloseTo(goal.elevation, 2);
    const back = run(held, null, CONFIG.returnMs * 10, 16);
    expect(Math.abs(back.azimuth)).toBeLessThan(0.01);
    expect(Math.abs(back.elevation)).toBeLessThan(0.01);
  });

  it('moves the same whatever the frame rate', () => {
    const goal = { azimuth: CONFIG.maxAzimuth, elevation: CONFIG.maxElevation };
    const at60 = run(ZERO, goal, 200, 1000 / 60);
    const at30 = run(ZERO, goal, 200, 1000 / 30);
    expect(at30.azimuth).toBeCloseTo(at60.azimuth, 6);
    expect(at30.elevation).toBeCloseTo(at60.elevation, 6);
  });

  it('turns with the left or the middle button of a mouse or a pen, never a touch', () => {
    for (const pointer of ['mouse', 'pen']) {
      expect(turnsOrbit(0, pointer)).toBe(true);
      /* The wheel pressed: taken by the orbit, so the browser's autoscroll never starts. */
      expect(turnsOrbit(1, pointer)).toBe(true);
      expect(turnsOrbit(2, pointer)).toBe(false);
      expect(turnsOrbit(3, pointer)).toBe(false);
      expect(turnsOrbit(4, pointer)).toBe(false);
    }
    expect(turnsOrbit(0, 'touch')).toBe(false);
    expect(turnsOrbit(1, 'touch')).toBe(false);
  });
});
