import {
  ExtrudeGeometry,
  Group,
  Matrix4,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { ENGINE_DIMENSIONS, type Circle } from '../../config/bike.ts';
import {
  bandProfile,
  filletProfile,
  hullOfCircles,
  instanced,
  mesh,
  placement,
  revolve,
  ringProfile,
  roundedRect,
  sideSlab,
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
