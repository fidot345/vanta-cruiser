import { Group } from 'three';

/** Engine group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createEngine(): Group {
  const group = new Group();
  group.name = 'engine';
  return group;
}
