import { BoxGeometry, Group, Matrix4, Quaternion, Vector3 } from 'three';
import { FRAME_DIMENSIONS, TYRES } from '../../config/bike.ts';
import { instanced, mesh } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { fenderGeometry } from '../shared/fender.ts';

/**
 * Short front fender from the photo, hugging the 240 mm tyre in gloss black clear coat,
 * with the mounting blocks that tie its sides to the inner faces of both fork sliders.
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
  return group;
}
