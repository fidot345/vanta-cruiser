import { Quaternion, Vector3 } from 'three';
import { HANDLEBAR_DIMENSIONS, type Triple } from '../../config/bike.ts';
import { at, mirrorZ, vec } from '../geometry.ts';

/**
 * Handlebar layout shared by the bar, the controls, the mirrors and the cables. Handlebar
 * frame: origin at the top of the upper fork clamp on the steering axis; bike axes.
 */

const d = HANDLEBAR_DIMENSIONS;

/** Centre of the riser clamp block, where the bar's straight centre section runs. */
export const BAR_CLAMP_CENTER = new Vector3(0, d.riser.height + d.clamp.height / 2, 0);

/** Right-hand bar corners: centre, bottom bend, pointed top corner, bar end. */
export const BAR_CORNERS: readonly Vector3[] = d.barCorners.map((point) =>
  vec(point).add(BAR_CLAMP_CENTER),
);

export interface HandlebarSide {
  side: 1 | -1;
  /** Bottom bend, pointed top corner and bar end on this side. */
  bottom: Vector3;
  top: Vector3;
  barEnd: Vector3;
  /** Unit vector along the grip section, outwards to the bar end. */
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
  const bottom = flip(at(BAR_CORNERS, 1));
  const top = flip(at(BAR_CORNERS, 2));
  const barEnd = flip(at(BAR_CORNERS, 3));
  const along = barEnd.clone().sub(top).normalize();
  const gripStart = barEnd.clone().addScaledVector(along, -d.grip.length);
  const housingEnd = gripStart.clone().addScaledVector(along, -0.003);
  const housingStart = housingEnd.clone().addScaledVector(along, -d.switchHousing.length);
  const perchCenter = housingStart.clone().addScaledVector(along, -d.perch.length / 2);
  const outward = new Vector3(along.x, 0, along.z).normalize();
  const quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 0, side), outward);
  const local = (point: Triple): Vector3 => new Vector3(point[0], point[1], point[2] * side);
  const toFrame = (point: Triple): Vector3 =>
    local(point).applyQuaternion(quaternion).add(perchCenter);
  return {
    side,
    bottom,
    top,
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
