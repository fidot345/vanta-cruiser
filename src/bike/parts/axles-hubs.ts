import { Group, Vector3, type Matrix4 } from 'three';
import {
  AXLE_DIMENSIONS,
  FORK_DIMENSIONS,
  FRAME_DIMENSIONS,
  type Pair,
} from '../../config/bike.ts';
import { barProfile, instanced, mesh, placement, revolve, ringProfile } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

/** Hex axle nut along +z from 0: flat faces, chamfered outer edge. */
function nutProfile(across: number, height: number): Pair[] {
  return [
    [0, 0],
    [across / 2, 0],
    [across / 2, height * 0.78],
    [across * 0.4, height],
    [0, height],
  ];
}

/**
 * Both axles with their hubs: the front axle through the fork lugs with spacers and nut;
 * the rear axle through the swingarm ends with spacers, snail-cam adjusters and nut; the
 * sealed hub bearings in the centre of all four wheel faces. Modelled in bike space.
 */
export function createAxlesHubs(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'axles-hubs';
  const fork = FORK_DIMENSIONS;
  const a = AXLE_DIMENSIONS;

  /* Front: axle, spacers from hub to lugs, nut on the right. */
  const front = LAYOUT.frontAxle;
  const frontHalf = fork.legHalfSpacing + fork.lug.length / 2 + 0.008;
  const frontAxle = mesh(
    'axle-front',
    revolve(barProfile(fork.axleRadius, frontHalf), 'z'),
    materials.darkChrome,
    group,
  );
  frontAxle.position.copy(front);
  const frontSpacerLength = fork.legHalfSpacing - fork.lug.length / 2 - fork.hubFace;
  const frontSpacer = revolve(barProfile(fork.spacerRadius, frontSpacerLength / 2), 'z', {
    segments: 24,
  });
  for (const side of [1, -1]) {
    const spacer = mesh('axle-front-spacer', frontSpacer, materials.darkChrome, group);
    spacer.position.copy(front).setZ(side * (fork.hubFace + frontSpacerLength / 2));
    spacer.rotation.z = LAYOUT.rake;
  }
  const frontNut = mesh(
    'axle-front-nut',
    revolve(nutProfile(fork.axleNut, 0.018), 'z', { segments: 6 }),
    materials.darkChrome,
    group,
  );
  frontNut.position.copy(front).setZ(frontHalf - 0.006);
  frontNut.rotation.z = LAYOUT.rake;

  /* Rear: axle, spacers from hub to the swingarm, adjusters and nut outside the arms. */
  const rear = LAYOUT.rearAxle;
  const arm = FRAME_DIMENSIONS.swingarm;
  const armOuter = arm.halfSpacing + arm.halfDepth;
  const armInner = arm.halfSpacing - arm.halfDepth;
  const rearAxle = mesh(
    'axle-rear',
    revolve(barProfile(a.rear.radius, a.rear.halfLength), 'z'),
    materials.darkChrome,
    group,
  );
  rearAxle.position.copy(rear);
  const rearSpacerLength = armInner - fork.hubFace;
  const rearSpacer = revolve(barProfile(a.rear.spacerRadius, rearSpacerLength / 2), 'z', {
    segments: 24,
  });
  const adjuster = revolve(a.adjuster.profile, 'z', { segments: 28 });
  for (const side of [1, -1]) {
    const spacer = mesh('axle-rear-spacer', rearSpacer, materials.darkChrome, group);
    spacer.position.copy(rear).setZ(side * (fork.hubFace + rearSpacerLength / 2));
    const cam = mesh('axle-rear-adjuster', adjuster, materials.gloss, group);
    cam.position.copy(rear).setZ(side * armOuter);
    cam.scale.z = side;
  }
  const rearNut = mesh(
    'axle-rear-nut',
    revolve(nutProfile(a.rear.nut, 0.016), 'z', { segments: 6 }),
    materials.darkChrome,
    group,
  );
  rearNut.position.copy(rear).setZ(armOuter + a.adjuster.thickness);
  const head = mesh(
    'axle-rear-head',
    revolve(nutProfile(a.rear.nut, 0.012), 'z', { segments: 6 }),
    materials.darkChrome,
    group,
  );
  head.position.copy(rear).setZ(-(armOuter + a.adjuster.thickness));
  head.scale.z = -1;

  /* Sealed hub bearings seated in the hub recess of every wheel face. */
  const { inner, outer, depth, face } = a.hubSeal;
  const seals: Matrix4[] = [front, rear].flatMap((axle) =>
    [1, -1].map((side) =>
      placement(axle.clone().add(new Vector3(0, 0, side * face)), new Vector3(0, 0, side)),
    ),
  );
  instanced(
    'hub-seals',
    revolve(ringProfile(inner, outer, 0, depth), 'y', { segments: 32 }),
    materials.grip,
    seals,
    group,
  );
  return group;
}
