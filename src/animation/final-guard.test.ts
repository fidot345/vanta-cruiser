import { describe, expect, it } from 'vitest';
import { DISASSEMBLY_CONFIG } from '../config/disassembly.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { createFinalGuard, type FinalGuard, type FinalVerdict } from './final-guard.ts';
import { buildScrollPlan, orbitOfView, phaseAt, type ScrollTimelinePlan } from './timeline.ts';

const PLAN: ScrollTimelinePlan = buildScrollPlan({
  plan: DISASSEMBLY_CONFIG.full,
  hero: orbitOfView(DISASSEMBLY_CONFIG.heroView),
  restFocus: POSTFX_CONFIG.dof,
  overview: DISASSEMBLY_CONFIG.reducedOverview,
});
const { finalHold, finalHoldEnd, finalEnd, reassemblyEnd } = PLAN.phases;
const CONFIG = { minShownMs: 1500, maxFrameMs: 50 };
const FRAME = 16;
const MIDDLE = (finalHold + finalHoldEnd) / 2;

/** Frames at a scene time; returns the verdicts. */
function frames(guard: FinalGuard, time: number, count: number, deltaMs = FRAME): FinalVerdict[] {
  return Array.from({ length: count }, () =>
    guard.update(deltaMs, time, phaseAt(PLAN.phases, time)),
  );
}

describe('final guard', () => {
  it('aims the way back at the middle of the final hold', () => {
    expect(createFinalGuard(PLAN, CONFIG).holdProgress * PLAN.duration).toBeCloseTo(MIDDLE, 9);
    expect(phaseAt(PLAN.phases, MIDDLE)).toBe('final');
  });

  it('sends a jump to the end (the End key) back to the final screen, once per arrival', () => {
    const guard = createFinalGuard(PLAN, CONFIG);
    frames(guard, 0, 10);
    expect(frames(guard, finalEnd + 0.1, 3)).toEqual(['backToFinal', 'scroll', 'scroll']);
    /* On the way back, past the end of the final screen, then at the end once more. */
    frames(guard, finalEnd - 0.2, 2);
    expect(frames(guard, finalEnd, 1)).toEqual(['backToFinal']);
  });

  it('lets the ride-off start once the final text has been up long enough', () => {
    const guard = createFinalGuard(PLAN, CONFIG);
    frames(guard, reassemblyEnd, 60);
    frames(guard, MIDDLE, Math.ceil(CONFIG.minShownMs / FRAME) - 2);
    expect(frames(guard, finalEnd, 1)).toEqual(['backToFinal']);
    frames(guard, MIDDLE, 2);
    expect(frames(guard, finalEnd, 1)).toEqual(['driveOut']);
  });

  it('adds up the time in a pass and counts a hitch only up to its cap', () => {
    const guard = createFinalGuard(PLAN, CONFIG);
    frames(guard, finalHold, 1, 1000);
    frames(guard, finalHoldEnd, 1, 1000);
    expect(frames(guard, finalEnd, 1)).toEqual(['backToFinal']);
    frames(guard, MIDDLE, Math.ceil((CONFIG.minShownMs - 2 * CONFIG.maxFrameMs) / FRAME));
    expect(frames(guard, finalEnd, 1)).toEqual(['driveOut']);
  });

  it('starts a new pass after the chain', () => {
    const guard = createFinalGuard(PLAN, CONFIG);
    frames(guard, MIDDLE, Math.ceil(CONFIG.minShownMs / FRAME));
    expect(frames(guard, finalEnd, 1)).toEqual(['driveOut']);
    guard.reset();
    frames(guard, 0, 5);
    expect(frames(guard, finalEnd, 1)).toEqual(['backToFinal']);
  });

  it('keeps out of the way before the end of the scroll', () => {
    const guard = createFinalGuard(PLAN, CONFIG);
    for (const time of [0, reassemblyEnd, finalHold, MIDDLE, finalHoldEnd, finalEnd - 0.01]) {
      expect(frames(guard, time, 3), String(time)).toEqual(['scroll', 'scroll', 'scroll']);
    }
  });
});
