import type { Vector3 } from 'three';
import { Group } from 'three';
import { EXHAUST_DIMENSIONS, type Pair, type Triple } from '../../config/bike.ts';
import {
  alignY,
  at,
  lengthFractions,
  mesh,
  revolve,
  roundedRect,
  sideSlab,
  smoothPath,
  sweep,
  vec,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const d = EXHAUST_DIMENSIONS;

/** Shotgun muffler along `from` → `to`: inlet cone, body, lip, recessed cap, tailpipe. */
function muffler(name: string, from: Triple, to: Triple, materials: BikeMaterials, parent: Group) {
  const start = vec(from);
  const axis = vec(to).sub(start);
  const length = axis.length();
  const profile: Pair[] = [
    ...d.muffler.inlet,
    ...d.muffler.outlet.map(([radius, back]): Pair => [radius, length + back]),
  ];
  const body = mesh(name, revolve(profile, 'y', { segments: 40 }), materials.matte, parent);
  body.position.copy(start);
  alignY(body, axis);
  return start;
}

/** Part of a polyline between two length fractions. */
function slicePath(points: readonly Vector3[], from: number, to: number): Vector3[] {
  const fractions = lengthFractions(points);
  const result: Vector3[] = [];
  points.forEach((point, i) => {
    const f = at(fractions, i);
    if (f >= from && f <= to) {
      result.push(point.clone());
    }
  });
  return result;
}

function header(
  name: string,
  port: Vector3,
  waypoints: readonly Triple[],
  inlet: Vector3,
  shieldRange: readonly [number, number],
  materials: BikeMaterials,
  parent: Group,
): void {
  const path = smoothPath([port, ...waypoints.map(vec), inlet], 90);
  mesh(name, sweep(path, { radius: d.headerRadius, radial: 18 }), materials.matte, parent);

  const [from, to] = shieldRange;
  const shield = slicePath(path, from, to);
  mesh(
    `${name}-shield`,
    sweep(shield, { radius: d.shield.radius, radial: 20, caps: true }),
    materials.matte,
    parent,
  );
  for (const end of [at(shield, 0), at(shield, -1)]) {
    const index = path.findIndex((p) => p.equals(end));
    const prev = at(path, Math.max(index - 1, 0));
    const next = at(path, Math.min(index + 1, path.length - 1));
    const direction = next.clone().sub(prev).normalize();
    mesh(
      `${name}-clamp`,
      sweep(
        [
          end.clone().addScaledVector(direction, -d.shield.clampLength / 2),
          end.clone().addScaledVector(direction, d.shield.clampLength / 2),
        ],
        { radius: d.shield.clampRadius, radial: 20, caps: true },
      ),
      materials.darkChrome,
      parent,
    );
  }

  const first = at(path, 0);
  const direction = at(path, 2).clone().sub(first).normalize();
  const flange = mesh(
    `${name}-flange`,
    revolve(
      [
        [d.headerRadius, 0],
        [d.flange.radius, 0],
        [d.flange.radius, d.flange.thickness],
        [d.headerRadius, d.flange.thickness],
      ],
      'y',
      { segments: 24 },
    ),
    materials.darkChrome,
    parent,
  );
  flange.position.copy(first);
  alignY(flange, direction);
}

/**
 * 2-into-2 shotgun exhaust on the right side, matte black as in the photo: front and rear
 * headers with port flanges sweep down and back under heat shields (clamped at both ends)
 * into two stacked mufflers with inlet cones and recessed end caps, tied by a bracket.
 * Modelled in bike space.
 */
export function createExhaust(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'exhaust';

  const lowerInlet = muffler(
    'exhaust-muffler-lower',
    d.lowerMuffler.from,
    d.lowerMuffler.to,
    materials,
    group,
  );
  const upperInlet = muffler(
    'exhaust-muffler-upper',
    d.upperMuffler.from,
    d.upperMuffler.to,
    materials,
    group,
  );

  header(
    'exhaust-header-front',
    LAYOUT.frontExhaustPort,
    d.frontHeader,
    lowerInlet,
    d.shield.front,
    materials,
    group,
  );
  header(
    'exhaust-header-rear',
    LAYOUT.rearExhaustPort,
    d.rearHeader,
    upperInlet,
    d.shield.rear,
    materials,
    group,
  );

  /* Bracket strap across both mufflers. */
  const lowerAt = vec(d.lowerMuffler.from).lerp(
    vec(d.lowerMuffler.to),
    (d.bracket.at - d.lowerMuffler.from[0]) / (d.lowerMuffler.to[0] - d.lowerMuffler.from[0]),
  );
  const upperAt = vec(d.upperMuffler.from).lerp(
    vec(d.upperMuffler.to),
    (d.bracket.at - d.upperMuffler.from[0]) / (d.upperMuffler.to[0] - d.upperMuffler.from[0]),
  );
  const middle = lowerAt.clone().add(upperAt).multiplyScalar(0.5);
  const height = upperAt.y - lowerAt.y;
  const bracket = mesh(
    'exhaust-bracket',
    sideSlab(
      roundedRect(d.bracket.width, height, d.bracket.width / 2),
      d.bracket.thickness / 2,
      0.002,
    ),
    materials.matte,
    group,
  );
  bracket.position.set(middle.x, middle.y, middle.z - 0.046 - d.bracket.thickness / 2);
  return group;
}
