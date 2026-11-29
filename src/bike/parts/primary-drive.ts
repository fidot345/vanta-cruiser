import { Group, Vector2, Vector3, type Matrix4 } from 'three';
import { ENGINE_DIMENSIONS, type Circle, type Pair } from '../../config/bike.ts';
import {
  at,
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

/**
 * Primary drive on the left, from the engine sprocket back to the clutch: the cast gloss
 * cover on its gasket, with a flange standing proud, screws with washers round the face, a
 * rounded shoulder and a domed face; the oval inspection cover on four screws, and the
 * round derby cover over the clutch with its own ring of screws. Origin: crankshaft
 * centre.
 */
export function createPrimaryDrive(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'primary-drive';
  const { primary, derby, gasket } = d;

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
  const shell = mesh(
    'engine-primary-cover',
    hullStack(primary.circles, primary.profile, primary.outlinePoints, -1),
    materials.gloss,
    group,
  );
  shell.position.z = primary.caseZ - gasket.thickness;

  const derbyCover = mesh(
    'engine-derby-cover',
    revolve(
      derby.profile.map(([r, z]): Pair => [r, -z]),
      'z',
    ),
    materials.gloss,
    group,
  );
  derbyCover.position.set(derby.center[0], derby.center[1], derby.z);

  /* Inspection cover: an oval stack built along +z, turned to face out (-z). */
  const ins = primary.inspection;
  const face = primary.caseZ - gasket.thickness - (at(primary.profile, -1)[1] - 0.0004);
  const inspection = mesh(
    'engine-primary-inspection',
    ovalStack(ins.halfWidth, ins.halfHeight, ins.exponent, ins.profile, 64),
    materials.gloss,
    group,
  );
  inspection.position.set(ins.center[0], ins.center[1], face);
  inspection.rotation.y = Math.PI;

  const b = primary.bolts;
  const flangeFace = primary.caseZ - gasket.thickness - b.depth;
  const bolts: Matrix4[] = flangeScrews(primary.circles, b.count, b.inset).map((p) =>
    placement(new Vector3(p.x, p.y, flangeFace), OUT, b.size),
  );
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
  for (let k = 0; k < derby.bolts.count; k += 1) {
    const angle = (k / derby.bolts.count) * Math.PI * 2 + Math.PI / 2;
    bolts.push(
      placement(
        new Vector3(
          derby.center[0] + Math.cos(angle) * derby.bolts.radius,
          derby.center[1] + Math.sin(angle) * derby.bolts.radius,
          derby.z - derby.bolts.lift,
        ),
        OUT,
        derby.bolts.size,
      ),
    );
  }
  instanced('engine-primary-bolts', washerBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
