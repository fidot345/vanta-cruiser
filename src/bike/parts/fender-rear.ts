import { Group, Vector3, type Matrix4 } from 'three';
import { FRAME_DIMENSIONS } from '../../config/bike.ts';
import {
  hexBoltGeometry,
  instanced,
  mesh,
  placement,
  roundedPolygon,
  sideSlab,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { rearFenderGeometry } from '../shared/fender.ts';

/**
 * Short bobbed rear fender from the photo, wider than the tyre and raised over it: a box
 * section with a gently arched crown, crisp shoulders, straight side skirts and a rolled
 * bead along the lower edges, the tail kicked up. Carried by gloss fender struts on both
 * sides with three bolts each. Modelled in bike space.
 */
export function createFenderRear(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'fender-rear';
  const fender = mesh('fender-rear-shell', rearFenderGeometry(), materials.paint, group);
  fender.position.copy(LAYOUT.rearAxle);

  const s = FRAME_DIMENSIONS.fenderStrut;
  const strut = sideSlab(roundedPolygon(s.outline, s.corners), s.thickness / 2, s.bevel);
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
