import {
  BoxGeometry,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { ENGINE_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  at,
  buttonBoltGeometry,
  densify,
  hullOfCircles,
  instanced,
  mesh,
  placement,
  plate,
  revolve,
  ringProfile,
  roundedRect,
  sideSlab,
  superellipseShape,
  sweep,
  vec,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const d = ENGINE_DIMENSIONS;

/** Unit cooling fin: rounded square 1 × 1 across x/z, 1 thick along +y, few arc segments. */
function finGeometry(): BufferGeometry {
  const shape = roundedRect(1, 1, d.fins.corner);
  const geometry = new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 3 });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/** Fin transforms for one cylinder tilted about z. */
function finTransforms(tilt: number): Matrix4[] {
  const transforms: Matrix4[] = [];
  const spin = new Matrix4().makeRotationZ(tilt);
  for (const band of [d.fins.barrel, d.fins.head]) {
    for (let k = 0; k < band.count; k += 1) {
      const t = band.count > 1 ? k / (band.count - 1) : 0;
      const y = band.from + (band.to - band.from) * t;
      const sx = band.x[0] + (band.x[1] - band.x[0]) * t;
      const sz = band.z[0] + (band.z[1] - band.z[0]) * t;
      const local = new Matrix4().compose(
        new Vector3(0, y - d.fins.thickness / 2, 0),
        new Quaternion(),
        new Vector3(sx, d.fins.thickness, sz),
      );
      transforms.push(spin.clone().multiply(local));
    }
  }
  return transforms;
}

/** Copper strip round the bottom edge of a rocker box. */
function rockerAccentGeometry(): BufferGeometry {
  const { lengthX, widthZ, corner } = d.rocker;
  const a = d.rockerAccent;
  const outer = roundedRect(lengthX + a.inset * 2, widthZ + a.inset * 2, corner + a.inset);
  outer.holes.push(roundedRect(lengthX - a.width, widthZ - a.width, corner - a.width / 2));
  return plate(outer, a.height, 0.0015);
}

/** Open belt loop round the transmission sprocket and the rear pulley (engine space). */
function beltPath(): Vector3[] {
  const belt = d.belt;
  const rear = LAYOUT.rearAxle.clone().sub(LAYOUT.crank);
  const c1 = new Vector2(belt.sprocket[0], belt.sprocket[1]);
  const c2 = new Vector2(rear.x, rear.y);
  const r1 = belt.sprocketRadius + belt.halfThickness;
  const r2 = 0.1495 + belt.halfThickness;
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
  return densify(points, 0.05).slice(0, -1);
}

/**
 * 45° V-twin from the photo: crankcase, transmission and oil pan; gloss primary cover with
 * a derby cover (left) and a round cam cover with a copper ring (right); two finned
 * cylinders (fins instanced) with head cores and gloss rocker boxes edged in copper; copper
 * pushrod tubes; a stadium air cleaner with pleated element and trimmed cover; oil filter;
 * the belt final drive on the left. Origin: crankshaft centre.
 */
export function createEngine(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'engine';

  const slab = (circles: Parameters<typeof hullOfCircles>[0], halfDepth: number, centerZ = 0) =>
    sideSlab(hullOfCircles(circles), halfDepth, Math.min(d.slabBevel, halfDepth * 0.6), centerZ);
  mesh(
    'engine-crankcase',
    slab(d.crankcase.circles, d.crankcase.halfDepth),
    materials.satin,
    group,
  );
  mesh(
    'engine-transmission',
    slab(d.transmission.circles, d.transmission.halfDepth),
    materials.satin,
    group,
  );
  mesh('engine-oil-pan', slab(d.oilPan.circles, d.oilPan.halfDepth), materials.satin, group);
  mesh(
    'engine-primary-cover',
    slab(d.primary.circles, d.primary.halfDepth, d.primary.centerZ),
    materials.gloss,
    group,
  );
  mesh(
    'engine-transmission-cover',
    slab(d.transmissionCover.circles, d.transmissionCover.halfDepth, d.transmissionCover.centerZ),
    materials.gloss,
    group,
  );

  /* Round covers: cam cover faces +z, derby cover faces -z. */
  const cam = mesh(
    'engine-cam-cover',
    revolve([...d.camCover.profile].reverse(), 'z'),
    materials.gloss,
    group,
  );
  cam.position.set(d.camCover.center[0], d.camCover.center[1], d.camCover.z);
  const accent = d.camCover.accent;
  const camRing = mesh(
    'engine-cam-accent',
    revolve(ringProfile(accent.inner, accent.outer, accent.z - 0.003, accent.z), 'z'),
    materials.copper,
    group,
  );
  camRing.position.copy(cam.position);
  const derby = mesh(
    'engine-derby-cover',
    revolve(
      d.derby.profile.map(([r, z]): Pair => [r, -z]),
      'z',
    ),
    materials.gloss,
    group,
  );
  derby.position.set(d.derby.center[0], d.derby.center[1], d.derby.z);

  const camBolts: Matrix4[] = [];
  for (let k = 0; k < d.camCover.bolts.count; k += 1) {
    const angle = (k / d.camCover.bolts.count) * Math.PI * 2 + 0.3;
    camBolts.push(
      placement(
        new Vector3(
          d.camCover.center[0] + Math.cos(angle) * d.camCover.bolts.radius,
          d.camCover.center[1] + Math.sin(angle) * d.camCover.bolts.radius,
          d.camCover.z + 0.014,
        ),
        new Vector3(0, 0, 1),
        d.camCover.bolts.size,
      ),
    );
  }
  instanced('engine-cover-bolts', buttonBoltGeometry(), materials.darkChrome, camBolts, group);

  /* Cylinders share geometry; only the tilt differs. Fins are one instanced draw. */
  const barrel = revolve(d.barrelProfile, 'y');
  const { head, rocker } = d;
  const headGeometry = plate(
    roundedRect(head.lengthX, head.widthZ, head.corner),
    head.height,
    head.bevel,
  );
  headGeometry.translate(0, head.base, 0);
  const rockerGeometry = plate(
    roundedRect(rocker.lengthX, rocker.widthZ, rocker.corner),
    rocker.height,
    rocker.bevel,
  );
  rockerGeometry.translate(0, rocker.base, 0);
  const accentGeometry = rockerAccentGeometry();
  accentGeometry.translate(0, rocker.base, 0);

  const cylinders: [string, number][] = [
    ['front', LAYOUT.frontCylinderTilt],
    ['rear', LAYOUT.rearCylinderTilt],
  ];
  const fins: Matrix4[] = [];
  for (const [name, tilt] of cylinders) {
    const cylinder = new Group();
    cylinder.name = `engine-cylinder-${name}`;
    cylinder.rotation.z = tilt;
    mesh(`engine-barrel-${name}`, barrel, materials.satin, cylinder);
    mesh(`engine-head-${name}`, headGeometry, materials.satin, cylinder);
    mesh(`engine-rocker-${name}`, rockerGeometry, materials.gloss, cylinder);
    mesh(`engine-rocker-accent-${name}`, accentGeometry, materials.copper, cylinder);
    group.add(cylinder);
    fins.push(...finTransforms(tilt));

    const { camEnd, headEnds, camSpread, radius, collarRadius } = d.pushrods;
    headEnds.forEach((headEnd, index) => {
      const top = LAYOUT.cylinderPoint(tilt, headEnd).sub(LAYOUT.crank);
      const spread = (index === 0 ? 1 : -1) * camSpread;
      const bottom = vec(camEnd).add(new Vector3(spread, 0, 0));
      const tubePath = densify([bottom, top], 0.01);
      mesh(
        `engine-pushrod-${name}`,
        sweep(tubePath, {
          radius: (t) => (t < 0.08 || t > 0.9 ? collarRadius : t < 0.5 ? radius * 1.08 : radius),
          radial: 14,
          caps: true,
        }),
        materials.copper,
        group,
      );
    });
  }
  instanced('engine-fins', finGeometry(), materials.satin, fins, group);

  /* Air cleaner: backplate, pleated element, domed cover with a polished trim ring. */
  const ac = d.airCleaner;
  const cleaner = new Group();
  cleaner.name = 'engine-air-cleaner';
  cleaner.position.set(ac.center[0], ac.center[1], 0);
  group.add(cleaner);
  const outline = (grow: number) =>
    superellipseShape(ac.halfWidth + grow, ac.halfHeight + grow, ac.exponent);
  mesh(
    'engine-air-cleaner-back',
    sideSlab(outline(0.008), ac.backDepth / 2, 0.003, ac.backZ + ac.backDepth / 2),
    materials.gloss,
    cleaner,
  );
  const elementZ = ac.backZ + ac.backDepth;
  mesh(
    'engine-air-cleaner-element',
    sideSlab(outline(-0.006), ac.elementDepth / 2, 0, elementZ + ac.elementDepth / 2),
    materials.satin,
    cleaner,
  );
  const pleats: Matrix4[] = [];
  const pleatShape = outline(-0.006).getPoints(ac.pleats / 2);
  const perimeter = densify(
    pleatShape.map((p) => new Vector3(p.x, p.y, 0)),
    0.0001,
  );
  for (let k = 0; k < ac.pleats; k += 1) {
    const point = at(perimeter, Math.floor((k / ac.pleats) * (perimeter.length - 1)));
    const next = at(perimeter, Math.floor(((k + 0.5) / ac.pleats) * (perimeter.length - 1)));
    const tangent = next.clone().sub(point).normalize();
    const normal = new Vector3(tangent.y, -tangent.x, 0);
    pleats.push(
      placement(
        point
          .clone()
          .addScaledVector(normal, ac.pleatDepth / 2)
          .setZ(elementZ + ac.elementDepth / 2),
        normal,
        new Vector3(0.0022, ac.pleatDepth, ac.elementDepth),
      ),
    );
  }
  instanced(
    'engine-air-cleaner-pleats',
    new BoxGeometry(1, 1, 1),
    materials.satin,
    pleats,
    cleaner,
  );
  const coverZ = elementZ + ac.elementDepth;
  mesh(
    'engine-air-cleaner-cover',
    sideSlab(outline(0), ac.coverDepth / 2, ac.coverBevel, coverZ + ac.coverDepth / 2),
    materials.gloss,
    cleaner,
  );
  const trim = outline(0.003);
  trim.holes.push(outline(-ac.trimWidth));
  mesh(
    'engine-air-cleaner-trim',
    sideSlab(trim, 0.003, 0.0012, coverZ + 0.003),
    materials.darkChrome,
    cleaner,
  );

  /* Oil filter canister at the front of the crankcase. */
  const filter = mesh(
    'engine-oil-filter',
    revolve(
      [
        [0, 0],
        [d.oilFilter.radius * 0.8, 0],
        [d.oilFilter.radius, 0.006],
        [d.oilFilter.radius, d.oilFilter.length - 0.01],
        [d.oilFilter.radius * 0.85, d.oilFilter.length],
        [0, d.oilFilter.length],
      ],
      'y',
    ),
    materials.gloss,
    group,
  );
  filter.position.copy(vec(d.oilFilter.at));
  filter.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), vec(d.oilFilter.axis).normalize());

  /* Belt final drive: sprocket on the transmission output and the toothed belt loop. */
  const sprocket = mesh(
    'engine-belt-sprocket',
    revolve(ringProfile(0.012, d.belt.sprocketRadius, -d.belt.halfWidth, d.belt.halfWidth), 'z', {
      segments: 32,
    }),
    materials.satin,
    group,
  );
  sprocket.position.set(d.belt.sprocket[0], d.belt.sprocket[1], d.belt.z);
  mesh(
    'engine-belt',
    sweep(beltPath(), {
      radius: d.belt.halfWidth,
      radiusB: d.belt.halfThickness,
      normalHint: new Vector3(0, 0, 1),
      radial: 12,
      closed: true,
    }),
    materials.grip,
    group,
  );
  return group;
}
