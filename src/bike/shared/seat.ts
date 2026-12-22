import { SEAT_DIMENSIONS } from '../../config/bike.ts';
import { loft, loftSurface, type Loft, type LoftOptions, type LoftSurface } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import { rearFenderTop } from './fender.ts';

/** Fender top under a point of the seat frame (origin at the seat low point). */
function fenderUnder(x: number, z: number): number | null {
  const height = rearFenderTop(x + LAYOUT.seatLow.x, z);
  return height === null ? null : height - LAYOUT.seatLow.y;
}

const options: LoftOptions = {
  topExponent: SEAT_DIMENSIONS.topExponent,
  bottomExponent: SEAT_DIMENSIONS.bottomExponent,
  rest: { height: fenderUnder, blend: SEAT_DIMENSIONS.restBlend },
  panTuck: SEAT_DIMENSIONS.panTuck,
  rings: SEAT_DIMENSIONS.rings,
  around: SEAT_DIMENSIONS.around,
};

/** The seat cushion with its surface; the pan is moulded to the rear fender top. */
export function seatLoft(): Loft {
  return loft(SEAT_DIMENSIONS.stations, options);
}

/** The seat surface only (seat frame: origin at the lowest point of the seat top). */
export function seatSurface(): LoftSurface {
  return loftSurface(SEAT_DIMENSIONS.stations, options);
}
