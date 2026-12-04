import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { explodeObject } from '../bike/assembly.ts';
import { createBike } from '../bike/bike.ts';
import type { ObjectId } from '../bike/object-ids.ts';
import { TEST_COLORS } from '../bike/test-utils.ts';
import { DISASSEMBLY_CONFIG, type OrbitKey } from '../config/disassembly.ts';

const DEG = Math.PI / 180;
const { shots, wheelTurn } = DISASSEMBLY_CONFIG.full;
const KEYS = Object.entries(shots.keys) as [ObjectId, OrbitKey][];
const TURNS: Partial<Record<ObjectId, number>> = wheelTurn;
const { listReserve, margin } = DISASSEMBLY_CONFIG.callout;
/** While the parts list is up the picture slides left by this much, CSS pixels. */
const SHIFT = DISASSEMBLY_CONFIG.lensShift * listReserve;

/** The camera of an orbit key, as the scroll scene places it. */
function cameraOf(key: OrbitKey, aspect: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(key.fov, aspect, 0.1, 100);
  const target = new Vector3(key.target.x, key.target.y, key.target.z);
  const azimuth = key.azimuth * DEG;
  const elevation = key.elevation * DEG;
  camera.position
    .set(
      Math.cos(elevation) * Math.cos(azimuth),
      Math.sin(elevation),
      Math.cos(elevation) * Math.sin(azimuth),
    )
    .multiplyScalar(key.distance)
    .add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return camera;
}

describe('close-ups of the disassembly (stage 5b)', () => {
  const bike = createBike(TEST_COLORS);

  it('frames each part off the bike in the free part of the frame, beside the parts list', () => {
    for (const [width, height] of [
      [1440, 900],
      [1920, 1080],
    ] as const) {
      const free = width - listReserve;
      for (const [id, key] of KEYS) {
        const node = bike.objects[id];
        explodeObject(node, id, 1);
        node.rotation.set(0, (TURNS[id] ?? 0) * DEG, 0);
        bike.group.updateMatrixWorld(true);
        const camera = cameraOf(key, width / height);
        const { min, max } = new Box3().setFromObject(node);
        const xs: number[] = [];
        const ys: number[] = [];
        for (let i = 0; i < 8; i += 1) {
          const point = new Vector3(
            i & 1 ? max.x : min.x,
            i & 2 ? max.y : min.y,
            i & 4 ? max.z : min.z,
          ).project(camera);
          xs.push(((point.x + 1) / 2) * width - SHIFT);
          ys.push(((1 - point.y) / 2) * height);
        }
        explodeObject(node, id, 0);
        node.rotation.set(0, 0, 0);
        const left = Math.min(...xs);
        const right = Math.max(...xs);
        const top = Math.min(...ys);
        const bottom = Math.max(...ys);
        const where = `${id} at ${String(width)}×${String(height)}`;
        expect(left, where).toBeGreaterThanOrEqual(margin);
        expect(right, where).toBeLessThanOrEqual(free - margin);
        expect(top, where).toBeGreaterThanOrEqual(margin);
        expect(bottom, where).toBeLessThanOrEqual(height - margin);
        /* Near the middle of the free part, and large enough to read. */
        expect(Math.abs((left + right) / 2 - free / 2) / free, where).toBeLessThan(0.1);
        expect(Math.abs((top + bottom) / 2 - height / 2) / height, where).toBeLessThan(0.1);
        expect(Math.max((right - left) / width, (bottom - top) / height), where).toBeGreaterThan(
          0.06,
        );
      }
    }
  });
});
