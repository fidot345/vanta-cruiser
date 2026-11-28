import { Group } from 'three';

/** Fork group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createFork(): Group {
  const group = new Group();
  group.name = 'fork';
  return group;
}
