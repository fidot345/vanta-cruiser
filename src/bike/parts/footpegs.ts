import { Group, Vector3, type BufferGeometry, type Matrix4 } from 'three';
import { ENGINE_DIMENSIONS, FRAME_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  alignY,
  at,
  barProfile,
  chamferedSection,
  framePlacement,
  hexBoltGeometry,
  hullOfCircles,
  instanced,
  lengthFractions,
  merge,
  mesh,
  mirrorZ,
  placement,
  revolve,
  roundedPolygon,
  sectionSweep,
  sideSlab,
  smoothPath,
  sweep,
  tube,
  vec,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const f = FRAME_DIMENSIONS.footpeg;
const crease = ENGINE_DIMENSIONS.creaseDeg;

/** Forged bar along a path: chamfered section tapering towards the far end. */
function forged(
  points: readonly Vector3[],
  size: { half: number; halfDepth: number; chamfer: number; tip: number },
): BufferGeometry {
  return sectionSweep(points, chamferedSection(size.half, size.halfDepth, size.chamfer), {
    normalHint: new Vector3(0, 0, 1),
    scale: (t) => 1 - (1 - size.tip) * t,
  });
}

/** Chamfered round boss along z, centred on the origin. */
function hubGeometry(radius: number, halfLength: number, chamfer: number): BufferGeometry {
  return revolve(
    [
      [0, -halfLength],
      [radius - chamfer, -halfLength],
      [radius, -halfLength + chamfer],
      [radius, halfLength - chamfer],
      [radius - chamfer, halfLength],
      [0, halfLength],
    ],
    'z',
    { segments: 24, crease },
  );
}

/** Helix of `turns` coils of the given radius from `from` to `to`. */
function coil(from: Vector3, to: Vector3, radius: number, turns: number): Vector3[] {
  const axis = to.clone().sub(from);
  const length = axis.length();
  axis.normalize();
  const side = new Vector3(0, 0, 1).cross(axis);
  if (side.lengthSq() < 1e-8) {
    side.set(1, 0, 0);
  }
  side.normalize();
  const up = axis.clone().cross(side);
  const steps = turns * 12;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    return from
      .clone()
      .addScaledVector(axis, t * length)
      .addScaledVector(side, Math.cos(angle) * radius)
      .addScaledVector(up, Math.sin(angle) * radius);
  });
}

/**
 * Forward foot controls: deep gloss black pegs with ribbed rings on their mounts, bolted to
 * bosses on the down tubes; on each side a cast pivot bracket off the peg mount tube carrying the
 * lever on its pin. Right: the forged brake pedal with its hub, the arm down to the rod
 * (jam nuts, clevises) into the rear master cylinder behind the pedal — ribbed boot, feed
 * hose from the reservoir, the mount plate on the down tube — and the return spring.
 * Left: the forged shifter and the shift rod back under the primary cover to the shift
 * lever on its splined shaft. Hex pivot bolts. Modelled in bike space.
 */
export function createFootpegs(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'footpegs';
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
    const pegMesh = mesh('frame-footpeg', peg, materials.deepGloss, group);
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
      materials.deepGloss,
      group,
    );
  }
  instanced('frame-footpeg-pads', pad, materials.deepGloss, pads, group);

  /* Mount bosses on the down tubes, with the hex heads of the mount and pivot bolts. */
  const boss = revolve(barProfile(f.mountBoss.radius, f.mountBoss.halfLength), 'z', {
    segments: 24,
  });
  const bracket = f.bracket;
  const bracketGeometry = sideSlab(
    hullOfCircles(bracket.circles),
    bracket.thickness / 2,
    bracket.bevel,
  );
  const hub = hubGeometry(f.hub.radius, f.hub.halfLength, f.hub.chamfer);
  const pivotBolts: Matrix4[] = [];
  const pins: BufferGeometry[] = [];
  for (const side of [1, -1] as const) {
    const mount = vec(f.mount);
    const mountBoss = mesh('frame-footpeg-boss', boss, materials.deepGloss, group);
    mountBoss.position.set(mount.x, mount.y, side * mount.z);
    const pivot = vec(side > 0 ? at(f.pedal, 0) : at(f.shifter, 0));
    const plate = mesh('frame-footpeg-bracket', bracketGeometry, materials.gloss, group);
    plate.position.z = side * bracket.z;
    const hubMesh = mesh('frame-lever-hub', hub, materials.gloss, group);
    hubMesh.position.copy(pivot);
    const hubEnd = Math.abs(pivot.z) + f.hub.halfLength;
    pins.push(
      tube(
        [
          new Vector3(pivot.x, pivot.y, side * (bracket.z - bracket.thickness / 2)),
          new Vector3(pivot.x, pivot.y, side * hubEnd),
        ],
        bracket.pinRadius,
      ),
    );
    pivotBolts.push(
      placement(
        new Vector3(mount.x, mount.y, side * (mount.z + f.mountBoss.halfLength)),
        new Vector3(0, 0, side),
        f.mountBoss.boltSize,
      ),
      placement(
        new Vector3(pivot.x, pivot.y, side * hubEnd),
        new Vector3(0, 0, side),
        f.mountBoss.boltSize * 0.8,
      ),
    );
  }
  mesh('frame-lever-pins', merge(pins), materials.darkChrome, group);

  /* Forged pedal and shifter with grip pads; the arms down to the rods. */
  for (const [name, path] of [
    ['frame-brake-pedal', f.pedal],
    ['frame-shifter', f.shifter],
  ] as const) {
    const points = smoothPath(path.map(vec), 200);
    mesh(name, forged(points, f.lever), materials.gloss, group);
    const end = at(points, -1);
    const tip = mesh(
      `${name}-pad`,
      revolve(
        [
          [0, -f.padLength / 2],
          [f.padRadius - 0.002, -f.padLength / 2],
          [f.padRadius, -f.padLength / 2 + 0.002],
          [f.padRadius, f.padLength / 2 - 0.002],
          [f.padRadius - 0.002, f.padLength / 2],
          [0, f.padLength / 2],
        ],
        'z',
        { segments: 18, crease },
      ),
      materials.grip,
      group,
    );
    tip.position.copy(end);
  }
  const l = f.linkage;
  const s = f.shiftLinkage;
  mesh(
    'frame-lever-arms',
    merge([forged(l.arm.map(vec), f.arm), forged(s.arm.map(vec), f.arm)]),
    materials.gloss,
    group,
  );

  /* Rods: brake rod to the master cylinder, shift rod back to the shift lever; a clevis at
     each end and a jam nut beside it. */
  const rods = [smoothPath(l.rod.map(vec), 300), smoothPath(s.rod.map(vec), 300)];
  mesh(
    'frame-brake-rod',
    merge(rods.map((rod) => sweep(rod, { radius: l.rodRadius, radial: 10, caps: true }))),
    materials.darkChrome,
    group,
  );
  const clevisProfile: Pair[] = [
    [0, -0.009],
    [0.006, -0.009],
    [0.0075, -0.0074],
    [0.0075, 0.0062],
    [0.0058, 0.009],
    [0, 0.009],
  ];
  const clevis = revolve(clevisProfile, 'y', { segments: 6, crease });
  const nuts: Matrix4[] = [];
  for (const rod of rods) {
    for (const [end, next] of [
      [at(rod, 0), at(rod, 1)],
      [at(rod, -1), at(rod, -2)],
    ] as const) {
      const fork = mesh('frame-brake-clevis', clevis, materials.darkChrome, group);
      fork.position.copy(end);
      alignY(fork, next.clone().sub(end));
    }
    const fractions = lengthFractions(rod);
    for (const fraction of f.rodNuts.at) {
      const index = Math.max(
        1,
        fractions.findIndex((value) => value >= fraction),
      );
      const along = at(rod, index)
        .clone()
        .sub(at(rod, index - 1))
        .normalize();
      nuts.push(framePlacement(at(rod, index), along, new Vector3(0, 1, 0), f.rodNuts.size));
    }
  }

  /* Shift lever on its splined shaft out of the case. */
  const shaft = mesh(
    'frame-shift-shaft',
    hubGeometry(s.shaft.radius, s.shaft.length / 2, f.hub.chamfer * 0.6),
    materials.darkChrome,
    group,
  );
  shaft.position.copy(vec(s.shaft.at)).add(new Vector3(0, 0, -s.shaft.length / 2));
  mesh('frame-shift-lever', forged(s.lever.map(vec), f.arm), materials.gloss, group);

  /* Return spring from the brake arm to the bracket. */
  const sp = f.spring;
  mesh(
    'frame-brake-spring',
    sweep(coil(vec(sp.from), vec(sp.to), sp.radius, sp.turns), { radius: sp.wire, radial: 6 }),
    materials.steel,
    group,
  );

  /* Rear brake master cylinder behind the pedal pivot: boot, reservoir and its hose, and
     the plate that carries it off the down tube. */
  const m = f.masterCylinder;
  const body = mesh(
    'rear-master-cylinder',
    revolve(m.profile, 'y', { crease }),
    materials.gloss,
    group,
  );
  body.position.copy(vec(m.at));
  alignY(body, vec(m.axis));
  const rodEnd = at(at(rods, 0), -1);
  const boot = mesh(
    'rear-master-boot',
    revolve(m.boot, 'y', { segments: 16 }),
    materials.grip,
    group,
  );
  boot.position.copy(rodEnd);
  alignY(boot, at(at(rods, 0), -2).clone().sub(rodEnd));
  const reservoir = mesh(
    'rear-master-reservoir',
    revolve(m.reservoir.profile, 'y', { crease }),
    materials.gloss,
    group,
  );
  reservoir.position.copy(vec(m.reservoir.at));
  mesh(
    'rear-master-hose',
    sweep(smoothPath(m.hose.map(vec), 400), { radius: m.hoseRadius, radial: 10 }),
    materials.grip,
    group,
  );
  const mp = m.mount;
  mesh(
    'rear-master-mount',
    sideSlab(roundedPolygon(mp.outline, mp.corner), mp.thickness / 2, mp.bevel, mp.z),
    materials.gloss,
    group,
  );
  const bodyZ = m.at[2];
  mesh(
    'rear-master-spacers',
    merge(
      mp.spacers.map(([x, y]) =>
        tube(
          [new Vector3(x, y, mp.z), new Vector3(x, y, bodyZ - at(m.profile, 1)[0] * 0.5)],
          mp.spacerRadius,
        ),
      ),
    ),
    materials.darkChrome,
    group,
  );

  instanced('frame-footpeg-bolts', hexBoltGeometry(), materials.darkChrome, pivotBolts, group);
  instanced('frame-rod-nuts', hexBoltGeometry(), materials.darkChrome, nuts, group);
  return group;
}
