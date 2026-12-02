import { Group, Vector3 } from 'three';
import { FORK_DIMENSIONS } from '../../config/bike.ts';
import {
  hexBoltGeometry,
  hullOfCircles,
  instanced,
  mesh,
  placement,
  plate,
  revolve,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Sculpted deep gloss black triple clamps from the photo: upper and lower plates wrapped
 * round both fork legs and the steering stem, pinch bolts at the front of each leg bore and
 * the stem nut on top. Fork frame (see fork.ts).
 */
export function createTripleClamps(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'triple-clamps';
  const d = FORK_DIMENSIONS;
  const legX = LAYOUT.forkOffset;
  const { endRadius, stemRadius, upperThickness, lowerThickness, bevel } = d.clamp;
  const clampOutline = hullOfCircles([
    [legX, d.legHalfSpacing, endRadius],
    [legX, -d.legHalfSpacing, endRadius],
    [-0.01, 0, stemRadius],
  ]);
  const upper = mesh(
    'fork-clamp-upper',
    plate(clampOutline, upperThickness, bevel * 0.7),
    materials.deepGloss,
    group,
  );
  upper.position.y = -upperThickness;
  const lower = mesh(
    'fork-clamp-lower',
    plate(clampOutline, lowerThickness, bevel),
    materials.deepGloss,
    group,
  );
  lower.position.y = -LAYOUT.lowerClampBelowUpperClamp - lowerThickness;

  const bolts = [1, -1].flatMap((side) => [
    placement(
      new Vector3(
        legX + endRadius * 0.85,
        -LAYOUT.lowerClampBelowUpperClamp - lowerThickness / 2,
        side * d.legHalfSpacing,
      ),
      new Vector3(1, 0, 0),
      0.014,
    ),
    placement(
      new Vector3(legX + endRadius * 0.85, -upperThickness / 2, side * d.legHalfSpacing),
      new Vector3(1, 0, 0),
      0.014,
    ),
  ]);
  instanced('triple-clamp-bolts', hexBoltGeometry(), materials.darkChrome, bolts, group);

  const nut = d.stemNut;
  mesh(
    'triple-clamp-stem-nut',
    revolve(
      [
        [0, 0],
        [nut.radius, 0],
        [nut.radius, nut.height - nut.chamfer],
        [nut.radius - nut.chamfer, nut.height],
        [0, nut.height],
      ],
      'y',
      { segments: 6 },
    ),
    materials.darkChrome,
    group,
  );
  return group;
}
