import { Group } from 'three';
import { SEAT_DIMENSIONS } from '../../config/bike.ts';
import { loft, mesh } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Low solo seat: narrow nose under the tank, deep bucket, wide rear with a raised cantle.
 * Origin: the lowest point of the seat top (seat height). Stitching comes in stage 3.
 */
export function createSeat(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'seat';
  const body = loft(SEAT_DIMENSIONS.stations, {
    topExponent: SEAT_DIMENSIONS.topExponent,
    bottomExponent: SEAT_DIMENSIONS.bottomExponent,
  });
  mesh('seat-cushion', body.geometry, materials.matteBlack, group);
  return group;
}
