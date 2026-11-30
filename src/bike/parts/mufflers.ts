import { Group, Vector3, type Matrix4 } from 'three';
import { EXHAUST_DIMENSIONS, type Pair, type Triple } from '../../config/bike.ts';
import {
  alignY,
  at,
  bandProfile,
  buttonBoltGeometry,
  filletProfile,
  framePlacement,
  hexBoltGeometry,
  instanced,
  mesh,
  placement,
  revolve,
  roundedRect,
  sideSlab,
  vec,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { bandClampGeometry } from '../shared/clamp.ts';

const d = EXHAUST_DIMENSIONS;
const m = d.muffler;
const bodyRadius = at(m.outlet, 0)[0];

/**
 * Shotgun muffler along `from` → `to` in its own group (+y along the axis from the inlet):
 * filleted shell with the inlet neck and long cone, two rolled seams, the end cap with its
 * chamfered rim, recessed baffle face and the open tailpipe standing proud of it.
 */
function muffler(
  name: string,
  from: Triple,
  to: Triple,
  materials: BikeMaterials,
  parent: Group,
): Group {
  const start = vec(from);
  const axis = vec(to).sub(start);
  const length = axis.length();
  const group = new Group();
  group.name = name;
  group.position.copy(start);
  alignY(group, axis);
  parent.add(group);

  const corners: Pair[] = [
    ...m.inlet,
    ...m.outlet.map(([radius, back]): Pair => [radius, length + back]),
  ];
  const fillets = [...m.inletFillets, 0];
  mesh(
    `${name}-shell`,
    revolve(filletProfile(corners, fillets), 'y', { segments: 48 }),
    materials.ceramic,
    group,
  );

  for (const position of m.seams.at) {
    const center = position < 0 ? length + position : position;
    mesh(
      `${name}-seam`,
      revolve(
        bandProfile(
          bodyRadius,
          m.seams.radius,
          center - m.seams.width / 2,
          center + m.seams.width / 2,
        ),
        'y',
        { segments: 48 },
      ),
      materials.ceramic,
      group,
    );
  }

  const tip = d.tip.map(([radius, back]): Pair => [radius, length + back]);
  mesh(`${name}-tip`, revolve(tip, 'y', { segments: 48 }), materials.satin, group);
  return group;
}

/**
 * Twin stacked shotgun mufflers on the right, ending at the rear axle as in the photo:
 * semi-gloss black ceramic shells with long inlet cones and rolled seams, satin end caps
 * with recessed faces and open tailpipes, band clamps on the slip joints at the inlets and
 * a bolted bracket strap across both. Modelled in bike space.
 */
export function createMufflers(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'mufflers';
  const pairs = [
    ['exhaust-muffler-lower', d.lowerMuffler],
    ['exhaust-muffler-upper', d.upperMuffler],
  ] as const;
  const joints: Matrix4[] = [];
  const lugNuts: Matrix4[] = [];
  for (const [name, spec] of pairs) {
    muffler(name, spec.from, spec.to, materials, group);
    const axis = vec(spec.to).sub(vec(spec.from)).normalize();
    const centre = vec(spec.from).addScaledVector(axis, d.joint.at);
    joints.push(framePlacement(centre, axis, vec(d.joint.facing)));
    /* A bolt head and its nut either side of the clamp lug, across the lug. */
    const out = vec(d.joint.facing);
    out.addScaledVector(axis, -out.dot(axis)).normalize();
    const across = out.clone().cross(axis);
    const lug = centre.clone().addScaledVector(out, d.joint.radius + d.joint.lug[0] / 2);
    for (const end of [1, -1]) {
      lugNuts.push(
        placement(
          lug.clone().addScaledVector(across, (end * d.joint.lug[2]) / 2),
          across.clone().multiplyScalar(end),
          d.joint.lugBoltSize,
        ),
      );
    }
  }
  instanced('exhaust-joint-nuts', hexBoltGeometry(), materials.darkChrome, lugNuts, group);
  instanced(
    'exhaust-joint-clamps',
    bandClampGeometry(d.joint.radius, d.joint.width, d.joint.band, d.joint.lug),
    materials.darkChrome,
    joints,
    group,
  );

  /* Bracket strap across both mufflers on their inner side, bolted to each. */
  const pointAt = (spec: (typeof pairs)[number][1]): Vector3 =>
    vec(spec.from).lerp(vec(spec.to), (d.bracket.at - spec.from[0]) / (spec.to[0] - spec.from[0]));
  const lowerAt = pointAt(d.lowerMuffler);
  const upperAt = pointAt(d.upperMuffler);
  const middle = lowerAt.clone().add(upperAt).multiplyScalar(0.5);
  const height = upperAt.y - lowerAt.y;
  const bracketZ = middle.z - bodyRadius - d.bracket.thickness / 2;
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
  bracket.position.set(middle.x, middle.y, bracketZ);
  const bolts = [lowerAt, upperAt].map((point) =>
    placement(
      new Vector3(point.x, point.y, bracketZ - d.bracket.thickness / 2),
      new Vector3(0, 0, -1),
      d.bracket.boltSize,
    ),
  );
  instanced('exhaust-bracket-bolts', buttonBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
