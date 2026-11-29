/**
 * Dark studio rig: a weak environment for reflections, a soft overhead key spot that leaves
 * a pool of light on the floor, and two copper rim lights behind the subject that draw
 * the silhouette.
 * Colours come from tokens.css; only intensities and placement live here.
 */
export interface Softbox {
  /** Colour token (src/core/tokens.ts). */
  color: 'text' | 'copper' | 'copperLight';
  /** Radiance multiplier of the panel. */
  intensity: number;
  /** Panel width and height, metres. */
  size: readonly [number, number];
  position: readonly [number, number, number];
  /** Point the panel faces. */
  aim: readonly [number, number, number];
}

export const LIGHTING_CONFIG = {
  /**
   * Studio environment for reflections, generated in code (no HDRI file): a dark room with
   * softboxes, prefiltered through PMREM. Gloss and chrome surfaces mirror the panels: the
   * overhead box draws the long highlights on the tank and fenders, the camera-side strip
   * lights the flanks, and copper strips behind the bike (opposite the hero and reference
   * cameras) trace the silhouettes of the tank, bars and fork at grazing angles.
   */
  environment: {
    /** Blur applied to the room before PMREM filtering. */
    sigma: 0.02,
    intensity: 1.35,
    /** Room box; walls fade from `floorLevel` at the floor to `ceilingLevel` at the top. */
    room: { width: 16, height: 9, depth: 16, floor: -0.4, floorLevel: 0.004, ceilingLevel: 0.11 },
    softboxes: [
      { color: 'text', intensity: 5, size: [3.6, 1.3], position: [0.4, 5.2, 0.5], aim: [0, 0, 0] },
      {
        color: 'text',
        intensity: 4.5,
        size: [1.4, 3.6],
        position: [4.6, 2.4, 4.2],
        aim: [0, 0.8, 0],
      },
      {
        color: 'text',
        intensity: 1.1,
        size: [3.4, 0.7],
        position: [5, 0.5, 1.8],
        aim: [0, 0.4, 0],
      },
      { color: 'text', intensity: 2.2, size: [3.2, 1.6], position: [-4.2, 1, 5], aim: [0, 0.4, 0] },
      {
        color: 'copper',
        intensity: 7,
        size: [0.7, 4.4],
        position: [-4.4, 2.2, -4.6],
        aim: [0, 1, 0],
      },
      {
        color: 'copperLight',
        intensity: 5,
        size: [5, 0.6],
        position: [-3.2, 4.8, -3.4],
        aim: [0, 1, 0],
      },
      {
        color: 'copper',
        intensity: 4,
        size: [0.6, 3.6],
        position: [-5.4, 1.6, 1.2],
        aim: [0, 0.9, 0],
      },
      /**
       * Pale floor patch at the front right, like the sunlit paving in the photo: the folded
       * side faces of the lower fairing mirror it towards the reference camera.
       */
      {
        color: 'text',
        intensity: 1.4,
        size: [0.55, 0.4],
        position: [0.9, -0.39, 0.6],
        aim: [0.9, 1, 0.6],
      },
    ] satisfies readonly Softbox[],
  },
  key: {
    intensity: 190,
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
  /**
   * Copper back light behind-left, raking across the tank top and bars; the narrow cone keeps
   * it off the engine and exhaust (rim lights cast no shadows). Its range
   * (distance) ends just past the bike, so the cone never pools on the floor in front.
   */
  rimLeft: {
    intensity: 50,
    distance: 4.8,
    decay: 2,
    angle: 0.21,
    penumbra: 0.75,
    position: { x: -1.9, y: 1.95, z: -2.3 },
    target: { x: 0.25, y: 1.22, z: 0 },
  },
  /** Light-copper back light behind-right, outlining the fork, headlight and front wheel. */
  rimRight: {
    intensity: 22,
    distance: 4.6,
    decay: 2,
    angle: 0.2,
    penumbra: 0.75,
    position: { x: 1.9, y: 1.85, z: -2.4 },
    target: { x: 0.45, y: 1.15, z: 0 },
  },
  floor: {
    size: 40,
    roughness: 0.55,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.5,
    /** The floor gets its own env map, so this applies: keeps the copper softboxes off it. */
    envMapIntensity: 0.12,
  },
  fog: {
    near: 6,
    far: 16,
  },
} as const;
