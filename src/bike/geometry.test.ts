import { Box3, ShapeUtils, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { Circle } from '../config/bike.ts';
import {
  crown,
  crownNormal,
  denseSlab,
  roundedHullPlate,
  roundedRect,
  shellBetween,
  sweep,
  type HeightField,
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
});

describe('crown', () => {
  const height: HeightField = (x, y) => 0.4 * x * x - 0.1 * y + 0.02;

  it('gives the normal of a sloped plane exactly', () => {
    const plane: HeightField = (x, y) => 0.3 * x - 0.2 * y;
    const normal = crownNormal(plane, 0.05, -0.02);
    expect(normal.toArray().map((v) => Number(v.toFixed(6)))).toEqual(
      new Vector3(-0.3, 0.2, 1)
        .normalize()
        .toArray()
        .map((v) => Number(v.toFixed(6))),
    );
  });

  it('lifts every point by the field and turns the faces with the bent surface', () => {
    const flat = denseSlab(panel(), HALF_DEPTH, EDGE, STEP);
    const before = flat.getAttribute('position').clone();
    const beforeNormals = flat.getAttribute('normal').clone();
    const bent = crown(flat, height);
    const position = bent.getAttribute('position');
    const normal = bent.getAttribute('normal');
    for (let i = 0; i < position.count; i += 1) {
      const x = before.getX(i);
      const y = before.getY(i);
      expect(position.getX(i)).toBe(x);
      expect(position.getY(i)).toBe(y);
      expect(position.getZ(i)).toBeCloseTo(before.getZ(i) + height(x, y), 6);
      const was = new Vector3().fromBufferAttribute(beforeNormals, i);
      const now = new Vector3().fromBufferAttribute(normal, i);
      if (Math.abs(was.z) > 0.999) {
        /* Front and back faces: the surface normal, out of each face. */
        expect(now.angleTo(crownNormal(height, x, y).multiplyScalar(was.z))).toBeLessThan(1e-4);
      } else if (Math.abs(was.z) < 1e-6) {
        /* A wall across the plane stays a wall. */
        expect(now.angleTo(was)).toBeLessThan(1e-6);
      }
    }
  });

  it('keeps the set normals on the bent triangles', () => {
    const bent = crown(denseSlab(panel(), HALF_DEPTH, EDGE, STEP), height);
    const front = triangles(bent).filter(({ n }) => n.every((normal) => normal.z > 0.9));
    expect(front.length).toBeGreaterThan(0);
    for (const { p, n } of front) {
      const [a, b, c] = p;
      if (a === undefined || b === undefined || c === undefined) {
        continue;
      }
      const geometric = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const set = n.reduce((sum, normal) => sum.add(normal), new Vector3()).normalize();
      expect(geometric.angleTo(set)).toBeLessThan(0.02);
    }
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
