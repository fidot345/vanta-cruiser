import { Group } from 'three';
import { EXHAUST_DIMENSIONS, type Pair, type Triple } from '../../config/bike.ts';
import { alignY, mesh, revolve, roundedRect, sideSlab, vec } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const d = EXHAUST_DIMENSIONS;

/** Shotgun muffler along `from` → `to`: inlet cone, body, lip, recessed cap, tailpipe. */
function muffler(
  name: string,
  from: Triple,
  to: Triple,
  materials: BikeMaterials,
  parent: Group,
): void {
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
}

/**
 * Twin stacked shotgun mufflers on the right, ending at the rear axle as in the photo: inlet
 * cones, matte black bodies, chamfered lips and recessed end caps, tied by a bracket strap.
 * Modelled in bike space.
 */
export function createMufflers(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'mufflers';
  muffler('exhaust-muffler-lower', d.lowerMuffler.from, d.lowerMuffler.to, materials, group);
  muffler('exhaust-muffler-upper', d.upperMuffler.from, d.upperMuffler.to, materials, group);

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
