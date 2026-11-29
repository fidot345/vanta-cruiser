import { Group, Vector3 } from 'three';
import { ENGINE_DIMENSIONS } from '../../config/bike.ts';
import { densify, mesh, plate, roundedRect, sweep, vec } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const d = ENGINE_DIMENSIONS;

/**
 * Copper pushrod covers on the right, as in the photo: four telescoping tubes with
 * collars from the lifter block over the cam cover up to the base of each head, and the
 * gloss lifter cover they stand on. Origin: crankshaft centre.
 */
export function createPushrodCovers(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'pushrod-covers';
  const { camEnd, headEnds, camSpread, radius, collarRadius, lifterCover } = d.pushrods;

  for (const [name, tilt] of [
    ['front', LAYOUT.frontCylinderTilt],
    ['rear', LAYOUT.rearCylinderTilt],
  ] as const) {
    headEnds.forEach((headEnd, index) => {
      const top = LAYOUT.cylinderPoint(tilt, headEnd).sub(LAYOUT.crank);
      const spread = (index === 0 ? 1 : -1) * camSpread;
      const bottom = vec(camEnd).add(new Vector3(spread, 0, 0));
      mesh(
        `engine-pushrod-${name}`,
        sweep(densify([bottom, top], 0.01), {
          radius: (t) => (t < 0.08 || t > 0.9 ? collarRadius : t < 0.5 ? radius * 1.08 : radius),
          radial: 14,
          caps: true,
        }),
        materials.copper,
        group,
      );
    });
  }

  /* Lifter cover: rounded block the four tubes rise from, flat against the case. */
  const cover = mesh(
    'engine-lifter-cover',
    plate(
      roundedRect(lifterCover.length, lifterCover.depth, lifterCover.corner),
      lifterCover.height,
      lifterCover.bevel,
    ),
    materials.gloss,
    group,
  );
  cover.position.set(camEnd[0], camEnd[1] - lifterCover.height + lifterCover.overlap, camEnd[2]);
  return group;
}
