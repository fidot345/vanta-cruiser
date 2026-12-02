import {
  ExtrudeGeometry,
  Group,
  Matrix4,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { ENGINE_DIMENSIONS, type Circle, type Pair } from '../../config/bike.ts';
import {
  at,
  bandProfile,
  bossGeometry,
  castRib,
  filletProfile,
  framePlacement,
  hexBoltGeometry,
  hullOfCircles,
  instanced,
  lengthFractions,
  merge,
  mesh,
  hullStack,
  placement,
  plate,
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

/** Points evenly round a hull outline, pulled in towards the nearest lobe centre. */
function edgePoints(circles: readonly Circle[], count: number, inset: number): Vector2[] {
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
      const inward = new Vector2(nearest[0], nearest[1]).sub(p).normalize();
      return p.clone().addScaledVector(inward, inset);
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

/** Distance from p to the closed outline. */
function outlineDistance(outline: readonly Vector2[], p: Vector2): number {
  let best = Infinity;
  outline.forEach((a, i) => {
    const run = at(outline, (i + 1) % outline.length)
      .clone()
      .sub(a);
    const t = Math.min(Math.max(p.clone().sub(a).dot(run) / Math.max(run.lengthSq(), 1e-12), 0), 1);
    best = Math.min(best, a.clone().addScaledVector(run, t).distanceTo(p));
  });
  return best;
}

/** Cast stiffening ribs standing on a case face (`faceZ` gives its height), merged. */
function ribsGeometry(
  ribs: readonly { from: Pair; to: Pair }[],
  faceZ: (p: Vector2) => number,
  side: 1 | -1,
): BufferGeometry {
  const onFace = (p: Pair): Vector3 => new Vector3(p[0], p[1], faceZ(new Vector2(...p)));
  return merge(
    ribs.map(({ from, to }) =>
      castRib(onFace(from), onFace(to), new Vector3(0, 0, side), d.caseFace.rib),
    ),
  );
}

/** Distance from point p to the segment a-b. */
function segmentDistance(p: Vector2, a: Pair, b: Pair): number {
  const start = new Vector2(...a);
  const run = new Vector2(...b).sub(start);
  const t = Math.min(Math.max(p.clone().sub(start).dot(run) / run.lengthSq(), 0), 1);
  return start.addScaledVector(run, t).distanceTo(p);
}

/** Whether p lies inside the hull of the circles, each grown by `grow`. */
function insideHull(circles: readonly Circle[], p: Vector2, grow: number): boolean {
  const outline = hullOfCircles(circles.map(([x, y, r]): Circle => [x, y, r + grow])).getPoints();
  return outline.every((a, i) => {
    const b = at(outline, (i + 1) % outline.length);
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0;
  });
}

/**
 * Parallel cast fins across a cover face: lines at `angleDeg`, `pitch` apart, clipped to
 * the face outline (the circles taken in by `margin`) and broken round the keep-clear
 * circle. Returns each fin's end points.
 */
function finSegments(
  circles: readonly Circle[],
  fins: { angleDeg: number; pitch: number; margin: number; clear: number; minLength: number },
  keepClear: Vector2,
): [Vector2, Vector2][] {
  const outline = hullOfCircles(
    circles.map(([x, y, r]): Circle => [x, y, Math.max(r - fins.margin, 0.002)]),
  ).getPoints();
  const angle = (fins.angleDeg * Math.PI) / 180;
  const along = new Vector2(Math.cos(angle), Math.sin(angle));
  const across = new Vector2(-along.y, along.x);
  const offsets = outline.map((p) => p.dot(across));
  const segments: [Vector2, Vector2][] = [];
  const first = Math.ceil(Math.min(...offsets) / fins.pitch);
  const last = Math.floor(Math.max(...offsets) / fins.pitch);
  for (let k = first; k <= last; k += 1) {
    const origin = across.clone().multiplyScalar(k * fins.pitch);
    /* Clip the line origin + along·t to the convex outline (counter-clockwise). */
    let from = -Infinity;
    let to = Infinity;
    outline.forEach((a, i) => {
      const edge = at(outline, (i + 1) % outline.length)
        .clone()
        .sub(a);
      const start = edge.cross(origin.clone().sub(a));
      const rate = edge.cross(along);
      if (Math.abs(rate) < 1e-12) {
        if (start < 0) {
          to = -Infinity;
        }
      } else if (rate > 0) {
        from = Math.max(from, -start / rate);
      } else {
        to = Math.min(to, -start / rate);
      }
    });
    const spans: [number, number][] = [];
    const centre = keepClear.clone().sub(origin);
    const mid = centre.dot(along);
    const miss = centre.dot(across);
    if (Math.abs(miss) < fins.clear) {
      const half = Math.sqrt(fins.clear ** 2 - miss ** 2);
      spans.push([from, Math.min(to, mid - half)], [Math.max(from, mid + half), to]);
    } else {
      spans.push([from, to]);
    }
    for (const [a, b] of spans) {
      if (b - a >= fins.minLength) {
        segments.push([
          origin.clone().addScaledVector(along, a),
          origin.clone().addScaledVector(along, b),
        ]);
      }
    }
  }
  return segments;
}

/** Height of a cast shell's profile ([inset, height]) at the given inset from its outline. */
function heightAtInset(profile: readonly Pair[], inset: number): number {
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
 * Engine block of the 45° V-twin from the photo. The lower engine is gloss black cast metal
 * with crisp steps and chamfers instead of soft blends: crankcase, gearbox and oil pan with
 * the parting seam of the split case and the pan gasket; on both case faces a raised rim,
 * cast ribs with chamfered edges that run out into the face, and case bolts on cast
 * bosses; on the right the round cam cover in its cast pad, the oil pump cover with its
 * plug, and the gearbox side cover — a creased cast shell with fins across its face and a
 * bearing cap — all screwed down with washers on their gaskets. The crankcase (core, faces,
 * ribs) and the gearbox side cover with its fins and cap are deep gloss black, the tank
 * paint look; the other castings keep the cast coat. The sump with its ribs,
 * flange bolts and the drain plug on its boss; the oil filter on its adapter; both finned
 * cylinder barrels (thin, dense, chamfered fins in one instanced draw) with base and head
 * gaskets; the crank sensor and the crankcase breather hose. Origin: crankshaft centre.
 */
export function createEngineBlock(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'engine-block';
  const crease = d.creaseDeg;
  const cast = materials.cast;

  const slab = (circles: readonly Circle[], halfDepth: number, centerZ = 0) =>
    sideSlab(hullOfCircles(circles), halfDepth, Math.min(d.slabBevel, halfDepth * 0.6), centerZ);
  /* Crankcase: the core, and on each side the cast face shell — rim and crowned face. */
  const shell = d.caseFace.shell;
  const core = d.crankcase.halfDepth - shell.sink;
  mesh('engine-crankcase', slab(d.crankcase.circles, core), materials.deepGloss, group);
  const faces = [1, -1].map((side) => {
    const geometry = hullStack(
      d.crankcase.circles,
      shell.profile,
      shell.outlinePoints,
      side > 0 ? 1 : -1,
      crease,
    );
    geometry.translate(0, 0, side * core);
    return geometry;
  });
  mesh('engine-case-faces', merge(faces), materials.deepGloss, group);
  const caseOutline = hullOfCircles(d.crankcase.circles).getPoints();
  /** Height of the right case face at p (mirror it for the left face). */
  const faceZ = (p: Vector2): number =>
    core + heightAtInset(shell.profile, outlineDistance(caseOutline, p));
  const skirt = d.caseFace.skirt;
  mesh('engine-case-seam', seamGeometry(d.crankcase.circles, 0), materials.matte, group);
  mesh('engine-transmission', slab(d.transmission.circles, d.transmission.halfDepth), cast, group);
  mesh('engine-oil-pan', slab(d.oilPan.circles, d.oilPan.halfDepth), cast, group);

  /* Pan gasket: a thin matte line round the top of the pan where it meets the cases. */
  const sump = d.sump;
  const [, panY, panRadius] = at(d.oilPan.circles, 0);
  const panFront = Math.max(...d.oilPan.circles.map(([x, , r]) => x + r));
  const panRear = Math.min(...d.oilPan.circles.map(([x, , r]) => x - r));
  const panTop = panY + panRadius;
  const pg = sump.gasket;
  const panGasket = plate(
    roundedRect(
      panFront - panRear + pg.proud * 2,
      (d.oilPan.halfDepth + pg.proud) * 2,
      panRadius,
      (panFront + panRear) / 2,
      0,
    ),
    pg.thickness,
  );
  panGasket.translate(0, pg.y - pg.thickness / 2, 0);
  mesh('engine-pan-gasket', panGasket, materials.matte, group);

  /* Cast ribs over the lower lobes of both faces. */
  mesh(
    'engine-case-ribs',
    merge([
      ribsGeometry(d.caseFace.ribs, faceZ, 1),
      ribsGeometry(d.caseFace.leftRibs, (p) => -faceZ(p), -1),
    ]),
    materials.deepGloss,
    group,
  );

  /* Sump: cooling ribs on both pan side faces. */
  const sumpRibs: Matrix4[] = [];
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
          .setPosition(x + sump.ribs.thickness / 2, panY - 0.003, side * d.oilPan.halfDepth),
      );
    }
  }
  instanced('engine-sump-ribs', finGeometry(), cast, sumpRibs, group);

  const bolts: Matrix4[] = [];
  const bosses: Matrix4[] = [];
  const g = d.gasket;

  /* Cam cover: cast pad on the case, the cover on its gasket, copper ring, screws. */
  const cc = d.camCover;
  const pad = cc.pad;
  const camPad = mesh(
    'engine-cam-pad',
    revolve(
      [
        [pad.outer, -skirt],
        [pad.outer, pad.height - pad.chamfer],
        [pad.outer - pad.chamfer, pad.height],
        [pad.inner + pad.chamfer, pad.height],
        [pad.inner, pad.height - pad.chamfer],
        [pad.inner, 0],
      ],
      'z',
      { segments: cc.segments, crease },
    ),
    cast,
    group,
  );
  const camFace = faceZ(new Vector2(...cc.center));
  camPad.position.set(cc.center[0], cc.center[1], camFace);
  const camBase = camFace + g.thickness;
  const cam = mesh(
    'engine-cam-cover',
    revolve([...cc.profile].reverse(), 'z', { segments: cc.segments, crease }),
    materials.gloss,
    group,
  );
  cam.position.set(cc.center[0], cc.center[1], camBase);
  const camRadius = at(cc.profile, -1)[0];
  const camGasket = mesh(
    'engine-cam-gasket',
    revolve(ringProfile(camRadius - 0.006, pad.inner, -g.thickness, 0), 'z', { segments: 48 }),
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
          camBase + cc.bolts.lift,
        ),
        OUT,
        cc.bolts.size,
      ),
    );
  }

  /* Oil pump cover behind the cam cover: creased cast block on its gasket, screws, plug. */
  const pc = d.pumpCover;
  const pumpCircles: Circle[] = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sy): Circle => [
      pc.center[0] + sx * (pc.halfSize[0] - pc.corner),
      pc.center[1] + sy * (pc.halfSize[1] - pc.corner),
      pc.corner,
    ]),
  );
  const pumpFace = faceZ(new Vector2(...pc.center));
  mesh(
    'engine-pump-gasket',
    slab(
      pumpCircles.map(([x, y, r]): Circle => [x, y, r + g.proud]),
      g.thickness / 2,
      pumpFace + g.thickness / 2,
    ),
    materials.matte,
    group,
  );
  const pumpBase = pumpFace + g.thickness;
  const pump = mesh(
    'engine-pump-cover',
    hullStack(pumpCircles, [[0, -skirt - g.thickness], ...pc.profile], pc.outlinePoints, 1, crease),
    cast,
    group,
  );
  pump.position.z = pumpBase;
  const pumpTop = pumpBase + heightAtInset(pc.profile, pc.screwInset);
  for (const [x, y] of pc.screws) {
    bolts.push(
      placement(new Vector3(pc.center[0] + x, pc.center[1] + y, pumpTop), OUT, pc.screwSize),
    );
  }
  const plugs: Matrix4[] = [
    placement(
      new Vector3(pc.center[0], pc.center[1], pumpBase + at(pc.profile, -1)[1]),
      OUT,
      pc.plugSize,
    ),
  ];

  /* Gearbox side cover: creased cast shell on its gasket, screws on the ledge, fins
     across the face and the bearing cap with its own screws. */
  const tc = d.transmissionCover;
  const caseFace = d.transmission.halfDepth;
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
  const coverBase = caseFace + g.thickness;
  const cover = mesh(
    'engine-transmission-cover',
    hullStack(tc.circles, tc.profile, tc.outlinePoints, 1, crease),
    materials.deepGloss,
    group,
  );
  cover.position.z = coverBase;
  bolts.push(
    ...edgePoints(tc.circles, tc.bolts.count, tc.bolts.inset).map((p) =>
      placement(
        new Vector3(p.x, p.y, coverBase + heightAtInset(tc.profile, tc.bolts.inset)),
        OUT,
        tc.bolts.size,
      ),
    ),
  );
  const finZ = coverBase + heightAtInset(tc.profile, tc.fins.margin);
  mesh(
    'engine-transmission-fins',
    merge(
      finSegments(tc.circles, tc.fins, new Vector2(...tc.cap.center)).map(([from, to]) =>
        castRib(new Vector3(from.x, from.y, finZ), new Vector3(to.x, to.y, finZ), OUT, tc.fins.rib),
      ),
    ),
    materials.deepGloss,
    group,
  );
  const cap = tc.cap;
  const capBase = coverBase + at(tc.profile, -1)[1] - cap.sink;
  const capMesh = mesh(
    'engine-transmission-cap',
    revolve([...cap.profile].reverse(), 'z', { segments: cap.segments, crease }),
    materials.deepGloss,
    group,
  );
  capMesh.position.set(cap.center[0], cap.center[1], capBase);
  for (let k = 0; k < cap.screws.count; k += 1) {
    const angle = (k / cap.screws.count) * Math.PI * 2 + Math.PI / 2;
    bolts.push(
      placement(
        new Vector3(
          cap.center[0] + Math.cos(angle) * cap.screws.radius,
          cap.center[1] + Math.sin(angle) * cap.screws.radius,
          capBase + cap.screws.lift,
        ),
        OUT,
        cap.screws.size,
      ),
    );
  }

  /* Case bolts round both faces on cast bosses: clear of the covers, the ribs, the sensor
     and the pan. */
  const caseBolts = d.caseFace.bolts;
  const boss = d.caseFace.boss;
  const bossSize = new Vector3(boss.diameter, boss.height + skirt, boss.diameter);
  const camCenter = new Vector2(...cc.center);
  const sensor = new Vector2(d.crankSensor.at[0], d.crankSensor.at[1]);
  const clearOfRibs = (p: Vector2, ribs: readonly { from: Pair; to: Pair }[]): boolean =>
    ribs.every(({ from, to }) => segmentDistance(p, from, to) > caseBolts.clearRib);
  const keep = (side: 1 | -1, p: Vector2): boolean =>
    side > 0
      ? p.distanceTo(camCenter) > camRadius + caseBolts.clearCam &&
        p.distanceTo(sensor) > caseBolts.clearSensor &&
        !insideHull(pumpCircles, p, boss.diameter / 2) &&
        clearOfRibs(p, d.caseFace.ribs)
      : !insideHull(d.primary.circles, p, d.caseFace.clearPrimary) &&
        clearOfRibs(p, d.caseFace.leftRibs);
  for (const side of [1, -1] as const) {
    const normal = new Vector3(0, 0, side);
    for (const p of edgePoints(d.crankcase.circles, caseBolts.count, caseBolts.inset)) {
      const overPan = p.x < panFront && p.y < panTop + caseBolts.clearRib;
      if (overPan || !keep(side, p)) {
        continue;
      }
      const z = faceZ(p);
      bosses.push(placement(new Vector3(p.x, p.y, side * (z - skirt)), normal, bossSize));
      bolts.push(
        placement(new Vector3(p.x, p.y, side * (z + boss.height)), normal, caseBolts.size),
      );
    }
  }

  /* Pan flange bolts on both sides; the drain plug on its boss under the pan. */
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
  const down = new Vector3(0, -1, 0);
  const drainBoss = sump.drainBoss;
  bosses.push(
    placement(
      new Vector3(sump.drain.at[0], sump.drain.at[1], 0),
      down,
      new Vector3(drainBoss.diameter, drainBoss.height, drainBoss.diameter),
    ),
  );
  plugs.push(
    placement(
      new Vector3(sump.drain.at[0], sump.drain.at[1] - drainBoss.height, 0),
      down,
      sump.drain.size,
    ),
  );
  instanced('engine-case-bosses', bossGeometry(), cast, bosses, group);
  instanced('engine-cover-bolts', washerBoltGeometry(), materials.darkChrome, bolts, group);
  instanced('engine-plugs', hexBoltGeometry(), materials.darkChrome, plugs, group);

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
    revolve(bandProfile(0, f.adapter.radius, -f.adapter.length, 0.001), 'y', {
      segments: 32,
      crease,
    }),
    cast,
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

  /* Front engine mount ear cast on the case front, between the frame down tubes. */
  const ear = d.mountEar;
  mesh(
    'engine-mount-ear',
    sideSlab(roundedPolygon(ear.outline, ear.corner), ear.halfDepth, ear.bevel),
    cast,
    group,
  );

  /* Crank position sensor in its boss, the connector and its wire back under the case. */
  const cs = d.crankSensor;
  const sensorBoss = mesh(
    'engine-crank-sensor-boss',
    revolve(cs.boss, 'z', { segments: 24, crease }),
    cast,
    group,
  );
  const sensorAt = vec(cs.at).setZ(faceZ(new Vector2(cs.at[0], cs.at[1])));
  sensorBoss.position.copy(sensorAt);
  const sensorBody = mesh(
    'engine-crank-sensor',
    revolve(cs.body, 'z', { segments: 16 }),
    materials.gloss,
    group,
  );
  sensorBody.position.copy(sensorAt);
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
