import { Group } from 'three';

/** Headlight group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createHeadlight(): Group {
  const group = new Group();
  group.name = 'headlight';
  return group;
}
