import { Euler, Group, Vector3, type Matrix4 } from 'three';
import { BRAKE_DIMENSIONS, CABLE_DIMENSIONS, type Triple } from '../../config/bike.ts';
import {
  alignY,
  at,
  degToRad,
  hexBoltGeometry,
  instanced,
  mesh,
  placement,
  revolve,
  smoothPath,
  sweep,
  vec,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const c = CABLE_DIMENSIONS;

/** Point in the fork frame (upper clamp origin, +y up the steering axis) to bike space. */
const fork = (point: Triple): Vector3 =>
  vec(point)
    .applyEuler(new Euler(0, 0, LAYOUT.rake))
    .add(LAYOUT.upperClamp);

/** Banjo on the outer face of a caliper at its upper end, bike space. */
function banjo(spec: typeof BRAKE_DIMENSIONS.front | typeof BRAKE_DIMENSIONS.rear, axle: Vector3) {
  const caliper = BRAKE_DIMENSIONS.caliper;
  const side = Math.sign(spec.offset);
  const ends = [-1, 1].map((end) =>
    degToRad(spec.caliperAngleDeg + end * (caliper.spanDeg / 2 - c.banjoInsetDeg)),
  );
  const angle = ends.reduce((best, end) => (Math.sin(end) > Math.sin(best) ? end : best));
  const radius = (caliper.inner + caliper.outer) / 2;
  const face =
    spec.offset + side * (BRAKE_DIMENSIONS.discThickness / 2 + caliper.gap + caliper.outerDepth);
  return {
    point: axle.clone().add(new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, face)),
    out: new Vector3(0, 0, side),
  };
}

/**
 * Cables and brake lines. The bar is internally wired, as the clean bars in the photo show:
 * the lines leave through the clamps inside the nacelle. From there the front brake hose
 * runs down the back of the left fork leg to the caliper banjo; the clutch cable drops
 * inside the frame behind the lower fairing and under the engine to the gearbox cover; the
 * switch loom runs back under the tank; the rear brake hose runs from the master cylinder
 * along the frame rail and the swingarm to the rear caliper. Bike space.
 */
export function createCables(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'cables';

  const front = banjo(BRAKE_DIMENSIONS.front, LAYOUT.frontAxle);
  const rear = banjo(BRAKE_DIMENSIONS.rear, LAYOUT.rearAxle);
  const lines: [string, Vector3[], number][] = [
    ['cable-front-brake', [...c.frontBrake.map(fork), front.point], c.hoseRadius],
    ['cable-clutch', [fork(c.clutchStart), ...c.clutch.map(vec)], c.clutchRadius],
    ['cable-loom', [fork(c.loomStart), ...c.loom.map(vec)], c.loomRadius],
    ['cable-rear-brake', [...c.rearBrake.map(vec), rear.point], c.hoseRadius],
  ];
  const ferrules: Matrix4[] = [];
  for (const [name, points, radius] of lines) {
    const path = smoothPath(points, 200);
    mesh(name, sweep(path, { radius, radial: 10, caps: true }), materials.grip, group);
    for (const [end, inner] of [
      [at(path, 0), at(path, 2)],
      [at(path, -1), at(path, -3)],
    ] as const) {
      ferrules.push(
        placement(
          end,
          end.clone().sub(inner),
          new Vector3(radius * 2.6, c.ferruleLength, radius * 2.6),
        ),
      );
    }
  }
  instanced(
    'cable-ferrules',
    revolve(
      [
        [0, 0],
        [0.5, 0],
        [0.5, 0.8],
        [0.38, 1],
        [0, 1],
      ],
      'y',
      { segments: 12 },
    ),
    materials.darkChrome,
    ferrules,
    group,
  );

  instanced(
    'cable-banjo-bolts',
    hexBoltGeometry(),
    materials.darkChrome,
    [front, rear].map(({ point, out }) => placement(point, out, c.banjoSize)),
    group,
  );
  const fitting = revolve(
    [
      [0, -0.006],
      [c.banjoSize * 0.42, -0.006],
      [c.banjoSize * 0.42, 0.006],
      [0, 0.006],
    ],
    'y',
    { segments: 16 },
  );
  for (const { point } of [front, rear]) {
    const eye = mesh('cable-banjo', fitting, materials.darkChrome, group);
    eye.position.copy(point);
    alignY(eye, new Vector3(0, 0, 1));
  }
  return group;
}
