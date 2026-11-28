import { Group } from 'three';

/** Exhaust group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createExhaust(): Group {
  const group = new Group();
  group.name = 'exhaust';
  return group;
}
