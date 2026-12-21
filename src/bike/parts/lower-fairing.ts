import { Group, Matrix4, Vector3 } from 'three';
import { BIKE_DETAIL, LOWER_FAIRING_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  at,
  buttonBoltGeometry,
  crown,
  crownNormal,
  degToRad,
  denseSlab,
  densify,
  faceNormals,
  instanced,
  mesh,
  placement,
  roundedPolygon,
  roundedRect,
  sideSlab,
  sweep,
  type HeightField,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const d = LOWER_FAIRING_DIMENSIONS;

/**
 * Tall deep gloss black lower fairing in front of the engine, as in the photo: it hangs from
 * the frame from just under the tank almost down to the footpeg line. Each side is two
 * facets: the vent face splayed back from a rounded nose, with four vertical vent slots cut
 * through it over a gloss black vent plate, and a narrow side face folded out along a
 * crease. Both faces are gently crowned (one height field over the side, see `crown` in
 * LOWER_FAIRING_DIMENSIONS), so the studio strips run across the gloss as on the tank, and
 * the crease stays a crisp fold.
 * Screws on the vent face, a tab to the down tube inside. Modelled in bike space.
 */
export function createLowerFairing(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'lower-fairing';
  const yaw = degToRad(d.splayDeg);
  const scale = 1 / Math.cos(yaw);
  const step = BIKE_DETAIL.panelStep;
  /* Vent-face plane coordinates: x forward along the face (0 at the nose line), y up. */
  const local = ([x, y]: Pair): [number, number] => [(x - d.noseX) * scale, y];

  const creaseBottom = at(d.crease, 0);
  const creaseTop = at(d.crease, 1);
  const vent = roundedPolygon(
    [at(d.front, 0), at(d.front, 1), creaseTop, creaseBottom].map(local),
    d.ventCorners,
  );
  for (const [x, from, to] of d.vents.slots) {
    const [sx] = local([x, 0]);
    vent.holes.push(roundedRect(d.vents.width, to - from, d.vents.width / 2, sx, (from + to) / 2));
  }
  const side = roundedPolygon(
    [creaseBottom, creaseTop, at(d.rear, 1), at(d.rear, 0)].map(local),
    d.sideCorners,
  );

  /* The side face folds out about the crease line. */
  const [bx, by] = local(creaseBottom);
  const [tx, ty] = local(creaseTop);
  const axis = new Vector3(tx - bx, ty - by, 0).normalize();
  const fold = new Matrix4()
    .makeTranslation(bx, by, 0)
    .multiply(new Matrix4().makeRotationAxis(axis, degToRad(d.foldDeg)))
    .multiply(new Matrix4().makeTranslation(-bx, -by, 0));

  /*
   * Crown over the vent-face plane: across the vent face a parabola from the nose line to
   * the crease (tilted forward at the nose, back at the crease, flat on the side face), plus
   * a bow up the whole side that vanishes at the top and bottom edges.
   */
  const across = Math.tan(degToRad(d.crown.acrossDeg));
  const bottom = Math.min(at(d.front, 0)[1], creaseBottom[1], at(d.rear, 0)[1]);
  const top = Math.max(at(d.front, 1)[1], creaseTop[1], at(d.rear, 1)[1]);
  const arch = (y: number): number => {
    const v = Math.min(Math.max((y - bottom) / (top - bottom), 0), 1);
    return d.crown.bow * 4 * v * (1 - v);
  };
  const crowned: HeightField = (x, y) => {
    const back = Math.max(-x, 0);
    const toCrease = -(bx + ((tx - bx) * (y - by)) / (ty - by));
    const face = back < toCrease ? across * (back - (back * back) / toCrease) : 0;
    return face + arch(y);
  };

  const ventFlat = denseSlab(vent, d.thickness / 2, d.bevel, step);
  const sideFlat = denseSlab(side, d.thickness / 2, d.bevel, step).applyMatrix4(fold);
  /*
   * The bow would push the middle of the side face out past the widest point of the flat
   * fairing (its bottom rear corner), so the whole crown is set back by the difference:
   * the overall width stays as it was, and the normals, which carry the highlights, do not
   * change.
   */
  const outermost = (lift: HeightField): number =>
    Math.max(
      ...[ventFlat, sideFlat].map((geometry) => {
        const position = geometry.getAttribute('position');
        let reach = -Infinity;
        for (let i = 0; i < position.count; i += 1) {
          const x = position.getX(i);
          const y = position.getY(i);
          const z = position.getZ(i) + lift(x, y);
          reach = Math.max(reach, -Math.sin(yaw) * x + Math.cos(yaw) * z);
        }
        return reach;
      }),
    );
  const setBack = (outermost(crowned) - outermost(() => 0)) / Math.cos(yaw);
  const bow = (y: number): number => arch(y) - setBack;
  const height: HeightField = (x, y) => crowned(x, y) - setBack;

  const ventFace = crown(ventFlat, height);
  const sideFace = crown(sideFlat, height);
  const plate = crown(
    denseSlab(
      roundedPolygon(d.vents.plate.map(local), d.vents.plateCorner),
      d.vents.plateThickness / 2,
      d.vents.plateThickness / 2,
      step,
      -(d.thickness / 2 + d.vents.plateGap),
    ),
    height,
  );
  const tab = sideSlab(
    roundedRect(d.tab.length, d.tab.height, d.tab.height / 3),
    d.tab.thickness / 2,
    0.001,
  );

  /* Right side in the vent-face plane: x forward, y up, z out of the face. */
  const right = new Group();
  right.name = 'lower-fairing-right';
  right.matrix
    .makeBasis(
      new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)),
      new Vector3(0, 1, 0),
      new Vector3(Math.sin(yaw), 0, Math.cos(yaw)),
    )
    .setPosition(d.noseX, 0, d.noseHalfWidth);
  right.matrixAutoUpdate = false;
  mesh('lower-fairing-vent-face', ventFace, materials.deepGloss, right);
  mesh('lower-fairing-side-face', sideFace, materials.deepGloss, right);
  mesh('lower-fairing-vent-plate', plate, materials.deepGloss, right);
  instanced(
    'lower-fairing-screws',
    buttonBoltGeometry(),
    materials.darkChrome,
    d.screws.map((point) => {
      const [x, y] = local(point);
      return placement(
        new Vector3(x, y, d.thickness / 2 + height(x, y)),
        crownNormal(height, x, y),
        d.screwSize,
      );
    }),
    right,
  );
  const [tabX, tabY] = local([d.tab.x, d.tab.y]);
  const tabMesh = mesh('lower-fairing-tab', tab, materials.gloss, right);
  tabMesh.position.set(tabX, tabY, height(tabX, tabY) - d.thickness / 2 - d.tab.thickness / 2);
  group.add(right);

  /* Left side: the right one mirrored across the centre plane. */
  const left = new Group();
  left.name = 'lower-fairing-left';
  left.matrix.copy(new Matrix4().makeScale(1, 1, -1).multiply(right.matrix));
  left.matrixAutoUpdate = false;
  for (const child of right.children) {
    left.add(child.clone());
  }
  group.add(left);

  /*
   * Rounded nose joining both vent faces along the front edge; it widens with their bow. A
   * polished black of its own (BIKE_MATERIAL_CONFIG.fairingNose).
   */
  const [noseTop, noseBottom] = d.nose.span;
  mesh(
    'lower-fairing-nose',
    faceNormals(
      sweep(
        densify([new Vector3(d.noseX, noseTop, 0), new Vector3(d.noseX, noseBottom, 0)], 0.02),
        {
          radius: d.nose.depth,
          radiusB: (t) =>
            d.noseHalfWidth +
            d.thickness / 2 +
            bow(noseTop + (noseBottom - noseTop) * t) * Math.cos(yaw),
          normalHint: new Vector3(1, 0, 0),
          radial: 32,
          caps: true,
        },
      ),
    ),
    materials.fairingNose,
    group,
  );
  return group;
}
