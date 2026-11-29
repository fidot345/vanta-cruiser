import { Group, Vector3, type BufferGeometry } from 'three';
import { HANDLEBAR_DIMENSIONS } from '../../config/bike.ts';
import {
  at,
  densify,
  filletPath,
  hexBoltGeometry,
  instanced,
  mesh,
  mirrorZ,
  mitreEnd,
  placement,
  plate,
  revolve,
  roundedRect,
  sweep,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { BAR_CORNERS } from '../shared/handlebar.ts';

const d = HANDLEBAR_DIMENSIONS;

/** Drops the samples that lie within `clearance` of a mitred end, so the cut has room. */
function clearEnd(points: readonly Vector3[], end: Vector3, clearance: number): Vector3[] {
  return points.filter((point) => point.equals(end) || point.distanceTo(end) > clearance);
}

/**
 * The bar from the photo: a thin 1 in tube in gloss black lacquer. The straight centre
 * section in the riser clamp turns up at tight bottom bends into the uprights; at the top
 * each upright meets the grip section in a sharp welded point (a mitre, no arc), from where
 * the bar runs back to the grip almost level. Three swept tubes meet on the mitre planes.
 */
function barGeometries(): { centre: BufferGeometry; right: BufferGeometry; left: BufferGeometry } {
  const radial = d.barRadial;
  const radius = d.barRadius;
  const bottom = at(BAR_CORNERS, 1);
  const top = at(BAR_CORNERS, 2);
  const end = at(BAR_CORNERS, 3);
  const rise = top.clone().sub(bottom).normalize();
  const reach = end.clone().sub(top).normalize();
  const turn = Math.acos(Math.min(Math.max(rise.dot(reach), -1), 1));
  const clearance = radius * Math.tan(turn / 2) * 1.4 + 0.004;
  const mitreNormal = rise.clone().add(reach).normalize();

  const centre = clearEnd(
    clearEnd(
      densify(filletPath([mirrorZ(top), mirrorZ(bottom), bottom, top], d.bottomBendRadius), 0.012),
      mirrorZ(top),
      clearance,
    ),
    top,
    clearance,
  );
  const centreTube = sweep(centre, { radius, radial });
  mitreEnd(centreTube, 'start', radial, mirrorZ(top), mirrorZ(rise), mirrorZ(mitreNormal));
  mitreEnd(centreTube, 'end', radial, top, rise, mitreNormal);

  const grip = (side: 1 | -1): BufferGeometry => {
    const flip = (point: Vector3): Vector3 => (side > 0 ? point.clone() : mirrorZ(point));
    const path = clearEnd(densify([flip(top), flip(end)], 0.02), flip(top), clearance);
    const tube = sweep(path, { radius, radial });
    mitreEnd(tube, 'start', radial, flip(top), flip(reach), flip(mitreNormal));
    return tube;
  };
  return { centre: centreTube, right: grip(1), left: grip(-1) };
}

/**
 * Pointed 1 in ape-hanger on two risers and a clamp block (gloss black, four clamp bolts).
 * The controls, mirrors and cables are objects of their own.
 * Origin: top of the upper fork clamp on the steering axis; axes are bike axes.
 */
export function createHandlebar(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'handlebar';

  const riserGeometry = revolve(
    [
      [0, 0],
      [d.riser.radius, 0],
      [d.riser.radius, d.riser.height - 0.004],
      [d.riser.radius - 0.004, d.riser.height],
      [0, d.riser.height],
    ],
    'y',
  );
  for (const side of [1, -1]) {
    const riser = mesh('handlebar-riser', riserGeometry, materials.gloss, group);
    riser.position.z = side * d.riser.halfSpacing;
  }

  const clamp = mesh(
    'handlebar-clamp',
    plate(roundedRect(d.clamp.depth, d.clamp.width, d.clamp.corner), d.clamp.height, d.clamp.bevel),
    materials.gloss,
    group,
  );
  clamp.position.y = d.riser.height;
  const boltTransforms = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      placement(
        new Vector3(sx * d.clamp.depth * 0.28, d.riser.height + d.clamp.height, sz * 0.045),
        undefined,
        0.012,
      ),
    ),
  );
  instanced(
    'handlebar-clamp-bolts',
    hexBoltGeometry(),
    materials.darkChrome,
    boltTransforms,
    group,
  );

  const bar = barGeometries();
  mesh('handlebar-bar', bar.centre, materials.lacquer, group);
  mesh('handlebar-bar-right', bar.right, materials.lacquer, group);
  mesh('handlebar-bar-left', bar.left, materials.lacquer, group);
  return group;
}
