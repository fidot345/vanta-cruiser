import type { PageState } from '../core/page-state.ts';

/**
 * The page's side of the chain at the end of the scroll (stage 5b): the bike, whole again,
 * rides off, then the drive-in plays again. The page locks its scroll for it and is back at
 * the top after.
 */
export interface FinaleHooks {
  /** The bike rides off: the scroll stops. */
  onDriveOut: () => void;
  /** The screen is black: the page goes back to the top and the drive-in replays. */
  onDriveIn: () => void;
  /** The chain has ended, at the hero or on an error: the scroll is free again. */
  onDone: () => void;
}

/** The scene's side of the chain. */
export interface FinaleSteps {
  /** The ride-off; resolves once the bike is out of the frame and the studio is black. */
  rideOff: () => Promise<void>;
  /** The drive-in from black; resolves once it has ended at the hero. */
  driveIn: () => Promise<void>;
}

export interface FinaleChain {
  /** True from the start of the ride-off to the end of the drive-in. */
  readonly running: boolean;
  /** Runs the chain unless it is running; settles when it has ended, never rejects. */
  run: () => Promise<void>;
}

/**
 * The chain: ride-off, then the drive-in again. It always ends: should a step fail, the
 * error is reported and the page gets its scroll back (onDone) instead of staying locked
 * with the scroll scene stood still.
 */
export function createFinaleChain(
  steps: FinaleSteps,
  hooks: FinaleHooks,
  onError: (error: unknown) => void,
): FinaleChain {
  let running = false;
  return {
    get running() {
      return running;
    },
    run: async () => {
      if (running) {
        return;
      }
      running = true;
      try {
        hooks.onDriveOut();
        await steps.rideOff();
        hooks.onDriveIn();
        await steps.driveIn();
      } catch (error: unknown) {
        onError(error);
      } finally {
        running = false;
        hooks.onDone();
      }
    },
  };
}

/** What the page's hooks move: the scroll lock, the smoothed scroll and data-state. */
export interface FinalePage {
  lock: () => void;
  unlock: () => void;
  scroll: { stop: () => void; start: () => void; jump: (progress: number) => void };
  setState: (state: PageState) => void;
}

/**
 * The page through the chain: data-state goes ready → outro → intro → ready; the scroll is
 * locked and stopped for the ride-off, sent to the top in the black, and freed at the hero.
 */
export function createPageFinaleHooks(page: FinalePage): FinaleHooks {
  return {
    onDriveOut: () => {
      page.lock();
      page.scroll.stop();
      page.setState('outro');
    },
    onDriveIn: () => {
      page.scroll.jump(0);
      page.setState('intro');
    },
    onDone: () => {
      page.setState('ready');
      page.unlock();
      page.scroll.start();
    },
  };
}
