import { ExtrudeGeometry, Group, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import { ENGINE_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  buttonBoltGeometry,
  hullOfCircles,
  instanced,
  mesh,
  placement,
  revolve,
  ringProfile,
  roundedRect,
  sideSlab,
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

/**
 * Engine block of the 45° V-twin from the photo: satin crankcase, gearbox and oil pan,
 * the gloss gearbox side cover and the round cam cover with its copper ring and bolts on
 * the right, the oil filter at the front, and both finned cylinder barrels (fins in one
 * instanced draw). Origin: crankshaft centre.
 */
export function createEngineBlock(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'engine-block';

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
    'engine-transmission-cover',
    slab(d.transmissionCover.circles, d.transmissionCover.halfDepth, d.transmissionCover.centerZ),
    materials.gloss,
    group,
  );

  /* Cam cover on the right with a copper accent ring and button bolts. */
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

  /* Barrels share geometry; only the tilt differs. Fins of both are one instanced draw. */
  const barrel = revolve(d.barrelProfile, 'y');
  const fins: Matrix4[] = [];
  for (const [name, tilt] of [
    ['front', LAYOUT.frontCylinderTilt],
    ['rear', LAYOUT.rearCylinderTilt],
  ] as const) {
    const cylinder = mesh(`engine-barrel-${name}`, barrel, materials.satin, group);
    cylinder.rotation.z = tilt;
    fins.push(...finTransforms(tilt));
  }
  instanced('engine-fins', finGeometry(), materials.satin, fins, group);

  /* Oil filter canister at the front of the crankcase. */
  const filterProfile: Pair[] = [
    [0, 0],
    [d.oilFilter.radius * 0.8, 0],
    [d.oilFilter.radius, 0.006],
    [d.oilFilter.radius, d.oilFilter.length - 0.01],
    [d.oilFilter.radius * 0.85, d.oilFilter.length],
    [0, d.oilFilter.length],
  ];
  const filter = mesh('engine-oil-filter', revolve(filterProfile, 'y'), materials.gloss, group);
  filter.position.copy(vec(d.oilFilter.at));
  filter.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), vec(d.oilFilter.axis).normalize());
  return group;
}
