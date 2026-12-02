/**
 * Page scroll. The scene is fixed; an empty track under it gives the page its scroll
 * length, which the disassembly timeline maps in stage 5 (BRIEF: ~6–8 screens).
 */
export const SCROLL_CONFIG = {
  /** Track length in viewport heights. */
  trackScreens: 7,
} as const;
