import { Group, Vector3, type Matrix4 } from 'three';
import { FRAME_DIMENSIONS } from '../../config/bike.ts';
import {
  hexBoltGeometry,
  instanced,
  merge,
  mesh,
  placement,
  roundedPolygon,
  sideSlab,
  surfaceStrip,
  sweep,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { rearFenderGeometry, rearFenderRim } from '../shared/fender.ts';

/** Points across the copper line: it is a few pixels wide at most. */
const STRIPE_ACROSS = 5;

/**
 * Rear fender from the photo: a thin gloss shell, round across the wheel and close over the
 * tyre, with a round bobbed tail, a rolled bead round its edge and a copper line inside it.
 * Carried by gloss struts on both sides with two bolts each. Modelled in bike space.
 */
export function createFenderRear(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'fender-rear';
  const d = FRAME_DIMENSIONS.rearFender;
  const bead = sweep(
    rearFenderRim(0).map(({ point, normal }) =>
      point.clone().addScaledVector(normal, -d.thickness / 2),
    ),
    { radius: d.bead.radius, radial: d.bead.radial, caps: true },
  );
  const shell = mesh(
    'fender-rear-shell',
    merge([rearFenderGeometry(), bead]),
    materials.paint,
    group,
  );
  const line = d.stripe;
  const stripe = mesh(
    'fender-rear-stripe',
    surfaceStrip(
      rearFenderRim(line.inset).map(({ point, normal }) => ({
        point,
        normal,
        halfWidth: line.halfWidth,
        height: line.height,
      })),
      2,
      STRIPE_ACROSS,
    ),
    materials.copper,
    group,
  );
  for (const part of [shell, stripe]) {
    part.position.copy(LAYOUT.rearAxle);
  }

  const s = FRAME_DIMENSIONS.fenderStrut;
  const strut = sideSlab(roundedPolygon(s.outline, s.corners), s.thickness / 2, s.bevel);
  const bolts: Matrix4[] = [];
  for (const side of [1, -1]) {
    const plate = mesh('fender-rear-strut', strut, materials.gloss, group);
    plate.position.z = side * (s.z + s.thickness / 2);
    for (const [x, y] of s.bolts) {
      bolts.push(
        placement(
          new Vector3(x, y, side * (s.z + s.thickness)),
          new Vector3(0, 0, side),
          s.boltSize,
        ),
      );
    }
  }
  instanced('fender-rear-strut-bolts', hexBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
