import { Box3, PerspectiveCamera, Raycaster, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { explodeObject } from '../bike/assembly.ts';
import { createBike, type Bike } from '../bike/bike.ts';
import type { ObjectId } from '../bike/object-ids.ts';
import { meshes, smallest, surfacePoints, TEST_COLORS } from '../bike/test-utils.ts';
import {
  DISASSEMBLY_CONFIG,
  DISASSEMBLY_LAYERS,
  type OrbitKey,
  type PartTurn,
  type ScrollPlan,
} from '../config/disassembly.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { shapeOf, turnAngle } from './disassembly.ts';
import {
  amountTrack,
  buildScrollPlan,
  buildTrackTimeline,
  orbitOfView,
  type TrackState,
} from './timeline.ts';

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

/** The scroll scene on the bike: its plan, and the camera and the parts at a time of it. */
function sceneOf(variant: 'full' | 'reduced', bike: Bike) {
  const config: ScrollPlan = DISASSEMBLY_CONFIG[variant];
  const plan = buildScrollPlan({
    plan: config,
    hero: orbitOfView(DISASSEMBLY_CONFIG.heroView),
    restFocus: POSTFX_CONFIG.dof,
    overview: DISASSEMBLY_CONFIG.reducedOverview,
  });
  const { timeline, state } = buildTrackTimeline(plan.tracks);
  return {
    plan,
    /** Poses the parts at a time, screens, and returns the state of the tracks. */
    pose: (time: number): TrackState => {
      timeline.time(time);
      for (const { id } of plan.steps) {
        const amount = state[amountTrack(id)];
        const turn = config.partTurn[id];
        explodeObject(bike.objects[id], id, amount);
        bike.objects[id].rotation.set(0, turn === undefined ? 0 : turnAngle(turn, amount), 0);
      }
      bike.group.updateMatrixWorld(true);
      return state;
    },
    camera: (aspect: number): PerspectiveCamera =>
      cameraOf(
        {
          azimuth: state.azimuth,
          elevation: state.elevation,
          distance: state.distance,
          target: { x: state.targetX, y: state.targetY, z: state.targetZ },
          fov: state.fov,
        },
        aspect,
      ),
  };
}

/**
 * Points of each part in its own frame: about `count` of its vertices and its extremes.
 * Instanced details (bolts, ribs) are left out: their vertices need each instance.
 */
function sparsePoints(bike: Bike, count: number): Map<ObjectId, Vector3[]> {
  bike.group.updateMatrixWorld(true);
  return new Map(
    (Object.entries(bike.objects) as [ObjectId, Object3D][]).map(([id, node]) => {
      const plain = meshes(node).filter((mesh) => !('isInstancedMesh' in mesh));
      const all = plain.flatMap((mesh) => {
        const position = mesh.geometry.getAttribute('position');
        return Array.from({ length: position.count }, (_, i) =>
          node.worldToLocal(
            new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld),
          ),
        );
      });
      const stride = Math.max(1, Math.floor(all.length / count));
      const kept = all.filter((_, i) => i % stride === 0);
      for (const axis of ['x', 'y', 'z'] as const) {
        for (const sign of [1, -1]) {
          const furthest = all.reduce((a, b) => (sign * b[axis] > sign * a[axis] ? b : a));
          kept.push(furthest);
        }
      }
      return [id, kept];
    }),
  );
}

/** Left edge of the parts list in a window, CSS pixels (.parts in src/styles/base.css). */
const listLeft = (width: number): number =>
  width - 13.5 * 16 - Math.min(Math.max(1.5 * 16, 0.03 * width), 3.5 * 16);

describe('the camera of the whole scroll scene (session 31g)', () => {
  const bike = createBike(TEST_COLORS);
  const points = sparsePoints(bike, 120);

  it('points every callout at its own part, in sight of the camera of its step', () => {
    const shapes = new Map(
      (Object.keys(bike.objects) as ObjectId[]).map((id) => [id, shapeOf(bike.objects[id], id)]),
    );
    const { plan, pose, camera } = sceneOf('full', bike);
    const raycaster = new Raycaster();
    for (const { id, hold } of plan.steps) {
      pose(hold);
      const from = camera(1440 / 900).position;
      const node = bike.objects[id];
      const dot = node.localToWorld((shapes.get(id)?.anchor ?? new Vector3()).clone());
      raycaster.set(from, dot.sub(from).normalize());
      const [first] = raycaster.intersectObject(bike.group, true);
      let owner: Object3D | null = first?.object ?? null;
      while (owner !== null && owner !== node) {
        owner = owner.parent;
      }
      expect(owner, id).toBe(node);
    }
    pose(0);
  });

  it('never flies through the bike: a metre clear of every part, round the front', () => {
    const { plan, pose, camera } = sceneOf('full', bike);
    const { firstStep, reassemblyEnd } = plan.phases;
    const world = new Vector3();
    let side = 1;
    for (let time = firstStep; time <= reassemblyEnd; time += 0.02) {
      const state = pose(time);
      const { position } = camera(1);
      let nearest = Infinity;
      let front = -Infinity;
      for (const [id, local] of points) {
        for (const point of local) {
          world.copy(point).applyMatrix4(bike.objects[id].matrixWorld);
          nearest = Math.min(nearest, world.distanceToSquared(position));
          front = Math.max(front, world.x);
        }
      }
      const where = `t = ${time.toFixed(2)}`;
      expect(Math.sqrt(nearest), where).toBeGreaterThan(1);
      const now = Math.sign(state.azimuth) || side;
      if (now !== side) {
        /* Changing sides it is ahead of the foremost part. */
        expect(position.x, where).toBeGreaterThan(front);
      }
      side = now;
    }
    pose(0);
  });

  it('keeps the whole bike in the frame and clear of the parts list while it goes together', () => {
    for (const variant of ['full', 'reduced'] as const) {
      const { plan, pose, camera } = sceneOf(variant, bike);
      const { homeStart, homeEnd, reassemblyEnd } = plan.phases;
      const middle = (homeStart + homeEnd) / 2;
      for (let i = 0; i <= 24; i += 1) {
        const time = middle + ((reassemblyEnd - middle) * i) / 24;
        const { hud } = pose(time);
        for (const [width, height] of [
          [1024, 768],
          [1280, 720],
          [1440, 900],
          [1920, 959],
        ] as const) {
          const view = camera(width / height);
          const right = hud > 0.02 ? listLeft(width) : width;
          const where = `${variant}, ${String(width)}×${String(height)}, t = ${time.toFixed(2)}`;
          for (const [id, local] of points) {
            for (const point of local) {
              const at = point.clone().applyMatrix4(bike.objects[id].matrixWorld).project(view);
              const x = ((at.x + 1) / 2) * width - SHIFT * hud;
              const y = ((1 - at.y) / 2) * height;
              if (x < margin || x > right || y < margin || y > height - margin) {
                throw new Error(`${id} at ${x.toFixed(0)}, ${y.toFixed(0)}: ${where}`);
              }
            }
          }
        }
      }
      pose(0);
    }
  });
});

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
