import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { EXPLODE_CONFIG } from '../config/explode.ts';
import { OBJECT_SPECS } from '../data/specs.ts';
import { ASSEMBLY } from './assembly.ts';
import { createBike } from './bike.ts';
import { GROUP_IDS, MAX_OBJECTS, OBJECT_IDS, type ObjectId } from './object-ids.ts';
import { BIKE_OBJECTS } from './objects.ts';
import { meshBoxes, overlapRatio, TEST_COLORS, worldBox } from './test-utils.ts';

/** Brand names that must never reach the site (AGENTS.md rule 7). */
const BRANDS =
  /harley|davidson|h-d|milwaukee|softail|fat ?boy|michelin|scorcher|screamin|daymaker/i;

describe('object registry (BRIEF section 7)', () => {
  it('has unique ids, at most 35 objects, one definition each', () => {
    expect(new Set(OBJECT_IDS).size).toBe(OBJECT_IDS.length);
    expect(OBJECT_IDS.length).toBeLessThanOrEqual(MAX_OBJECTS);
    expect(BIKE_OBJECTS.map((object) => object.id)).toEqual([...OBJECT_IDS]);
  });

  it('puts every object in one group and keeps every group as a node', () => {
    for (const object of BIKE_OBJECTS) {
      expect(GROUP_IDS).toContain(object.group);
    }
    for (const group of GROUP_IDS) {
      expect(BIKE_OBJECTS.some((object) => object.group === group)).toBe(true);
    }
  });

  it('gives every object an assembly point, an explode vector and a description', () => {
    for (const object of BIKE_OBJECTS) {
      const placement = ASSEMBLY[object.id];
      expect(placement.point.every(Number.isFinite)).toBe(true);
      expect(placement.explode.every(Number.isFinite)).toBe(true);
      const travel = Math.hypot(...placement.explode);
      if (object.id === 'frame') {
        expect(travel).toBe(0);
      } else {
        expect(travel).toBeGreaterThan(0.1);
        expect(travel).toBeCloseTo(EXPLODE_CONFIG.vectors[object.id].distance, 9);
      }
      const spec = OBJECT_SPECS[object.id];
      expect(object.name).toBe(spec.title);
      expect(spec.title.length).toBeGreaterThan(0);
      expect(spec.facts.length).toBeGreaterThanOrEqual(2);
      expect(spec.facts.length).toBeLessThanOrEqual(3);
      for (const text of [spec.title, ...spec.facts]) {
        expect(text.trim()).toBe(text);
        expect(text.length).toBeGreaterThan(0);
        expect(text).not.toMatch(BRANDS);
      }
    }
  });

  const bike = createBike(TEST_COLORS);

  it('keeps each assembly point on its object', () => {
    for (const id of OBJECT_IDS) {
      const box = worldBox(bike.objects[id]).expandByScalar(0.06);
      expect(box.containsPoint(new Vector3(...ASSEMBLY[id].point))).toBe(true);
    }
  });

  it('separates neighbouring objects in the exploded view', () => {
    bike.setExplode(1);
    const boxes = Object.fromEntries(
      OBJECT_IDS.map((id) => [id, meshBoxes(bike.objects[id])]),
    ) as Record<ObjectId, ReturnType<typeof meshBoxes>>;
    /* The frame stays as the core: the engine block sits in its cradle by design, and the
       boxes of its long diagonal tubes would flag everything around them. */
    const moving = OBJECT_IDS.filter((id) => id !== 'frame');
    const crossings: string[] = [];
    for (const [i, a] of moving.entries()) {
      for (const b of moving.slice(i + 1)) {
        const ratio = overlapRatio(boxes[a], boxes[b]);
        if (ratio > 0.02) {
          crossings.push(`${a} × ${b}: ${ratio.toFixed(3)}`);
        }
      }
    }
    expect(crossings).toEqual([]);
    bike.setExplode(0);
  });
});
