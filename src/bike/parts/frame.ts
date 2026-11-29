import { Group } from 'three';
import { FORK_DIMENSIONS, FRAME_DIMENSIONS } from '../../config/bike.ts';
import { barProfile, mesh, mirrorZ, revolve, tube, vec } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Hardtail-look frame with a hidden rear shock, in gloss black: steering head, single
 * backbone under the tank, seat rails, seat posts, down tubes wrapping under the engine to
 * the swingarm pivot, and the pivot cross tube. Modelled in bike space.
 */
export function createFrame(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'frame';
  const dims = FRAME_DIMENSIONS;
  const black = materials.gloss;

  const headBottom = LAYOUT.lowerClamp
    .clone()
    .addScaledVector(LAYOUT.steeringUp, dims.headTube.inset);
  const headTop = LAYOUT.upperClamp
    .clone()
    .addScaledVector(
      LAYOUT.steeringUp,
      -(FORK_DIMENSIONS.clamp.upperThickness + dims.headTube.inset),
    );
  mesh('frame-head-tube', tube([headBottom, headTop], dims.headTube.radius), black, group);
  mesh('frame-backbone', tube(dims.backbone.map(vec), dims.tubeRadius), black, group);

  for (const [name, path] of [
    ['seat-rail', dims.seatRail],
    ['seat-post', dims.seatPost],
    ['down-tube', dims.downTube],
  ] as const) {
    const right = path.map(vec);
    mesh(`frame-${name}-right`, tube(right, dims.tubeRadius), black, group);
    mesh(`frame-${name}-left`, tube(right.map(mirrorZ), dims.tubeRadius), black, group);
  }

  const pivotTube = mesh(
    'frame-pivot',
    revolve(barProfile(dims.pivotRadius, dims.pivotHalfLength), 'z'),
    black,
    group,
  );
  pivotTube.position.copy(LAYOUT.swingarmPivot);
  return group;
}
