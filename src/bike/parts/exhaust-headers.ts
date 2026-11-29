import { Group, type Vector3 } from 'three';
import { EXHAUST_DIMENSIONS, type Triple } from '../../config/bike.ts';
import { alignY, at, lengthFractions, mesh, revolve, smoothPath, sweep, vec } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const d = EXHAUST_DIMENSIONS;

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
 * Front and rear headers of the 2-into-2 exhaust on the right, matte black as in the photo:
 * port flanges, pipes sweeping down and back into the muffler inlets, heat shields over the
 * visible runs, clamped at both ends. Modelled in bike space.
 */
export function createExhaustHeaders(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'exhaust-headers';
  header(
    'exhaust-header-front',
    LAYOUT.frontExhaustPort,
    d.frontHeader,
    vec(d.lowerMuffler.from),
    d.shield.front,
    materials,
    group,
  );
  header(
    'exhaust-header-rear',
    LAYOUT.rearExhaustPort,
    d.rearHeader,
    vec(d.upperMuffler.from),
    d.shield.rear,
    materials,
    group,
  );
  return group;
}
