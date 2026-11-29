import { Group, Path, Shape, Vector2, Vector3 } from 'three';
import { ENGINE_DIMENSIONS } from '../../config/bike.ts';
import {
  at,
  buttonBoltGeometry,
  extrude,
  instanced,
  mesh,
  ovalStack,
  placement,
  resampleProfile,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const ac = ENGINE_DIMENSIONS.airCleaner;

/** Points of the cover outline grown by `grow`, counter-clockwise, evenly spaced. */
function outline(grow: number, count: number): Vector2[] {
  const dense: Vector2[] = [];
  const samples = count * 4;
  for (let i = 0; i <= samples; i += 1) {
    const angle = (i / samples) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    dense.push(
      new Vector2(
        (ac.halfWidth + grow) * Math.sign(cos) * Math.abs(cos) ** (2 / ac.exponent),
        (ac.halfHeight + grow) * Math.sign(sin) * Math.abs(sin) ** (2 / ac.exponent),
      ),
    );
  }
  return resampleProfile(dense, count + 1).slice(0, -1);
}

/** Pleated element outline: a V-pleat zigzag round the grown outline. */
function pleatedShape(): Shape {
  const e = ac.element;
  const base = outline(e.grow, e.pleats * 2);
  const points = base.map((point, i) => {
    const next = at(base, (i + 1) % base.length);
    const prev = at(base, (i - 1 + base.length) % base.length);
    const tangent = next.clone().sub(prev).normalize();
    const normal = new Vector2(tangent.y, -tangent.x);
    return point.clone().addScaledVector(normal, i % 2 === 0 ? e.depth / 2 : -e.depth / 2);
  });
  return new Shape(points);
}

/** Flat oval band round the pleats (an end cap of the element). */
function bandShape(): Shape {
  const e = ac.element;
  const shape = new Shape(outline(e.grow + e.depth / 2 + ac.band.lip, 96));
  shape.holes.push(new Path(outline(e.grow - e.depth / 2 - ac.band.width, 96).reverse()));
  return shape;
}

/**
 * Oval air cleaner on the right, centred over the V and tucked under the tank as in the
 * photo: gloss backplate, the pleated element with real V-pleats in the geometry and an
 * end band at each side, standing a little proud of the domed cover; the cover has a
 * chamfered black-chrome rim, a dark gloss face and a raised plate held by two screws (no
 * lettering). Origin: crankshaft centre.
 */
export function createAirCleaner(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'air-cleaner';
  const cleaner = new Group();
  cleaner.name = 'engine-air-cleaner';
  cleaner.position.set(ac.center[0], ac.center[1], ac.backZ);
  group.add(cleaner);

  const oval = (profile: Parameters<typeof ovalStack>[3], cap = true) =>
    ovalStack(ac.halfWidth, ac.halfHeight, ac.exponent, profile, ac.segments, cap);
  mesh('engine-air-cleaner-back', oval(ac.backplate), materials.gloss, cleaner);

  const e = ac.element;
  const element = mesh(
    'engine-air-cleaner-element',
    extrude(pleatedShape(), e.to - e.from),
    materials.satin,
    cleaner,
  );
  element.position.z = e.from;
  const band = extrude(bandShape(), ac.band.thickness, 0.0008);
  for (const [name, z] of [
    ['inner', e.from],
    ['outer', e.to - ac.band.thickness],
  ] as const) {
    const ring = mesh(`engine-air-cleaner-band-${name}`, band, materials.satin, cleaner);
    ring.position.z = z;
  }

  mesh('engine-air-cleaner-trim', oval(ac.trim, false), materials.darkChrome, cleaner);
  mesh('engine-air-cleaner-cover', oval(ac.face), materials.gloss, cleaner);
  mesh('engine-air-cleaner-plate', oval(ac.plate), materials.satin, cleaner);

  const plateTop = at(ac.plate, -1)[1];
  const screws = ac.screws.map(([x, y]) =>
    placement(new Vector3(x, y, plateTop - 0.0006), new Vector3(0, 0, 1), ac.screwSize),
  );
  instanced(
    'engine-air-cleaner-screws',
    buttonBoltGeometry(),
    materials.darkChrome,
    screws,
    cleaner,
  );
  return group;
}
