import { Group, SphereGeometry, Vector3, type Matrix4 } from 'three';
import { TAIL_LIGHT_DIMENSIONS } from '../../config/bike.ts';
import {
  buttonBoltGeometry,
  densify,
  instanced,
  mesh,
  placement,
  sideSlab,
  superellipseShape,
  sweep,
  vec,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * LED tail light under the tip of the rear fender: a gloss bracket strap bolted to the
 * fender underside carries an oval gloss housing with a black-chrome trim, the red lens
 * facing back and a row of LED domes behind it. Modelled in bike space; the lamp faces -x.
 */
export function createTailLight(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'tail-light';
  const d = TAIL_LIGHT_DIMENSIONS;
  const b = d.bracket;

  mesh(
    'tail-light-bracket',
    sweep(densify(b.path.map(vec), 0.01), {
      radius: b.thickness / 2,
      radiusB: b.halfWidth,
      normalHint: new Vector3(0, 1, 0),
      radial: 12,
      caps: true,
    }),
    materials.gloss,
    group,
  );
  instanced(
    'tail-light-bracket-bolts',
    buttonBoltGeometry(),
    materials.darkChrome,
    b.bolts.map((point) => placement(vec(point), new Vector3(0, -1, 0), b.boltSize)),
    group,
  );

  /* Lamp: oval in the y-z plane, depth along -x from the housing front. */
  const lamp = new Group();
  lamp.name = 'tail-light-lamp';
  lamp.position.copy(vec(d.center));
  lamp.rotation.y = -Math.PI / 2;
  group.add(lamp);
  const oval = (grow: number) =>
    superellipseShape(d.halfWidth + grow, d.halfHeight + grow, d.exponent);
  mesh(
    'tail-light-housing',
    sideSlab(oval(0), d.depth / 2, d.bevel, d.depth / 2),
    materials.gloss,
    lamp,
  );
  const trim = oval(0.002);
  trim.holes.push(oval(-d.trimWidth));
  mesh(
    'tail-light-trim',
    sideSlab(trim, 0.0015, 0.0006, d.depth + 0.0015),
    materials.darkChrome,
    lamp,
  );
  mesh(
    'tail-light-lens',
    sideSlab(oval(-d.trimWidth), d.lensDepth / 2, d.lensDepth * 0.4, d.depth + d.lensDepth / 2),
    materials.lens,
    lamp,
  );
  const leds: Matrix4[] = [];
  for (let k = 0; k < d.leds.count; k += 1) {
    const z = ((k + 0.5) / d.leds.count - 0.5) * d.leds.span;
    leds.push(
      placement(new Vector3(z, 0, d.depth + d.lensDepth), new Vector3(0, 0, 1), d.leds.size),
    );
  }
  instanced(
    'tail-light-leds',
    new SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    materials.lens,
    leds,
    lamp,
  );
  return group;
}
