import { Group, Vector3, type Matrix4 } from 'three';
import { FRAME_DIMENSIONS } from '../../config/bike.ts';
import {
  alignY,
  at,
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
 * Forward foot controls: gloss pegs with rubber rings on their mounts, the rear brake pedal
 * (right) driving the rear master cylinder with its reservoir, and the gear shifter (left).
 * Modelled in bike space.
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
