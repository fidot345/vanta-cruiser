import { Group, Path, Shape, ShapeGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import { HEADLIGHT_DIMENSIONS } from '../../config/bike.ts';
import { at, extrude, mesh, skin } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

type NacelleSection = (typeof HEADLIGHT_DIMENSIONS)['nacelle']['sections'][number];

/**
 * Shield outline point at angle `theta` (0 = viewer's right when looking at the front,
 * counter-clockwise): flat superellipse top, tapered round bottom. Returns [z, y].
 */
function shieldPoint(section: NacelleSection, theta: number): [number, number] {
  const { topExponent, bottomExponent, bottomTaper } = HEADLIGHT_DIMENSIONS.nacelle;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const signedPow = (value: number, exponent: number): number =>
    Math.sign(value) * Math.abs(value) ** exponent;
  if (sin >= 0) {
    return [
      -section.halfWidth * signedPow(cos, 2 / topExponent),
      section.top * sin ** (2 / topExponent),
    ];
  }
  const taper = 1 - bottomTaper * Math.abs(sin) ** 1.3;
  return [
    -section.halfWidth * taper * signedPow(cos, 2 / bottomExponent),
    -section.bottom * Math.abs(sin) ** (2 / bottomExponent),
  ];
}

function ring(section: NacelleSection): Vector3[] {
  const { samples, slant } = HEADLIGHT_DIMENSIONS.nacelle;
  const points: Vector3[] = [];
  for (let j = 0; j < samples; j += 1) {
    const [z, y] = shieldPoint(section, (j / samples) * Math.PI * 2);
    points.push(new Vector3(section.x + slant * y, y, z));
  }
  return points;
}

/** Outline of a section as a 2D shape in (-z, y), the frame used by the plate extrusion. */
function outline(section: NacelleSection): Vector2[] {
  const { samples } = HEADLIGHT_DIMENSIONS.nacelle;
  const points: Vector2[] = [];
  for (let j = 0; j < samples; j += 1) {
    const [z, y] = shieldPoint(section, (j / samples) * Math.PI * 2);
    points.push(new Vector2(-z, y));
  }
  return points;
}

/** Shape in the (z, y) plane extruded backwards along -x from x = 0. */
function faceGeometry(shape: Shape, depth: number, bevel: number): BufferGeometry {
  const geometry = extrude(shape, depth, bevel);
  geometry.translate(0, 0, bevel - depth);
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

/**
 * Shield nacelle round the headlamp, as in the photo: skinned through shield sections and
 * leaning forward like a visor, widening backwards round the fork legs; a front plate frames
 * the lamp opening and a cap closes the back. Origin: lens centre, +x forward.
 */
export function createHeadlightNacelle(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'headlight-nacelle';
  const nacelle = HEADLIGHT_DIMENSIONS.nacelle;
  const tilt = -Math.atan(nacelle.slant);

  mesh('headlight-nacelle', skin(nacelle.sections.map(ring)), materials.paint, group);

  const first = at(nacelle.sections, 0);
  const last = at(nacelle.sections, -1);

  /* Front plate: shield outline with the round lamp opening, square to the tilted axis. */
  const plateShape = new Shape(outline(first));
  const opening = new Path();
  opening.absarc(0, 0, nacelle.openingRadius, 0, Math.PI * 2, true);
  plateShape.holes.push(opening);
  const plate = mesh(
    'headlight-plate',
    faceGeometry(plateShape, nacelle.plateDepth, nacelle.plateBevel),
    materials.paint,
    group,
  );
  plate.position.x = first.x;
  plate.rotation.z = tilt;

  /* Rear cap in the same leaning plane as the last section. */
  const backGeometry = new ShapeGeometry(new Shape(outline(last)));
  backGeometry.rotateY(-Math.PI / 2);
  backGeometry.rotateZ(tilt);
  const back = mesh('headlight-back', backGeometry, materials.gloss, group);
  back.position.x = last.x;

  return group;
}
