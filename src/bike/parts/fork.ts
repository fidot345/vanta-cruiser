import { Group, Vector3 } from 'three';
import { FORK_DIMENSIONS, type Pair } from '../../config/bike.ts';
import { barProfile, hexBoltGeometry, instanced, mesh, placement, revolve } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Wide 49 mm fork legs from the photo: gloss sliders with axle lugs and pinch bolts, dust
 * seals, a short band of black-chrome stanchion, gloss shrouds up through the clamps and
 * fork caps. Fork frame: origin at the upper clamp top on the steering axis, +y up the
 * axis, +x forward; the raked orientation comes from the assembly.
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

  /* Axle pinch bolts on the back of both lugs, one instanced draw. */
  const boltSize = 0.014;
  const bolts = [1, -1].flatMap((side) =>
    [-0.012, 0.016].map((dy) =>
      placement(
        new Vector3(legX - 0.036, axleY + dy, side * (d.legHalfSpacing + 0.018)),
        new Vector3(-1, 0, 0),
        boltSize,
      ),
    ),
  );
  instanced('fork-bolts', hexBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
