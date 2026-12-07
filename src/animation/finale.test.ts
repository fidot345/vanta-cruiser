import { describe, expect, it } from 'vitest';
import type { PageState } from '../core/page-state.ts';
import { createFinaleChain, createPageFinaleHooks, type FinaleHooks } from './finale.ts';

/** A step that resolves when the test says so. */
function deferred() {
  let resolve: () => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function recordingHooks(log: string[]): FinaleHooks {
  return {
    onDriveOut: () => log.push('driveOut'),
    onDriveIn: () => log.push('driveIn'),
    onDone: () => log.push('done'),
  };
}

describe('the finale chain', () => {
  it('rides off, then drives in again, then frees the page', async () => {
    const log: string[] = [];
    const ride = deferred();
    const drive = deferred();
    const chain = createFinaleChain(
      {
        rideOff: () => {
          log.push('rideOff');
          return ride.promise;
        },
        driveIn: () => {
          log.push('replay');
          return drive.promise;
        },
      },
      recordingHooks(log),
      () => undefined,
    );
    const done = chain.run();
    expect(chain.running).toBe(true);
    expect(log).toEqual(['driveOut', 'rideOff']);
    ride.resolve();
    await flush();
    expect(log).toEqual(['driveOut', 'rideOff', 'driveIn', 'replay']);
    expect(chain.running).toBe(true);
    drive.resolve();
    await done;
    expect(log).toEqual(['driveOut', 'rideOff', 'driveIn', 'replay', 'done']);
    expect(chain.running).toBe(false);
  });

  it('runs once at a time', async () => {
    const log: string[] = [];
    const ride = deferred();
    const chain = createFinaleChain(
      { rideOff: () => ride.promise, driveIn: () => Promise.resolve() },
      recordingHooks(log),
      () => undefined,
    );
    const first = chain.run();
    await chain.run();
    expect(log).toEqual(['driveOut']);
    ride.resolve();
    await first;
    expect(log).toEqual(['driveOut', 'driveIn', 'done']);
  });

  it('frees the page and reports the error when a step fails', async () => {
    const log: string[] = [];
    const errors: unknown[] = [];
    const failure = new Error('the ride-off failed');
    const chain = createFinaleChain(
      { rideOff: () => Promise.reject(failure), driveIn: () => Promise.resolve() },
      recordingHooks(log),
      (error) => errors.push(error),
    );
    await expect(chain.run()).resolves.toBeUndefined();
    expect(log).toEqual(['driveOut', 'done']);
    expect(errors).toEqual([failure]);
    expect(chain.running).toBe(false);
  });
});

describe("the page's side of the chain", () => {
  it('locks the scroll for the ride-off, goes to the top in the black and frees it at the hero', async () => {
    const states: PageState[] = ['ready'];
    const page = {
      locked: false,
      following: true,
      at: 0.98,
    };
    const hooks = createPageFinaleHooks({
      lock: () => {
        page.locked = true;
      },
      unlock: () => {
        page.locked = false;
      },
      scroll: {
        stop: () => {
          page.following = false;
        },
        start: () => {
          page.following = true;
        },
        jump: (progress) => {
          page.at = progress;
        },
      },
      setState: (state) => states.push(state),
    });
    const seen: string[] = [];
    const chain = createFinaleChain(
      {
        rideOff: () => {
          seen.push(`ride-off: locked ${String(page.locked)}, at ${String(page.at)}`);
          return Promise.resolve();
        },
        driveIn: () => {
          seen.push(`drive-in: locked ${String(page.locked)}, at ${String(page.at)}`);
          return Promise.resolve();
        },
      },
      hooks,
      () => undefined,
    );
    await chain.run();
    expect(states).toEqual(['ready', 'outro', 'intro', 'ready']);
    expect(seen).toEqual(['ride-off: locked true, at 0.98', 'drive-in: locked true, at 0']);
    expect(page).toEqual({ locked: false, following: true, at: 0 });
  });
});
