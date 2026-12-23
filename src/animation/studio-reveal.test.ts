import { describe, expect, it } from 'vitest';
import { INTRO_CONFIG } from '../config/intro.ts';
import { LIGHT_STUDIO_CONFIG } from '../config/studio.ts';
import { createStudioReveal, revealAmount } from './studio-reveal.ts';

const { reveal } = LIGHT_STUDIO_CONFIG;
const PLANS = [
  ['full', reveal.full, INTRO_CONFIG.full],
  ['reduced', reveal.reduced, INTRO_CONFIG.reduced],
] as const;

describe('the change of the studio after the drive-in', () => {
  it.each(PLANS)(
    '%s: starts after the bike has stopped, and only rises, without a jump',
    (...args) => {
      const [, plan, intro] = args;
      /* Its clock starts at the end of the drive-in, which outlasts the roll-in and the camera. */
      expect(plan.delay).toBeGreaterThanOrEqual(0);
      for (const track of [intro.tracks.roll, intro.tracks.camera, intro.tracks.rims]) {
        for (const step of track.steps) {
          expect(step.at + step.duration).toBeLessThanOrEqual(intro.duration);
        }
      }
      expect(revealAmount(plan, plan.delay)).toBe(0);
      expect(revealAmount(plan, plan.delay + plan.duration)).toBe(1);
      const frame = 1 / 60;
      let before = 0;
      for (let time = 0; time <= plan.delay + plan.duration; time += frame) {
        const amount = revealAmount(plan, time);
        expect(amount).toBeGreaterThanOrEqual(before);
        /* The studio crosses about 190 levels: under 4 of 255 from one frame to the next. */
        expect(amount - before).toBeLessThan(0.02);
        before = amount;
      }
    },
  );

  const setUp = () => {
    const shown: number[] = [];
    const change = createStudioReveal(reveal.full, (amount) => {
      shown.push(amount);
    });
    return { shown, change };
  };
  const length = reveal.full.delay + reveal.full.duration;

  it('stands in the dark until it is played, then ends at the light studio exactly', () => {
    const { shown, change } = setUp();
    change.reset();
    for (let i = 0; i < 100; i += 1) {
      change.update(20);
    }
    expect(shown).toEqual([0]);
    change.play();
    for (let ms = 0; ms < length * 1000 + 100; ms += 20) {
      change.update(20);
    }
    expect(change.amount).toBe(1);
    expect(shown.at(-1)).toBe(1);
    const calls = shown.length;
    change.update(20);
    expect(shown.length).toBe(calls);
  });

  it('counts a long frame as a short one, so a hitch does not jump the light', () => {
    const { change } = setUp();
    change.play();
    change.update(60_000);
    expect(change.amount).toBe(revealAmount(reveal.full, INTRO_CONFIG.maxFrameStepMs / 1000));
  });

  it('goes back to the dark for the drive-in after the ride-off, also part of the way', () => {
    const { shown, change } = setUp();
    change.play();
    for (let i = 0; i < 40; i += 1) {
      change.update(25);
    }
    expect(change.amount).toBeGreaterThan(0.2);
    expect(change.amount).toBeLessThan(1);
    change.reset();
    change.update(25);
    expect(change.amount).toBe(0);
    expect(shown.at(-1)).toBe(0);
  });

  it('holds stills: dark inside the drive-in, light for the scene at rest', () => {
    const { change } = setUp();
    change.seek(-2);
    expect(change.amount).toBe(0);
    change.seek(reveal.full.delay + reveal.full.duration / 2);
    expect(change.amount).toBeCloseTo(0.5, 6);
    change.update(20);
    expect(change.amount).toBeCloseTo(0.5, 6);
    change.complete();
    expect(change.amount).toBe(1);
  });
});
