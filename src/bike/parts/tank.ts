import { Group } from 'three';

/** Tank group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createTank(): Group {
  const group = new Group();
  group.name = 'tank';
  return group;
}
