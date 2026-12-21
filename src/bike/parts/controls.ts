import { Group, Vector3 } from 'three';
import { HANDLEBAR_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  alignY,
  at,
  densify,
  mesh,
  plate,
  revolve,
  roundedRect,
  smoothPath,
  sweep,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { handlebarSide } from '../shared/handlebar.ts';

const d = HANDLEBAR_DIMENSIONS;

/** Ribbed grip sleeve with an inner flange and a bar-end cap, along +y from 0. */
function gripProfile(): Pair[] {
  const g = d.grip;
  const profile: Pair[] = [
    [0, 0],
    [g.flangeRadius, 0],
    [g.flangeRadius, 0.005],
    [g.radius, 0.011],
  ];
  const ribStart = 0.018;
  const ribEnd = g.length - 0.02;
  const pitch = (ribEnd - ribStart) / g.ribs;
  for (let k = 0; k < g.ribs; k += 1) {
    const y = ribStart + k * pitch;
    profile.push([g.radius, y], [g.radius - g.ribDepth, y + pitch * 0.35]);
    profile.push([g.radius - g.ribDepth, y + pitch * 0.65], [g.radius, y + pitch]);
  }
  profile.push(
    [g.radius, g.length - 0.012],
    [g.endRadius, g.length - 0.009],
    [g.endRadius, g.length - 0.002],
    [g.endRadius - 0.003, g.length],
    [0, g.length],
  );
  return profile;
}

/**
 * Levers and grips on both bar ends: ribbed rubber grips with bar-end caps, oval switch
 * housings, lever perch clamps, the front brake master cylinder with its reservoir (right)
 * and the clutch perch (left), black-chrome blade levers on their pivots.
 * Handlebar frame (see handlebar.ts).
 */
export function createControls(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'controls';
  const grip = revolve(gripProfile(), 'y', { segments: 18 });

  for (const side of [1, -1] as const) {
    const s = handlebarSide(side);
    const gripMesh = mesh('handlebar-grip', grip, materials.grip, group);
    gripMesh.position.copy(s.gripStart);
    alignY(gripMesh, s.along);

    mesh(
      'handlebar-switch',
      sweep(densify([s.housingStart, s.housingEnd], 0.006), {
        radius: (t) => d.switchHousing.radius * (0.82 + 0.18 * Math.sin(Math.PI * t)),
        radiusB: (t) => d.switchHousing.radiusB * (0.82 + 0.18 * Math.sin(Math.PI * t)),
        normalHint: new Vector3(0, 1, 0),
        radial: 20,
        caps: true,
      }),
      materials.gloss,
      group,
    );
    mesh(
      'handlebar-perch',
      sweep(
        [
          s.perchCenter.clone().addScaledVector(s.along, -d.perch.length / 2),
          s.perchCenter.clone().addScaledVector(s.along, d.perch.length / 2),
        ],
        { radius: d.perch.radius, radial: 18, caps: true },
      ),
      materials.gloss,
      group,
    );

    /* Local frame of the controls: x forward, y up, z outwards along the bar. */
    const controls = new Group();
    controls.name = side > 0 ? 'handlebar-controls-right' : 'handlebar-controls-left';
    controls.position.copy(s.perchCenter);
    controls.quaternion.copy(s.quaternion);
    group.add(controls);

    if (side > 0) {
      const r = d.reservoir;
      const reservoir = mesh(
        'handlebar-reservoir',
        plate(roundedRect(r.depth, r.width, r.corner), r.height, 0.004),
        materials.gloss,
        controls,
      );
      reservoir.position.set(0.006, r.lift - r.height / 2, -r.width * 0.15);
      const lid = mesh(
        'handlebar-reservoir-lid',
        plate(roundedRect(r.depth * 0.86, r.width * 0.86, r.corner * 0.8), 0.004, 0.0015),
        materials.darkChrome,
        controls,
      );
      lid.position.set(0.006, r.lift + r.height / 2, -r.width * 0.15);
    }

    mesh(
      'handlebar-lever',
      sweep(smoothPath(d.lever.path.map(s.local), 200), {
        radius: (t) => d.lever.flat * (1 - 0.35 * t),
        radiusB: d.lever.radius,
        normalHint: new Vector3(0, 1, 0),
        radial: 12,
        caps: true,
      }),
      materials.leverChrome,
      controls,
    );
    const pivot = mesh(
      'handlebar-lever-pivot',
      revolve(
        [
          [0, -0.014],
          [d.lever.pivotRadius, -0.014],
          [d.lever.pivotRadius, 0.014],
          [0, 0.014],
        ],
        'y',
        { segments: 16 },
      ),
      materials.gloss,
      controls,
    );
    pivot.position.copy(s.local(at(d.lever.path, 0)));
  }
  return group;
}
