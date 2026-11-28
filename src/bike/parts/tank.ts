import { CatmullRomCurve3, Group, Vector3 } from 'three';
import { BIKE_DETAIL, TANK_DIMENSIONS } from '../../config/bike.ts';
import { degToRad, loft, mesh, revolve, tube } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Teardrop fat-bob tank lofted from superellipse sections, with the frame tunnel underneath,
 * a thin copper pin stripe on both flanks and a centred filler cap.
 * Origin: bottom of the nose; the tank runs back along -x.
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
  mesh('tank-shell', body.geometry, materials.glossBlack, group);

  /* The stripe follows the surface: keys are [length fraction, section angle]. */
  const keys = new CatmullRomCurve3(
    dims.stripe.keys.map(([u, angle]) => new Vector3(u, angle, 0)),
    false,
    'centripetal',
  );
  const samples = BIKE_DETAIL.profileSamples;
  for (const side of [1, -1]) {
    const points = keys.getPoints(samples).map(({ x: u, y: angle }) => {
      const sectionAngle = side > 0 ? degToRad(angle) : Math.PI - degToRad(angle);
      const surface = body.pointAt(u, sectionAngle);
      const outward = surface.clone().sub(body.centerAt(u)).normalize();
      return surface.addScaledVector(outward, dims.stripe.lift);
    });
    mesh(
      side > 0 ? 'tank-stripe-right' : 'tank-stripe-left',
      tube(points, dims.stripe.radius),
      materials.copper,
      group,
    );
  }

  const cap = mesh('tank-cap', revolve(dims.cap.profile, 'y'), materials.matteBlack, group);
  cap.position.copy(body.pointAt(dims.cap.at, Math.PI / 2));
  return group;
}
