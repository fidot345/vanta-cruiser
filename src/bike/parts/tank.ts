import { CatmullRomCurve3, CylinderGeometry, Group, Vector3, type Matrix4 } from 'three';
import { TANK_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  alignY,
  bandProfile,
  buttonBoltGeometry,
  degToRad,
  hexBoltGeometry,
  instanced,
  mesh,
  placement,
  revolve,
  roundedRect,
  sideSlab,
  surfaceStrip,
  type LoftSurface,
  type StripSample,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { TANK_TOP, tankLoft } from '../shared/tank.ts';

const d = TANK_DIMENSIONS;

/** Length fraction of the loft whose section centre is at `x` (tank frame). */
function uAtX(surface: LoftSurface, x: number): number {
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 40; k += 1) {
    const mid = (lo + hi) / 2;
    if (surface.centerAt(mid).x > x) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/** Point of the underside at length fraction `u` and offset `z` across (z ≥ 0). */
function undersideAt(surface: LoftSurface, u: number, z: number): Vector3 {
  let lo = -Math.PI / 2;
  let hi = 0;
  for (let k = 0; k < 40; k += 1) {
    const mid = (lo + hi) / 2;
    if (surface.pointAt(u, mid).z < z) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return surface.pointAt(u, (lo + hi) / 2);
}

/** Samples along a curve of [length fraction, section angle in degrees] keys. */
function crescent(
  surface: LoftSurface,
  keys: readonly Pair[],
  side: 1 | -1,
  samples: number,
  shift: number,
): { point: Vector3; normal: Vector3; t: number }[] {
  const curve = new CatmullRomCurve3(
    keys.map(([u, angle]) => new Vector3(u + shift, angle, 0)),
    false,
    'centripetal',
  );
  return curve.getPoints(samples).map(({ x: u, y: angle }, index) => {
    const sectionAngle = side > 0 ? degToRad(angle) : Math.PI - degToRad(angle);
    return {
      point: surface.pointAt(u, sectionAngle),
      normal: surface.normalAt(u, sectionAngle),
      t: index / samples,
    };
  });
}

/** Copper edge on one flank: flat-topped, swelling a little to the middle. */
function stripeSamples(surface: LoftSurface, side: 1 | -1): StripSample[] {
  const s = d.stripe;
  return crescent(surface, s.keys, side, s.samples, 0).map(({ point, normal, t }) => {
    const swell = Math.sin(Math.PI * t) ** 0.5;
    return {
      point,
      normal,
      halfWidth: s.endHalfWidth + (s.maxHalfWidth - s.endHalfWidth) * swell,
      height: s.height * (0.4 + 0.6 * swell),
    };
  });
}

/** Paint pinstripe alongside the copper edge, a little further back. */
function pinstripeSamples(surface: LoftSurface, side: 1 | -1): StripSample[] {
  const p = d.pinstripe;
  return crescent(surface, d.stripe.keys, side, d.stripe.samples, p.offset)
    .filter(({ t }) => t >= p.from && t <= p.to)
    .map(({ point, normal, t }) => {
      const tip = Math.min(1, Math.min(t - p.from, p.to - t) / 0.04);
      return { point, normal, halfWidth: p.halfWidth * (0.3 + 0.7 * tip), height: p.height };
    });
}

/** Strip along a constant section angle between two length fractions. */
function lineSamples(
  surface: LoftSurface,
  angle: number,
  from: number,
  to: number,
  count: number,
  halfWidth: number,
  height: number,
): StripSample[] {
  const result: StripSample[] = [];
  for (let k = 0; k <= count; k += 1) {
    const u = from + ((to - from) * k) / count;
    const taper = Math.min(1, Math.min(k, count - k) / 3);
    result.push({
      point: surface.pointAt(u, angle),
      normal: surface.normalAt(u, angle),
      halfWidth: halfWidth * (0.35 + 0.65 * taper),
      height: height * (0.35 + 0.65 * taper),
    });
  }
  return result;
}

/** Console strip along the top centre line with rounded ends. */
function consoleSamples(surface: LoftSurface): StripSample[] {
  const c = d.console;
  const result: StripSample[] = [];
  for (let i = 0; i <= c.samples; i += 1) {
    const t = i / c.samples;
    const u = c.from + (c.to - c.from) * t;
    const round = Math.sqrt(Math.min(1, t / 0.05, (1 - t) / 0.05));
    result.push({
      point: surface.pointAt(u, TANK_TOP),
      normal: surface.normalAt(u, TANK_TOP),
      halfWidth: (c.frontHalfWidth + (c.rearHalfWidth - c.frontHalfWidth) * t) * round,
      height: c.height * Math.max(round, 0.2),
    });
  }
  return result;
}

/** Ring standing on the tank top at `u`, raised by `lift` along the surface normal. */
function topRing(
  name: string,
  surface: LoftSurface,
  u: number,
  lift: number,
  profile: readonly Pair[],
  materials: BikeMaterials,
  parent: Group,
): void {
  const ring = mesh(name, revolve(profile, 'y', { segments: 56 }), materials.darkChrome, parent);
  const normal = surface.normalAt(u, TANK_TOP);
  ring.position.copy(surface.pointAt(u, TANK_TOP)).addScaledVector(normal, lift);
  alignY(ring, normal);
}

/**
 * Mounting brackets at the base: the U-bracket under the nose (tabs either side of the
 * tunnel) and the tail tab, each with a through bolt, nuts and rubber grommets.
 */
function mounts(surface: LoftSurface, materials: BikeMaterials, parent: Group): void {
  const m = d.mounts;
  const across = new Vector3(0, 0, 1);
  const nuts: Matrix4[] = [];
  const grommets: Matrix4[] = [];
  const bolts: Matrix4[] = [];
  for (const [name, spec, sides] of [
    ['front', m.front, [1, -1]],
    ['rear', m.rear, [0]],
  ] as const) {
    const u = uAtX(surface, spec.x);
    let boltY = 0;
    for (const side of sides) {
      const top = undersideAt(surface, u, Math.abs(side) * spec.z);
      const height = spec.drop + 0.008;
      const tab = mesh(
        `tank-mount-${name}`,
        sideSlab(
          roundedRect(spec.length, height, spec.length * 0.42, spec.x, top.y - height / 2 + 0.008),
          spec.thickness / 2,
          0.0012,
          side * spec.z,
        ),
        materials.deepGloss,
        parent,
      );
      tab.castShadow = true;
      boltY = top.y - spec.drop + spec.length * 0.42;
    }
    const outer = sides.length > 1 ? spec.z + spec.thickness / 2 : spec.thickness / 2;
    for (const side of [1, -1]) {
      const face = new Vector3(spec.x, boltY, side * outer);
      grommets.push(placement(face, across.clone().multiplyScalar(side)));
      nuts.push(
        placement(
          face.clone().setZ(side * (outer + m.grommet.length)),
          across.clone().multiplyScalar(side),
          m.nutSize,
        ),
      );
    }
    bolts.push(
      placement(
        new Vector3(spec.x, boltY, 0),
        across,
        new Vector3(1, (outer + m.grommet.length + 0.006) * 2, 1),
      ),
    );
  }
  instanced(
    'tank-mount-grommets',
    new CylinderGeometry(m.grommet.radius, m.grommet.radius * 0.92, m.grommet.length, 20).translate(
      0,
      m.grommet.length / 2,
      0,
    ),
    materials.grip,
    grommets,
    parent,
  );
  instanced('tank-mount-nuts', hexBoltGeometry(), materials.darkChrome, nuts, parent);
  instanced(
    'tank-mount-bolts',
    new CylinderGeometry(m.boltRadius, m.boltRadius, 1, 12),
    materials.steel,
    bolts,
    parent,
  );
}

/**
 * Teardrop tank lofted from superellipse sections, as in the photo: tall blunt nose, top
 * falling to the seat, deep convex flanks over a crisp lower edge with its seam lip, frame
 * tunnel underneath. Gloss lacquer with clear coat; a thin copper edge inlaid in each flank
 * behind the nose with a paint pinstripe alongside, the weld seam along the spine, the
 * console strip with its screws, a collar round the filler neck and a cup round the gauge
 * (the gauge and the filler cap are objects of their own), mounting brackets at the base.
 * Origin: bottom of the nose; the tank runs back along -x.
 */
export function createTank(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'tank';
  const body = tankLoft();
  mesh('tank-shell', body.geometry, materials.paint, group);

  const s = d.stripe;
  for (const [side, label] of [
    [1, 'right'],
    [-1, 'left'],
  ] as const) {
    mesh(
      `tank-stripe-${label}`,
      surfaceStrip(stripeSamples(body, side), s.exponent, 9),
      materials.copper,
      group,
    );
    mesh(
      `tank-pinstripe-${label}`,
      surfaceStrip(pinstripeSamples(body, side), 4, 5),
      materials.copper,
      group,
    );
    const lower = d.lowerSeam;
    const angle = side > 0 ? degToRad(lower.angleDeg) : Math.PI - degToRad(lower.angleDeg);
    mesh(
      `tank-lower-seam-${label}`,
      surfaceStrip(
        lineSamples(
          body,
          angle,
          lower.from,
          lower.to,
          lower.samples,
          lower.halfWidth,
          lower.height,
        ),
        2,
        7,
      ),
      materials.paint,
      group,
    );
  }

  const seam = d.spineSeam;
  for (const [from, to] of seam.runs) {
    mesh(
      'tank-spine-seam',
      surfaceStrip(
        lineSamples(body, TANK_TOP, from, to, seam.samples, seam.halfWidth, seam.height),
        2,
        7,
      ),
      materials.paint,
      group,
    );
  }

  mesh('tank-console', surfaceStrip(consoleSamples(body), 6, 13), materials.gloss, group);
  const screws: Matrix4[] = d.consoleScrews.at.flatMap((u) => {
    const point = body.pointAt(u, TANK_TOP);
    const normal = body.normalAt(u, TANK_TOP);
    const t = (u - d.console.from) / (d.console.to - d.console.from);
    const halfWidth =
      d.console.frontHalfWidth + (d.console.rearHalfWidth - d.console.frontHalfWidth) * t;
    return [1, -1].map((side) =>
      placement(
        point
          .clone()
          .addScaledVector(normal, d.console.height)
          .add(new Vector3(0, 0, side * halfWidth * d.consoleScrews.spread)),
        normal,
        d.consoleScrews.size,
      ),
    );
  });
  instanced('tank-console-screws', buttonBoltGeometry(), materials.darkChrome, screws, group);

  const collar = d.fillerCollar;
  topRing(
    'tank-filler-collar',
    body,
    d.cap.at,
    0,
    bandProfile(collar.inner, collar.outer, -collar.sink, collar.height),
    materials,
    group,
  );
  const cup = d.gaugeCup;
  topRing(
    'tank-gauge-cup',
    body,
    d.gauge.at,
    d.console.height,
    bandProfile(cup.inner, cup.outer, -0.002, cup.height),
    materials,
    group,
  );

  mounts(body, materials, group);
  return group;
}
