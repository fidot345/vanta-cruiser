import { Shape, ShapeGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import { FRAME_DIMENSIONS, TYRES, type TyreSpec } from '../../config/bike.ts';
import { at, degToRad, lengthFractions, merge, shellBetween, skin } from '../geometry.ts';
import { LAYOUT, tyreSize } from '../layout.ts';
import { tyreSection } from '../tyre.ts';

export type FenderSpec = typeof FRAME_DIMENSIONS.frontFender;

/**
 * Closed fender section [radius, z]: the tyre section offset outwards by the gap (inner
 * face) and by gap + thickness (outer face), cut `drop` below the crown.
 */
function fenderSection(spec: FenderSpec, tyre: TyreSpec): Vector2[] {
  const { points } = tyreSection(tyre);
  const crown = Math.max(...points.map((p) => p.x));
  const offsetLine = (distance: number): Vector2[] =>
    points
      .map((point, i) => {
        const prev = points[Math.max(i - 1, 0)] ?? point;
        const next = points[Math.min(i + 1, points.length - 1)] ?? point;
        const tangent = next.clone().sub(prev).normalize();
        /* Outward normal of a profile running left to right over the crown. */
        const normal = new Vector2(tangent.y, -tangent.x);
        return point.clone().addScaledVector(normal, distance);
      })
      .filter((point) => point.x >= crown - spec.drop)
      .filter((_, i, list) => i % 2 === 0 || i === list.length - 1);
  const outer = offsetLine(spec.gap + spec.thickness);
  const inner = offsetLine(spec.gap).reverse();
  return [...outer, ...inner];
}

/**
 * Fender shell: the closed section swept around the axle over the arc, with a kicked-up
 * tail and flat end caps. Built in axle space (z across the wheel).
 */
export function fenderGeometry(spec: FenderSpec, tyre: TyreSpec): BufferGeometry {
  const section = fenderSection(spec, tyre);
  const kickFrom = spec.toDeg - spec.kickDeg;
  const radiusAt = (deg: number): number => {
    const t = Math.min(Math.max((deg - kickFrom) / spec.kickDeg, 0), 1);
    return spec.kick * t * t * (3 - 2 * t);
  };
  const place = (point: Vector2, deg: number): Vector3 => {
    const angle = (deg * Math.PI) / 180;
    const r = point.x + radiusAt(deg);
    return new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, point.y);
  };
  const rings: Vector3[][] = [];
  for (let k = 0; k <= spec.steps; k += 1) {
    const deg = spec.fromDeg + ((spec.toDeg - spec.fromDeg) * k) / spec.steps;
    rings.push(section.map((point) => place(point, deg)));
  }
  const shell = skin(rings);

  const caps = [spec.fromDeg, spec.toDeg].map((deg, index) => {
    const cap = new ShapeGeometry(new Shape(section));
    const position = cap.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      const p = place(new Vector2(position.getX(i), position.getY(i)), deg);
      position.setXYZ(i, p.x, p.y, p.z);
    }
    if (index === 0) {
      cap.setIndex([...(cap.index?.array ?? [])].reverse());
    }
    cap.deleteAttribute('normal');
    cap.computeVertexNormals();
    return cap;
  });
  const merged = merge([shell, ...caps]);
  merged.computeVertexNormals();
  return merged;
}

/* ------------------------------------------------------------------------------------------
 * Rear fender: a round shell with its own section (see FRAME_DIMENSIONS.rearFender).
 * ---------------------------------------------------------------------------------------- */

const rear = FRAME_DIMENSIONS.rearFender;
/** Outer radius of the shell over the crown centre. */
const crownOuter = tyreSize(TYRES.rear).outerRadius + rear.crownGap + rear.thickness;
/** Points of the section it is cut from, before it is spaced out evenly. */
const DOME_SAMPLES = 240;

/** Outer radius of the shell at an offset across the wheel: a superellipse dome. */
function domeRadius(z: number): number {
  const across = Math.min(Math.abs(z) / rear.halfWidth, 1);
  return crownOuter - rear.depth * (1 - (1 - across ** rear.exponent) ** (1 / rear.exponent));
}

/** Outer section [z, radius] from the left edge over the crown to the right, cut `edge` deep. */
function domeSection(edge: number): Vector2[] {
  const e = 2 / rear.exponent;
  const from = Math.asin(Math.min(1 - edge / rear.depth, 1) ** (1 / e));
  return Array.from({ length: DOME_SAMPLES }, (_, k) => {
    const angle = Math.PI - from - (k / (DOME_SAMPLES - 1)) * (Math.PI - 2 * from);
    const cos = Math.cos(angle);
    return new Vector2(
      rear.halfWidth * Math.sign(cos) * Math.abs(cos) ** e,
      crownOuter - rear.depth * (1 - Math.abs(Math.sin(angle)) ** e),
    );
  });
}

/** A ring of the shell round the axle: points of the outer face with their normals. */
interface FenderRing {
  points: Vector3[];
  normals: Vector3[];
}

/**
 * The outer face at an angle round the axle, `count` points from the left edge to the right,
 * `inset` in from the edge. The sides grow shallower towards the tail, where they sweep in
 * along a quarter ellipse.
 */
function rearRing(deg: number, inset: number, count: number): FenderRing {
  const t = Math.min(Math.max((deg - rear.fromDeg) / (rear.toDeg - rear.fromDeg), 0), 1);
  const dense = domeSection(rear.edge.front + (rear.edge.rear - rear.edge.front) * t);
  const fractions = lengthFractions(dense);
  const half =
    dense.reduce((sum, p, i) => sum + (i > 0 ? p.distanceTo(at(dense, i - 1)) : 0), 0) / 2;
  const tip = rear.toDeg - (inset / crownOuter) * (180 / Math.PI);
  const round = rear.toDeg - rear.tailRoundDeg;
  const into = Math.min(Math.max((deg - round) / (tip - round), 0), 1);
  const share = rear.tailWidth + (1 - rear.tailWidth) * Math.sqrt(1 - into * into);
  const reach = (share * (half - inset)) / half / 2;
  const angle = degToRad(deg);
  const place = (z: number, radius: number): Vector3 =>
    new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, z);
  const points: Vector3[] = [];
  const normals: Vector3[] = [];
  let k = 1;
  for (let j = 0; j < count; j += 1) {
    const f = 0.5 + reach * ((2 * j) / (count - 1) - 1);
    while (k < dense.length - 1 && at(fractions, k) < f) {
      k += 1;
    }
    const a = at(dense, k - 1);
    const b = at(dense, k);
    const s = (f - at(fractions, k - 1)) / (at(fractions, k) - at(fractions, k - 1));
    const point = a.clone().lerp(b, s);
    const along = b.clone().sub(a).normalize();
    points.push(place(point.x, point.y));
    /* Across the section the normal leans [-along.y, along.x]. */
    normals.push(place(-along.y, along.x));
  }
  return { points, normals };
}

/** Angles of the rings: even along the arc, closing up where the tail rounds off. */
function ringAngles(tip: number): number[] {
  const round = rear.toDeg - rear.tailRoundDeg;
  const straight = Math.round(rear.steps * 0.65);
  return Array.from({ length: rear.steps + 1 }, (_, k) => {
    if (k <= straight) {
      return rear.fromDeg + ((round - rear.fromDeg) * k) / straight;
    }
    const s = (k - straight) / (rear.steps - straight);
    return round + (tip - round) * Math.sin((s * Math.PI) / 2);
  });
}

/** Rear fender shell in axle space (z across the wheel). */
export function rearFenderGeometry(): BufferGeometry {
  const rings = ringAngles(rear.toDeg).map((deg) => rearRing(deg, 0, rear.across + 1));
  return shellBetween(
    rings.map((ring) => ring.points),
    rings.map((ring) =>
      ring.points.map((p, j) => p.clone().addScaledVector(at(ring.normals, j), -rear.thickness)),
    ),
  );
}

/**
 * Line along the edge of the rear fender, `inset` in from it (axle space): from the front of
 * the right side back round the tail to the front of the left, with the surface normals.
 */
export function rearFenderRim(inset: number): { point: Vector3; normal: Vector3 }[] {
  const tip = rear.toDeg - (inset / crownOuter) * (180 / Math.PI);
  const rings = ringAngles(tip).map((deg) => rearRing(deg, inset, 13));
  const side = (j: number) =>
    rings.map((ring) => ({ point: at(ring.points, j), normal: at(ring.normals, j) }));
  const last = at(rings, -1);
  const tail = last.points
    .map((point, j) => ({ point, normal: at(last.normals, j) }))
    .slice(1, -1)
    .reverse();
  return [...side(-1), ...tail, ...side(0).reverse()];
}

/**
 * Height (bike space) of the rear fender's outer face over the point (x, z), or null where
 * the fender is not under it. The seat pan is moulded to this surface.
 */
export function rearFenderTop(x: number, z: number): number | null {
  const axle = LAYOUT.rearAxle;
  if (Math.abs(z) > rear.halfWidth) {
    return null;
  }
  const radius = domeRadius(z);
  const dx = x - axle.x;
  if (Math.abs(dx) >= radius) {
    return null;
  }
  const dy = Math.sqrt(radius * radius - dx * dx);
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return deg < rear.fromDeg || deg > rear.toDeg ? null : axle.y + dy;
}
