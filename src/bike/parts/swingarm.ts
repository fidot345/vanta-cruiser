import { Group, Vector3 } from 'three';
import { FRAME_DIMENSIONS } from '../../config/bike.ts';
import {
  barProfile,
  hexBoltGeometry,
  hullOfCircles,
  instanced,
  mesh,
  placement,
  revolve,
  sideSlab,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Gloss black swingarm: two tapered side arms from the pivot to the axle junctions, the
 * cross brace in front of the tyre, hex nuts on the pivot shaft and the stop pins of the
 * snail-cam axle adjusters on the arm ends. Modelled in bike space.
 */
export function createSwingarm(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'swingarm';
  const arm = FRAME_DIMENSIONS.swingarm;
  const pivot = LAYOUT.swingarmPivot;
  const rearAxle = LAYOUT.rearAxle;
  const armGeometry = sideSlab(
    hullOfCircles([
      [pivot.x, pivot.y, arm.pivotRadius],
      [rearAxle.x, rearAxle.y, arm.axleRadius],
    ]),
    arm.halfDepth,
    arm.halfDepth / 2,
  );
  for (const side of [1, -1]) {
    const armMesh = mesh('frame-swingarm', armGeometry, materials.gloss, group);
    armMesh.position.z = side * arm.halfSpacing;
  }
  const braceAlong = (arm.braceX - pivot.x) / (rearAxle.x - pivot.x);
  const braceY = pivot.y + braceAlong * (rearAxle.y - pivot.y);
  const brace = mesh(
    'frame-swingarm-brace',
    revolve(barProfile(arm.braceRadius, arm.halfSpacing), 'z'),
    materials.gloss,
    group,
  );
  brace.position.set(arm.braceX, braceY, 0);

  /* Pivot nuts outside the arms; cam stop pins on the arm ends. */
  const outside = arm.halfSpacing + arm.halfDepth;
  const nuts = [1, -1].map((side) =>
    placement(
      new Vector3(pivot.x, pivot.y, side * FRAME_DIMENSIONS.pivotHalfLength),
      new Vector3(0, 0, side),
      arm.pivotNut,
    ),
  );
  const stop = arm.camStop;
  const pin = revolve(barProfile(stop.radius, stop.length / 2), 'z', { segments: 12 });
  for (const side of [1, -1]) {
    const peg = mesh('frame-swingarm-cam-stop', pin, materials.darkChrome, group);
    peg.position.set(
      rearAxle.x + stop.at[0],
      rearAxle.y + stop.at[1],
      side * (outside + stop.length / 2),
    );
  }
  instanced('frame-swingarm-nuts', hexBoltGeometry(), materials.darkChrome, nuts, group);
  return group;
}
