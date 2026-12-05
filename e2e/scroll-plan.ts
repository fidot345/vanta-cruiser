import type { ObjectId } from '../src/bike/object-ids.ts';
import {
  buildScrollPlan,
  orbitOfView,
  type ScrollTimelinePlan,
} from '../src/animation/timeline.ts';
import { DISASSEMBLY_CONFIG, type ScrollPlan } from '../src/config/disassembly.ts';
import { POSTFX_CONFIG } from '../src/config/postfx.ts';

/**
 * The scroll scene's timeline, built from the same config as the page (src/main.ts), so the
 * stills land on the same moments whatever its lengths: shares of the scroll for ?scrollAt=.
 */
const build = (plan: ScrollPlan): ScrollTimelinePlan =>
  buildScrollPlan({
    plan,
    hero: orbitOfView(DISASSEMBLY_CONFIG.heroView),
    restFocus: POSTFX_CONFIG.dof,
    overview: DISASSEMBLY_CONFIG.reducedOverview,
  });

export const SCROLL_PLANS = {
  full: build(DISASSEMBLY_CONFIG.full),
  reduced: build(DISASSEMBLY_CONFIG.reduced),
} as const;

/** Share of the scroll at which a part's callout holds. */
export function holdShare(plan: ScrollTimelinePlan, id: ObjectId): number {
  const step = plan.steps.find((each) => each.id === id);
  if (step === undefined) {
    throw new Error(`No step for ${id}`);
  }
  return step.hold / plan.duration;
}

/** Share of the scroll in the middle of the exploded view's pause. */
export function explodedShare(plan: ScrollTimelinePlan): number {
  return (plan.phases.holdStart + plan.phases.reassemblyStart) / 2 / plan.duration;
}

/** Share of the scroll in the middle of the reassembly. */
export function reassemblyShare(plan: ScrollTimelinePlan): number {
  return (plan.phases.reassemblyStart + plan.phases.reassemblyEnd) / 2 / plan.duration;
}

/** Share of the scroll in the middle of the final screen's hold, its text fully up. */
export function finalShare(plan: ScrollTimelinePlan): number {
  return (plan.phases.finalHold + plan.phases.finalHoldEnd) / 2 / plan.duration;
}
