import { Group, Vector3, type Matrix4 } from 'three';
import { FRAME_DIMENSIONS, TYRES } from '../../config/bike.ts';
import {
  hexBoltGeometry,
  hullOfCircles,
  instanced,
  mesh,
  placement,
  sideSlab,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { fenderGeometry } from '../shared/fender.ts';

/**
 * Short bobbed rear fender from the photo with its kicked-up tail, carried by gloss fender
 * struts on both sides with three bolts each. Modelled in bike space.
 */
export function createFenderRear(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'fender-rear';
  const fender = mesh(
    'fender-rear-shell',
    fenderGeometry(FRAME_DIMENSIONS.rearFender, TYRES.rear),
    materials.paint,
    group,
  );
  fender.position.copy(LAYOUT.rearAxle);

  const s = FRAME_DIMENSIONS.fenderStrut;
  const strut = sideSlab(hullOfCircles(s.circles), s.thickness / 2, s.thickness * 0.4);
  const bolts: Matrix4[] = [];
  for (const side of [1, -1]) {
    const plate = mesh('fender-rear-strut', strut, materials.gloss, group);
    plate.position.z = side * (s.z + s.thickness / 2);
    for (const [x, y] of s.bolts) {
      bolts.push(
        placement(new Vector3(x, y, side * (s.z + s.thickness)), new Vector3(0, 0, side), 0.016),
      );
    }
  }
  instanced('fender-rear-strut-bolts', hexBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
