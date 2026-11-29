import { CatmullRomCurve3, Group, Vector3 } from 'three';
import { TANK_DIMENSIONS } from '../../config/bike.ts';
import { degToRad, mesh, surfaceStrip, type Loft, type StripSample } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { TANK_TOP, tankLoft } from '../shared/tank.ts';

/** Copper crescent on one flank: tapered inlay following the tank surface. */
function stripeSamples(body: Loft, side: 1 | -1): StripSample[] {
  const { keys, samples, maxHalfWidth, endHalfWidth, height } = TANK_DIMENSIONS.stripe;
  const curve = new CatmullRomCurve3(
    keys.map(([u, angle]) => new Vector3(u, angle, 0)),
    false,
    'centripetal',
  );
  return curve.getPoints(samples).map(({ x: u, y: angle }, index) => {
    const t = index / samples;
    const swell = Math.sin(Math.PI * t) ** 0.7;
    const sectionAngle = side > 0 ? degToRad(angle) : Math.PI - degToRad(angle);
    return {
      point: body.pointAt(u, sectionAngle),
      normal: body.normalAt(u, sectionAngle),
      halfWidth: endHalfWidth + (maxHalfWidth - endHalfWidth) * swell,
      height: height * (0.3 + 0.7 * swell),
    };
  });
}

/** Console strip along the top centre line with rounded ends. */
function consoleSamples(body: Loft): StripSample[] {
  const c = TANK_DIMENSIONS.console;
  const result: StripSample[] = [];
  for (let i = 0; i <= c.samples; i += 1) {
    const t = i / c.samples;
    const u = c.from + (c.to - c.from) * t;
    const round = Math.sqrt(Math.min(1, t / 0.05, (1 - t) / 0.05));
    result.push({
      point: body.pointAt(u, TANK_TOP),
      normal: body.normalAt(u, TANK_TOP),
      halfWidth: (c.frontHalfWidth + (c.rearHalfWidth - c.frontHalfWidth) * t) * round,
      height: c.height * Math.max(round, 0.2),
    });
  }
  return result;
}

/**
 * Teardrop tank lofted from superellipse sections, as in the photo: tall blunt nose, top
 * falling to the seat, frame tunnel underneath. Gloss lacquer with clear coat, a copper
 * crescent inlaid in each flank behind the nose and the console strip on top (the gauge
 * and the filler cap are objects of their own). Origin: bottom of the nose; the tank runs
 * back along -x.
 */
export function createTank(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'tank';
  const body = tankLoft();
  mesh('tank-shell', body.geometry, materials.paint, group);
  mesh('tank-stripe-right', surfaceStrip(stripeSamples(body, 1)), materials.copper, group);
  mesh('tank-stripe-left', surfaceStrip(stripeSamples(body, -1)), materials.copper, group);
  mesh('tank-console', surfaceStrip(consoleSamples(body), 6, 13), materials.gloss, group);
  return group;
}
