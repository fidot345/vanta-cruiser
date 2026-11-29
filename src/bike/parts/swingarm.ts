import { Group } from 'three';
import { FRAME_DIMENSIONS } from '../../config/bike.ts';
import { barProfile, hullOfCircles, mesh, revolve, sideSlab } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Gloss black swingarm: two tapered side arms from the pivot to the axle junctions and the
 * cross brace in front of the tyre. Modelled in bike space.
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
  return group;
}
