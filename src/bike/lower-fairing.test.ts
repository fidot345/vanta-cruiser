import {
  Box3,
  DoubleSide,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Raycaster,
  Vector3,
  type BufferGeometry,
} from 'three';
import { describe, expect, it } from 'vitest';
import { turnAngle } from '../animation/disassembly.ts';
import {
  amountTrack,
  buildScrollPlan,
  buildTrackTimeline,
  orbitOfView,
} from '../animation/timeline.ts';
import {
  BIKE_MATERIAL_CONFIG,
  BIKE_REFLECTIONS,
  LOWER_FAIRING_DIMENSIONS,
} from '../config/bike.ts';
import { CAMERA_CONFIG } from '../config/camera.ts';
import { DISASSEMBLY_CONFIG, type PartTurn, type ScrollPlan } from '../config/disassembly.ts';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { OBJECT_SPECS } from '../data/specs.ts';
import { explodeObject } from './assembly.ts';
import { createBike } from './bike.ts';
import { LAYOUT } from './layout.ts';
import { OBJECT_IDS, type ObjectId } from './object-ids.ts';
import { fairingReach } from './shared/lower-fairing.ts';
import {
  insideOut,
  meshes,
  openEdges,
  smallest,
  splitNormals,
  surfacePoints,
  TEST_COLORS,
  worldBox,
} from './test-utils.ts';

const FAIRING = 'lower-fairing' satisfies ObjectId;
const d = LOWER_FAIRING_DIMENSIONS;

/** Corners, edges and faces of a skin with coincident vertices welded: V − E + F. */
function eulerNumber(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const ids = new Map<string, number>();
  const corner = (k: number): number => {
    const i = geometry.index?.getX(k) ?? k;
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((value) => Math.round(value * 1e6))
      .join();
    const id = ids.get(key) ?? ids.size;
    ids.set(key, id);
    return id;
  };
  const edges = new Set<string>();
  const count = geometry.index?.count ?? position.count;
  for (let t = 0; t < count; t += 3) {
    const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      edges.add(from < to ? `${String(from)}-${String(to)}` : `${String(to)}-${String(from)}`);
    }
  }
  return ids.size - edges.size + count / 3;
}

describe('lower fairing after the photo (session 31k)', () => {
  const bike = createBike(TEST_COLORS);
  bike.group.updateMatrixWorld(true);
  const node = bike.objects[FAIRING];
  const part = (name: string): Mesh => {
    const found = meshes(node).find((mesh) => mesh.name === name);
    if (found === undefined) {
      throw new Error(`${name} missing`);
    }
    return found;
  };
  const shell = part('lower-fairing-shell');
  const pockets = part('lower-fairing-pockets');
  const mounts = part('lower-fairing-mounts');

  it('stands in front of the engine, from under the tank to below the pegs, to its callout', () => {
    const box = new Box3().setFromObject(shell, true);
    expect(box.max.y).toBeGreaterThan(0.6);
    expect(box.max.y).toBeLessThan(LAYOUT.tankNose.y);
    expect(box.min.y).toBeLessThan(worldBox(bike.objects.footpegs).min.y);
    expect(box.max.x).toBeGreaterThan(worldBox(bike.objects['engine-block']).max.x);
    expect(box.max.z).toBeCloseTo(-box.min.z, 4);
    const size = box.getSize(new Vector3());
    /* Rounded to the centimetre, as the callout gives them. */
    const [tall, wide] = [size.y, size.z].map((value) => String(Math.round(value * 100) * 10));
    expect(OBJECT_SPECS[FAIRING].facts).toContain(`${tall ?? ''} mm tall, ${wide ?? ''} mm wide`);
  });

  it('is one hollow body, not flat plates: narrow at the top, wider and deeper below', () => {
    const at = (y: number): { width: number; depth: number } => {
      const box = new Box3().setFromPoints(
        surfacePoints(shell, 0.05).filter((point) => Math.abs(point.y - y) < 0.02),
      );
      return { width: box.max.z - box.min.z, depth: box.max.x - box.min.x };
    };
    expect(at(0.2).width).toBeGreaterThan(at(0.58).width * 1.35);
    expect(at(0.2).depth).toBeGreaterThan(at(0.58).depth * 3);
  });

  it('is closed and drawn from the outside, with four openings through the shell', () => {
    for (const mesh of meshes(node)) {
      expect(insideOut(mesh), mesh.name).toBe(null);
    }
    expect(openEdges(shell.geometry)).toBe(0);
    expect(openEdges(pockets.geometry)).toBe(0);
    expect(splitNormals(shell.geometry)).toBe(0);
    /* A closed skin with g holes through it: V − E + F = 2 − 2g. */
    expect(eulerNumber(shell.geometry)).toBe(2 - 2 * 4);
  });

  it('shows dark pockets through the openings, between the keel, the cross bar and the corners', () => {
    const ahead = (y: number, z: number): string | undefined => {
      const ray = new Raycaster(new Vector3(1, y, z), new Vector3(-1, 0, 0));
      return ray.intersectObject(node, true)[0]?.object.name;
    };
    for (const side of [1, -1]) {
      for (const y of [0.34, 0.45, 0.54]) {
        expect(ahead(y, side * 0.045), `upper at ${String(y)}`).toBe(pockets.name);
      }
      for (const y of [0.15, 0.2, 0.25]) {
        expect(ahead(y, side * 0.05), `lower at ${String(y)}`).toBe(pockets.name);
      }
      expect(ahead(0.29, side * 0.05), 'cross bar').toBe(shell.name);
    }
    for (const y of [0.12, 0.27, 0.42, 0.6]) {
      expect(ahead(y, 0), `keel at ${String(y)}`).toBe(shell.name);
    }
    expect(pockets.material).toBe(bike.materials.matte);
    /* The openings take most of the front: over half its width and four fifths of its height. */
    const { upper, lower } = d.openings;
    const { corner } = fairingReach(0.4);
    expect((corner - upper.keel[0] - upper.corner[0]) / corner).toBeGreaterThan(0.5);
    const open = upper.corner[2] - upper.corner[1] + (lower.corner[2] - lower.corner[1]);
    expect(open / (d.top - d.bottom)).toBeGreaterThan(0.7);
  });

  it('polishes the shell with its own gloss coat, and only the shell', () => {
    const { fairingShell, deepGloss, paint } = bike.materials;
    const users = meshes(bike.group).filter((mesh) => mesh.material === fairingShell);
    expect(users).toEqual([shell]);
    const { roughness, clearcoatRoughness } = BIKE_MATERIAL_CONFIG.fairingShell;
    expect(fairingShell.roughness).toBe(roughness);
    expect(fairingShell.clearcoatRoughness).toBe(clearcoatRoughness);
    expect(fairingShell.clearcoat).toBe(1);
    expect(roughness).toBeLessThan(Math.min(paint.roughness, deepGloss.roughness));
    expect(clearcoatRoughness).toBeLessThan(paint.clearcoatRoughness);
    expect(BIKE_REFLECTIONS.fairingShell).toBeGreaterThan(BIKE_REFLECTIONS.deepGloss);
    expect(BIKE_REFLECTIONS.fairingShell).toBeLessThan(BIKE_REFLECTIONS.paint);
  });

  it('mirrors the studio panels to the hero camera in part: gloss, not an even grey plate', () => {
    /* The shell is sampled over its triangles, weighted by how large they look from the camera;
       a sample counts when its mirror ray from the clear coat meets a softbox (the environment
       is looked up by direction from the origin). */
    const view = CAMERA_CONFIG.views.threeQuarter;
    const eye = new Vector3(view.position.x, view.position.y, view.position.z);
    const material = new MeshBasicMaterial({ side: DoubleSide });
    const panels = LIGHTING_CONFIG.environment.softboxes.map((box) => {
      const panel = new Mesh(new PlaneGeometry(...box.size), material);
      panel.position.set(...box.position);
      panel.lookAt(...box.aim);
      panel.updateMatrixWorld(true);
      return panel;
    });
    const position = shell.geometry.getAttribute('position');
    const normal = shell.geometry.getAttribute('normal');
    const normalMatrix = new Matrix3().getNormalMatrix(shell.matrixWorld);
    const index = shell.geometry.index;
    const corners = [0, 1, 2].map(() => new Vector3());
    const mirror = new Raycaster();
    let seen = 0;
    let lit = 0;
    for (let t = 0; t < (index?.count ?? position.count); t += 3) {
      const n = new Vector3();
      corners.forEach((corner, k) => {
        const i = index?.getX(t + k) ?? t + k;
        corner.fromBufferAttribute(position, i).applyMatrix4(shell.matrixWorld);
        n.add(new Vector3().fromBufferAttribute(normal, i));
      });
      const [a, b, c] = corners;
      if (a === undefined || b === undefined || c === undefined) {
        continue;
      }
      n.applyMatrix3(normalMatrix).normalize();
      const area = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
      const look = a.clone().add(b).add(c).divideScalar(3).sub(eye);
      const distance = look.length();
      look.normalize();
      const towards = -look.dot(n);
      if (towards <= 0) {
        continue;
      }
      const weight = (area * towards) / (distance * distance);
      seen += weight;
      mirror.set(new Vector3(), look.addScaledVector(n, 2 * towards));
      lit += mirror.intersectObjects(panels, false).length > 0 ? weight : 0;
    }
    for (const panel of panels) {
      panel.geometry.dispose();
    }
    material.dispose();
    expect(lit / seen).toBeGreaterThan(0.15);
    expect(lit / seen).toBeLessThan(0.5);
  });

  /* Clearances are taken between points of the surfaces about STEP apart: surfaces that cross
     read well under NEAR, so a gap of NEAR or more is a gap. */
  const STEP = 0.006;
  const NEAR = 0.0055;
  const cell = (value: number): number => Math.floor(value / NEAR) + 512;
  const cellKey = (x: number, y: number, z: number): number => (x * 1024 + y) * 1024 + z;

  /** Points of the shell and its pockets in the fairing's frame, by cells of NEAR. */
  const cells = (() => {
    const map = new Map<number, Vector3[]>();
    const toFairing = node.matrixWorld.clone().invert();
    for (const point of [shell, pockets].flatMap((mesh) => surfacePoints(mesh, STEP))) {
      point.applyMatrix4(toFairing);
      const key = cellKey(cell(point.x), cell(point.y), cell(point.z));
      const list = map.get(key);
      if (list === undefined) {
        map.set(key, [point]);
      } else {
        list.push(point);
      }
    }
    return map;
  })();

  /** Distance from a point of the fairing's frame to the fairing, or NEAR if farther. */
  const gapAt = (point: Vector3): number => {
    let least = NEAR;
    const [i, j, k] = [cell(point.x), cell(point.y), cell(point.z)];
    for (let a = i - 1; a <= i + 1; a += 1) {
      for (let b = j - 1; b <= j + 1; b += 1) {
        for (let c = k - 1; c <= k + 1; c += 1) {
          for (const other of cells.get(cellKey(a, b, c)) ?? []) {
            least = Math.min(least, other.distanceTo(point));
          }
        }
      }
    }
    return least;
  };

  /** Every other mesh of the bike: its box and, once needed, its points, in its object's frame. */
  const others = OBJECT_IDS.filter((id) => id !== FAIRING).flatMap((id) => {
    const toObject = bike.objects[id].matrixWorld.clone().invert();
    return meshes(bike.objects[id]).map((mesh) => {
      let points: Vector3[] | null = null;
      return {
        id,
        name: mesh.name,
        box: new Box3().setFromObject(mesh).applyMatrix4(toObject),
        points: (): Vector3[] =>
          (points ??= surfacePoints(mesh, STEP).map((point) => point.applyMatrix4(toObject))),
      };
    });
  });
  const ownBox = new Box3()
    .setFromObject(shell)
    .applyMatrix4(node.matrixWorld.clone().invert())
    .expandByScalar(NEAR);

  /** Names of the meshes nearer to the shell or its pockets than NEAR, as the bike stands now. */
  const touching = (): string[] => {
    bike.group.updateMatrixWorld(true);
    const toFairing = node.matrixWorld.clone().invert();
    const point = new Vector3();
    return others
      .filter(({ id, box, points }) => {
        const matrix = new Matrix4().multiplyMatrices(toFairing, bike.objects[id].matrixWorld);
        return (
          box.clone().applyMatrix4(matrix).intersectsBox(ownBox) &&
          points().some((each) => {
            point.copy(each).applyMatrix4(matrix);
            return ownBox.containsPoint(point) && gapAt(point) < NEAR;
          })
        );
      })
      .map(({ id, name }) => `${id}/${name}`);
  };

  it('touches no wheel, fork, engine, exhaust or any other part on the bike', () => {
    expect(touching()).toEqual([]);
  });

  it('lays its mounts against the outside of the down tubes', () => {
    const tube = meshes(bike.objects.frame).find((mesh) => mesh.name === 'frame-down-tube-right');
    if (tube === undefined) {
      throw new Error('frame-down-tube-right missing');
    }
    const plates = surfacePoints(mounts, STEP).filter(({ z }) => z > 0);
    /* The upright run of the tube beside the plates; behind them it turns back and widens. */
    const beside = new Box3().setFromPoints(plates).expandByVector(new Vector3(0, 0, 0.1));
    const inner = smallest(plates.map(({ z }) => z));
    const outer = -smallest(
      surfacePoints(tube, STEP)
        .filter((point) => beside.containsPoint(point))
        .map(({ z }) => -z),
    );
    expect(inner - outer).toBeGreaterThan(0.0005);
    expect(inner - outer).toBeLessThan(0.002);
  });

  it.each([
    ['full', DISASSEMBLY_CONFIG.full],
    ['reduced', DISASSEMBLY_CONFIG.reduced],
  ] satisfies [string, ScrollPlan][])(
    'passes clear of every part all the way off and back home (%s scroll scene)',
    (_, plan) => {
      const scroll = buildScrollPlan({
        plan,
        hero: orbitOfView(DISASSEMBLY_CONFIG.heroView),
        restFocus: POSTFX_CONFIG.dof,
        overview: DISASSEMBLY_CONFIG.reducedOverview,
      });
      const { timeline, state } = buildTrackTimeline(scroll.tracks);
      const turns: Partial<Record<ObjectId, PartTurn>> = plan.partTurn;
      const pose = (time: number): string => {
        timeline.time(time);
        const amounts = OBJECT_IDS.map((id) => {
          const amount = state[amountTrack(id)];
          const turn = turns[id];
          explodeObject(bike.objects[id], id, amount);
          bike.objects[id].rotation.set(0, turn === undefined ? 0 : turnAngle(turn, amount), 0);
          return amount.toFixed(3);
        });
        return amounts.join();
      };
      const step = scroll.steps.find(({ id }) => id === FAIRING);
      if (step === undefined) {
        throw new Error('no step for the fairing');
      }
      const { reassemblyStart, reassemblyEnd } = scroll.phases;
      const spans = [
        [step.start, step.start + step.length * 2, 24],
        [step.start + step.length * 2, reassemblyStart, 24],
        [reassemblyStart, reassemblyEnd, 60],
      ] as const;
      const checked = new Set<string>();
      for (const [from, to, count] of spans) {
        for (let i = 0; i <= count; i += 1) {
          const time = from + ((to - from) * i) / count;
          const key = pose(time);
          if (!checked.has(key)) {
            checked.add(key);
            expect(touching(), `at ${time.toFixed(2)} screens`).toEqual([]);
          }
        }
      }
      pose(0);
      bike.group.updateMatrixWorld(true);
      expect(checked.size).toBeGreaterThan(60);
    },
    60_000,
  );
});
