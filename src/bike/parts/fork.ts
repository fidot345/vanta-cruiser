import { Group } from 'three';
import { FORK_DIMENSIONS, type Pair } from '../../config/bike.ts';
import { barProfile, hullOfCircles, mesh, plate, revolve } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Wide fork with shrouded upper legs, two triple clamps and the front axle.
 * Fork frame: origin at the upper clamp top on the steering axis, +y up the axis,
 * +x forward. The raked orientation is applied by the assembly.
 */
export function createFork(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'fork';
  const dims = FORK_DIMENSIONS;
  const axleY = -LAYOUT.axleBelowUpperClamp;
  const legX = LAYOUT.forkOffset;

  const legLength = LAYOUT.axleBelowUpperClamp + dims.legTopAbove;
  const lastShroud = dims.legProfile[dims.legProfile.length - 1] ?? [0, 0];
  const legProfile: Pair[] = [
    ...dims.legProfile,
    [lastShroud[0], legLength - dims.legTopAbove / 2],
    [dims.legTopRadius, legLength],
    [0, legLength],
  ];
  const leg = revolve(legProfile, 'y');
  for (const side of [1, -1]) {
    const legMesh = mesh(side > 0 ? 'fork-leg-right' : 'fork-leg-left', leg, materials.matteBlack);
    legMesh.position.set(legX, axleY, side * dims.legHalfSpacing);
    group.add(legMesh);
  }

  const { endRadius, upperThickness, lowerThickness } = dims.clamp;
  const clampOutline = hullOfCircles([
    [legX, dims.legHalfSpacing, endRadius],
    [legX, -dims.legHalfSpacing, endRadius],
    [0, 0, endRadius],
  ]);
  const upper = mesh('fork-clamp-upper', plate(clampOutline, upperThickness), materials.matteBlack);
  upper.position.y = -upperThickness;
  const lower = mesh('fork-clamp-lower', plate(clampOutline, lowerThickness), materials.matteBlack);
  lower.position.y = -LAYOUT.lowerClampBelowUpperClamp - lowerThickness;
  group.add(upper, lower);

  const axle = mesh(
    'fork-axle',
    revolve(barProfile(dims.axleRadius, dims.legHalfSpacing + dims.axleOverhang), 'z'),
    materials.matteBlack,
  );
  axle.position.set(legX, axleY, 0);
  group.add(axle);
  return group;
}
