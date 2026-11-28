/**
 * Dark studio rig: a weak environment for reflections, a soft overhead key spot that leaves
 * a pool of light on the floor, and two copper rim lights behind the subject that draw
 * the silhouette.
 * Colours come from tokens.css; only intensities and placement live here.
 */
export const LIGHTING_CONFIG = {
  environment: {
    /** Blur applied to RoomEnvironment before PMREM filtering. */
    sigma: 0.04,
    intensity: 0.16,
  },
  key: {
    intensity: 34,
    distance: 14,
    decay: 2,
    angle: 0.58,
    penumbra: 1,
    position: { x: 1.4, y: 4.6, z: 2.2 },
    target: { x: 0, y: 0.3, z: 0 },
    shadow: {
      bias: -0.0004,
      normalBias: 0.02,
      radius: 4,
      near: 1,
      far: 12,
    },
  },
  rimLeft: {
    intensity: 110,
    distance: 9,
    decay: 2,
    angle: 0.36,
    penumbra: 0.8,
    position: { x: -2.6, y: 1.9, z: -3.2 },
    target: { x: 0, y: 0.9, z: 0 },
  },
  rimRight: {
    intensity: 60,
    distance: 9,
    decay: 2,
    angle: 0.34,
    penumbra: 0.8,
    position: { x: 1.2, y: 1.5, z: -3.4 },
    target: { x: 0, y: 0.8, z: 0 },
  },
  floor: {
    size: 40,
    roughness: 0.55,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.5,
  },
  fog: {
    near: 6,
    far: 16,
  },
} as const;
