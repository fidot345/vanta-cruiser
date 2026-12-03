import { CatmullRomCurve3, Group, Shape, Vector2, Vector3, type Matrix4 } from 'three';
import { FORK_DIMENSIONS, FRAME_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  at,
  barProfile,
  buttonBoltGeometry,
  filletProfile,
  lengthFractions,
  hexBoltGeometry,
  instanced,
  mesh,
  mirrorZ,
  placement,
  revolve,
  roundedPolygon,
  roundedRect,
  sideSlab,
  tube,
  vec,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const dims = FRAME_DIMENSIONS;

/** Weld bead round a tube of radius `radius`, along +y centred on the origin. */
function weldGeometry(radius: number) {
  const { height, width } = dims.weld;
  const profile: Pair[] = [
    [radius - 0.0005, -width / 2],
    [radius + height * 0.55, -width / 4],
    [radius + height, 0],
    [radius + height * 0.55, width / 4],
    [radius - 0.0005, width / 2],
  ];
  return revolve(profile, 'y', { segments: 20 });
}

/** Point of a frame tube (same spline as `tube`) whose x is closest to `x`. */
function tubePointAtX(path: readonly Vector3[], x: number): Vector3 {
  const curve = new CatmullRomCurve3([...path], false, 'centripetal');
  let best = curve.getPoint(0);
  for (let k = 1; k <= 400; k += 1) {
    const point = curve.getPoint(k / 400);
    if (Math.abs(point.x - x) < Math.abs(best.x - x)) {
      best = point;
    }
  }
  return best;
}

/**
 * Side section of a bent plate: the bend line (filleted) as its top face and the same line
 * offset down by the thickness as its underside.
 */
function bentPlateShape(profile: readonly Pair[], bend: number, thickness: number): Shape {
  const line = filletProfile(profile, bend);
  const normals = line.map((_, i) => {
    const prev = at(line, Math.max(i - 1, 0));
    const next = at(line, Math.min(i + 1, line.length - 1));
    const along = next.clone().sub(prev).normalize();
    return new Vector2(-along.y, along.x);
  });
  const lower = line.map((point, i) => point.clone().addScaledVector(at(normals, i), thickness));
  return new Shape([...lower, ...[...line].reverse()]);
}

/**
 * Hardtail-look frame with a hidden rear shock, in gloss black: steering head with gusset
 * plates, single backbone under the tank, seat rails, seat posts, down tubes wrapping under
 * the engine to the swingarm pivot, the pivot cross tube, a cross tube under the gearbox
 * and the front engine mount (box cross member, clamp plates, through-bolt), with weld
 * beads where the tubes meet. Modelled in bike space.
 */
export function createFrame(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'frame';
  const black = materials.gloss;
  /* Deep gloss black, like the tank paint, on the parts in the bay under the tank. */
  const deep = materials.deepGloss;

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
  mesh('frame-backbone', tube(dims.backbone.map(vec), dims.tubeRadius), deep, group);

  for (const [name, path] of [
    ['seat-rail', dims.seatRail],
    ['seat-post', dims.seatPost],
    ['down-tube', dims.downTube],
  ] as const) {
    const right = path.map(vec);
    mesh(`frame-${name}-right`, tube(right, dims.tubeRadius), black, group);
    mesh(`frame-${name}-left`, tube(right.map(mirrorZ), dims.tubeRadius), black, group);
  }

  const pivotTube = mesh(
    'frame-pivot',
    revolve(barProfile(dims.pivotRadius, dims.pivotHalfLength), 'z'),
    black,
    group,
  );
  pivotTube.position.copy(LAYOUT.swingarmPivot);

  /* Cross tube between the lower rails under the gearbox. */
  const rail = dims.downTube.map(vec);
  const crossAt = tubePointAtX(rail, dims.lowerCross.x);
  const cross = mesh(
    'frame-lower-cross',
    revolve(barProfile(dims.lowerCross.radius, crossAt.z), 'z', { segments: 24 }),
    black,
    group,
  );
  cross.position.set(crossAt.x, crossAt.y, 0);

  /* Skid plate under the front of the engine, bolted to the lower rails; cradle gussets. */
  const sp = dims.skidPlate;
  mesh(
    'frame-skid-plate',
    sideSlab(bentPlateShape(sp.profile, sp.bend, sp.thickness), sp.halfWidth, sp.bevel),
    black,
    group,
  );
  const skidLine = filletProfile(sp.profile, sp.bend);
  const skidFractions = lengthFractions(skidLine);
  const skidBolts: Matrix4[] = [];
  for (const f of sp.bolts) {
    const index = Math.max(
      1,
      skidFractions.findIndex((value) => value >= f),
    );
    const point = at(skidLine, index);
    for (const side of [1, -1]) {
      skidBolts.push(
        placement(
          new Vector3(point.x, point.y - sp.thickness, side * crossAt.z),
          new Vector3(0, -1, 0),
          sp.boltSize,
        ),
      );
    }
  }
  instanced('frame-skid-bolts', buttonBoltGeometry(), materials.darkChrome, skidBolts, group);
  const cg = dims.cradleGusset;
  const cradle = roundedPolygon(cg.outline, cg.corners);
  for (const side of [1, -1]) {
    mesh(
      'frame-cradle-gusset',
      sideSlab(cradle, cg.thickness / 2, cg.bevel, side * cg.z),
      black,
      group,
    );
  }

  /* Gusset plates either side of the steering head. */
  const g = dims.headGusset;
  const gusset = roundedPolygon(g.outline, g.corners);
  for (const side of [1, -1]) {
    mesh('frame-head-gusset', sideSlab(gusset, g.thickness / 2, g.bevel, side * g.z), deep, group);
  }

  /* Front engine mount: cross member between the down tubes, clamp plates, through-bolt. */
  const m = dims.engineMount;
  const member = m.crossMember;
  const memberRail = tubePointAtX(rail.slice(0, 5), member.x);
  mesh(
    'frame-engine-mount-member',
    sideSlab(
      roundedRect(member.length, member.height, member.corner, member.x, member.y),
      memberRail.z,
      member.bevel,
    ),
    deep,
    group,
  );
  const plate = roundedPolygon(m.plate.outline, m.plate.corner);
  for (const side of [1, -1]) {
    mesh(
      'frame-engine-mount-plate',
      sideSlab(plate, m.plate.thickness / 2, m.plate.bevel, side * m.plate.z),
      deep,
      group,
    );
  }
  const bolt = mesh(
    'frame-engine-mount-bolt',
    revolve(barProfile(m.bolt.radius, m.bolt.halfLength), 'z', { segments: 16 }),
    materials.darkChrome,
    group,
  );
  bolt.position.set(m.bolt.at[0], m.bolt.at[1], 0);
  const outside = m.plate.z + m.plate.thickness / 2;
  instanced(
    'frame-engine-mount-nuts',
    hexBoltGeometry(),
    materials.darkChrome,
    [1, -1].map((side) =>
      placement(
        new Vector3(m.bolt.at[0], m.bolt.at[1], side * outside),
        new Vector3(0, 0, side),
        m.bolt.head,
      ),
    ),
    group,
  );

  /* Weld beads where the tubes meet: backbone and down tubes at the head, seat posts at
     the rails and the pivot, down tubes at the pivot, seat rails at the backbone. */
  const joints: { point: Vector3; along: Vector3 }[] = [];
  const startOf = (path: readonly Vector3[]) => ({
    point: at(path, 0),
    along: at(path, 1).clone().sub(at(path, 0)),
  });
  const endOf = (path: readonly Vector3[]) => ({
    point: at(path, -1),
    along: at(path, -2).clone().sub(at(path, -1)),
  });
  const backbone = dims.backbone.map(vec);
  joints.push(startOf(backbone));
  for (const side of [1, -1]) {
    const flip = (path: readonly (readonly [number, number, number])[]) =>
      path.map((point) => (side > 0 ? vec(point) : mirrorZ(vec(point))));
    const down = flip(dims.downTube);
    const post = flip(dims.seatPost);
    const seatRail = flip(dims.seatRail);
    joints.push(startOf(down), endOf(down), startOf(post), endOf(post), startOf(seatRail));
  }
  const welds: Matrix4[] = joints.map(({ point, along }) =>
    placement(point.clone().addScaledVector(along.clone().normalize(), 0.024), along),
  );
  instanced('frame-welds', weldGeometry(dims.tubeRadius), black, welds, group);
  return group;
}
