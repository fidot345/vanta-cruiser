import { Group, Vector2, Vector3, type Matrix4 } from 'three';
import { ENGINE_DIMENSIONS, type Circle, type Pair } from '../../config/bike.ts';
import {
  at,
  bossGeometry,
  hexBoltGeometry,
  hullOfCircles,
  hullStack,
  instanced,
  mesh,
  ovalStack,
  placement,
  revolve,
  sideSlab,
  washerBoltGeometry,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const d = ENGINE_DIMENSIONS;
const OUT = new Vector3(0, 0, -1);

/** Screws evenly round the hull outline, pulled in towards the nearest lobe centre. */
function flangeScrews(circles: readonly Circle[], count: number, inset: number): Vector2[] {
  return hullOfCircles(circles)
    .getSpacedPoints(count)
    .slice(0, count)
    .map((p) => {
      const nearest = circles.reduce((best, circle) =>
        new Vector2(circle[0], circle[1]).distanceTo(p) - circle[2] >
        new Vector2(best[0], best[1]).distanceTo(p) - best[2]
          ? best
          : circle,
      );
      return p
        .clone()
        .addScaledVector(new Vector2(nearest[0], nearest[1]).sub(p).normalize(), inset);
    });
}

/** Height of the cover profile ([inset, depth]) at the given inset from its outline. */
function depthAtInset(profile: readonly Pair[], inset: number): number {
  for (let i = 1; i < profile.length; i += 1) {
    const [a, za] = at(profile, i - 1);
    const [b, zb] = at(profile, i);
    if (b > a && inset >= a && inset <= b) {
      return za + ((zb - za) * (inset - a)) / (b - a);
    }
  }
  return at(profile, -1)[1];
}

/**
 * Primary drive on the left, from the engine sprocket back to the clutch: the cast gloss
 * cover on its gasket, creased at every step — the flange standing proud, the drafted wall,
 * a crisp chamfer rolling into the ledge with its ring of screws on cast bosses, and the
 * stepped plateau with a low crown; the oval inspection cover with chamfered steps on four
 * screws; the round derby cover over the clutch (centre plate, groove, stepped dome) with
 * its own ring of screws; and the hex drain plug on its boss under the cover. Origin:
 * crankshaft centre.
 */
export function createPrimaryDrive(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'primary-drive';
  const { primary, derby, gasket } = d;
  const crease = d.creaseDeg;

  mesh(
    'engine-primary-gasket',
    sideSlab(
      hullOfCircles(primary.circles.map(([x, y, r]): Circle => [x, y, r + gasket.proud])),
      gasket.thickness / 2,
      0,
      primary.caseZ - gasket.thickness / 2,
    ),
    materials.matte,
    group,
  );
  const base = primary.caseZ - gasket.thickness;
  const shell = mesh(
    'engine-primary-cover',
    hullStack(primary.circles, primary.profile, primary.outlinePoints, -1, crease),
    materials.gloss,
    group,
  );
  shell.position.z = base;
  const plateau = base - at(primary.profile, -1)[1];

  const derbyBase = plateau + derby.sink;
  const derbyCover = mesh(
    'engine-derby-cover',
    revolve(
      derby.profile.map(([r, z]): Pair => [r, -z]),
      'z',
      { segments: derby.segments, crease },
    ),
    materials.gloss,
    group,
  );
  derbyCover.position.set(derby.center[0], derby.center[1], derbyBase);

  /* Inspection cover: an oval stack built along +z, turned to face out (-z). */
  const ins = primary.inspection;
  const face = plateau + 0.0004;
  const inspection = mesh(
    'engine-primary-inspection',
    ovalStack(ins.halfWidth, ins.halfHeight, ins.exponent, ins.profile, 64, true, crease),
    materials.gloss,
    group,
  );
  inspection.position.set(ins.center[0], ins.center[1], face);
  inspection.rotation.y = Math.PI;

  /* Screws: on bosses round the ledge, on the inspection cover and round the derby. */
  const b = primary.bolts;
  const ledge = base - depthAtInset(primary.profile, b.inset);
  const boss = primary.boss;
  const bossSize = new Vector3(boss.diameter, boss.height + boss.sink, boss.diameter);
  const bosses: Matrix4[] = [];
  const bolts: Matrix4[] = [];
  for (const p of flangeScrews(primary.circles, b.count, b.inset)) {
    bosses.push(placement(new Vector3(p.x, p.y, ledge + boss.sink), OUT, bossSize));
    bolts.push(placement(new Vector3(p.x, p.y, ledge - boss.height), OUT, b.size));
  }
  const inspectionTop = face - at(ins.profile, -1)[1];
  for (const [x, y] of ins.screws) {
    bolts.push(
      placement(
        new Vector3(ins.center[0] + x, ins.center[1] + y, inspectionTop + 0.0005),
        OUT,
        ins.screwSize,
      ),
    );
  }
  const derbyLedge = derbyBase - depthAtLathe(derby.profile, derby.bolts.radius);
  for (let k = 0; k < derby.bolts.count; k += 1) {
    const angle = (k / derby.bolts.count) * Math.PI * 2 + Math.PI / 2;
    bolts.push(
      placement(
        new Vector3(
          derby.center[0] + Math.cos(angle) * derby.bolts.radius,
          derby.center[1] + Math.sin(angle) * derby.bolts.radius,
          derbyLedge,
        ),
        OUT,
        derby.bolts.size,
      ),
    );
  }

  /* Drain plug under the cover on its boss, pointing down. */
  const drain = primary.drain;
  const down = new Vector3(0, -1, 0);
  const drainAt = new Vector3(drain.at[0], drain.at[1], base - drain.depth);
  bosses.push(placement(drainAt, down, new Vector3(drain.boss, drain.bossHeight, drain.boss)));
  instanced('engine-primary-bosses', bossGeometry(), materials.gloss, bosses, group);
  instanced('engine-primary-bolts', washerBoltGeometry(), materials.darkChrome, bolts, group);
  instanced(
    'engine-primary-drain',
    hexBoltGeometry(),
    materials.darkChrome,
    [placement(drainAt.clone().setY(drain.at[1] - drain.bossHeight), down, drain.size)],
    group,
  );
  return group;
}

/** Height of a lathe profile ([radius, height], centre outwards) at the given radius. */
function depthAtLathe(profile: readonly Pair[], radius: number): number {
  for (let i = 1; i < profile.length; i += 1) {
    const [a, za] = at(profile, i - 1);
    const [b, zb] = at(profile, i);
    if (b > a && radius >= a && radius <= b) {
      return za + ((zb - za) * (radius - a)) / (b - a);
    }
  }
  return at(profile, -1)[1];
}
