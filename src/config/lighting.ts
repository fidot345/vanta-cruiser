/**
 * Dark studio rig for a gloss black bike: a near-black room whose long white strip
 * softboxes draw crisp highlights along the forms, a soft overhead key spot from the front
 * right, a big soft top light straight over the bike that leaves a round pool of light on
 * the floor under it, fill lights low on both sides that reach under the tank into the
 * engine bay, a neutral kicker behind for clean edges, a light-copper rim light behind
 * right that traces the fork, headlight and front wheel, and two neutral accent lights on
 * the left at the height of the parts that outline them from behind in every view of the
 * scroll scene.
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

export interface SpotConfig {
  intensity: number;
  distance: number;
  decay: number;
  angle: number;
  penumbra: number;
  position: Readonly<{ x: number; y: number; z: number }>;
  target: Readonly<{ x: number; y: number; z: number }>;
}

/** Soft shadow map of a spot light (PCF with a blur radius). */
export interface ShadowConfig {
  bias: number;
  normalBias: number;
  radius: number;
  /** Shadow camera range, metres from the light. */
  near: number;
  far: number;
}

export const LIGHTING_CONFIG = {
  /**
   * Studio environment for reflections, generated in code (no HDRI file): a near-black room
   * with strip softboxes, prefiltered through PMREM. The room stays dark so black lacquer
   * reads black; the strips give the clear coat something to mirror. The long overhead
   * strip runs along the bike and draws the highlight down the tank crown and fenders; the
   * tall strips on either side light the flanks; the low horizon strips draw a line along
   * the lower edges; one thin copper strip behind the bike traces the silhouettes at
   * grazing angles. A soft panel overhead and a dim glow on the floor under the bike are
   * what the gloss sees of the top light and of its pool.
   */
  environment: {
    /** Blur applied to the room before PMREM filtering. */
    sigma: 0.015,
    intensity: 1.2,
    /** Room box; walls fade from `floorLevel` at the floor to `ceilingLevel` at the top. */
    room: { width: 16, height: 9, depth: 16, floor: -0.4, floorLevel: 0.002, ceilingLevel: 0.03 },
    softboxes: [
      /*
       * Soft top panel over the bike, a little ahead of centre: the top light as the gloss
       * sees it, a soft reflection of a defined shape on the tank top, fenders, seat and
       * headlight with black around it (a dim panel over the whole ceiling greyed the
       * lacquer). It hangs above the long strip, so the strip stays in front of it.
       */
      {
        color: 'text',
        intensity: 2.8,
        size: [3.6, 2.2],
        position: [0.5, 5.6, -0.2],
        aim: [0.5, 0, -0.2],
      },
      /*
       * The pool of the top light on the floor, as the lower faces see it: a dim glow under
       * the bike that the undersides of the tank, fenders, cases and mufflers mirror.
       */
      {
        color: 'text',
        intensity: 0.135,
        size: [2.4, 2],
        position: [0.2, -0.395, 0],
        aim: [0.2, 1, 0],
      },
      /* Overhead: long strip along the bike, a wide soft panel beside it. */
      { color: 'text', intensity: 7, size: [5.2, 0.7], position: [0, 5, 0.35], aim: [0, 0, 0] },
      { color: 'text', intensity: 2, size: [3.6, 1.6], position: [0.6, 5.2, -1.6], aim: [0, 0, 0] },
      /* Tall strip on the camera side, and its partner on the left. */
      {
        color: 'text',
        intensity: 5,
        size: [0.9, 3.8],
        position: [4.2, 2.3, 4.4],
        aim: [0, 0.8, 0],
      },
      {
        color: 'text',
        intensity: 3.5,
        size: [0.9, 3.4],
        position: [1.2, 2.2, -5.4],
        aim: [0, 0.8, 0],
      },
      /* Low horizon strips on the right, front and left: a line along the lower edges. */
      {
        color: 'text',
        intensity: 1.6,
        size: [7, 0.32],
        position: [0.5, 1.1, 5.6],
        aim: [0.5, 0.7, 0],
      },
      {
        color: 'text',
        intensity: 1.2,
        size: [0.32, 5],
        position: [5.8, 1.1, 0.4],
        aim: [0, 0.7, 0.4],
      },
      {
        color: 'text',
        intensity: 1.2,
        size: [7, 0.32],
        position: [0.2, 1.1, -5.6],
        aim: [0.2, 0.7, 0],
      },
      /*
       * Low bounce panels behind the bike on each side: flat side faces (crankcase, covers,
       * wheel faces) mirror them towards cameras in front of the bike, so they never read
       * as holes.
       */
      {
        color: 'text',
        intensity: 2.6,
        size: [3, 2.2],
        position: [-3.4, 0.3, 4.4],
        aim: [0, 0.4, 0],
      },
      {
        color: 'text',
        intensity: 2,
        size: [3, 2.2],
        position: [-2.4, 0.3, -4.8],
        aim: [0, 0.4, 0],
      },
      /* Kicker strip high behind the bike: clean white edges on the crown and fenders. */
      {
        color: 'text',
        intensity: 3,
        size: [3.2, 0.5],
        position: [-4.6, 3.6, -2.2],
        aim: [0, 0.8, 0],
      },
      /*
       * One thin copper strip behind-left, for the copper edge on the silhouette: the front
       * fender and tyre crown, the tank by the headlight, the seat, the air cleaner and the
       * lower edges at the rear. It starts 1.7 m up: its lower part was what the rear edge
       * of the tank mirrors at grazing angles in the hero view, a copper line that the depth
       * of field broke into beads.
       */
      {
        color: 'copper',
        intensity: 3.2,
        size: [0.3, 2.1],
        position: [-4.8, 2.75, -4.2],
        aim: [0, 1, 0],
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
    intensity: 160,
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
   * Big soft top light straight over the bike, a little ahead of centre, aimed down: lights
   * the tank top, fenders, seat, bar, headlight, fork, engine and tyres from above and
   * leaves a soft round pool on the floor under the bike that fades into the dark. Its
   * shadow (the bike standing in the pool) is left out on the low tier only (quality.ts).
   * Raised by an eighth in session 19, with its panel and its pool in the environment above.
   */
  top: {
    intensity: 112,
    distance: 9,
    decay: 2,
    angle: 0.55,
    penumbra: 1,
    position: { x: 0.55, y: 3.6, z: 0 },
    target: { x: 0.1, y: 0, z: 0 },
    shadow: {
      bias: -0.0004,
      normalBias: 0.02,
      radius: 6,
      /* The bar rises to ~2.2 m in the exploded view and still casts. */
      near: 0.5,
      far: 5,
    },
  },
  /**
   * Fill lights, no shadows: low and wide on the camera (right) side and on the left, so
   * the engine bay under the tank, the cylinders and the crankcase read from both sides.
   */
  fillRight: {
    intensity: 15,
    distance: 6,
    decay: 2,
    angle: 0.26,
    penumbra: 1,
    position: { x: 2.5, y: 0.55, z: 3.0 },
    target: { x: 0, y: 0.5, z: 0 },
  },
  fillLeft: {
    intensity: 12,
    distance: 6,
    decay: 2,
    angle: 0.26,
    penumbra: 1,
    position: { x: 1.0, y: 0.55, z: -3.3 },
    target: { x: -0.05, y: 0.5, z: 0 },
  },
  /**
   * Neutral kicker high behind the bike, no shadows: crisp edges on the tank and fenders.
   * Its range ends past the bike, before the beam reaches the floor in front of it.
   */
  kicker: {
    intensity: 20,
    distance: 4.6,
    decay: 2,
    angle: 0.36,
    penumbra: 0.8,
    position: { x: -2.6, y: 2.6, z: -1.6 },
    target: { x: 0.1, y: 0.9, z: 0.05 },
  },
  /**
   * Light-copper back light behind-right, outlining the fork, headlight and front wheel. It
   * is the only copper rim light: a copper one behind-left cast no shadow, so it shone
   * through the tank onto the rocker boxes and lit the far end of the bar into out-of-focus
   * beads.
   */
  rimRight: {
    intensity: 18,
    distance: 4.6,
    decay: 2,
    angle: 0.15,
    penumbra: 0.75,
    position: { x: 1.9, y: 1.85, z: -2.4 },
    target: { x: 0.45, y: 1.3, z: 0 },
  },
  /**
   * Neutral accent lights on the left, no shadows, outlining the parts against the black in
   * the disassembly, the exploded view and its orbit. The cameras of the scroll scene are on
   * the right, between 22° and 118° from the front (src/config/disassembly.ts), so lights on
   * the left stay behind the parts there: the one at 231° (rear left) is the back light of the
   * front three-quarter views, the one at 300° (front left) that of the rear ones, and each
   * grazes the parts from the side in the other views. Only the close-ups of the front brake
   * and the two drives look from the left, with these lights in front. A light on the right
   * turned into a front light in some of the views: flat faces and highlights blown into
   * stars on the chrome and the rear fender (session 19).
   * They hang at the height of the parts with the beam slightly up, so the floor only gets
   * grazing light and the dark studio round the pool stays dark; higher up, the wide beam
   * washed the floor grey behind the parts. Their beams cross over the bike and together
   * reach both ends of the exploded view.
   */
  accentLeftRear: {
    intensity: 24,
    distance: 12,
    decay: 2,
    angle: 0.5,
    penumbra: 1,
    position: { x: -2.9, y: 1.1, z: -3.55 },
    target: { x: 0, y: 1.2, z: 0 },
  },
  accentLeftFront: {
    intensity: 19,
    distance: 12,
    decay: 2,
    angle: 0.5,
    penumbra: 1,
    position: { x: 2.3, y: 1.1, z: -4 },
    target: { x: 0, y: 1.2, z: 0 },
  },
  floor: {
    size: 40,
    roughness: 0.85,
    metalness: 0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.6,
    /** The floor gets its own env map, so this applies: keeps the strips off it. */
    envMapIntensity: 0.12,
  },
  fog: {
    near: 6,
    far: 16,
  },
} as const;
