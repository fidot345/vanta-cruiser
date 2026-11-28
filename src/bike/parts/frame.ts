import { Group, type Vector3 } from 'three';
import { FRAME_DIMENSIONS, FORK_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  alignY,
  barProfile,
  hullOfCircles,
  mesh,
  mirrorZ,
  revolve,
  sideSlab,
  tube,
  vec,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

type FenderSpec = typeof FRAME_DIMENSIONS.rearFender | typeof FRAME_DIMENSIONS.frontFender;

/** Fender shell: U-section revolved around the axle over an arc above the tyre. */
function fender(name: string, spec: FenderSpec, tyreRadius: number, materials: BikeMaterials) {
  const base = tyreRadius + spec.gap;
  const outer = spec.profile.map(([lift, across]): Pair => [base + lift, across]);
  const inner = [...spec.profile]
    .reverse()
    .map(([lift, across]): Pair => [base + lift - spec.thickness, across]);
  return mesh(
    name,
    revolve([...outer, ...inner, outer[0] ?? [base, 0]], 'z', {
      fromDeg: spec.fromDeg,
      toDeg: spec.toDeg,
    }),
    materials.matteBlack,
  );
}

/**
 * Softail-style frame: steering head, backbone under the tank, seat rails, down tubes
 * wrapping under the engine to the swingarm pivot, hidden mono shock, swingarm,
 * both fenders, chin fairing and forward-control foot pegs. Modelled in bike space.
 */
export function createFrame(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'frame';
  const dims = FRAME_DIMENSIONS;
  const black = materials.matteBlack;

  const headBottom = LAYOUT.lowerClamp
    .clone()
    .addScaledVector(LAYOUT.steeringUp, dims.headTube.inset);
  const headTop = LAYOUT.upperClamp
    .clone()
    .addScaledVector(
      LAYOUT.steeringUp,
      -(FORK_DIMENSIONS.clamp.upperThickness + dims.headTube.inset),
    );
  mesh('frame-head-tube', tube([headBottom, headTop], dims.headTube.radius), black, group);
  mesh('frame-backbone', tube(dims.backbone.map(vec), dims.tubeRadius), black, group);

  for (const [name, path] of [
    ['seat-rail', dims.seatRail],
    ['seat-post', dims.seatPost],
    ['down-tube', dims.downTube],
  ] as const) {
    const right = path.map(vec);
    mesh(`frame-${name}-right`, tube(right, dims.tubeRadius), black, group);
    mesh(`frame-${name}-left`, tube(right.map(mirrorZ), dims.tubeRadius), black, group);
  }

  const pivot = LAYOUT.swingarmPivot;
  const pivotTube = mesh(
    'frame-pivot',
    revolve(barProfile(dims.pivotRadius, dims.pivotHalfLength), 'z'),
    black,
    group,
  );
  pivotTube.position.copy(pivot);

  const arm = dims.swingarm;
  const rearAxle = LAYOUT.rearAxle;
  const armGeometry = sideSlab(
    hullOfCircles([
      [pivot.x, pivot.y, arm.pivotRadius],
      [rearAxle.x, rearAxle.y, arm.axleRadius],
    ]),
    arm.halfDepth,
    arm.halfDepth / 2,
  );
  for (const side of [1, -1]) {
    const armMesh = mesh('frame-swingarm', armGeometry, black, group);
    armMesh.position.z = side * arm.halfSpacing;
  }
  const braceAlong = (arm.braceX - pivot.x) / (rearAxle.x - pivot.x);
  const braceY = pivot.y + braceAlong * (rearAxle.y - pivot.y);
  const brace = mesh(
    'frame-swingarm-brace',
    revolve(barProfile(arm.braceRadius, arm.halfSpacing), 'z'),
    black,
    group,
  );
  brace.position.set(arm.braceX, braceY, 0);

  const shockFrom = vec(dims.shock.from);
  const shockAxis = vec(dims.shock.to).sub(shockFrom);
  const shockLength = shockAxis.length();
  const shock = mesh(
    'frame-shock',
    revolve(
      dims.shock.profile.map(([radius, along]): Pair => [radius, along * shockLength]),
      'y',
    ),
    black,
    group,
  );
  shock.position.copy(shockFrom);
  alignY(shock, shockAxis);

  const rearFender = fender(
    'frame-fender-rear',
    dims.rearFender,
    LAYOUT.rearTyre.outerRadius,
    materials,
  );
  rearFender.position.copy(rearAxle);
  const frontFender = fender(
    'frame-fender-front',
    dims.frontFender,
    LAYOUT.frontTyre.outerRadius,
    materials,
  );
  frontFender.position.copy(LAYOUT.frontAxle);
  group.add(rearFender, frontFender);

  mesh(
    'frame-chin-spoiler',
    sideSlab(
      hullOfCircles(dims.chinSpoiler.circles),
      dims.chinSpoiler.halfDepth,
      dims.chinSpoiler.bevel,
    ),
    black,
    group,
  );

  const peg = revolve(dims.footpeg.profile, 'z');
  for (const side of [1, -1]) {
    const center = vec(dims.footpeg.center);
    const mount = vec(dims.footpeg.mount);
    const flip = (point: Vector3): Vector3 => (side > 0 ? point : mirrorZ(point));
    const pegMesh = mesh('frame-footpeg', peg, materials.rubber, group);
    pegMesh.position.copy(flip(center));
    const pegInnerEnd = dims.footpeg.profile[0]?.[1] ?? 0;
    const inner = flip(center.clone().setZ(center.z + pegInnerEnd));
    mesh('frame-footpeg-mount', tube([flip(mount), inner], dims.footpeg.mountRadius), black, group);
  }
  return group;
}
