import { LABELLED_PARTS } from '../data/specs.ts';

/** Every part group of the bike: the nine labelled parts plus the unlabelled frame. */
export const PART_IDS = [...LABELLED_PARTS, 'frame'] as const;

export type PartId = (typeof PART_IDS)[number];

export type Vec3 = readonly [x: number, y: number, z: number];

export interface PartPlacement {
  /** Assembled position of the group origin, metres. */
  position: Vec3;
  /** Offset applied in the exploded view, metres. */
  explode: Vec3;
}

/**
 * Single source of assembly positions and explode vectors (AGENTS.md rule 3).
 * Filled in stage 2 together with the silhouette.
 */
export const ASSEMBLY: Partial<Readonly<Record<PartId, PartPlacement>>> = {};
