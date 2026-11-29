import { BoxGeometry, type BufferGeometry } from 'three';
import type { Triple } from '../../config/bike.ts';
import { bandProfile, merge, revolve } from '../geometry.ts';

/**
 * Band clamp round a pipe, built along +y and centred on the origin: a chamfered band of
 * the given inner radius and width, with the screw housing (or bolt lug) standing out on
 * +x. Instanced by the exhaust modules with framePlacement.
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
