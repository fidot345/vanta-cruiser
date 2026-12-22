import { Box3, ShapeUtils, Vector2, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { Circle } from '../config/bike.ts';
import {
  denseSlab,
  roundedHullPlate,
  roundedRect,
  shellBetween,
  surfaceFrame,
  sweep,
  wrap,
  type Surface,
} from './geometry.ts';
import { facing, openEdges, splitNormals } from './test-utils.ts';

/** Test panel: a 200 × 100 mm rounded rectangle with a rounded slot through it. */
const panel = () => {
  const shape = roundedRect(0.2, 0.1, 0.02);
  shape.holes.push(roundedRect(0.03, 0.06, 0.015, 0.05, 0));
  return shape;
};
const STEP = 0.01;
const HALF_DEPTH = 0.003;
const EDGE = 0.002;

const box = (geometry: BufferGeometry): Box3 => {
  geometry.computeBoundingBox();
  return geometry.boundingBox ?? new Box3();
};

/** Corners and normals of every triangle of a geometry. */
function triangles(geometry: BufferGeometry): { p: Vector3[]; n: Vector3[] }[] {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const count = geometry.index?.count ?? position.count;
  const result: { p: Vector3[]; n: Vector3[] }[] = [];
  for (let t = 0; t < count; t += 3) {
    const ids = [0, 1, 2].map((k) => geometry.index?.getX(t + k) ?? t + k);
    result.push({
      p: ids.map((i) => new Vector3().fromBufferAttribute(position, i)),
      n: ids.map((i) => new Vector3().fromBufferAttribute(normal, i)),
    });
  }
  return result;
}

const area = ([a, b, c]: Vector3[]): number =>
  a && b && c ? b.clone().sub(a).cross(c.clone().sub(a)).length() / 2 : 0;

/** Triangles of the front face (all three normals within 1° of `facing`). */
const frontFace = (geometry: BufferGeometry, facing = new Vector3(0, 0, 1)) =>
  triangles(geometry).filter(({ n }) => n.every((normal) => normal.angleTo(facing) < 0.02));

describe('dense slab', () => {
  const geometry = denseSlab(panel(), HALF_DEPTH, EDGE, STEP, 0.01);

  it('keeps the outline and the depth exact', () => {
    const { min, max } = box(geometry);
    expect(min.x).toBeCloseTo(-0.1, 6);
    expect(max.x).toBeCloseTo(0.1, 6);
    expect(min.y).toBeCloseTo(-0.05, 6);
    expect(max.y).toBeCloseTo(0.05, 6);
    expect(min.z).toBeCloseTo(0.01 - HALF_DEPTH, 6);
    expect(max.z).toBeCloseTo(0.01 + HALF_DEPTH, 6);
  });

  it('closes the skin, straight runs and the slot included: every edge on two triangles', () => {
    expect(openEdges(geometry)).toBe(0);
    expect(triangles(geometry).every(({ p }) => area(p) > 1e-12)).toBe(true);
  });

  it('fills the faces on an even grid of the step, round the slot, no long triangles', () => {
    const face = frontFace(geometry);
    const { shape, holes } = panel().extractPoints(64);
    const loops = [shape, ...holes];
    const shapeArea = loops.reduce(
      (sum, loop, i) => sum + (i === 0 ? 1 : -1) * Math.abs(ShapeUtils.area(loop)),
      0,
    );
    const perimeter = loops
      .flatMap((loop) => loop.map((a, i) => a.distanceTo(loop[(i + 1) % loop.length] ?? a)))
      .reduce((sum, length) => sum + length, 0);
    const faceArea = face.reduce((sum, { p }) => sum + area(p), 0);
    /* The face ends where the edge round begins: the shape less a band as wide as the round. */
    expect(faceArea / (shapeArea - perimeter * EDGE)).toBeCloseTo(1, 2);
    const edges = face.flatMap(({ p }) => p.map((a, k) => a.distanceTo(p[(k + 1) % 3] ?? a)));
    expect(Math.max(...edges)).toBeLessThan(STEP * 2);
    expect(face.length).toBeGreaterThan((shapeArea / (STEP * STEP)) * 1.5);
    /* The straight middle of the slot, clear of its round ends. */
    const slot = new Box3(new Vector3(0.035, -0.015, -1), new Vector3(0.065, 0.015, 1));
    const inSlot = face.filter(({ p }) =>
      slot.containsPoint(p.reduce((sum, a) => sum.add(a), new Vector3()).divideScalar(3)),
    );
    expect(inSlot).toEqual([]);
  });

  it('sets the face normals square to the slab and rounds every edge into a smooth wall', () => {
    expect(frontFace(geometry).length).toBe(frontFace(geometry, new Vector3(0, 0, -1)).length);
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < position.count; i += 1) {
      if (Math.abs(position.getZ(i) - 0.01) < 1e-7) {
        expect(Math.abs(normal.getZ(i))).toBeLessThan(1e-6);
      }
    }
    expect(splitNormals(geometry)).toBe(0);
  });

  it('builds the faces on a lattice of its own, still closed', () => {
    /* Columns 4 mm apart on the left half only: a tight bend would run there. */
    const lattice: Vector2[] = [];
    for (let x = -0.09; x < 0; x += 0.004) {
      for (let y = -0.04; y < 0.045; y += STEP) {
        lattice.push(new Vector2(x, y));
      }
    }
    const own = denseSlab(panel(), HALF_DEPTH, EDGE, STEP, 0, 2, lattice);
    expect(openEdges(own)).toBe(0);
    expect(splitNormals(own)).toBe(0);
    const position = own.getAttribute('position');
    const front = new Set<string>();
    for (let i = 0; i < position.count; i += 1) {
      if (position.getZ(i) > HALF_DEPTH - 1e-6) {
        front.add(`${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)}`);
      }
    }
    expect(lattice.filter((p) => !front.has(`${p.x.toFixed(4)},${p.y.toFixed(4)}`))).toEqual([]);
  });
});

describe('wrap', () => {
  const RADIUS = 0.15;
  /** A cylinder about the y axis, u the way round it. */
  const cylinder: Surface = (u, v) =>
    new Vector3(RADIUS * Math.sin(u / RADIUS), v, RADIUS * Math.cos(u / RADIUS));
  const hill: Surface = (u, v) => new Vector3(u, v, 0.4 * u * u - 0.1 * v + 0.02);

  it('gives the normal of a sloped plane exactly', () => {
    const plane: Surface = (u, v) => new Vector3(u, v, 0.3 * u - 0.2 * v);
    const { normal } = surfaceFrame(plane, 0.05, -0.02);
    expect(normal.angleTo(new Vector3(-0.3, 0.2, 1))).toBeLessThan(1e-6);
  });

  it('lays a slab over a cylinder: the faces on two radii, their normals along them', () => {
    const flat = denseSlab(panel(), HALF_DEPTH, EDGE, STEP);
    const before = flat.getAttribute('position').clone();
    const beforeNormals = flat.getAttribute('normal').clone();
    const bent = wrap(flat, cylinder);
    const position = bent.getAttribute('position');
    const normal = bent.getAttribute('normal');
    const radial = new Vector3();
    for (let i = 0; i < position.count; i += 1) {
      const now = new Vector3().fromBufferAttribute(position, i);
      const n = new Vector3().fromBufferAttribute(normal, i);
      const wasZ = beforeNormals.getZ(i);
      expect(Math.hypot(now.x, now.z)).toBeCloseTo(RADIUS + before.getZ(i), 6);
      expect(now.y).toBeCloseTo(before.getY(i), 6);
      radial.set(now.x, 0, now.z).normalize();
      if (Math.abs(wasZ) > 0.999) {
        expect(n.angleTo(radial.multiplyScalar(wasZ))).toBeLessThan(1e-3);
      } else if (Math.abs(wasZ) < 1e-6) {
        /* A wall across the sheet stays a wall. */
        expect(Math.abs(n.dot(radial))).toBeLessThan(1e-3);
      }
    }
    expect(openEdges(bent)).toBe(0);
  });

  it('thins the sheet by the share given at each point', () => {
    const flat = denseSlab(panel(), HALF_DEPTH, EDGE, STEP);
    const before = flat.getAttribute('position').clone();
    const share = (u: number): number => 1 - 4 * (u + 0.1);
    const bent = wrap(flat, cylinder, share);
    const position = bent.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      expect(Math.hypot(position.getX(i), position.getZ(i))).toBeCloseTo(
        RADIUS + before.getZ(i) * share(before.getX(i)),
        6,
      );
    }
  });

  it.each([
    ['a cylinder', cylinder],
    ['a hill', hill],
  ])('keeps the set normals on the bent triangles of %s', (_, surface) => {
    const flat = denseSlab(panel(), HALF_DEPTH, EDGE, STEP);
    const ids = flat.getAttribute('normal').clone();
    const bent = wrap(flat, surface);
    const { index } = bent;
    let faces = 0;
    triangles(bent).forEach(({ p, n }, t) => {
      const [a, b, c] = p;
      const ofFace = [0, 1, 2].every((k) => ids.getZ(index?.getX(t * 3 + k) ?? t * 3 + k) > 0.999);
      if (!ofFace || a === undefined || b === undefined || c === undefined) {
        return;
      }
      faces += 1;
      const geometric = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const set = n.reduce((sum, normal) => sum.add(normal), new Vector3()).normalize();
      /* A flat triangle stands off the bent surface by less than the turn over a grid step. */
      expect(geometric.angleTo(set)).toBeLessThan(STEP / RADIUS);
    });
    expect(faces).toBeGreaterThan(0);
  });
});

describe('sweep', () => {
  /* Session 31c-2: its walls were wound inwards while its normals and caps faced outwards. */
  const bend = [new Vector3(0, 0.2, 0), new Vector3(0, 0, 0), new Vector3(0.1, -0.1, 0.05)];
  const ring = Array.from({ length: 48 }, (_, k) => {
    const angle = (k / 48) * Math.PI * 2;
    return new Vector3(Math.cos(angle) * 0.2, Math.sin(angle) * 0.2, 0);
  });

  it.each([
    ['a round tube', sweep(bend, { radius: 0.01, radial: 16 })],
    ['an oval bar with caps', sweep(bend, { radius: 0.01, radiusB: 0.03, radial: 16, caps: true })],
    ['a tapering lever', sweep(bend, { radius: (t) => 0.02 - 0.015 * t, radial: 12, caps: true })],
    ['a closed belt', sweep(ring, { radius: 0.02, radiusB: 0.004, radial: 12, closed: true })],
  ])('faces outwards: %s', (_, geometry) => {
    const { against, volume } = facing(geometry);
    expect(against).toBe(0);
    expect(volume).toBeGreaterThan(0);
  });
});

describe('rounded hull plate', () => {
  const circles: Circle[] = [
    [0.1, 0.2, 0.06],
    [0.1, -0.2, 0.06],
    [-0.01, 0, 0.05],
  ];
  const thickness = 0.05;
  const top = { inset: 0.01, rise: 0.01 };
  const bottom = { inset: 0.05, rise: 0.04 };
  const geometry = roundedHullPlate(circles, thickness, top, bottom, 10, 96);

  it('keeps the outline of the circles and the thickness', () => {
    const { min, max } = box(geometry);
    expect(min.y).toBeCloseTo(0, 6);
    expect(max.y).toBeCloseTo(thickness, 6);
    expect(max.x).toBeCloseTo(0.16, 3);
    expect(min.x).toBeCloseTo(-0.06, 3);
    /* Shape y maps to -z. */
    expect(max.z).toBeCloseTo(0.26, 3);
    expect(min.z).toBeCloseTo(-0.26, 3);
  });

  it('rounds the top lightly and the underside deep, as asked', () => {
    const position = geometry.getAttribute('position');
    let topReach = -Infinity;
    let bottomReach = -Infinity;
    for (let i = 0; i < position.count; i += 1) {
      if (position.getY(i) > thickness - 1e-6) {
        topReach = Math.max(topReach, position.getX(i));
      }
      if (position.getY(i) < 1e-6) {
        bottomReach = Math.max(bottomReach, position.getX(i));
      }
    }
    expect(0.16 - topReach).toBeCloseTo(top.inset, 3);
    expect(0.16 - bottomReach).toBeCloseTo(bottom.inset, 3);
  });

  it('is one closed, smooth skin: no seam where the two rounds meet the wall', () => {
    expect(openEdges(geometry)).toBe(0);
    expect(splitNormals(geometry)).toBe(0);
    for (const { p, n } of triangles(geometry)) {
      const [a, b, c] = p;
      if (a === undefined || b === undefined || c === undefined || area(p) < 1e-12) {
        continue;
      }
      /* Normals point out of the plate, as the triangles wind. */
      const geometric = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const set = n.reduce((sum, normal) => sum.add(normal), new Vector3()).normalize();
      expect(geometric.dot(set)).toBeGreaterThan(0.5);
    }
  });
});

describe('shell between two grids', () => {
  it('closes a half pipe with its faces outwards and a crisp rim', () => {
    /* Rings along +x, their points from +z over the top to -z. */
    const grid = (radius: number): Vector3[][] =>
      Array.from({ length: 5 }, (_, i) =>
        Array.from({ length: 13 }, (__, j) => {
          const angle = (j / 12) * Math.PI;
          return new Vector3(i * 0.05, Math.sin(angle) * radius, Math.cos(angle) * radius);
        }),
      );
    const shell = shellBetween(grid(0.1), grid(0.09));
    const { against, volume } = facing(shell);
    expect(against).toBe(0);
    /* Half a ring of 10 mm wall, 200 mm long (a little less for the flat facets). */
    const exact = ((Math.PI * (0.1 ** 2 - 0.09 ** 2)) / 2) * 0.2;
    expect(volume).toBeGreaterThan(exact * 0.97);
    expect(volume).toBeLessThan(exact);
    expect(openEdges(shell)).toBe(0);
  });
});
