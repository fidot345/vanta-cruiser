import { Group, Path } from 'three';
import { HEADLIGHT_DIMENSIONS } from '../../config/bike.ts';
import { extrude, mesh, revolve, roundedRect } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Round 7 in LED headlight in a squared-off nacelle. Origin: lens centre, +x forward.
 */
export function createHeadlight(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'headlight';
  const dims = HEADLIGHT_DIMENSIONS;
  const { width, height, corner, depth, bevel } = dims.nacelle;

  const outline = roundedRect(width, height, corner, 0, -dims.openingOffsetY);
  const opening = new Path();
  opening.absarc(0, 0, dims.openingRadius, 0, Math.PI * 2, true);
  outline.holes.push(opening);

  /* Face outline is drawn in the z-y plane, extruded backwards along -x. */
  const nacelle = extrude(outline, depth, bevel);
  nacelle.translate(0, 0, bevel);
  nacelle.rotateY(Math.PI / 2);
  nacelle.translate(-depth, 0, 0);
  mesh('headlight-nacelle', nacelle, materials.matteBlack, group);

  mesh('headlight-bucket', revolve(dims.bucketProfile, 'x'), materials.matteBlack, group);
  mesh('headlight-lens', revolve(dims.lensProfile, 'x'), materials.lens, group);
  return group;
}
