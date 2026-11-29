import { Group, Vector2, Vector3, type Matrix4 } from 'three';
import { ENGINE_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  buttonBoltGeometry,
  hullOfCircles,
  instanced,
  mesh,
  placement,
  revolve,
  sideSlab,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const d = ENGINE_DIMENSIONS;

/**
 * Primary drive on the left, from the engine sprocket back to the clutch: the gloss outer
 * primary cover with screws round its edge and the round derby cover over the clutch with
 * its own ring of screws. Origin: crankshaft centre.
 */
export function createPrimaryDrive(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'primary-drive';
  const { primary, derby } = d;
  const outline = hullOfCircles(primary.circles);
  mesh(
    'engine-primary-cover',
    sideSlab(
      outline,
      primary.halfDepth,
      Math.min(d.slabBevel, primary.halfDepth * 0.6),
      primary.centerZ,
    ),
    materials.gloss,
    group,
  );
  const face = primary.centerZ - primary.halfDepth;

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

  /* Cover screws: evenly round the outline, pulled in from the edge towards the nearest
     lobe centre; a ring of screws on the derby cover step. */
  const out = new Vector3(0, 0, -1);
  const bolts: Matrix4[] = outline
    .getSpacedPoints(primary.bolts.count)
    .slice(0, -1)
    .map((p) => {
      const nearest = primary.circles.reduce((best, circle) =>
        new Vector2(circle[0], circle[1]).distanceTo(p) - circle[2] >
        new Vector2(best[0], best[1]).distanceTo(p) - best[2]
          ? best
          : circle,
      );
      const inward = new Vector2(nearest[0], nearest[1]).sub(p).normalize();
      const at = p.clone().addScaledVector(inward, primary.bolts.inset);
      return placement(new Vector3(at.x, at.y, face), out, primary.bolts.size);
    });
  for (let k = 0; k < derby.bolts.count; k += 1) {
    const angle = (k / derby.bolts.count) * Math.PI * 2 + Math.PI / 2;
    bolts.push(
      placement(
        new Vector3(
          derby.center[0] + Math.cos(angle) * derby.bolts.radius,
          derby.center[1] + Math.sin(angle) * derby.bolts.radius,
          derby.z - derby.bolts.lift,
        ),
        out,
        derby.bolts.size,
      ),
    );
  }
  instanced('engine-primary-bolts', buttonBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
