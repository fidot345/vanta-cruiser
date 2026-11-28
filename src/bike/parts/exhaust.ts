import { Group, type Vector3 } from 'three';
import { EXHAUST_DIMENSIONS, type Pair, type Triple } from '../../config/bike.ts';
import { alignY, mesh, revolve, tube, vec } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

/** Stacked shotgun muffler from `from` to `to`, lathe profile scaled to its length. */
function muffler(
  name: string,
  from: Triple,
  to: Triple,
  materials: BikeMaterials,
  parent: Group,
): Vector3 {
  const start = vec(from);
  const axis = vec(to).sub(start);
  const length = axis.length();
  const profile = EXHAUST_DIMENSIONS.mufflerProfile.map(([radius, along]): Pair => [
    radius,
    along * length,
  ]);
  const body = mesh(name, revolve(profile, 'y'), materials.matteBlack, parent);
  body.position.copy(start);
  alignY(body, axis);
  return start;
}

/**
 * 2-into-2 shotgun exhaust on the right side: front and rear headers sweep down and back
 * into two stacked mufflers that end at the rear axle. Modelled in bike space.
 * Heat shields come in stage 3.
 */
export function createExhaust(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'exhaust';
  const dims = EXHAUST_DIMENSIONS;

  const lowerInlet = muffler(
    'exhaust-muffler-lower',
    dims.lowerMuffler.from,
    dims.lowerMuffler.to,
    materials,
    group,
  );
  const upperInlet = muffler(
    'exhaust-muffler-upper',
    dims.upperMuffler.from,
    dims.upperMuffler.to,
    materials,
    group,
  );

  mesh(
    'exhaust-header-front',
    tube([LAYOUT.frontExhaustPort, ...dims.frontHeader.map(vec), lowerInlet], dims.headerRadius),
    materials.matteBlack,
    group,
  );
  mesh(
    'exhaust-header-rear',
    tube([LAYOUT.rearExhaustPort, ...dims.rearHeader.map(vec), upperInlet], dims.headerRadius),
    materials.matteBlack,
    group,
  );
  return group;
}
