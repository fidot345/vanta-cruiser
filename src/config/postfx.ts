/** Post-processing look. Quality-dependent switches live in quality.ts. */
export const POSTFX_CONFIG = {
  /**
   * Contact shadows only: a short radius, so the AO darkens creases and the ground contact
   * but never fills the engine bay (a long radius turned the whole bay black).
   */
  ao: {
    radius: 0.12,
    distanceFalloff: 1,
    intensity: 1.8,
  },
  /**
   * Smooth edges in linear light (src/scene/edge-resolve.ts): every sample of a pixel weighs
   * 1 / (its brightest channel + knee), linear scene light. At this knee a black part half over
   * the light studio shows half-way between the two on screen, through AgX at its exposure.
   * Past `highlight` a sample is brighter than the screen can show and its weight comes back:
   * the lamp and the hard highlights keep their light for the bloom.
   */
  edgeResolve: {
    knee: 0.5,
    highlight: 4,
  },
  bloom: {
    luminanceThreshold: 0.85,
    luminanceSmoothing: 0.18,
    intensity: 0.7,
    radius: 0.72,
    levels: 7,
  },
  dof: {
    /** Focus is kept on the camera target; range is the in-focus depth in metres. */
    focusRange: 2.6,
    bokehScale: 2.2,
    /**
     * Taps of the blur's disc at full resolution (src/scene/focus-blur.ts): enough for a disc
     * of the widest blur of the scene (DISASSEMBLY_CONFIG focus keys) without gaps.
     */
    taps: 36,
    /** Radius of the disc for a bokeh scale of 1, pixels of the frame. */
    discRadius: 1.5,
    /**
     * Highlights out of focus open into discs: a tap brighter than `from` (linear scene light,
     * above the light studio) counts `gain` times more for every unit over it.
     */
    highlight: { from: 2, gain: 0.02 },
  },
  /**
   * AgX tone mapping exposure. Black lacquer barely reflects, so its black stays black;
   * the exposure lifts its highlights, the lit parts and the floor pool.
   */
  toneMapping: {
    exposure: 1.25,
  },
  noise: {
    opacity: 0.045,
    /**
     * The noise's time in a still, seconds: its pattern held at a moment like the live page's
     * a few seconds in. At 0 the pattern's hash mixes worse than on the live page, and the
     * dark gradient of the studio shows longer runs of equal pixels.
     */
    stillTime: 1,
  },
  vignette: {
    offset: 0.32,
    darkness: 0.72,
  },
  /**
   * The drawing buffers take a new size of the window once it has held this long, ms: not on
   * every frame while the edge of the window is dragged (src/app.ts).
   */
  resizeSettleMs: 120,
} as const;
