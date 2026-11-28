import { CatmullRomCurve3, CircleGeometry, Group, Vector3 } from 'three';
import { TANK_DIMENSIONS } from '../../config/bike.ts';
import {
  alignY,
  degToRad,
  loft,
  mesh,
  revolve,
  surfaceStrip,
  type Loft,
  type StripSample,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const TOP = Math.PI / 2;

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
      point: body.pointAt(u, TOP),
      normal: body.normalAt(u, TOP),
      halfWidth: (c.frontHalfWidth + (c.rearHalfWidth - c.frontHalfWidth) * t) * round,
      height: c.height * Math.max(round, 0.2),
    });
  }
  return result;
}

/**
 * Teardrop tank lofted from superellipse sections, as in the photo: tall blunt nose, top
 * falling to the seat, frame tunnel underneath. Gloss lacquer with clear coat, a copper
 * crescent inlaid in each flank behind the nose, a filler cap and a console with a round
 * gauge on top. Origin: bottom of the nose; the tank runs back along -x.
 */
export function createTank(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'tank';
  const dims = TANK_DIMENSIONS;

  const body = loft(dims.stations, {
    topExponent: dims.topExponent,
    bottomExponent: dims.bottomExponent,
    tunnelDepth: dims.tunnelDepth,
  });
  mesh('tank-shell', body.geometry, materials.paint, group);

  mesh('tank-stripe-right', surfaceStrip(stripeSamples(body, 1)), materials.copper, group);
  mesh('tank-stripe-left', surfaceStrip(stripeSamples(body, -1)), materials.copper, group);

  const cap = mesh('tank-cap', revolve(dims.cap.profile, 'y'), materials.darkChrome, group);
  cap.position.copy(body.pointAt(dims.cap.at, TOP));
  alignY(cap, body.normalAt(dims.cap.at, TOP));

  mesh('tank-console', surfaceStrip(consoleSamples(body), 6, 13), materials.gloss, group);

  const gauge = new Group();
  gauge.name = 'tank-gauge';
  const consoleTop = dims.console.height;
  gauge.position
    .copy(body.pointAt(dims.gauge.at, TOP))
    .addScaledVector(body.normalAt(dims.gauge.at, TOP), consoleTop);
  alignY(gauge, body.normalAt(dims.gauge.at, TOP));
  mesh('tank-gauge-bezel', revolve(dims.gauge.bezelProfile, 'y'), materials.darkChrome, gauge);
  const face = mesh(
    'tank-gauge-face',
    new CircleGeometry(dims.gauge.faceRadius, 40),
    materials.satin,
    gauge,
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.002;
  const glass = mesh(
    'tank-gauge-glass',
    new CircleGeometry(dims.gauge.faceRadius, 40),
    materials.glass,
    gauge,
  );
  glass.rotation.x = -Math.PI / 2;
  glass.position.y = dims.gauge.glassHeight;
  group.add(gauge);
  return group;
}
