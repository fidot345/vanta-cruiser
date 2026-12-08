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
    resolutionScale: 0.5,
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
