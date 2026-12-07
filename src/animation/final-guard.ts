import type { ScrollPhase, ScrollTimelinePlan } from './timeline.ts';

export interface FinalGuardConfig {
  /** The final screen's text must have been fully up this long in a pass, ms. */
  minShownMs: number;
  /** A longer frame (a hitch) counts as this much, ms. */
  maxFrameMs: number;
}

/**
 * What the page does after a frame of the scroll scene: keep following the scroll, start
 * the ride-off, or glide the scroll back to the final screen it went past.
 */
export type FinalVerdict = 'scroll' | 'driveOut' | 'backToFinal';

export interface FinalGuard {
  /** Called after each frame of the scroll scene, with its time (screens) and phase. */
  update: (deltaMs: number, time: number, phase: ScrollPhase) => FinalVerdict;
  /** Share of the scroll to glide back to: the middle of the final screen's hold. */
  readonly holdProgress: number;
  /** Starts a new pass: the chain has run and the page is back at the top. */
  reset: () => void;
}

/**
 * The final screen with the contacts cannot be skipped (End, Page Down, a fling of the
 * wheel): the ride-off at the end of the scroll starts only once the final screen's text
 * has been fully up long enough in this pass. Until then, reaching the end glides the scroll
 * back to the final screen, once per arrival there.
 */
export function createFinalGuard(
  timeline: Pick<ScrollTimelinePlan, 'duration' | 'phases'>,
  config: FinalGuardConfig,
): FinalGuard {
  const { finalHold, finalHoldEnd } = timeline.phases;
  let shownMs = 0;
  let returning = false;
  return {
    holdProgress: (finalHold + finalHoldEnd) / 2 / timeline.duration,
    update: (deltaMs, time, phase) => {
      if (time >= finalHold && time <= finalHoldEnd) {
        shownMs += Math.min(Math.max(deltaMs, 0), config.maxFrameMs);
      }
      if (phase !== 'assembled') {
        returning = false;
        return 'scroll';
      }
      if (shownMs >= config.minShownMs) {
        return 'driveOut';
      }
      if (returning) {
        return 'scroll';
      }
      returning = true;
      return 'backToFinal';
    },
    reset: () => {
      shownMs = 0;
      returning = false;
    },
  };
}
