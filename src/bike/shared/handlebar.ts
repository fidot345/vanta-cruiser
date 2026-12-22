import { Quaternion, Vector3 } from 'three';
import { HANDLEBAR_DIMENSIONS, type Triple } from '../../config/bike.ts';
import { densify, filletPath, mirrorZ, pathLength, vec } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';

/**
 * Handlebar layout shared by the bar, the controls and the mirrors. Handlebar frame: origin at
 * the top of the upper fork clamp on the steering axis; bike axes.
 */

const d = HANDLEBAR_DIMENSIONS;

/** Middle of the bar, on its axis between the riser clamps; the risers stand on the raked clamp. */
export const BAR_CLAMP_CENTER = new Vector3()
  .addScaledVector(LAYOUT.steeringForward, d.riser.forward)
  .addScaledVector(LAYOUT.steeringUp, d.riser.height);

const corner = (point: Triple): Vector3 => vec(point).add(BAR_CLAMP_CENTER);

/** Right-hand corners of the bar's axis: the welded points, the bend and the grip's end. */
export const BAR_CORNERS = {
  bottom: corner(d.bar.bottom),
  top: corner(d.bar.top),
  knee: corner(d.bar.knee),
  end: corner(d.bar.end),
} as const;

/** A stretch of the bar: its axis and the tube's radius by length fraction 0..1. */
export interface BarTube {
  path: Vector3[];
  radius: (t: number) => number;
}

export interface HandlebarSide {
  side: 1 | -1;
  /** Welded points, the bend and the grip's end on this side. */
  bottom: Vector3;
  top: Vector3;
  knee: Vector3;
  barEnd: Vector3;
  /** Unit vector along the grip, outwards to the bar end. */
  along: Vector3;
  gripStart: Vector3;
  housingStart: Vector3;
  housingEnd: Vector3;
  perchCenter: Vector3;
  /** Controls frame at the perch centre: x forward, y up, z outwards along the bar. */
  quaternion: Quaternion;
  /** Offset given in the controls frame (z outwards) to the controls' local axes. */
  local: (point: Triple) => Vector3;
  /** Point given in the controls frame to the handlebar frame. */
  toFrame: (point: Triple) => Vector3;
}

export function handlebarSide(side: 1 | -1): HandlebarSide {
  const flip = (point: Vector3): Vector3 => (side > 0 ? point.clone() : mirrorZ(point));
  const bottom = flip(BAR_CORNERS.bottom);
  const top = flip(BAR_CORNERS.top);
  const knee = flip(BAR_CORNERS.knee);
  const barEnd = flip(BAR_CORNERS.end);
  const along = barEnd.clone().sub(knee).normalize();
  const gripStart = barEnd.clone().addScaledVector(along, -d.grip.length);
  const housingEnd = gripStart.clone().addScaledVector(along, -0.003);
  const housingStart = housingEnd.clone().addScaledVector(along, -d.switchHousing.length);
  const perchCenter = housingStart.clone().addScaledVector(along, -d.perch.length / 2);
  const quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 0, side), along);
  const local = (point: Triple): Vector3 => new Vector3(point[0], point[1], point[2] * side);
  const toFrame = (point: Triple): Vector3 =>
    local(point).applyQuaternion(quaternion).add(perchCenter);
  return {
    side,
    bottom,
    top,
    knee,
    barEnd,
    along,
    gripStart,
    housingStart,
    housingEnd,
    perchCenter,
    quaternion,
    local,
    toFrame,
  };
}

const smoothstep = (value: number): number => {
  const t = Math.min(Math.max(value, 0), 1);
  return t * t * (3 - 2 * t);
};

/** Radius of the base section `z` metres off the middle: thin, a shoulder, then the taper. */
function baseRadius(z: number): number {
  const { baseTaper, radius, thinRadius } = d.bar;
  if (z < baseTaper.to) {
    const t = smoothstep((z - baseTaper.to + baseTaper.shoulder) / baseTaper.shoulder);
    return thinRadius + (baseTaper.radius - thinRadius) * t;
  }
  const t = Math.min((z - baseTaper.to) / (baseTaper.from - baseTaper.to), 1);
  return baseTaper.radius + (radius - baseTaper.radius) * t;
}

/** Radius of the grip section `s` metres along it from the top corner. */
export function gripSectionRadius(s: number): number {
  const { gripTaper, radius, thinRadius } = d.bar;
  const t = Math.min(Math.max((s - gripTaper.from) / (gripTaper.to - gripTaper.from), 0), 1);
  /* A cone with softened ends: half straight, half eased. */
  return radius + ((thinRadius - radius) * (t + smoothstep(t))) / 2;
}

/** Distance of the perch centre along the grip section from the top corner. */
export function perchDistance(s: HandlebarSide): number {
  return s.top.distanceTo(s.knee) + s.knee.distanceTo(s.perchCenter);
}

/** Straight base section between the bottom corners, right to left through both clamps. */
export function baseTube(): BarTube {
  const { bottom } = BAR_CORNERS;
  const { baseTaper } = d.bar;
  const shoulder = [0, 0.25, 0.5, 0.75, 1].map((k) => baseTaper.to - baseTaper.shoulder * k);
  const half = [bottom.z, baseTaper.from + 0.004, baseTaper.from - 0.004, ...shoulder];
  const stations = [...half, ...[...half].reverse().map((z) => -z)];
  return {
    path: stations.map((z) => new Vector3(bottom.x, bottom.y, z)),
    radius: (t) => baseRadius(Math.abs(1 - 2 * t) * bottom.z),
  };
}

/** Bowed upright from the bottom corner to the top one, straight at both ends for the mitres. */
export function uprightTube(s: HandlebarSide): BarTube {
  const { bow, bowRadius, radius } = d.bar;
  const control = s.bottom
    .clone()
    .lerp(s.top, 0.5)
    .add(vec([bow[0], bow[1], bow[2] * s.side]));
  return { path: filletPath([s.bottom, control, s.top], bowRadius, 18), radius: () => radius };
}

/** Grip section from the top corner through the bend to the open tube end inside the grip. */
export function gripTube(s: HandlebarSide): BarTube {
  const end = s.barEnd.clone().addScaledVector(s.along, -d.bar.tubeEnd.inset);
  const bend = filletPath([s.top, s.knee, end], d.bar.kneeRadius, 12);
  const length = pathLength(bend);
  /* Rings where the tube bends or tapers; the straight thin run needs none of its own. */
  const straight = length - d.bar.gripTaper.to;
  const path = densify(bend, 0.011).filter(
    (point, i, all) => i === all.length - 1 || point.distanceTo(end) >= straight - 0.011,
  );
  return { path, radius: (t) => gripSectionRadius(t * length) };
}
