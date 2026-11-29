import { TANK_DIMENSIONS } from '../../config/bike.ts';
import { loft, loftSurface, type Loft, type LoftOptions, type LoftSurface } from '../geometry.ts';

/** Top centre line of the tank sections. */
export const TANK_TOP = Math.PI / 2;

const options: LoftOptions = {
  topExponent: TANK_DIMENSIONS.topExponent,
  bottomExponent: TANK_DIMENSIONS.bottomExponent,
  tunnelDepth: TANK_DIMENSIONS.tunnelDepth,
  rings: TANK_DIMENSIONS.rings,
  around: TANK_DIMENSIONS.around,
};

/** The tank shell with its surface (tank frame: nose bottom at the origin, length along -x). */
export function tankLoft(): Loft {
  return loft(TANK_DIMENSIONS.stations, options);
}

/** The tank surface only, for the parts that sit on it (gauge, filler cap). */
export function tankSurface(): LoftSurface {
  return loftSurface(TANK_DIMENSIONS.stations, options);
}
