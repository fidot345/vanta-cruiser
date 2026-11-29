import { Group, Vector3, type Matrix4 } from 'three';
import { OIL_TANK_DIMENSIONS } from '../../config/bike.ts';
import { bandClampGeometry, fittingGeometry, hose, type HoseParts } from '../shared/clamp.ts';
import {
  alignY,
  densify,
  instanced,
  mesh,
  placement,
  revolve,
  roundedPolygon,
  sideSlab,
  sweep,
  vec,
  washerBoltGeometry,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Horseshoe oil tank under the seat (dry-sump lubrication): its gloss side faces with the
 * copper stripe along the lower edge and two screws with washers each are the side panels
 * seen in the photo, each on a gasket on its lobe; behind them the two lobes, the bridge
 * round the back of the shock, the filler neck with its dipstick cap and the feed and
 * return hoses down to the engine, with fittings and clamps at both ends. Bike space.
 */
export function createOilTank(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'oil-tank';
  const d = OIL_TANK_DIMENSIONS;
  const c = d.panel;

  const panel = sideSlab(roundedPolygon(c.outline, c.corner), c.thickness / 2, c.bevel);
  const lobe = sideSlab(
    roundedPolygon(d.lobe.outline, d.lobe.corner),
    d.lobe.halfDepth,
    d.lobe.bevel,
  );
  const bolts: Matrix4[] = [];
  /* The panel sits on a gasket on the lobe; the gasket shows as a dark seam round it. */
  const g = d.gasket;
  const gasket = sideSlab(roundedPolygon(c.outline, c.corner), g.thickness / 2);
  for (const side of [1, -1]) {
    const seal = mesh('oil-tank-gasket', gasket, materials.matte, group);
    seal.position.z = side * (c.z + g.thickness / 2);
    const face = mesh('oil-tank-panel', panel, materials.paint, group);
    face.position.z = side * (c.z + g.thickness + c.thickness / 2);
    const body = mesh('oil-tank-lobe', lobe, materials.gloss, group);
    body.position.z = side * (c.z - d.lobe.halfDepth);
    const outer = side * (c.z + g.thickness + c.thickness);
    mesh(
      'oil-tank-stripe',
      sweep(
        densify(
          [
            new Vector3(c.stripe.from[0], c.stripe.from[1], outer),
            new Vector3(c.stripe.to[0], c.stripe.to[1], outer),
          ],
          0.02,
        ),
        {
          radius: c.stripe.radius,
          radiusB: c.stripe.radius * 0.45,
          normalHint: new Vector3(0, 1, 0),
          radial: 10,
          caps: true,
        },
      ),
      materials.copper,
      group,
    );
    for (const [x, y] of c.bolts) {
      bolts.push(placement(new Vector3(x, y, outer), new Vector3(0, 0, side), 0.014));
    }
  }
  instanced('oil-tank-bolts', washerBoltGeometry(), materials.darkChrome, bolts, group);

  mesh(
    'oil-tank-bridge',
    sideSlab(roundedPolygon(d.bridge.outline, d.bridge.corner), d.bridge.halfDepth, d.bridge.bevel),
    materials.gloss,
    group,
  );

  const neck = mesh('oil-tank-filler', revolve(d.filler.profile, 'y'), materials.darkChrome, group);
  neck.position.copy(vec(d.filler.at));
  alignY(neck, vec(d.filler.axis));

  /* Feed and return hoses with fittings at both ends and a clamp near each end. */
  const h = d.hoses;
  const parts: HoseParts = { fittings: [], clamps: [] };
  for (const path of [h.feed, h.return]) {
    mesh('oil-tank-hose', hose(path.map(vec), h.radius, h.clampAt, parts), materials.grip, group);
  }
  instanced(
    'oil-tank-fittings',
    fittingGeometry(h.radius),
    materials.darkChrome,
    parts.fittings,
    group,
  );
  instanced(
    'oil-tank-hose-clamps',
    bandClampGeometry(h.radius, h.clamp.width, h.clamp.band, h.clamp.housing),
    materials.steel,
    parts.clamps,
    group,
  );
  return group;
}
