import { MathUtils } from 'three';
import { INTRO_CONFIG } from '../config/intro.ts';
import type { StudioRevealPlan } from '../config/studio.ts';
import { trackValue } from './drive.ts';

/**
 * The change from the obsidian studio of the drive-in to the light one, once the bike has
 * stopped. It has its own clock, not the drive-in's: the scroll is free from the end of the
 * drive-in, and the change goes on whatever the visitor does with it.
 */
export interface StudioReveal {
  /** Share of the change: 0 the obsidian studio … 1 the light one. */
  readonly amount: number;
  /** The obsidian studio, for the drive-in. */
  reset: () => void;
  /** Turns the studio light from the start of the plan. */
  play: () => void;
  /** The light studio at once: stills of the scene at rest. */
  complete: () => void;
  /** Holds the change at a time of its plan, s (?introAt= past the drive-in). */
  seek: (time: number) => void;
  /** Called by the render loop before each frame. */
  update: (deltaMs: number) => void;
}

/** Share of the change at a time from the end of the drive-in, s. */
export function revealAmount({ delay, duration, ease }: StudioRevealPlan, time: number): number {
  return trackValue({ from: 0, steps: [{ to: 1, at: delay, duration, ease }] }, time);
}

/**
 * Driven by the render loop, as the drive-in, so the studio and the frame change together; a
 * long frame advances it by at most INTRO_CONFIG.maxFrameStepMs. `apply` sets the scene and the
 * text to a share of the change; it is called only when the share changes.
 */
export function createStudioReveal(
  plan: StudioRevealPlan,
  apply: (amount: number) => void,
): StudioReveal {
  const length = plan.delay + plan.duration;
  let time = 0;
  let playing = false;
  let amount = -1;
  const show = (at: number): void => {
    time = MathUtils.clamp(at, 0, length);
    const next = time >= length ? 1 : revealAmount(plan, time);
    if (next !== amount) {
      amount = next;
      apply(amount);
    }
  };
  const hold = (at: number): void => {
    playing = false;
    show(at);
  };
  return {
    get amount() {
      return Math.max(amount, 0);
    },
    reset: () => {
      hold(0);
    },
    play: () => {
      show(0);
      playing = true;
    },
    complete: () => {
      hold(length);
    },
    seek: hold,
    update: (deltaMs) => {
      if (!playing) {
        return;
      }
      show(time + Math.min(Math.max(deltaMs, 0), INTRO_CONFIG.maxFrameStepMs) / 1000);
      playing = time < length;
    },
  };
}
