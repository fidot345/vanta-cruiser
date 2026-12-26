/** Desktop-only gate (AGENTS.md rule 10) and what the scene needs of the graphics. */
export const DEVICE_CONFIG = {
  minViewportWidth: 1024,
  /** Still frame of the bike in the notice (BRIEF section 1): the social preview image. */
  stillFrame: { src: '/og-image.jpg', width: 1200, height: 630 },
  /**
   * Names, in lower case, of the renderers that draw WebGL on the processor, without a
   * graphics card: Chromium's own, Windows' own, those of Linux and of macOS. Whole names
   * only: a real card on Linux has "LLVM" in its name too, and a weak card is still a card.
   */
  softwareRenderers: [
    'swiftshader',
    'microsoft basic render',
    'llvmpipe',
    'softpipe',
    'software rasterizer',
    'apple software renderer',
  ],
  /** How long a lost WebGL context may take to come back before a notice says so, ms. */
  contextRestoreMs: 5000,
} as const;
