/** Loader behaviour. Weights are relative shares of the progress bar per boot task. */
export const LOADER_CONFIG = {
  weights: {
    fonts: 1,
    renderer: 1,
    environment: 2,
    scene: 1,
    model: 3,
    shaders: 4,
    warmup: 2,
  },
  /** How fast the displayed percentage chases real progress (per second, 0..1 easing factor). */
  displayCatchUp: 9,
  /**
   * One run of the light along the line and one breath of the label, ms. The work under the
   * loader holds the page's own frames for seconds at a time; both are CSS animations of what
   * the browser's compositor moves by itself, so they go on meanwhile.
   */
  runMs: 2000,
  /** Hold at 100% before fading out, ms. */
  holdAtCompleteMs: 350,
  /** Fade-out duration, ms. Mirrors the CSS transition on .loader. */
  fadeOutMs: 600,
} as const;
