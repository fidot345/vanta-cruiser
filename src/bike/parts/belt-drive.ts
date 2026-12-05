import {
  BoxGeometry,
  Group,
  Matrix4,
  Path,
  Shape,
  Vector2,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
} from 'three';
import { ENGINE_DIMENSIONS, WHEEL_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  buttonBoltGeometry,
  degToRad,
  at,
  densify,
  extrude,
  instanced,
  mesh,
  placement,
  revolve,
  ringProfile,
  sweep,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const belt = ENGINE_DIMENSIONS.belt;
const pulley = WHEEL_DIMENSIONS.pulley;

interface BeltLoop {
  /** Closed belt centre line, bike space. */
  points: Vector3[];
  /** Ends of the upper straight run: on the sprocket and on the pulley. */
  upper: [Vector3, Vector3];
}

/** Open belt loop round the gearbox sprocket and the rear pulley (bike space). */
function beltLoop(): BeltLoop {
  const sprocket = LAYOUT.crank.clone().add(new Vector3(belt.sprocket[0], belt.sprocket[1], 0));
  const c1 = new Vector2(sprocket.x, sprocket.y);
  const c2 = new Vector2(LAYOUT.rearAxle.x, LAYOUT.rearAxle.y);
  const r1 = belt.sprocketRadius + belt.halfThickness;
  const r2 = pulley.tip + belt.halfThickness;
  const span = c2.clone().sub(c1);
  const distance = span.length();
  const u = span.clone().divideScalar(distance);
  const n = new Vector2(-u.y, u.x);
  const a = (r1 - r2) / distance;
  const s = Math.sqrt(1 - a * a);
  const upper = u.clone().multiplyScalar(a).addScaledVector(n, s);
  const lower = u.clone().multiplyScalar(a).addScaledVector(n, -s);
  const angleUp = Math.atan2(upper.y, upper.x);
  let angleLow = Math.atan2(lower.y, lower.x);
  while (angleLow > angleUp) {
    angleLow -= Math.PI * 2;
  }
  const wrapRear = angleUp - angleLow;
  const points: Vector3[] = [];
  const arc = (c: Vector2, r: number, from: number, sweepAngle: number, steps: number): void => {
    for (let k = 0; k <= steps; k += 1) {
      const angle = from - (sweepAngle * k) / steps;
      points.push(new Vector3(c.x + Math.cos(angle) * r, c.y + Math.sin(angle) * r, belt.z));
    }
  };
  arc(c2, r2, angleUp, wrapRear, 56);
  arc(c1, r1, angleLow, Math.PI * 2 - wrapRear, 20);
  const onCircle = (c: Vector2, r: number, angle: number): Vector3 =>
    new Vector3(c.x + Math.cos(angle) * r, c.y + Math.sin(angle) * r, belt.z);
  return {
    points: densify(points, 0.05).slice(0, -1),
    upper: [onCircle(c1, r1, angleUp), onCircle(c2, r2, angleUp)],
  };
}

/** Teeth of the belt, placed round its loop; the drive rig runs them with the rear wheel. */
export interface BeltTeeth {
  /** Number of teeth: a whole number round the loop, so the belt runs on without a seam. */
  readonly count: number;
  /**
   * Belt travel per radian of the rear pulley, metres: one turn of the pulley moves the belt
   * a whole number of teeth, so a wheel angle wrapped to one turn places them the same.
   */
  readonly pitchRadius: number;
  /** Writes the teeth into the mesh, the belt run on by `travel` metres along its loop. */
  place: (mesh: InstancedMesh, travel: number) => void;
}

/**
 * Teeth on the inner face of the belt loop, one per pitch: each tooth runs across the belt
 * and stands in towards the inside of the loop. The pitch is the config's, shortened or
 * stretched a little to fit the loop a whole number of times; between the loop's points the
 * teeth turn smoothly with it.
 */
export function createBeltTeeth(): BeltTeeth {
  const t = belt.teeth;
  const { points } = beltLoop();
  const loop = [...points, at(points, 0)];
  let area = 0;
  const lengths = [0];
  for (let i = 1; i < loop.length; i += 1) {
    const a = at(loop, i - 1);
    const b = at(loop, i);
    area += a.x * b.y - b.x * a.y;
    lengths.push(at(lengths, i - 1) + a.distanceTo(b));
  }
  /* Counter-clockwise loops have the inside on the left of the direction of travel. */
  const side = area > 0 ? 1 : -1;
  const total = at(lengths, -1);
  const count = Math.round(total / t.pitch);
  const pitch = total / count;
  const teethPerTurn = Math.round((Math.PI * 2 * (pulley.tip + belt.halfThickness)) / pitch);
  /* Direction of the loop at each of its points: the mean of the segments on either side. */
  const segment = (i: number): Vector3 =>
    at(loop, i + 1)
      .clone()
      .sub(at(loop, i))
      .normalize();
  const tangents = points.map((_, i) =>
    segment(i)
      .add(segment(i === 0 ? points.length - 1 : i - 1))
      .normalize(),
  );
  tangents.push(at(tangents, 0));

  const point = new Vector3();
  const along = new Vector3();
  const inward = new Vector3();
  const across = new Vector3(0, 0, belt.halfWidth * 1.9);
  const matrix = new Matrix4();
  const lift = belt.halfThickness + t.height / 2 - 0.0004;

  const place = (mesh: InstancedMesh, travel: number): void => {
    const shift = ((travel % pitch) + pitch) % pitch;
    let i = 0;
    for (let k = 0; k < count; k += 1) {
      const s = k * pitch + shift;
      while (i < loop.length - 2 && at(lengths, i + 1) <= s) {
        i += 1;
      }
      const f = (s - at(lengths, i)) / (at(lengths, i + 1) - at(lengths, i));
      point.copy(at(loop, i)).lerp(at(loop, i + 1), f);
      along
        .copy(at(tangents, i))
        .lerp(at(tangents, i + 1), f)
        .normalize();
      inward.set(-along.y, along.x, 0).multiplyScalar(side);
      point.addScaledVector(inward, lift);
      matrix.makeBasis(along.multiplyScalar(t.length), inward.multiplyScalar(t.height), across);
      matrix.setPosition(point);
      mesh.setMatrixAt(k, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return { count, pitchRadius: (teethPerTurn * pitch) / (Math.PI * 2), place };
}

/** Toothed belt pulley with lightening windows, on the rear wheel's left face. */
function pulleyGeometry(): BufferGeometry {
  const outline: Vector2[] = [];
  const pitch = (Math.PI * 2) / pulley.teeth;
  const toothProfile: Pair[] = [
    [0, pulley.root],
    [0.3, pulley.root],
    [0.42, pulley.tip],
    [0.88, pulley.tip],
    [1, pulley.root],
  ];
  for (let k = 0; k < pulley.teeth; k += 1) {
    for (const [fraction, radius] of toothProfile.slice(0, -1)) {
      const angle = (k + fraction) * pitch;
      outline.push(new Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
    }
  }
  const shape = new Shape(outline);
  const bore = new Path();
  bore.absarc(0, 0, pulley.inner, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  for (let k = 0; k < pulley.windows; k += 1) {
    const middle = (k / pulley.windows) * Math.PI * 2;
    const half = degToRad(pulley.windowSpanDeg) / 2;
    const window = new Path();
    window.absarc(0, 0, pulley.windowOuter, middle - half, middle + half, false);
    window.absarc(0, 0, pulley.windowInner, middle + half, middle - half, true);
    window.closePath();
    shape.holes.push(window);
  }
  const geometry = extrude(shape, pulley.to - pulley.from, 0.0015);
  geometry.translate(0, 0, pulley.from);
  return geometry;
}

/**
 * Belt final drive on the left: the gearbox output sprocket, the carbon belt with its teeth
 * on the inner face, the 66-tooth rear pulley with lightening windows bolted to the wheel
 * hub, and the gloss guard with a rolled lip over the upper run. Modelled in bike space.
 */
export function createBeltDrive(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'belt-drive';
  const loop = beltLoop();

  const sprocket = mesh(
    'engine-belt-sprocket',
    revolve(ringProfile(0.012, belt.sprocketRadius, -belt.halfWidth, belt.halfWidth), 'z', {
      segments: 32,
    }),
    materials.satin,
    group,
  );
  sprocket.position.copy(LAYOUT.crank).add(new Vector3(belt.sprocket[0], belt.sprocket[1], belt.z));
  mesh(
    'engine-belt',
    sweep(loop.points, {
      radius: belt.halfWidth,
      radiusB: belt.halfThickness,
      normalHint: new Vector3(0, 0, 1),
      radial: 12,
      closed: true,
    }),
    materials.grip,
    group,
  );
  const teeth = createBeltTeeth();
  const teethMesh = instanced(
    'engine-belt-teeth',
    new BoxGeometry(1, 1, 1),
    materials.grip,
    Array.from({ length: teeth.count }, () => new Matrix4()),
    group,
  );
  teeth.place(teethMesh, 0);
  teethMesh.computeBoundingSphere();

  const wheelPulley = mesh('wheel-rear-pulley', pulleyGeometry(), materials.gloss, group);
  wheelPulley.position.copy(LAYOUT.rearAxle);
  const bolts: Matrix4[] = [];
  for (let k = 0; k < pulley.bolts.count; k += 1) {
    const angle = (k / pulley.bolts.count) * Math.PI * 2 + Math.PI / pulley.windows;
    bolts.push(
      placement(
        LAYOUT.rearAxle
          .clone()
          .add(
            new Vector3(
              Math.cos(angle) * pulley.bolts.radius,
              Math.sin(angle) * pulley.bolts.radius,
              pulley.from,
            ),
          ),
        new Vector3(0, 0, -1),
        pulley.bolts.size,
      ),
    );
  }
  instanced('belt-pulley-bolts', buttonBoltGeometry(), materials.darkChrome, bolts, group);

  /* Guard over the rear part of the upper run, standing off the belt. */
  const [from, to] = loop.upper;
  const run = to.clone().sub(from);
  const up = new Vector3(-run.y, run.x, 0).normalize();
  const guard = belt.guard;
  const start = from.clone().lerp(to, guard.from).addScaledVector(up, guard.gap);
  const end = from.clone().lerp(to, guard.to).addScaledVector(up, guard.gap);
  mesh(
    'belt-guard',
    sweep(densify([start, end], 0.02), {
      radius: guard.thickness / 2,
      radiusB: guard.halfWidth,
      normalHint: up,
      radial: 16,
      caps: true,
    }),
    materials.gloss,
    group,
  );
  /* Rolled lip along the guard's outer edge, turned down over the belt. */
  const lipOffset = new Vector3(0, 0, -guard.halfWidth).addScaledVector(up, -guard.lip.drop);
  mesh(
    'belt-guard-lip',
    sweep(densify([start.clone().add(lipOffset), end.clone().add(lipOffset)], 0.02), {
      radius: guard.lip.radius,
      radial: 10,
      caps: true,
    }),
    materials.gloss,
    group,
  );
  return group;
}
