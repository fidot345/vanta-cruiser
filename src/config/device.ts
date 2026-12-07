/** Desktop-only gate (AGENTS.md rule 10). */
export const DEVICE_CONFIG = {
  minViewportWidth: 1024,
  /** Still frame of the bike in the notice (BRIEF section 1): the social preview image. */
  stillFrame: { src: '/og-image.jpg', width: 1200, height: 630 },
} as const;
