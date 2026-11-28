/**
 * Shared MeshPhysicalMaterial library for the bike (stage 3).
 * One instance per material id, reused across parts and disposed together.
 */
export const BIKE_MATERIAL_IDS = [
  'lacquerBlack',
  'satinBlackMetal',
  'copper',
  'darkChrome',
  'rubber',
  'leather',
  'headlightGlass',
] as const;

export type BikeMaterialId = (typeof BIKE_MATERIAL_IDS)[number];
