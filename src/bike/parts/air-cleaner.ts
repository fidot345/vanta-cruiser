import { BoxGeometry, Group, Vector3, type Matrix4 } from 'three';
import { ENGINE_DIMENSIONS } from '../../config/bike.ts';
import {
  at,
  densify,
  instanced,
  mesh,
  placement,
  sideSlab,
  superellipseShape,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Oval air cleaner on the right, centred over the V as in the photo: gloss backplate,
 * exposed pleated element (pleats instanced), domed gloss cover and a black-chrome trim
 * ring. Origin: crankshaft centre.
 */
export function createAirCleaner(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'air-cleaner';
  const ac = ENGINE_DIMENSIONS.airCleaner;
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
  return group;
}
