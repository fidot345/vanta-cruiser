import { Group, Vector3 } from 'three';
import { ENGINE_DIMENSIONS } from '../../config/bike.ts';
import {
  hullOfCircles,
  mesh,
  plate,
  revolve,
  roundedRect,
  sideSlab,
  tube,
  vec,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * 45° V-twin: crankcase, transmission and oil pan, primary cover (left), cam cover and
 * pushrod tubes (right), two cylinders with heads and rocker covers, round air cleaner.
 * Origin: crankshaft centre. Cylinder fins come in stage 3.
 */
export function createEngine(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'engine';
  const dims = ENGINE_DIMENSIONS;
  const black = materials.matteBlack;

  mesh(
    'engine-crankcase',
    sideSlab(hullOfCircles(dims.crankcase.circles), dims.crankcase.halfDepth, dims.slabBevel),
    black,
    group,
  );
  mesh(
    'engine-transmission',
    sideSlab(hullOfCircles(dims.transmission.circles), dims.transmission.halfDepth, dims.slabBevel),
    black,
    group,
  );
  mesh(
    'engine-oil-pan',
    sideSlab(hullOfCircles(dims.oilPan.circles), dims.oilPan.halfDepth, dims.slabBevel),
    black,
    group,
  );
  mesh(
    'engine-primary-cover',
    sideSlab(
      hullOfCircles(dims.primary.circles),
      dims.primary.halfDepth,
      dims.slabBevel,
      dims.primary.centerZ,
    ),
    black,
    group,
  );
  mesh(
    'engine-cam-cover',
    sideSlab(
      hullOfCircles(dims.camCover.circles),
      dims.camCover.halfDepth,
      dims.camCover.halfDepth / 2,
      dims.camCover.centerZ,
    ),
    black,
    group,
  );

  /* Both cylinders share one set of geometry; only the tilt differs. */
  const barrel = revolve(dims.barrelProfile, 'y');
  const { head, rocker } = dims;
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
  rockerGeometry.translate(0, head.base + head.height, 0);

  const cylinders: [string, number][] = [
    ['front', LAYOUT.frontCylinderTilt],
    ['rear', LAYOUT.rearCylinderTilt],
  ];
  for (const [name, tilt] of cylinders) {
    const cylinder = new Group();
    cylinder.name = `engine-cylinder-${name}`;
    cylinder.rotation.z = tilt;
    mesh(`engine-barrel-${name}`, barrel, black, cylinder);
    mesh(`engine-head-${name}`, headGeometry, black, cylinder);
    mesh(`engine-rocker-${name}`, rockerGeometry, black, cylinder);
    group.add(cylinder);

    const { camEnd, headEnds, camSpread, radius } = dims.pushrods;
    headEnds.forEach((headEnd, index) => {
      const top = LAYOUT.cylinderPoint(tilt, headEnd).sub(LAYOUT.crank);
      const spread = (index === 0 ? 1 : -1) * camSpread;
      const bottom = vec(camEnd).add(new Vector3(spread, 0, 0));
      mesh(`engine-pushrod-${name}`, tube([bottom, top], radius), black, group);
    });
  }

  const [cleanerX, cleanerY] = dims.airCleaner.center;
  const cleaner = mesh('engine-air-cleaner', revolve(dims.airCleaner.profile, 'z'), black, group);
  cleaner.position.set(cleanerX, cleanerY, 0);
  return group;
}
