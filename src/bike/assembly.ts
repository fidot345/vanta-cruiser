import type { Object3D, Vector3 } from 'three';
import { LABELLED_PARTS } from '../data/specs.ts';
import { LAYOUT } from './layout.ts';

/** Every part group of the bike: the nine labelled parts plus the unlabelled frame. */
export const PART_IDS = [...LABELLED_PARTS, 'frame'] as const;

export type PartId = (typeof PART_IDS)[number];

export type Vec3 = readonly [x: number, y: number, z: number];

export interface PartPlacement {
  /** Assembled position of the group origin in bike space, metres. */
  position: Vec3;
  /** Assembled rotation (Euler XYZ), radians. */
  rotation: Vec3;
  /** Offset applied in the exploded view, metres. */
  explode: Vec3;
}

const at = (point: Vector3): Vec3 => [point.x, point.y, point.z];
const ORIGIN: Vec3 = [0, 0, 0];

/**
 * Single source of assembly positions and explode vectors (AGENTS.md rule 3).
 * Positions come from the layout derived from src/config/bike.ts. Parts that span the
 * whole bike (frame, wheels, brakes, exhaust) are modelled in bike space and sit at the
 * origin. Explode vectors are first directions for stage 5, tuned with the timeline there.
 */
export const ASSEMBLY: Readonly<Record<PartId, PartPlacement>> = {
  frame: { position: ORIGIN, rotation: ORIGIN, explode: ORIGIN },
  engine: { position: at(LAYOUT.crank), rotation: ORIGIN, explode: [0, 0.05, 0.6] },
  wheels: { position: ORIGIN, rotation: ORIGIN, explode: [0, 0, -0.75] },
  brakes: { position: ORIGIN, rotation: ORIGIN, explode: [0, 0, 0.45] },
  exhaust: { position: ORIGIN, rotation: ORIGIN, explode: [-0.1, -0.05, 1.15] },
  fork: { position: at(LAYOUT.upperClamp), rotation: [0, 0, LAYOUT.rake], explode: [0.5, 0.12, 0] },
  handlebars: { position: at(LAYOUT.upperClamp), rotation: ORIGIN, explode: [0.25, 0.55, 0] },
  headlight: { position: at(LAYOUT.headlight), rotation: ORIGIN, explode: [0.8, 0.2, 0] },
  tank: { position: at(LAYOUT.tankNose), rotation: [0, 0, LAYOUT.tankPitch], explode: [0, 0.5, 0] },
  seat: { position: at(LAYOUT.seatLow), rotation: ORIGIN, explode: [-0.2, 0.45, 0] },
};

/** Puts a part group at its assembled pose. */
export function placePart(group: Object3D, id: PartId): void {
  const { position, rotation } = ASSEMBLY[id];
  group.position.set(...position);
  group.rotation.set(...rotation);
}
