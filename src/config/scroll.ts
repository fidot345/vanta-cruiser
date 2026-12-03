/**
 * Page scroll. The scene is fixed (pinned); an empty track under it gives the page its
 * scroll length: the length of the scroll scene in screens (src/config/disassembly.ts,
 * about 11.3) plus the one screen the viewport covers. Lenis smooths the wheel; under
 * prefers-reduced-motion it follows the wheel 1:1 (its respectReducedMotion default).
 */
export const SCROLL_CONFIG = {
  /** Screens of track the viewport itself covers at the end of the scroll. */
  viewportScreens: 1,
  lenis: {
    /** Share of the remaining distance the smoothed scroll covers per 60 Hz frame. */
    lerp: 0.085,
    wheelMultiplier: 1,
  },
  /** A click on the parts list scrolls to the part in this long, s. */
  jumpSeconds: 1.2,
} as const;
