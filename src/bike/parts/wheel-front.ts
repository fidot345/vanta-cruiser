import type { Group } from 'three';
import { TYRES } from '../../config/bike.ts';
import type { BikeMaterials } from '../materials.ts';
import { buildWheel } from '../shared/wheel.ts';

/**
 * Front wheel from the photo: 18 in cast wheel, copper inserts under the slotted band,
 * 240/40 R18 tyre. Its faces are machined dark metal (WHEEL_FACE_DETAIL): a bright lip, a hub
 * flange with lightening holes and socket-head bolts and a turned centre boss on both, cast
 * ribs on the right one (the brake disc sits on the left). Origin: front axle centre.
 */
export function createWheelFront(materials: BikeMaterials): Group {
  return buildWheel('wheel-front', TYRES.front, materials, true);
}
