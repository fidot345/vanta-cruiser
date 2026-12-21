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

/**
 * The pulley's outline over one tooth pitch, as fractions of the pitch from the start of a
 * groove: the groove's root runs to `rootEnd`, a flank rises to the tip at `tipStart`, the
 * tip runs to `tipEnd`, and a flank of the same width falls to the next groove.
 */
const PULLEY_TOOTH = { rootEnd: 0.3, tipStart: 0.42, tipEnd: 0.88 } as const;
/** Middle of a groove, as a fraction of the pitch: half way along its root, flanks alike. */
const GROOVE_MIDDLE = PULLEY_TOOTH.rootEnd / 2;

interface Circle {
  centre: Vector2;
  radius: number;
}

interface BeltLoop {
  /** Closed belt centre line, bike space. */
  points: Vector3[];
  /** Ends of the upper straight run: on the sprocket and on the pulley. */
  upper: [Vector3, Vector3];
  /** Ends of the lower straight run: on the pulley and on the sprocket. */
  lower: [Vector3, Vector3];
  /** The centre line round the sprocket and round the rear pulley. */
  sprocket: Circle;
  pulley: Circle;
  /**
   * Angles about each centre where the upper and the lower run leave it. The loop starts on
   * the pulley at `angleUp` and runs with the angle falling: round the pulley through
   * `wrapRear`, along the lower run, round the sprocket, back along the upper run.
   */
  angleUp: number;
  angleLow: number;
  wrapRear: number;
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
    lower: [onCircle(c2, r2, angleLow), onCircle(c1, r1, angleLow)],
    sprocket: { centre: c1, radius: r1 },
    pulley: { centre: c2, radius: r2 },
    angleUp,
    angleLow,
    wrapRear,
  };
}

/** Teeth of the belt, placed round its loop; the drive rig runs them with the rear wheel. */
export interface BeltTeeth {
  /** Number of teeth: a whole number round the loop, so the belt runs on without a seam. */
  readonly count: number;
  /** Distance between neighbouring teeth along the belt's pitch line, metres. */
  readonly pitch: number;
  /**
   * Radius of the belt's pitch line round the rear pulley, metres: the belt's travel per
   * radian of the pulley. One turn of the pulley moves the belt exactly one pitch per pulley
   * tooth, so the teeth stay in the grooves as it turns, and a wheel angle wrapped to one
   * turn places them the same.
   */
  readonly pitchRadius: number;
  /** Writes the teeth into the mesh, the belt run on by `travel` metres along its loop. */
  place: (mesh: InstancedMesh, travel: number) => void;
}

/** A stretch of the loop: its length on the pitch line, and what lies at a distance along it. */
interface Stretch {
  length: number;
  /** Writes the centre-line point and the direction of travel `distance` along the stretch. */
  locate: (distance: number, point: Vector3, along: Vector3) => void;
}

/** The loop round a circle from the angle `from`, the angle falling through `turn`. */
function wrapStretch(circle: Circle, from: number, turn: number, pitchOffset: number): Stretch {
  const pitchRadius = circle.radius + pitchOffset;
  return {
    length: pitchRadius * turn,
    locate: (distance, point, along) => {
      const angle = from - distance / pitchRadius;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      point.set(
        circle.centre.x + cos * circle.radius,
        circle.centre.y + sin * circle.radius,
        belt.z,
      );
      along.set(sin, -cos, 0);
    },
  };
}

/** A straight run of the loop; the pitch line runs parallel to it, just as long. */
function runStretch([from, to]: [Vector3, Vector3]): Stretch {
  const length = from.distanceTo(to);
  const direction = to.clone().sub(from).divideScalar(length);
  return {
    length,
    locate: (distance, point, along) => {
      point.copy(from).addScaledVector(direction, distance);
      along.copy(direction);
    },
  };
}

/**
 * Teeth on the inner face of the belt loop, one per pitch: each tooth runs across the belt
 * and stands in towards the inside of the loop. The teeth are spaced along the belt's pitch
 * line, which runs parallel to the centre line a fraction of a millimetre off it, inside
 * the belt's thickness: on that line the loop holds a whole number of pitches near the
 * config's, and one turn of the pulley holds exactly one pitch per pulley tooth. Tooth 0 is
 * shifted so that the teeth on the wrap sit in the middle of the pulley's grooves.
 */
function createBeltTeeth(): BeltTeeth {
  const t = belt.teeth;
  const loop = beltLoop();
  const wrapFront = Math.PI * 2 - loop.wrapRear;
  const centreLength =
    loop.upper[0].distanceTo(loop.upper[1]) +
    loop.lower[0].distanceTo(loop.lower[1]) +
    loop.sprocket.radius * wrapFront +
    loop.pulley.radius * loop.wrapRear;
  const count = Math.round(centreLength / t.pitch);
  /*
   * The loop turns once round, so a line `pitchOffset` outside its centre line is
   * 2π·pitchOffset longer. Solve count · pitch = centreLength + 2π·pitchOffset with
   * pulley.teeth · pitch = 2π · (pulley radius + pitchOffset).
   */
  const pitchOffset =
    (pulley.teeth * centreLength - Math.PI * 2 * loop.pulley.radius * count) /
    (Math.PI * 2 * (count - pulley.teeth));
  const pitchRadius = loop.pulley.radius + pitchOffset;
  const pitch = (Math.PI * 2 * pitchRadius) / pulley.teeth;
  const stretches = [
    wrapStretch(loop.pulley, loop.angleUp, loop.wrapRear, pitchOffset),
    runStretch(loop.lower),
    wrapStretch(loop.sprocket, loop.angleLow, wrapFront, pitchOffset),
    runStretch(loop.upper),
  ];
  /*
   * Travel 0 puts tooth 0 at `angleUp` on the pulley; the grooves of the unturned pulley are
   * in the middle of each tooth pitch from angle 0. The shift moves the teeth on the wrap,
   * one pulley pitch apart, onto them.
   */
  const toothAngle = (Math.PI * 2) / pulley.teeth;
  const turns = loop.angleUp / toothAngle - GROOVE_MIDDLE;
  const phase = pitch * (turns - Math.floor(turns));

  const point = new Vector3();
  const along = new Vector3();
  const inward = new Vector3();
  /* Along × inward: a right-handed frame, or the teeth would be drawn inside out. */
  const across = new Vector3(0, 0, -belt.halfWidth * 1.9);
  const matrix = new Matrix4();
  const lift = belt.halfThickness + t.height / 2 - 0.0004;

  const place = (mesh: InstancedMesh, travel: number): void => {
    const shift = (((travel + phase) % pitch) + pitch) % pitch;
    let index = 0;
    let start = 0;
    for (let k = 0; k < count; k += 1) {
      const s = k * pitch + shift;
      let stretch = at(stretches, index);
      while (index < stretches.length - 1 && s >= start + stretch.length) {
        start += stretch.length;
        index += 1;
        stretch = at(stretches, index);
      }
      stretch.locate(s - start, point, along);
      /* The loop runs clockwise (its wraps turn the angle down): the inside is on the right. */
      inward.set(along.y, -along.x, 0);
      point.addScaledVector(inward, lift);
      matrix.makeBasis(along.multiplyScalar(t.length), inward.multiplyScalar(t.height), across);
      matrix.setPosition(point);
      mesh.setMatrixAt(k, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return { count, pitch, pitchRadius, place };
}

let sharedTeeth: BeltTeeth | undefined;

/**
 * The belt's teeth, built on the first call from the config alone: the belt mesh and the
 * rigs of the drive-in and the ride-off place the same teeth.
 */
export function beltTeeth(): BeltTeeth {
  sharedTeeth ??= createBeltTeeth();
  return sharedTeeth;
}

/** Toothed belt pulley with lightening windows, on the rear wheel's left face. */
function pulleyGeometry(): BufferGeometry {
  const outline: Vector2[] = [];
  const pitch = (Math.PI * 2) / pulley.teeth;
  const toothProfile: Pair[] = [
    [0, pulley.root],
    [PULLEY_TOOTH.rootEnd, pulley.root],
    [PULLEY_TOOTH.tipStart, pulley.tip],
    [PULLEY_TOOTH.tipEnd, pulley.tip],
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
 * on the inner face sitting in the grooves of the toothed rear pulley, the pulley with
 * lightening windows bolted to the wheel hub, and the gloss guard with a rolled lip over the
 * upper run. Modelled in bike space.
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
  const teeth = beltTeeth();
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
    materials.lacquer,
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
    materials.lacquer,
    group,
  );
  return group;
}
