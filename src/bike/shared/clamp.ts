import { BoxGeometry, Vector3, type BufferGeometry, type Matrix4 } from 'three';
import type { Pair, Triple } from '../../config/bike.ts';
import {
  at,
  bandProfile,
  framePlacement,
  merge,
  pathLength,
  revolve,
  smoothPath,
  sweep,
} from '../geometry.ts';

/**
 * Band clamp round a pipe or hose, built along +y and centred on the origin: a chamfered
 * band of the given inner radius and width, with the screw housing (or bolt lug) standing
 * out on +x. Instanced with framePlacement.
 */
export function bandClampGeometry(
  radius: number,
  width: number,
  band: number,
  housing: Triple,
): BufferGeometry {
  const ring = revolve(bandProfile(radius, radius + band, -width / 2, width / 2), 'y', {
    segments: 32,
  });
  const [length, height, depth] = housing;
  const block = new BoxGeometry(length, height, depth);
  block.translate(radius + band + length / 2 - band, 0, 0);
  return merge([ring, block]);
}

/**
 * Hose fitting along +y from the origin (the port face): a hex nut, then the barbed nipple
 * the hose is pushed over. `radius` is the hose radius.
 */
export function fittingGeometry(radius: number): BufferGeometry {
  const hex = revolve(bandProfile(0, radius * 1.45, 0, radius * 1.3), 'y', { segments: 6 });
  const nipple: Pair[] = [
    [0, radius * 1.3],
    [radius * 0.82, radius * 1.3],
    [radius * 0.82, radius * 1.8],
    [radius * 0.98, radius * 2.1],
    [radius * 0.8, radius * 2.6],
    [radius * 0.8, radius * 3.2],
    [0, radius * 3.2],
  ];
  return merge([hex, revolve(nipple, 'y', { segments: 12 })]);
}

/** Collected instance transforms of hose ends, filled by `hose` and drawn once per module. */
export interface HoseParts {
  fittings: Matrix4[];
  clamps: Matrix4[];
}

/**
 * Rubber hose along a smooth path through `points`: returns its swept geometry and adds a
 * fitting at each end (on the port face, pointing into the hose) and a clamp `clampAt`
 * metres in from each end to `parts`.
 */
export function hose(
  points: readonly Vector3[],
  radius: number,
  clampAt: number,
  parts: HoseParts,
  outward: Vector3 = new Vector3(0, 0, 1),
): BufferGeometry {
  const path = smoothPath(points, 160);
  const length = pathLength(path);
  const ends = [
    { point: at(path, 0), next: at(path, 1) },
    { point: at(path, -1), next: at(path, -2) },
  ];
  for (const { point, next } of ends) {
    const into = next.clone().sub(point).normalize();
    parts.fittings.push(
      framePlacement(point.clone().addScaledVector(into, -radius * 1.3), into, outward),
    );
    parts.clamps.push(
      framePlacement(
        point.clone().addScaledVector(into, Math.min(clampAt, length / 3)),
        into,
        outward,
      ),
    );
  }
  return sweep(path, { radius, radial: 12 });
}
