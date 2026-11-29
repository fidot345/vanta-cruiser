import { Group, Vector3, type Matrix4 } from 'three';
import { ENGINE_DIMENSIONS } from '../../config/bike.ts';
import {
  bandProfile,
  densify,
  framePlacement,
  instanced,
  mesh,
  placement,
  plate,
  revolve,
  roundedRect,
  sweep,
  vec,
  washerBoltGeometry,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const d = ENGINE_DIMENSIONS;

/**
 * Copper pushrod covers on the right, as in the photo: four telescoping tubes with
 * collars from the lifter block over the cam cover up to the base of each head, rubber
 * seals where they telescope and at the collar edges, and the gloss lifter cover they
 * stand on, on its gasket, held by two screws with washers. Origin: crankshaft centre.
 */
export function createPushrodCovers(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'pushrod-covers';
  const { camEnd, headEnds, camSpread, radius, collarRadius, lifterCover, seals } = d.pushrods;
  const sealTransforms: Matrix4[] = [];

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
      const along = top.clone().sub(bottom);
      for (const t of seals.at) {
        sealTransforms.push(
          framePlacement(bottom.clone().addScaledVector(along, t), along, new Vector3(0, 0, 1)),
        );
      }
    });
  }
  instanced(
    'engine-pushrod-seals',
    revolve(bandProfile(radius * 0.9, seals.radius, -seals.width / 2, seals.width / 2), 'y', {
      segments: 16,
    }),
    materials.grip,
    sealTransforms,
    group,
  );

  /* Lifter cover: rounded block the four tubes rise from, on a gasket, two screws. */
  const g = d.gasket;
  const baseY = camEnd[1] - lifterCover.height + lifterCover.overlap;
  const gasket = mesh(
    'engine-lifter-gasket',
    plate(
      roundedRect(
        lifterCover.length + g.proud * 2,
        lifterCover.depth + g.proud * 2,
        lifterCover.corner + g.proud,
      ),
      g.thickness,
    ),
    materials.matte,
    group,
  );
  gasket.position.set(camEnd[0], baseY, camEnd[2]);
  const cover = mesh(
    'engine-lifter-cover',
    plate(
      roundedRect(lifterCover.length, lifterCover.depth, lifterCover.corner),
      lifterCover.height - g.thickness,
      lifterCover.bevel,
    ),
    materials.gloss,
    group,
  );
  cover.position.set(camEnd[0], baseY + g.thickness, camEnd[2]);
  const screwY = baseY + lifterCover.height - 0.0012;
  const screws = lifterCover.screws.map((dx) =>
    placement(
      new Vector3(camEnd[0] + dx, screwY, camEnd[2] + lifterCover.depth * 0.22),
      new Vector3(0, 1, 0),
      lifterCover.screwSize,
    ),
  );
  instanced('engine-lifter-screws', washerBoltGeometry(), materials.darkChrome, screws, group);
  return group;
}
