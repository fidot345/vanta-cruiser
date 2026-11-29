import type { Group } from 'three';
import { TYRES } from '../../config/bike.ts';
import type { BikeMaterials } from '../materials.ts';
import { buildWheel } from '../shared/wheel.ts';

/**
 * Rear wheel: the same 18 in cast wheel and 240/40 R18 tyre as the front; the belt pulley
 * bolted to its left face is part of the belt drive. Origin: rear axle centre.
 */
export function createWheelRear(materials: BikeMaterials): Group {
  return buildWheel('wheel-rear', TYRES.rear, materials);
}
