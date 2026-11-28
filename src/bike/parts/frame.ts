import { Group } from 'three';

/** Frame group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createFrame(): Group {
  const group = new Group();
  group.name = 'frame';
  return group;
}
