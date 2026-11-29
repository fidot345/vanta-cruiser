import { Group, Vector3 } from 'three';
import { FORK_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  barProfile,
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
 * Wide fork from the photo: gloss sliders with axle lugs, dust seals, a short exposed band
 * of black-chrome stanchion, gloss shrouds up through the sculpted triple clamps, fork caps,
 * the axle with spacers and nut. Fork frame: origin at the upper clamp top on the steering
 * axis, +y up the axis, +x forward. The raked orientation is applied by the assembly.
 */
export function createFork(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'fork';
  const d = FORK_DIMENSIONS;
  const axleY = -LAYOUT.axleBelowUpperClamp;
  const legX = LAYOUT.forkOffset;
  const legTop = LAYOUT.axleBelowUpperClamp + d.legTopAbove;

  const slider = revolve(d.sliderProfile, 'y');
  const seal = revolve(d.sealProfile, 'y');
  const stanchion = revolve(
    [
      [0, d.stanchion.from],
      [d.stanchion.radius, d.stanchion.from],
      [d.stanchion.radius, d.stanchion.to],
      [0, d.stanchion.to],
    ],
    'y',
  );
  const shroudProfile: Pair[] = [
    ...d.shroudProfile,
    [d.shroudRadius, legTop - 0.012],
    [d.capRadius + 0.006, legTop - 0.004],
    [d.capRadius, legTop],
    [0, legTop],
  ];
  const shroud = revolve(shroudProfile, 'y');
  const cap = revolve(
    [
      [0, legTop - 0.002],
      [d.capRadius * 0.9, legTop - 0.002],
      [d.capRadius * 0.9, legTop + 0.008],
      [d.capRadius * 0.6, legTop + 0.012],
      [0, legTop + 0.012],
    ],
    'y',
    { segments: 6 },
  );
  const lug = revolve(barProfile(d.lug.radius, d.lug.length / 2), 'z', { segments: 32 });

  for (const side of [1, -1]) {
    const leg = new Group();
    leg.name = side > 0 ? 'fork-leg-right' : 'fork-leg-left';
    leg.position.set(legX, axleY, side * d.legHalfSpacing);
    mesh('fork-slider', slider, materials.paint, leg);
    mesh('fork-seal', seal, materials.grip, leg);
    mesh('fork-stanchion', stanchion, materials.darkChrome, leg);
    mesh('fork-shroud', shroud, materials.paint, leg);
    mesh('fork-cap', cap, materials.darkChrome, leg);
    mesh('fork-lug', lug, materials.paint, leg);
    group.add(leg);
  }

  /* Pinch bolts on the lugs and the clamps, one instanced draw. */
  const boltSize = 0.014;
  const bolts = [1, -1].flatMap((side) => [
    placement(
      new Vector3(legX - 0.036, axleY - 0.012, side * (d.legHalfSpacing + 0.018)),
      new Vector3(-1, 0, 0),
      boltSize,
    ),
    placement(
      new Vector3(legX - 0.036, axleY + 0.016, side * (d.legHalfSpacing + 0.018)),
      new Vector3(-1, 0, 0),
      boltSize,
    ),
    placement(
      new Vector3(
        legX + d.clamp.endRadius * 0.85,
        -LAYOUT.lowerClampBelowUpperClamp - d.clamp.lowerThickness / 2,
        side * d.legHalfSpacing,
      ),
      new Vector3(1, 0, 0),
      boltSize,
    ),
    placement(
      new Vector3(
        legX + d.clamp.endRadius * 0.85,
        -d.clamp.upperThickness / 2,
        side * d.legHalfSpacing,
      ),
      new Vector3(1, 0, 0),
      boltSize,
    ),
  ]);
  instanced('fork-bolts', hexBoltGeometry(), materials.darkChrome, bolts, group);

  const { endRadius, stemRadius, upperThickness, lowerThickness, bevel } = d.clamp;
  const clampOutline = hullOfCircles([
    [legX, d.legHalfSpacing, endRadius],
    [legX, -d.legHalfSpacing, endRadius],
    [-0.01, 0, stemRadius],
  ]);
  const upper = mesh(
    'fork-clamp-upper',
    plate(clampOutline, upperThickness, bevel * 0.7),
    materials.gloss,
    group,
  );
  upper.position.y = -upperThickness;
  const lower = mesh(
    'fork-clamp-lower',
    plate(clampOutline, lowerThickness, bevel),
    materials.gloss,
    group,
  );
  lower.position.y = -LAYOUT.lowerClampBelowUpperClamp - lowerThickness;

  const axleHalf = d.legHalfSpacing + d.lug.length / 2 + 0.008;
  const axle = mesh(
    'fork-axle',
    revolve(barProfile(d.axleRadius, axleHalf), 'z'),
    materials.darkChrome,
    group,
  );
  axle.position.set(legX, axleY, 0);
  const spacerLength = d.legHalfSpacing - d.lug.length / 2 - d.hubFace;
  const spacer = revolve(barProfile(d.spacerRadius, spacerLength / 2), 'z', { segments: 24 });
  for (const side of [1, -1]) {
    const piece = mesh('fork-axle-spacer', spacer, materials.darkChrome, group);
    piece.position.set(legX, axleY, side * (d.hubFace + spacerLength / 2));
  }
  const nut = mesh(
    'fork-axle-nut',
    revolve(
      [
        [0, 0],
        [d.axleNut / 2, 0],
        [d.axleNut / 2, 0.014],
        [d.axleNut * 0.4, 0.018],
        [0, 0.018],
      ],
      'z',
      { segments: 6 },
    ),
    materials.darkChrome,
    group,
  );
  nut.position.set(legX, axleY, axleHalf - 0.006);
  return group;
}
