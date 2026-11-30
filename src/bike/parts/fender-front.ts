import { BoxGeometry, Group, Matrix4, Quaternion, Vector3 } from 'three';
import { FORK_DIMENSIONS, FRAME_DIMENSIONS, TYRES } from '../../config/bike.ts';
import { hexBoltGeometry, instanced, mesh, placement } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { fenderGeometry } from '../shared/fender.ts';

/**
 * Short front fender from the photo, hugging the 240 mm tyre in gloss black clear coat,
 * with the mounting blocks that tie its sides to the inner faces of both fork sliders and
 * the bolts through the sliders into them.
 * Origin: front axle centre.
 */
export function createFenderFront(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'fender-front';
  mesh(
    'fender-front-shell',
    fenderGeometry(FRAME_DIMENSIONS.frontFender, TYRES.front),
    materials.paint,
    group,
  );

  const b = FRAME_DIMENSIONS.frontFenderMounts;
  const along = LAYOUT.steeringUp;
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along);
  const mounts: Matrix4[] = b.along.flatMap((distance) =>
    [1, -1].map((side) =>
      new Matrix4().compose(
        along
          .clone()
          .multiplyScalar(distance)
          .setZ(side * b.z),
        turn,
        new Vector3(b.size[0], b.size[1], b.size[2]),
      ),
    ),
  );
  instanced('fender-front-mounts', new BoxGeometry(1, 1, 1), materials.gloss, mounts, group);
  /* A bolt through each slider into its mount, the hex head on the outer face of the leg. */
  const sliderRadius = Math.max(...FORK_DIMENSIONS.sliderProfile.map(([radius]) => radius));
  const legOuter = FORK_DIMENSIONS.legHalfSpacing + sliderRadius;
  const bolts = b.along.flatMap((distance) =>
    [1, -1].map((side) =>
      placement(
        along
          .clone()
          .multiplyScalar(distance)
          .setZ(side * legOuter),
        new Vector3(0, 0, side),
        FRAME_DIMENSIONS.frontFenderBolts.size,
      ),
    ),
  );
  instanced('fender-front-bolts', hexBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
