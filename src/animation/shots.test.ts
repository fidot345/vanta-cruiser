import { Box3, PerspectiveCamera, Raycaster, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { explodeObject } from '../bike/assembly.ts';
import { createBike } from '../bike/bike.ts';
import type { ObjectId } from '../bike/object-ids.ts';
import { meshes, smallest, surfacePoints, TEST_COLORS } from '../bike/test-utils.ts';
import {
  DISASSEMBLY_CONFIG,
  DISASSEMBLY_LAYERS,
  type OrbitKey,
  type PartTurn,
} from '../config/disassembly.ts';
import { shapeOf, turnAngle } from './disassembly.ts';

const DEG = Math.PI / 180;
const { shots, partTurn } = DISASSEMBLY_CONFIG.full;
const KEYS = Object.entries(shots.keys) as [ObjectId, OrbitKey][];
const TURNS: Partial<Record<ObjectId, PartTurn>> = partTurn;
/** Angle of a part off the bike, as the scroll scene turns it, radians. */
const turnOf = (id: ObjectId): number => {
  const turn = TURNS[id];
  return turn === undefined ? 0 : turnAngle(turn, 1);
};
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

  /**
   * Share of a part that the camera of its close-up sees: rays from the camera to points
   * of the part (every vertex of its meshes, thinned to about `samples`) whose first hit is
   * the part itself. The scene is that of the part's step: every part before it off the bike
   * and turned as the scroll scene turns it, the rest still on.
   */
  function visibleShare(id: ObjectId, samples: number): number {
    const order = DISASSEMBLY_LAYERS.flatMap((layer) => layer.objects);
    const before = order.slice(0, order.indexOf(id) + 1);
    for (const each of before) {
      explodeObject(bike.objects[each], each, 1);
      bike.objects[each].rotation.set(0, turnOf(each), 0);
    }
    bike.group.updateMatrixWorld(true);
    const key = KEYS.find(([each]) => each === id)?.[1];
    if (key === undefined) {
      throw new Error(`no close-up for ${id}`);
    }
    const camera = cameraOf(key, 1920 / 1080);
    const part = bike.objects[id];
    const points: Vector3[] = [];
    /* Instanced details (bolts, bobbins) are left out: their vertices need each instance. */
    for (const mesh of meshes(part).filter((each) => !('isInstancedMesh' in each))) {
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) {
        points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
      }
    }
    const stride = Math.max(1, Math.floor(points.length / samples));
    const ofPart = (object: Object3D | null): boolean =>
      object !== null && (object === part || ofPart(object.parent));
    const raycaster = new Raycaster();
    let seen = 0;
    let total = 0;
    for (let i = 0; i < points.length; i += stride) {
      const point = points[i];
      if (point === undefined) {
        continue;
      }
      const direction = point.clone().sub(camera.position).normalize();
      raycaster.set(camera.position, direction);
      const [first] = raycaster.intersectObject(bike.group, true);
      total += 1;
      seen += first !== undefined && ofPart(first.object) ? 1 : 0;
    }
    for (const each of before) {
      explodeObject(bike.objects[each], each, 0);
      bike.objects[each].rotation.set(0, 0, 0);
    }
    bike.group.updateMatrixWorld(true);
    return seen / total;
  }

  it('shows the front brake on its close-up, clear of the front wheel (step 19)', () => {
    expect(visibleShare('brake-front', 400)).toBeGreaterThan(0.9);
  });

  it('keeps the whole bar in the free part of the frame on its steps (8 to 10)', () => {
    const { handlebar } = bike.objects;
    explodeObject(handlebar, 'handlebar', 1);
    const points = meshes(handlebar).flatMap((mesh) => surfacePoints(mesh, 0.05));
    explodeObject(handlebar, 'handlebar', 0);
    bike.group.updateMatrixWorld(true);
    for (const [width, height] of [
      [1024, 768],
      [1280, 720],
      [1440, 900],
      [1920, 1080],
    ] as const) {
      for (const id of ['handlebar', 'controls', 'mirrors'] as const) {
        const camera = cameraOf(shots.keys[id], width / height);
        const seen = points.map((point) => point.clone().project(camera));
        const xs = seen.map(({ x }) => ((x + 1) / 2) * width - SHIFT);
        const ys = seen.map(({ y }) => ((1 - y) / 2) * height);
        const where = `${id} at ${String(width)}×${String(height)}`;
        expect(Math.min(...xs), where).toBeGreaterThan(margin);
        expect(Math.max(...xs), where).toBeLessThan(width - listReserve - margin);
        expect(Math.min(...ys), where).toBeGreaterThan(margin);
        expect(Math.max(...ys), where).toBeLessThan(height - margin);
      }
    }
  });

  it('keeps the whole lower fairing in the free part of the frame, its openings in view (step 25)', () => {
    const id = 'lower-fairing' as const;
    const node = bike.objects[id];
    explodeObject(node, id, 1);
    node.rotation.set(0, turnOf(id), 0);
    bike.group.updateMatrixWorld(true);
    const points = meshes(node).flatMap((mesh) => surfacePoints(mesh, 0.05));
    for (const [width, height] of [
      [1024, 768],
      [1280, 720],
      [1440, 900],
      [1920, 1080],
    ] as const) {
      const camera = cameraOf(shots.keys[id], width / height);
      const seen = points.map((point) => point.clone().project(camera));
      const xs = seen.map(({ x }) => ((x + 1) / 2) * width - SHIFT);
      const ys = seen.map(({ y }) => ((1 - y) / 2) * height);
      const where = `${String(width)}×${String(height)}`;
      expect(smallest(xs), where).toBeGreaterThan(margin);
      expect(-smallest(xs.map((x) => -x)), where).toBeLessThan(width - listReserve - margin);
      expect(smallest(ys), where).toBeGreaterThan(margin);
      expect(-smallest(ys.map((y) => -y)), where).toBeLessThan(height - margin);
    }
    /* The openings face the camera by at least a third of their width. */
    const { position } = cameraOf(shots.keys[id], 1920 / 1080);
    const ahead = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), turnOf(id));
    const towards = position.clone().sub(node.getWorldPosition(new Vector3())).normalize();
    expect(ahead.dot(towards)).toBeGreaterThan(1 / 3);
    explodeObject(node, id, 0);
    node.rotation.set(0, 0, 0);
    bike.group.updateMatrixWorld(true);
    expect(visibleShare(id, 400)).toBeGreaterThan(0.25);
  });

  it('keeps the callout of the footpegs off the exhaust header behind them (step 26)', () => {
    /* The header hangs left of the dot; a dot right of the middle opens its label to the right. */
    const id = 'footpegs' as const;
    const node = bike.objects[id];
    const { anchor } = shapeOf(node, id);
    explodeObject(node, id, 1);
    bike.group.updateMatrixWorld(true);
    const dot = node.localToWorld(anchor.clone());
    explodeObject(node, id, 0);
    bike.group.updateMatrixWorld(true);
    for (const aspect of [1024 / 768, 1440 / 900, 1920 / 1080]) {
      expect(dot.clone().project(cameraOf(shots.keys[id], aspect)).x).toBeGreaterThan(0.005);
    }
  });

  it('puts the dots of the bar and its controls on the parts, not between their two sides', () => {
    for (const id of ['handlebar', 'controls'] as const) {
      const node = bike.objects[id];
      const dot = node.localToWorld(shapeOf(node, id).anchor.clone());
      expect(dot.z, id).toBeGreaterThan(0.1);
      const camera = cameraOf(shots.keys[id], 1920 / 1080);
      explodeObject(node, id, 1);
      bike.group.updateMatrixWorld(true);
      const lifted = node.localToWorld(shapeOf(node, id).anchor.clone());
      const from = camera.position;
      const ray = new Raycaster(from, lifted.clone().sub(from).normalize());
      const [hit] = ray.intersectObject(node, true);
      const distance = from.distanceTo(lifted);
      explodeObject(node, id, 0);
      bike.group.updateMatrixWorld(true);
      expect(Math.abs((hit?.distance ?? Infinity) - distance), id).toBeLessThan(0.04);
    }
  });

  it('frames each part off the bike in the free part of the frame, beside the parts list', () => {
    for (const [width, height] of [
      [1440, 900],
      [1920, 1080],
    ] as const) {
      const free = width - listReserve;
      for (const [id, key] of KEYS) {
        const node = bike.objects[id];
        explodeObject(node, id, 1);
        node.rotation.set(0, turnOf(id), 0);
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
