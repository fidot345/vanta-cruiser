import { Vector2, Vector3 } from 'three';
import { LOWER_FAIRING_DIMENSIONS } from '../../config/bike.ts';
import { at } from '../geometry.ts';

/**
 * Shape of the lower fairing (LOWER_FAIRING_DIMENSIONS): its outer face as a surface over a
 * flat sheet. On the sheet `u` runs round the body from the keel, positive to the left of the
 * bike, close to the arc length, and `v` runs up it: the height, and past the rolled edges the
 * way round the roll. The part module cuts the shell out of that sheet.
 */

const d = LOWER_FAIRING_DIMENSIONS;

/** Uniform cubic B-spline through the first and the last value, `t` from 0 to 1. */
function spline(values: readonly number[], t: number): number {
  const last = values.length - 1;
  const value = (i: number): number => {
    if (i < 0) {
      return 2 * at(values, 0) - at(values, 1);
    }
    return i > last ? 2 * at(values, last) - at(values, last - 1) : at(values, i);
  };
  const along = Math.min(Math.max(t, 0), 1) * last;
  const i = Math.min(Math.floor(along), last - 1);
  const f = along - i;
  return (
    ((1 - f) ** 3 * value(i - 1) +
      (3 * f ** 3 - 6 * f ** 2 + 4) * value(i) +
      (-3 * f ** 3 + 3 * f ** 2 + 3 * f + 1) * value(i + 1) +
      f ** 3 * value(i + 2)) /
    6
  );
}

/** Corner of a section seen from above: [x, z], how far along it lies, the reach of its round. */
interface SectionCorner {
  point: Vector2;
  along: number;
  reach: number;
}

/** Right half of the section at a height: keel, bowed front, corner, bowed side, rear edge. */
interface Section {
  corners: readonly SectionCorner[];
  /** Distances from the keel to the front corner and to the rear edge. */
  corner: number;
  rear: number;
}

function section(y: number): Section {
  const t = (y - d.bottom) / (d.top - d.bottom);
  const keel = new Vector2(spline(d.keelX, t), 0);
  const corner = new Vector2(spline(d.corner.x, t), spline(d.corner.z, t));
  const rear = new Vector2(spline(d.rear.x, t), spline(d.rear.z, t));
  /* Middle of a face, pushed out of its chord: the face bows by that share of its length. */
  const bowed = (from: Vector2, to: Vector2): Vector2 => {
    const chord = to.clone().sub(from);
    return from
      .clone()
      .addScaledVector(chord, 0.5)
      .add(new Vector2(chord.y, -chord.x).multiplyScalar(d.bow));
  };
  const points = [keel, bowed(keel, corner), corner, bowed(corner, rear), rear];
  let along = 0;
  const corners = points.map((point, i) => {
    along += i > 0 ? point.distanceTo(at(points, i - 1)) : 0;
    return { point, along, reach: 0 };
  });
  const [, front, , side] = corners;
  const reaches = [
    d.keelRound,
    (front?.along ?? 0) * 0.5,
    d.cornerRound,
    ((side?.along ?? 0) - (corners[2]?.along ?? 0)) * 0.5,
    0,
  ];
  return {
    corners: corners.map((each, i) => ({ ...each, reach: at(reaches, i) })),
    corner: at(corners, 2).along,
    rear: along,
  };
}

/** Rounds the turn of a polyline into a parabola `reach` long on either side of the corner. */
function ramp(distance: number, reach: number): number {
  if (distance <= -reach) {
    return 0;
  }
  return distance >= reach ? distance : (distance + reach) ** 2 / (4 * reach);
}

/** Point [x, z] of a section at a distance from the keel (0 or more). */
function sectionPoint({ corners }: Section, along: number): Vector2 {
  const way = (i: number): Vector2 =>
    at(corners, i + 1)
      .point.clone()
      .sub(at(corners, i).point)
      .normalize();
  const first = way(0);
  const keel = at(corners, 0);
  /* The keel turns the mirrored left half into the right one. */
  const point = keel.point
    .clone()
    .addScaledVector(first, along)
    .add(new Vector2(2 * first.x, 0).multiplyScalar(ramp(along, keel.reach) - along));
  for (let i = 1; i < corners.length - 1; i += 1) {
    const { along: from, reach } = at(corners, i);
    point.addScaledVector(way(i).sub(way(i - 1)), ramp(along - from, reach));
  }
  return point;
}

const BOTTOM_REACH = section(d.bottom).rear;

/** Height of the bottom edge at a distance from the keel: it rises towards the rear. */
export function fairingBottom(along: number): number {
  return d.bottom + d.bottomRise * (along / BOTTOM_REACH) ** d.bottomCurve;
}

/** Distances from the keel to the front corner and to the rear edge at a height. */
export function fairingReach(y: number): { corner: number; rear: number } {
  const { corner, rear } = section(y);
  return { corner, rear };
}

/** Distance from the keel to the point of the side that lies at `x`, at a height. */
export function fairingAlong(x: number, y: number): number {
  const half = section(y);
  let [from, to] = [half.corner * 0.5, half.rear * 1.5];
  for (let k = 0; k < 40; k += 1) {
    const middle = (from + to) / 2;
    if (sectionPoint(half, middle).x > x) {
      from = middle;
    } else {
      to = middle;
    }
  }
  return (from + to) / 2;
}

/** How far a rolled edge reaches past its last upright line on the sheet, a quarter turn. */
export const ROLL = (d.roll * Math.PI) / 2;

/** Outer face of the fairing over the sheet, bike space. */
export function fairingFace(u: number, v: number): Vector3 {
  const along = Math.abs(u);
  const low = fairingBottom(along) + d.roll;
  const high = d.top - d.roll;
  const past = Math.min(v < low ? low - v : Math.max(v - high, 0), ROLL);
  const angle = past / d.roll;
  const rise = d.roll * Math.sin(angle);
  const y = v < low ? low - rise : Math.min(v, high) + rise;
  const inset = d.roll * (1 - Math.cos(angle));
  const half = section(y);
  const point = sectionPoint(half, along);
  if (inset > 0) {
    const e = 1e-4;
    const way = sectionPoint(half, along + e)
      .sub(sectionPoint(half, Math.max(along - e, 0)))
      .normalize();
    /* Square to the section, into the body. */
    point.add(new Vector2(-way.y, way.x).multiplyScalar(inset));
  }
  return new Vector3(point.x, y, u > 0 ? -point.y : point.y);
}

/** Share of the full thickness: full round the front, `rearThickness` at the rear edge. */
export function fairingThickness(u: number, v: number): number {
  const { corner, rear } = section(Math.min(Math.max(v, d.bottom), d.top));
  const t = Math.min(Math.max((Math.abs(u) - corner) / (rear - corner), 0), 1);
  return 1 + (d.rearThickness / d.thickness - 1) * t * t * (3 - 2 * t);
}
