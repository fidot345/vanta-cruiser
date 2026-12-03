import { Group, Matrix4, Vector3, type BufferGeometry } from 'three';
import { ENGINE_DIMENSIONS, EXHAUST_DIMENSIONS, type Triple } from '../../config/bike.ts';
import {
  alignY,
  at,
  densify,
  filletProfile,
  instanced,
  mesh,
  placement,
  plate,
  revolve,
  roundedRect,
  smoothPath,
  sweep,
  vec,
  washerBoltGeometry,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const d = ENGINE_DIMENSIONS;
/** Port bore, a little wider than the header pipe that slides into it. */
const EXHAUST_BORE = EXHAUST_DIMENSIONS.headerRadius + 0.0015;

const CYLINDERS = [
  ['front', LAYOUT.frontCylinderTilt],
  ['rear', LAYOUT.rearCylinderTilt],
] as const;

/** Cylinder-frame point of one cylinder in the engine frame (origin at the crank). */
function enginePoint(tilt: number, local: Triple): Vector3 {
  return LAYOUT.cylinderPoint(tilt, local).sub(LAYOUT.crank);
}

/** Copper strip round the bottom edge of a rocker box. */
function rockerAccentGeometry(): BufferGeometry {
  const { lengthX, widthZ, corner } = d.rocker;
  const a = d.rockerAccent;
  const outer = roundedRect(lengthX + a.inset * 2, widthZ + a.inset * 2, corner + a.inset);
  outer.holes.push(roundedRect(lengthX - a.width, widthZ - a.width, corner - a.width / 2));
  return plate(outer, a.height, 0.0015);
}

/** Rounded block across the cylinder axis, from `base` up by `height`. */
function block(
  size: readonly [number, number, number],
  base: number,
  height: number,
  bevel: number,
): BufferGeometry {
  const [lengthX, widthZ, corner] = size;
  const geometry = plate(roundedRect(lengthX, widthZ, corner), height, bevel);
  geometry.translate(0, base, 0);
  return geometry;
}

/** Spark plugs, boots, wires and the coil: plugs on the left of each head. */
function ignition(materials: BikeMaterials, parent: Group): void {
  const ig = d.ignition;
  const left = new Vector3(0, 0, -1);
  const plugs: Matrix4[] = [];
  CYLINDERS.forEach(([, tilt], index) => {
    const base = enginePoint(tilt, at(ig.plugs, index));
    plugs.push(placement(base, left));
    const bootEnd = base.clone().addScaledVector(left, at(ig.boot, -1)[1]);
    const tower = vec(at(ig.coil.towers, index));
    const towerEnd = tower.clone().addScaledVector(left, at(ig.coil.tower, -1)[1]);
    const path = smoothPath(
      [
        bootEnd.clone().addScaledVector(left, -0.006),
        bootEnd.clone().addScaledVector(left, 0.012),
        ...at(ig.wires, index).map(vec),
        towerEnd.clone().addScaledVector(left, 0.014),
        towerEnd.clone().addScaledVector(left, -0.006),
      ],
      200,
    );
    mesh(
      'engine-plug-wire',
      sweep(path, { radius: ig.wireRadius, radial: 10 }),
      materials.grip,
      parent,
    );
  });
  instanced(
    'engine-spark-plugs',
    revolve(ig.plug, 'y', { segments: 6 }),
    materials.steel,
    plugs,
    parent,
  );
  instanced(
    'engine-plug-boots',
    revolve(ig.boot, 'y', { segments: 16 }),
    materials.grip,
    plugs,
    parent,
  );
  const [sx, sy, sz] = ig.coil.size;
  const coil = mesh(
    'engine-ignition-coil',
    plate(roundedRect(sx, sz, 0.008), sy, 0.004),
    materials.gloss,
    parent,
  );
  coil.position.copy(vec(ig.coil.at)).add(new Vector3(0, -sy / 2, 0));
  instanced(
    'engine-coil-towers',
    revolve(ig.coil.tower, 'y', { segments: 16 }),
    materials.grip,
    ig.coil.towers.map((tower) => placement(vec(tower), left)),
    parent,
  );
}

/** Intake runners from the inner face of each head to the throttle body in the V. */
function intake(materials: BikeMaterials, parent: Group): void {
  const t = d.intake.throttle;
  const throttle = mesh(
    'engine-throttle-body',
    revolve(
      filletProfile(
        [
          [0, t.from],
          [t.radius, t.from],
          [t.radius, t.to],
          [0, t.to],
        ],
        [0.004, 0],
      ),
      'z',
    ),
    materials.satin,
    parent,
  );
  throttle.position.set(t.at[0], t.at[1], 0);
  const center = new Vector3(t.at[0], t.at[1], t.from + 0.03);
  CYLINDERS.forEach(([, tilt], index) => {
    const port = enginePoint(tilt, at(d.intake.ports, index));
    const inward = center.clone().sub(port).setZ(0).normalize();
    mesh(
      'engine-intake-runner',
      sweep(densify([port, port.clone().addScaledVector(inward, 0.02), center], 0.01), {
        radius: d.intake.runnerRadius,
        radial: 16,
      }),
      materials.satin,
      parent,
    );
  });
}

/** Cast exhaust port bosses on the heads; the header flanges seat on their faces. */
function portBosses(materials: BikeMaterials, parent: Group): void {
  const boss = d.portBoss;
  const geometry = revolve(
    filletProfile(
      [
        [0, -0.02],
        [boss.radius + boss.fillet * 2, -0.02],
        [boss.radius + boss.fillet * 2, -0.006],
        [boss.radius, 0],
        [boss.radius, boss.length],
        [EXHAUST_BORE, boss.length],
        [EXHAUST_BORE, boss.length - 0.012],
        [0, boss.length - 0.012],
      ],
      [0, boss.fillet, boss.fillet, boss.fillet * 0.5, 0, 0],
    ),
    'y',
    { segments: 32 },
  );
  for (const [name, port, direction] of [
    ['front', LAYOUT.frontExhaustPort, LAYOUT.frontExhaustDirection],
    ['rear', LAYOUT.rearExhaustPort, LAYOUT.rearExhaustDirection],
  ] as const) {
    const portBoss = mesh(`engine-port-boss-${name}`, geometry, materials.satin, parent);
    portBoss.position.copy(port).sub(LAYOUT.crank);
    alignY(portBoss, direction);
  }
}

/**
 * Both cylinder heads with their covers, as in the photo: satin head cores; two-piece
 * rocker boxes (deep gloss lower housing, matte gasket, deep gloss cover with a raised rib,
 * the tank's black, as the zone under it reads in the hero view) edged in copper
 * and screwed down with washers round the top; cast exhaust port bosses; spark plugs with
 * rubber boots on the left and the plug wires up into the V to the ignition coil; the
 * intake runners and throttle body in the V. Origin: crankshaft centre; each head is
 * turned to its cylinder's tilt.
 */
export function createCylinderHeads(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'cylinder-heads';
  const { head, rocker, rockerBolts, gasket } = d;
  const outline = [rocker.lengthX, rocker.widthZ, rocker.corner] as const;
  const headGeometry = block(
    [head.lengthX, head.widthZ, head.corner],
    head.base,
    head.height,
    head.bevel,
  );
  const lowerGeometry = block(outline, rocker.base, rocker.lower.height, rocker.lower.bevel);
  const gasketBase = rocker.base + rocker.lower.height;
  const gasketGeometry = block(
    [
      rocker.lengthX + gasket.proud * 2,
      rocker.widthZ + gasket.proud * 2,
      rocker.corner + gasket.proud,
    ],
    gasketBase,
    gasket.thickness,
    0,
  );
  const coverBase = gasketBase + gasket.thickness;
  const c = rocker.cover;
  const coverGeometry = block(
    [rocker.lengthX - c.inset * 2, rocker.widthZ - c.inset * 2, rocker.corner - c.inset],
    coverBase,
    c.height,
    c.bevel,
  );
  const coverTop = coverBase + c.height;
  const r = rocker.rib;
  const ribGeometry = block(
    [r.lengthX, r.widthZ, r.corner],
    coverTop - c.bevel * 0.5,
    r.height + c.bevel * 0.5,
    r.bevel,
  );
  const accentGeometry = rockerAccentGeometry();
  accentGeometry.translate(0, rocker.base, 0);

  const bolts: Matrix4[] = [];
  for (const [name, tilt] of CYLINDERS) {
    const cylinder = new Group();
    cylinder.name = `engine-cylinder-${name}`;
    cylinder.rotation.z = tilt;
    mesh(`engine-head-${name}`, headGeometry, materials.satin, cylinder);
    mesh(`engine-rocker-lower-${name}`, lowerGeometry, materials.deepGloss, cylinder);
    mesh(`engine-rocker-gasket-${name}`, gasketGeometry, materials.matte, cylinder);
    mesh(`engine-rocker-${name}`, coverGeometry, materials.deepGloss, cylinder);
    mesh(`engine-rocker-rib-${name}`, ribGeometry, materials.deepGloss, cylinder);
    mesh(`engine-rocker-accent-${name}`, accentGeometry, materials.copper, cylinder);
    group.add(cylinder);

    const spin = new Matrix4().makeRotationZ(tilt);
    for (const [x, z] of rockerBolts.positions) {
      bolts.push(
        spin
          .clone()
          .multiply(
            placement(
              new Vector3(x, coverTop - rockerBolts.sink, z),
              new Vector3(0, 1, 0),
              rockerBolts.size,
            ),
          ),
      );
    }
  }
  instanced('engine-rocker-bolts', washerBoltGeometry(), materials.darkChrome, bolts, group);

  portBosses(materials, group);
  ignition(materials, group);
  intake(materials, group);
  return group;
}
