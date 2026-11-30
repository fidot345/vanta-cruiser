import {
  ExtrudeGeometry,
  Group,
  Matrix4,
  Path,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { ENGINE_DIMENSIONS, type Circle, type Pair } from '../../config/bike.ts';
import {
  at,
  bandProfile,
  extrude,
  filletProfile,
  framePlacement,
  hexBoltGeometry,
  hullOfCircles,
  instanced,
  lengthFractions,
  merge,
  mesh,
  placement,
  revolve,
  ringProfile,
  roundedPolygon,
  roundedRect,
  sideSlab,
  smoothPath,
  sweep,
  vec,
  washerBoltGeometry,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { bandClampGeometry, fittingGeometry, hose, type HoseParts } from '../shared/clamp.ts';

const d = ENGINE_DIMENSIONS;
const OUT = new Vector3(0, 0, 1);

/**
 * Unit cooling fin: rounded square 1 × 1 across x/z, 1 thick along +y, with chamfered top
 * and bottom edges (the chamfer stays thin when the fin is scaled to its real size).
 */
function finGeometry(): BufferGeometry {
  const { along, across } = d.fins.chamfer;
  const shape = roundedRect(1, 1, d.fins.corner);
  const geometry = new ExtrudeGeometry(shape, {
    depth: 1 - along * 2,
    bevelEnabled: true,
    bevelThickness: along,
    bevelSize: across,
    bevelOffset: -across,
    bevelSegments: 1,
    curveSegments: 3,
  });
  geometry.translate(0, 0, along);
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

/** Screws evenly round a hull outline, pulled in towards the nearest lobe centre. */
function edgeScrews(
  circles: readonly Circle[],
  count: number,
  inset: number,
  z: number,
  facing: Vector3,
  size: number,
): Matrix4[] {
  const outline = hullOfCircles(circles);
  return outline
    .getSpacedPoints(count)
    .slice(0, count)
    .map((p) => {
      const nearest = circles.reduce((best, circle) =>
        new Vector2(circle[0], circle[1]).distanceTo(p) - circle[2] >
        new Vector2(best[0], best[1]).distanceTo(p) - best[2]
          ? best
          : circle,
      );
      const inward = new Vector2(nearest[0], nearest[1]).sub(p).normalize();
      const at = p.clone().addScaledVector(inward, inset);
      return placement(new Vector3(at.x, at.y, z), facing, size);
    });
}

/** Closed bead along a hull outline in the plane z (case parting seam). */
function seamGeometry(circles: readonly Circle[], z: number): BufferGeometry {
  const { radius, out } = d.caseSeam;
  const grown = circles.map(([x, y, r]): Circle => [x, y, r + out - radius]);
  const points = hullOfCircles(grown)
    .getSpacedPoints(160)
    .slice(0, 160)
    .map((p) => new Vector3(p.x, p.y, z));
  return sweep(points, {
    radius: radius * 0.7,
    radiusB: radius,
    normalHint: OUT,
    radial: 8,
    closed: true,
  });
}

/** Raised rim along the edge of a case face: the outline minus the outline taken in by `width`. */
function rimGeometry(circles: readonly Circle[], z: number): BufferGeometry {
  const { width, height, bevel } = d.caseFace.rim;
  const shape = hullOfCircles(circles);
  const inner = hullOfCircles(
    circles.map(([x, y, r]): Circle => [x, y, Math.max(r - width, 0.002)]),
  );
  shape.holes.push(new Path(inner.getPoints().reverse()));
  const geometry = extrude(shape, height, bevel);
  geometry.translate(0, 0, z);
  return geometry;
}

/** Cast stiffening ribs standing on the case face at `z`, merged into one geometry. */
function ribsGeometry(z: number): BufferGeometry {
  const { width, height, bevel } = d.caseFace.rib;
  return merge(
    d.caseFace.ribs.map(({ from, to }) => {
      const a = new Vector2(...from);
      const b = new Vector2(...to);
      const length = a.distanceTo(b);
      const rib = extrude(roundedRect(length + width, width, width / 2), height, bevel);
      rib.rotateZ(Math.atan2(b.y - a.y, b.x - a.x));
      rib.translate((a.x + b.x) / 2, (a.y + b.y) / 2, z);
      return rib;
    }),
  );
}

/** Distance from point p to the segment a-b. */
function segmentDistance(p: Vector2, a: Pair, b: Pair): number {
  const start = new Vector2(...a);
  const run = new Vector2(...b).sub(start);
  const t = Math.min(Math.max(p.clone().sub(start).dot(run) / run.lengthSq(), 0), 1);
  return start.addScaledVector(run, t).distanceTo(p);
}

/**
 * Engine block of the 45° V-twin from the photo: satin crankcase, gearbox and oil pan with
 * crisp chamfered edges and the parting seam of the split case; the gloss gearbox side
 * cover on its gasket and the round cam cover with its copper ring, both screwed down
 * with washers; the oil filter on its adapter; both finned cylinder barrels (thin,
 * dense, chamfered fins in one instanced draw) with base and head gaskets; and the
 * crankcase breather hose to the air cleaner. Origin: crankshaft centre.
 */
export function createEngineBlock(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'engine-block';

  const slab = (circles: readonly Circle[], halfDepth: number, centerZ = 0) =>
    sideSlab(hullOfCircles(circles), halfDepth, Math.min(d.slabBevel, halfDepth * 0.6), centerZ);
  mesh(
    'engine-crankcase',
    slab(d.crankcase.circles, d.crankcase.halfDepth),
    materials.satin,
    group,
  );
  mesh('engine-case-seam', seamGeometry(d.crankcase.circles, 0), materials.matte, group);
  mesh(
    'engine-transmission',
    slab(d.transmission.circles, d.transmission.halfDepth),
    materials.satin,
    group,
  );
  mesh('engine-oil-pan', slab(d.oilPan.circles, d.oilPan.halfDepth), materials.satin, group);

  /* Right case face: raised rim along its edge and stiffening ribs over the lower lobes. */
  const face = d.crankcase.halfDepth;
  mesh('engine-case-rim', rimGeometry(d.crankcase.circles, face), materials.satin, group);
  mesh('engine-case-ribs', ribsGeometry(face), materials.satin, group);

  /* Sump: cooling ribs on both pan side faces, flange bolts and the drain plug. */
  const sump = d.sump;
  const sumpRibs: Matrix4[] = [];
  const panCenter = at(d.oilPan.circles, 0)[1];
  for (const side of [1, -1]) {
    for (let k = 0; k < sump.ribs.count; k += 1) {
      const x = sump.ribs.from + ((sump.ribs.to - sump.ribs.from) * k) / (sump.ribs.count - 1);
      sumpRibs.push(
        new Matrix4()
          .makeBasis(
            new Vector3(0, sump.ribs.height, 0),
            new Vector3(-sump.ribs.thickness, 0, 0),
            new Vector3(0, 0, -sump.ribs.out * 2),
          )
          .setPosition(x + sump.ribs.thickness / 2, panCenter - 0.003, side * d.oilPan.halfDepth),
      );
    }
  }
  instanced('engine-sump-ribs', finGeometry(), materials.satin, sumpRibs, group);

  /* Gearbox side cover on its gasket, screws with washers round the edge. */
  const tc = d.transmissionCover;
  const g = d.gasket;
  const caseFace = d.transmission.halfDepth;
  const coverOuter = tc.centerZ + tc.halfDepth;
  mesh(
    'engine-transmission-gasket',
    slab(
      tc.circles.map(([x, y, r]): Circle => [x, y, r + g.proud]),
      g.thickness / 2,
      caseFace + g.thickness / 2,
    ),
    materials.matte,
    group,
  );
  mesh(
    'engine-transmission-cover',
    slab(
      tc.circles,
      (coverOuter - caseFace - g.thickness) / 2,
      (coverOuter + caseFace + g.thickness) / 2,
    ),
    materials.gloss,
    group,
  );
  const bolts = edgeScrews(
    tc.circles,
    tc.bolts.count,
    tc.bolts.inset,
    tc.centerZ + tc.halfDepth,
    OUT,
    tc.bolts.size,
  );

  /* Case bolts round the right face, clear of the cam cover, the ribs and the sensor. */
  const caseBolts = d.caseFace.bolts;
  const camCenter = new Vector2(...d.camCover.center);
  const camRadius = at(d.camCover.profile, -1)[0];
  const sensor = new Vector2(d.crankSensor.at[0], d.crankSensor.at[1]);
  bolts.push(
    ...edgeScrews(
      d.crankcase.circles,
      caseBolts.count,
      caseBolts.inset,
      face,
      OUT,
      caseBolts.size,
    ).filter((matrix) => {
      const position = new Vector3().setFromMatrixPosition(matrix);
      const p = new Vector2(position.x, position.y);
      return (
        p.distanceTo(camCenter) > camRadius + caseBolts.clearCam &&
        p.distanceTo(sensor) > 0.03 &&
        d.caseFace.ribs.every(({ from, to }) => segmentDistance(p, from, to) > 0.012)
      );
    }),
  );
  for (let k = 0; k < sump.flangeBolts.count; k += 1) {
    const x =
      sump.ribs.from + ((sump.ribs.to - sump.ribs.from) * (k + 0.5)) / sump.flangeBolts.count;
    for (const side of [1, -1]) {
      bolts.push(
        placement(
          new Vector3(x, sump.flangeBolts.y, side * d.oilPan.halfDepth),
          new Vector3(0, 0, side),
          sump.flangeBolts.size,
        ),
      );
    }
  }

  /* Cam cover on its gasket ring, copper accent ring, screws with washers. */
  const cc = d.camCover;
  const cam = mesh(
    'engine-cam-cover',
    revolve([...cc.profile].reverse(), 'z'),
    materials.gloss,
    group,
  );
  cam.position.set(cc.center[0], cc.center[1], cc.z);
  const outerRadius = cc.profile[cc.profile.length - 1]?.[0] ?? 0;
  const camGasket = mesh(
    'engine-cam-gasket',
    revolve(ringProfile(outerRadius - 0.006, outerRadius + g.proud, -g.thickness, 0), 'z', {
      segments: 48,
    }),
    materials.matte,
    group,
  );
  camGasket.position.copy(cam.position);
  const camRing = mesh(
    'engine-cam-accent',
    revolve(ringProfile(cc.accent.inner, cc.accent.outer, cc.accent.z - 0.003, cc.accent.z), 'z'),
    materials.copper,
    group,
  );
  camRing.position.copy(cam.position);
  for (let k = 0; k < cc.bolts.count; k += 1) {
    const angle = (k / cc.bolts.count) * Math.PI * 2 + Math.PI / cc.bolts.count;
    bolts.push(
      placement(
        new Vector3(
          cc.center[0] + Math.cos(angle) * cc.bolts.radius,
          cc.center[1] + Math.sin(angle) * cc.bolts.radius,
          cc.z + cc.bolts.lift,
        ),
        OUT,
        cc.bolts.size,
      ),
    );
  }
  instanced('engine-cover-bolts', washerBoltGeometry(), materials.darkChrome, bolts, group);

  /* Barrels share geometry; only the tilt differs. Fins of both are one instanced draw. */
  const barrel = revolve(d.barrelProfile, 'y');
  const gaskets: Matrix4[] = [];
  /* Unit gasket ring, scaled per instance: radius across, thickness along the axis. */
  const gasketGeometry = revolve(ringProfile(0.8, 1, -0.5, 0.5), 'y', { segments: 40 });
  const fins: Matrix4[] = [];
  for (const [name, tilt] of [
    ['front', LAYOUT.frontCylinderTilt],
    ['rear', LAYOUT.rearCylinderTilt],
  ] as const) {
    const cylinder = mesh(`engine-barrel-${name}`, barrel, materials.satin, group);
    cylinder.rotation.z = tilt;
    fins.push(...finTransforms(tilt));
    const spin = new Matrix4().makeRotationZ(tilt);
    for (const ring of d.barrelGaskets) {
      gaskets.push(
        spin
          .clone()
          .multiply(
            new Matrix4().compose(
              new Vector3(0, ring.at, 0),
              new Quaternion(),
              new Vector3(ring.radius, g.thickness, ring.radius),
            ),
          ),
      );
    }
  }
  instanced('engine-fins', finGeometry(), materials.satin, fins, group);
  instanced('engine-barrel-gaskets', gasketGeometry, materials.matte, gaskets, group);

  /* Oil filter on its cast adapter: crimped seam at the base, wrench flats on the end. */
  const f = d.oilFilter;
  const filterProfile = filletProfile(
    [
      [0, 0],
      [f.radius * 0.8, 0],
      [f.radius, 0.006],
      [f.radius, f.length - 0.01],
      [f.radius * 0.85, f.length],
      [f.flats.radius * 1.2, f.length],
      [0, f.length],
    ],
    [0, 0.003, 0.006, 0.004, 0],
  );
  const filter = new Group();
  filter.name = 'engine-oil-filter';
  filter.position.copy(vec(f.at));
  filter.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), vec(f.axis).normalize());
  group.add(filter);
  mesh('engine-oil-filter-can', revolve(filterProfile, 'y'), materials.gloss, filter);
  mesh(
    'engine-oil-filter-adapter',
    revolve(bandProfile(0, f.adapter.radius, -f.adapter.length, 0.001), 'y', { segments: 32 }),
    materials.satin,
    filter,
  );
  mesh(
    'engine-oil-filter-seam',
    revolve(bandProfile(f.radius - 0.002, f.seam.radius, 0.004, 0.004 + f.seam.width), 'y', {
      segments: 40,
    }),
    materials.gloss,
    filter,
  );
  mesh(
    'engine-oil-filter-flats',
    revolve(bandProfile(0, f.flats.radius, f.length - 0.001, f.length + f.flats.length), 'y', {
      segments: 8,
    }),
    materials.darkChrome,
    filter,
  );

  /* Hex drain plug under the sump. */
  instanced(
    'engine-sump-drain',
    hexBoltGeometry(),
    materials.darkChrome,
    [
      placement(
        new Vector3(sump.drain.at[0], sump.drain.at[1], 0),
        new Vector3(0, -1, 0),
        sump.drain.size,
      ),
    ],
    group,
  );

  /* Front engine mount ear cast on the case front, between the frame down tubes. */
  const ear = d.mountEar;
  mesh(
    'engine-mount-ear',
    sideSlab(roundedPolygon(ear.outline, ear.corner), ear.halfDepth, ear.bevel),
    materials.satin,
    group,
  );

  /* Crank position sensor in its boss, the connector and its wire back under the case. */
  const cs = d.crankSensor;
  const sensorBoss = mesh(
    'engine-crank-sensor-boss',
    revolve(cs.boss, 'z', { segments: 24 }),
    materials.satin,
    group,
  );
  sensorBoss.position.copy(vec(cs.at));
  const sensorBody = mesh(
    'engine-crank-sensor',
    revolve(cs.body, 'z', { segments: 16 }),
    materials.gloss,
    group,
  );
  sensorBody.position.copy(vec(cs.at));
  const wirePath = smoothPath(cs.wire.map(vec), 220);
  mesh(
    'engine-crank-sensor-wire',
    sweep(wirePath, { radius: cs.wireRadius, radial: 8 }),
    materials.grip,
    group,
  );
  const fractions = lengthFractions(wirePath);
  const clips = cs.clips.map((f) => {
    const index = Math.max(
      1,
      fractions.findIndex((value) => value >= f),
    );
    const point = at(wirePath, index);
    const along = point
      .clone()
      .sub(at(wirePath, index - 1))
      .normalize();
    return framePlacement(point, along, new Vector3(0, -1, 0));
  });
  instanced(
    'engine-crank-sensor-clips',
    bandClampGeometry(cs.wireRadius, 0.005, 0.0012, [0.008, 0.004, 0.006]),
    materials.darkChrome,
    clips,
    group,
  );

  /* Crankcase breather hose to the air cleaner backplate. */
  const b = d.breather;
  const parts: HoseParts = { fittings: [], clamps: [] };
  mesh(
    'engine-breather-hose',
    hose(b.points.map(vec), b.radius, b.clampAt, parts, new Vector3(1, 0, 0)),
    materials.grip,
    group,
  );
  instanced(
    'engine-breather-fittings',
    fittingGeometry(b.radius),
    materials.darkChrome,
    parts.fittings,
    group,
  );
  instanced(
    'engine-breather-clamps',
    bandClampGeometry(b.radius, b.clamp.width, b.clamp.band, b.clamp.housing),
    materials.steel,
    parts.clamps,
    group,
  );
  return group;
}
