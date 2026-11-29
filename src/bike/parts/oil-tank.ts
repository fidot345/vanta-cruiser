import { Group, Vector3, type Matrix4 } from 'three';
import { OIL_TANK_DIMENSIONS } from '../../config/bike.ts';
import {
  alignY,
  buttonBoltGeometry,
  densify,
  instanced,
  mesh,
  placement,
  revolve,
  roundedPolygon,
  sideSlab,
  smoothPath,
  sweep,
  vec,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Horseshoe oil tank under the seat (dry-sump lubrication): its gloss side faces with the
 * copper stripe along the lower edge and two screws each are the side panels seen in the
 * photo; behind them the two lobes, the bridge round the back of the shock, the filler
 * neck with its dipstick cap and the feed and return hoses down to the engine. Bike space.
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
  for (const side of [1, -1]) {
    const center = side * (c.z + c.thickness / 2);
    const face = mesh('oil-tank-panel', panel, materials.paint, group);
    face.position.z = center;
    const body = mesh('oil-tank-lobe', lobe, materials.gloss, group);
    body.position.z = side * (c.z - d.lobe.halfDepth);
    const outer = center + side * (c.thickness / 2);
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
  instanced('oil-tank-bolts', buttonBoltGeometry(), materials.darkChrome, bolts, group);

  mesh(
    'oil-tank-bridge',
    sideSlab(roundedPolygon(d.bridge.outline, d.bridge.corner), d.bridge.halfDepth, d.bridge.bevel),
    materials.gloss,
    group,
  );

  const neck = mesh('oil-tank-filler', revolve(d.filler.profile, 'y'), materials.darkChrome, group);
  neck.position.copy(vec(d.filler.at));
  alignY(neck, vec(d.filler.axis));

  const fitting = revolve(d.hoses.fitting, 'y', { segments: 6 });
  for (const path of [d.hoses.feed, d.hoses.return]) {
    const points = smoothPath(path.map(vec), 200);
    mesh(
      'oil-tank-hose',
      sweep(points, { radius: d.hoses.radius, radial: 10 }),
      materials.grip,
      group,
    );
    const [first, second] = points;
    if (first !== undefined && second !== undefined) {
      const end = mesh('oil-tank-fitting', fitting, materials.darkChrome, group);
      end.position.copy(first);
      alignY(end, second.clone().sub(first));
    }
  }
  return group;
}
