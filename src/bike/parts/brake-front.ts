import type { Group } from 'three';
import { BRAKE_DIMENSIONS } from '../../config/bike.ts';
import type { BikeMaterials } from '../materials.ts';
import { buildBrake } from '../shared/brake.ts';

/**
 * Front brake: 300 mm floating perforated disc and 4-piston caliper on the left side, as
 * the photo shows a clean right face. Origin: front axle centre.
 */
export function createBrakeFront(materials: BikeMaterials): Group {
  return buildBrake('brake-front', BRAKE_DIMENSIONS.front, materials);
}
