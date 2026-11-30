import { Group, Vector3, type Matrix4 } from 'three';
import { FRAME_DIMENSIONS } from '../../config/bike.ts';
import {
  alignY,
  at,
  barProfile,
  hexBoltGeometry,
  instanced,
  mesh,
  mirrorZ,
  placement,
  revolve,
  smoothPath,
  sweep,
  tube,
  vec,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Forward foot controls: gloss pegs with rubber rings on their mounts, bolted to bosses on
 * the down tubes; the rear brake pedal (right) driving the rear master cylinder through a
 * lever arm and a rod with clevises, the reservoir, and the gear shifter (left); hex pivot
 * bolts. Modelled in bike space.
 */
export function createFootpegs(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'footpegs';
  const f = FRAME_DIMENSIONS.footpeg;
  const peg = revolve(f.profile, 'z', { segments: 24 });
  const pad = revolve(
    [
      [0, -f.pads.width / 2],
      [f.pads.radius - 0.002, -f.pads.width / 2],
      [f.pads.radius, -f.pads.width / 2 + 0.002],
      [f.pads.radius, f.pads.width / 2 - 0.002],
      [f.pads.radius - 0.002, f.pads.width / 2],
      [0, f.pads.width / 2],
    ],
    'y',
    { segments: 20 },
  );
  const pads: Matrix4[] = [];
  for (const side of [1, -1]) {
    const flip = (point: Vector3): Vector3 => (side > 0 ? point : mirrorZ(point));
    const center = flip(vec(f.center));
    const pegMesh = mesh('frame-footpeg', peg, materials.gloss, group);
    pegMesh.position.copy(center);
    for (let k = 0; k < f.pads.count; k += 1) {
      const z = ((k + 0.5) / f.pads.count - 0.5) * f.pads.span;
      pads.push(placement(center.clone().add(new Vector3(0, 0, z)), new Vector3(0, 0, 1)));
    }
    const pegInnerEnd = f.profile[0]?.[1] ?? 0;
    const inner = flip(vec(f.center).setZ(f.center[2] + pegInnerEnd));
    mesh(
      'frame-footpeg-mount',
      tube([flip(vec(f.mount)), inner], f.mountRadius),
      materials.gloss,
      group,
    );
  }
  instanced('frame-footpeg-pads', pad, materials.grip, pads, group);

  /* Mount bosses on the down tubes, with the hex heads of the mount and pivot bolts. */
  const boss = revolve(barProfile(f.mountBoss.radius, f.mountBoss.halfLength), 'z', {
    segments: 24,
  });
  const pivotBolts: Matrix4[] = [];
  for (const side of [1, -1]) {
    const mount = vec(f.mount);
    const mountBoss = mesh('frame-footpeg-boss', boss, materials.gloss, group);
    mountBoss.position.set(mount.x, mount.y, side * mount.z);
    const pivot = vec(side > 0 ? at(f.pedal, 0) : at(f.shifter, 0));
    pivotBolts.push(
      placement(
        new Vector3(mount.x, mount.y, side * (mount.z + f.mountBoss.halfLength)),
        new Vector3(0, 0, side),
        f.mountBoss.boltSize,
      ),
      placement(
        pivot.clone().add(new Vector3(0, 0, side * f.leverRadius)),
        new Vector3(0, 0, side),
        f.mountBoss.boltSize * 0.8,
      ),
    );
  }
  instanced('frame-footpeg-bolts', hexBoltGeometry(), materials.darkChrome, pivotBolts, group);

  /* Rear brake linkage: lever arm down from the pedal pivot, rod with clevises at the ends. */
  const l = f.linkage;
  mesh(
    'frame-brake-arm',
    sweep(l.arm.map(vec), { radius: l.armRadius, radial: 10, caps: true }),
    materials.gloss,
    group,
  );
  const rod = smoothPath(l.rod.map(vec), 300);
  mesh(
    'frame-brake-rod',
    sweep(rod, { radius: l.rodRadius, radial: 10, caps: true }),
    materials.darkChrome,
    group,
  );
  const clevis = revolve(l.clevis, 'y', { segments: 6 });
  for (const [end, next] of [
    [at(rod, 0), at(rod, 1)],
    [at(rod, -1), at(rod, -2)],
  ] as const) {
    const fork = mesh('frame-brake-clevis', clevis, materials.darkChrome, group);
    fork.position.copy(end);
    alignY(fork, next.clone().sub(end));
  }

  for (const [name, path] of [
    ['frame-brake-pedal', f.pedal],
    ['frame-shifter', f.shifter],
  ] as const) {
    const points = smoothPath(path.map(vec), 200);
    mesh(
      name,
      sweep(points, { radius: f.leverRadius, radial: 12, caps: true }),
      materials.darkChrome,
      group,
    );
    const end = at(points, -1);
    const tip = mesh(
      `${name}-pad`,
      revolve(
        [
          [0, -f.padLength / 2],
          [f.padRadius, -f.padLength / 2],
          [f.padRadius, f.padLength / 2],
          [0, f.padLength / 2],
        ],
        'z',
        { segments: 18 },
      ),
      materials.grip,
      group,
    );
    tip.position.copy(end);
  }

  /* Rear brake master cylinder behind the pedal pivot, with its remote reservoir. */
  const m = f.masterCylinder;
  const body = mesh('rear-master-cylinder', revolve(m.profile, 'y'), materials.gloss, group);
  body.position.copy(vec(m.at));
  alignY(body, vec(m.axis));
  const reservoir = mesh(
    'rear-master-reservoir',
    revolve(m.reservoir.profile, 'y'),
    materials.gloss,
    group,
  );
  reservoir.position.copy(vec(m.reservoir.at));
  return group;
}
