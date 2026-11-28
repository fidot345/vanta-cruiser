/** Post-processing look. Quality-dependent switches live in quality.ts. */
export const POSTFX_CONFIG = {
  ao: {
    radius: 0.35,
    distanceFalloff: 1,
    intensity: 2.6,
  },
  bloom: {
    luminanceThreshold: 0.85,
    luminanceSmoothing: 0.18,
    intensity: 0.9,
    radius: 0.72,
    levels: 7,
  },
  dof: {
    /** Focus is kept on the camera target; range is the in-focus depth in metres. */
    focusRange: 2.6,
    bokehScale: 2.2,
    resolutionScale: 0.5,
  },
  noise: {
    opacity: 0.045,
  },
  vignette: {
    offset: 0.32,
    darkness: 0.72,
  },
} as const;
