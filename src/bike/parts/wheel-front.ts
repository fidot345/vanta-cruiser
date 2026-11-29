import type { Group } from 'three';
import { TYRES } from '../../config/bike.ts';
import type { BikeMaterials } from '../materials.ts';
import { buildWheel } from '../shared/wheel.ts';

/**
 * Front wheel from the photo: 18 in cast wheel, flat gloss black faces, copper inserts
 * under the slotted band, 240/40 R18 tyre. Origin: front axle centre.
 */
export function createWheelFront(materials: BikeMaterials): Group {
  return buildWheel('wheel-front', TYRES.front, materials);
}
