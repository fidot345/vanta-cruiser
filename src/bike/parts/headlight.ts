import { Group } from 'three';
import { HEADLIGHT_DIMENSIONS, type Pair } from '../../config/bike.ts';
import { mesh, revolve } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Round 7 in LED headlamp from the photo: gloss bezel ring, domed cover glass, dark reflector
 * bowl and two stacked projector modules with LED emitters, on the axis tilted with the
 * nacelle visor. Origin: lens centre, +x forward.
 */
export function createHeadlight(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'headlight';
  const dims = HEADLIGHT_DIMENSIONS;
  const tilt = -Math.atan(dims.nacelle.slant);

  /* The lamp sits on the tilted axis, recessed behind the plate. */
  const lamp = new Group();
  lamp.name = 'headlight-lamp';
  lamp.rotation.z = tilt;
  group.add(lamp);
  mesh('headlight-bezel', revolve(dims.bezelProfile, 'x'), materials.paint, lamp);
  mesh('headlight-reflector', revolve(dims.reflectorProfile, 'x'), materials.satin, lamp);
  mesh('headlight-glass', revolve(dims.lensProfile, 'x'), materials.glass, lamp);

  for (const [index, projector] of dims.projectors.entries()) {
    const module = new Group();
    module.name = `headlight-projector-${index}`;
    module.position.y = projector.y;
    const r = projector.radius;
    const ringProfile: Pair[] = [
      [r * 0.78, -0.03],
      [r, -0.03],
      [r * 1.04, -0.012],
      [r * 0.96, -0.006],
      [r * 0.8, -0.01],
    ];
    mesh(
      `headlight-projector-ring-${index}`,
      revolve(ringProfile, 'x'),
      materials.reflector,
      module,
    );
    const lensProfile: Pair[] = [
      [r * 0.8, -0.014],
      [r * 0.6, -0.007],
      [r * 0.3, -0.003],
      [0, -0.002],
    ];
    mesh(`headlight-projector-lens-${index}`, revolve(lensProfile, 'x'), materials.glass, module);
    const emitterProfile: Pair[] = [
      [0, -0.03],
      [r * 0.34, -0.03],
      [r * 0.34, -0.024],
      [0, -0.022],
    ];
    mesh(`headlight-led-${index}`, revolve(emitterProfile, 'x'), materials.led, module);
    lamp.add(module);
  }
  return group;
}
