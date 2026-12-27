import { DISASSEMBLY_CONFIG } from './disassembly.ts';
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
   * A backlog longer than catchUpAfter screens is made up faster: the top speed grows by the
   * excess over catchUpSeconds, and the acceleration with it. The wheel (a burst of notches,
   * the touchpad) builds its backlog bit by bit: the scene keeps its own pace until it lags
   * this far behind. A far move (the keys, End and Home among them, the scrollbar, a fling of
   * the wheel longer than catchUpAfter in one event) is made up until the last
   * farCatchUpAfter screens, which go at the scene's own pace. Parts going back onto the bike
   * by the wheel, the touchpad or a finger are never hurried: there no backlog is made up.
   */
  catchUpAfter: number;
  farCatchUpAfter: number;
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
  idleFrameMs: number;
  tolerancePx: number;
}

/**
 * How long the reassembly takes, seconds at its even speed, either way. The input only starts
 * it and turns it back: no notch, swipe or key makes it faster.
 */
export interface ReassemblyConfig {
  /** The camera sets off from the exploded view, before the first part moves. */
  leadSeconds: number;
  /** From the first part leaving its place in the air to the last one home. */
  partsSeconds: number;
  /** The bike is whole: the headlight flashes and the parts list fades out. */
  tailSeconds: number;
}

/**
 * The pace of the scroll scene. stepSeconds is the one number to tune it: the seconds one
 * notch of the wheel takes to glide one step of the disassembly, from rest to rest; more is
 * slower, both ways. The scene speeds up over easeShare of that time, cruises and brakes
 * over the same share; a burst of notches cruises on through the steps between, each in
 * (1 − easeShare) × stepSeconds, never faster.
 */
export interface PaceConfig {
  stepSeconds: number;
  easeShare: number;
}

/** The top speed and the acceleration that glide a step of `step` screens at a pace. */
export function followPace(
  pace: PaceConfig,
  step: number,
): Pick<FollowConfig, 'maxSpeed' | 'acceleration'> {
  const maxSpeed = step / (pace.stepSeconds * (1 - pace.easeShare));
  return { maxSpeed, acceleration: maxSpeed / (pace.stepSeconds * pace.easeShare) };
}

const PACE = { stepSeconds: 2, easeShare: 0.25 } as const satisfies PaceConfig;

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
   * One step of the disassembly is 0.229 screen (more with a flight round the bike, which
   * takes 4.2 s of its own): a notch glides to the next one in 2 s,
   * 0.5 s speeding up, 1 s at 0.153 screen/s (two-thirds of a step a second), 0.5 s braking.
   * A burst of notches plays the steps one after another, 1.5 s each, at that same speed; it
   * catches up only once it lags 2 screens behind (nine steps and more). After a far move
   * (the keys, the scrollbar, a fling) the last half screen goes at the scene's own pace.
   */
  pace: PACE,
  follow: {
    ...followPace(PACE, DISASSEMBLY_CONFIG.full.step.length),
    catchUpAfter: 2,
    farCatchUpAfter: 0.5,
    catchUpSeconds: 0.8,
    maxFrameSeconds: 0.25,
    substepSeconds: 1 / 120,
  },
  /**
   * Steps the scroll settles on: the hero, the hold of each part's label (where the parts
   * list jumps), the middle of the exploded view's pause, the whole bike, the final screen
   * and the end of the scroll (src/animation/timeline.ts, scrollStops).
   */
  snap: {
    /**
     * A wheel event at least this long (after Lenis turns lines into pixels) is one notch:
     * one step, px. From the exploded view on, wheel input shorter than this in all is a
     * brush of the wheel and leaves the scene on its step.
     */
    notchPx: 40,
    /** No scroll input this long (a touchpad, the keys), then the scroll settles on the next step, ms. */
    idleMs: 200,
    /**
     * A frame without input counts towards the end of a burst or a swipe as at most this long,
     * ms: a hitch in the middle of one does not break it in two.
     */
    idleFrameMs: 50,
    /** This close to a step the scroll is on it, px. */
    tolerancePx: 1,
  },
  /**
   * The reassembly is one step, from the exploded view to the whole bike: a notch, a swipe or
   * a key there starts it, more of them add nothing, and one the other way turns it back. Half
   * a minute in all, about half the time the parts take to come off. The layers overlap, so
   * each part still glides home in 3.6 s, slower than it comes off (1.3 s). The camera's start
   * and the flash go at about the scene's own pace.
   */
  reassembly: { leadSeconds: 1, partsSeconds: 26, tailSeconds: 3 },
  /** A click on the parts list scrolls to the part in this long, s, with this ease. */
  jumpSeconds: 1.2,
  jumpEase: 'sine.inOut',
} as const satisfies {
  viewportScreens: number;
  lenis: { lerp: number; wheelMultiplier: number };
  pace: PaceConfig;
  follow: FollowConfig;
  snap: SnapConfig;
  reassembly: ReassemblyConfig;
  jumpSeconds: number;
  jumpEase: EaseName;
};
