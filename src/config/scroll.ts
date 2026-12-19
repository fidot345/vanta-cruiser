import type { EaseName } from './intro.ts';

/**
 * How the scroll scene follows the page scroll: with limited acceleration and speed, so a
 * burst of wheel notches plays one step after another instead of flinging several parts
 * off at once, and the scene neither starts nor stops with a jolt (src/core/scroll-follow.ts).
 */
export interface FollowConfig {
  /** Top speed through the scene at a small backlog, screens/s. */
  maxSpeed: number;
  /** Speeding up and braking, screens/s². */
  acceleration: number;
  /**
   * A backlog longer than catchUpAfter screens (the End key, a long fling, a spin of the
   * wheel) is made up faster: the top speed grows by the excess over catchUpSeconds, and the
   * acceleration with it. A burst of a few notches stays under catchUpAfter.
   */
  catchUpAfter: number;
  catchUpSeconds: number;
  /** A longer frame (a hitch, a hidden tab) moves the scene by at most this much time, s. */
  maxFrameSeconds: number;
  /** The motion is integrated in steps of at most this long, s: the same at any frame rate. */
  substepSeconds: number;
}

/** Steps the scroll settles on (SCROLL_CONFIG.snap). */
export interface SnapConfig {
  notchPx: number;
  idleMs: number;
  tolerancePx: number;
}

/**
 * Page scroll. The scene is fixed (pinned); an empty track under it gives the page its
 * scroll length: the length of the scroll scene in screens (its plan in
 * src/config/disassembly.ts) plus the one screen the viewport covers. Lenis takes the wheel;
 * the scene follows where the scroll is going with limited acceleration and speed (follow)
 * and settles on the steps of the disassembly (snap). Under prefers-reduced-motion the scene
 * shows the scroll as it is and Lenis follows the wheel 1:1 (its respectReducedMotion
 * default).
 */
export const SCROLL_CONFIG = {
  /** Screens of track the viewport itself covers at the end of the scroll. */
  viewportScreens: 1,
  lenis: {
    /**
     * Share of the remaining distance the page's own scroll position covers per 60 Hz frame.
     * The page under the fixed scene shows nothing; the scene moves by `follow`.
     */
    lerp: 0.085,
    wheelMultiplier: 1,
  },
  /*
   * One step of the disassembly is 0.229 screen: a single notch glides to the next step in
   * about 0.9 s, a burst of up to five notches plays the steps one after another at under
   * two a second.
   */
  follow: {
    maxSpeed: 0.42,
    acceleration: 1.3,
    catchUpAfter: 1.2,
    catchUpSeconds: 0.8,
    maxFrameSeconds: 0.25,
    substepSeconds: 1 / 120,
  },
  /**
   * Steps the scroll settles on: the hero, the hold of each part's label (where the parts
   * list jumps) and the middle of the exploded view's pause. Past them (the reassembly and
   * the final screen) the scroll runs free.
   */
  snap: {
    /** A wheel event at least this long (after Lenis turns lines into pixels) is one notch: one step, px. */
    notchPx: 40,
    /** No scroll input this long (a touchpad, the keys), then the scroll settles on the next step, ms. */
    idleMs: 200,
    /** This close to a step the scroll is on it, px. */
    tolerancePx: 1,
  },
  /** A click on the parts list scrolls to the part in this long, s, with this ease. */
  jumpSeconds: 1.2,
  jumpEase: 'sine.inOut',
} as const satisfies {
  viewportScreens: number;
  lenis: { lerp: number; wheelMultiplier: number };
  follow: FollowConfig;
  snap: SnapConfig;
  jumpSeconds: number;
  jumpEase: EaseName;
};
