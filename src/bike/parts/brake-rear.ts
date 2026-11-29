import type { Group } from 'three';
import { BRAKE_DIMENSIONS } from '../../config/bike.ts';
import type { BikeMaterials } from '../materials.ts';
import { buildBrake } from '../shared/brake.ts';

/** Rear brake: 292 mm floating disc and caliper on the right side. Origin: rear axle centre. */
export function createBrakeRear(materials: BikeMaterials): Group {
  return buildBrake('brake-rear', BRAKE_DIMENSIONS.rear, materials);
}
