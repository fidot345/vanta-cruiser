import { describe, expect, it } from 'vitest';
import { MAX_OBJECTS, OBJECT_IDS } from '../bike/object-ids.ts';
import { CAMERA_CONFIG } from '../config/camera.ts';
import {
  DISASSEMBLY_CONFIG,
  DISASSEMBLY_LAYERS,
  LAYER_IDS,
  type ScrollPlan,
} from '../config/disassembly.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { COPY } from '../data/copy.ts';
import { OBJECT_SPECS } from '../data/specs.ts';
import {
  amountTrack,
  buildScrollPlan,
  buildTrackTimeline,
  CAMERA_TRACKS,
  labelTrack,
  orbitOfView,
  phaseAt,
  type ScrollTimelinePlan,
  type TrackId,
  type TrackState,
} from './timeline.ts';

const HERO = orbitOfView(DISASSEMBLY_CONFIG.heroView);
const build = (plan: ScrollPlan): ScrollTimelinePlan =>
  buildScrollPlan({
    plan,
    hero: HERO,
    restFocus: POSTFX_CONFIG.dof,
    overview: DISASSEMBLY_CONFIG.reducedOverview,
  });
const PLANS = {
  full: build(DISASSEMBLY_CONFIG.full),
  reduced: build(DISASSEMBLY_CONFIG.reduced),
} as const;

/** Plays a plan's master timeline and reads its state at a time, screens. */
function player(plan: ScrollTimelinePlan): (time: number) => TrackState {
  const { timeline, state } = buildTrackTimeline(plan.tracks);
  const ids = Object.keys(plan.tracks) as TrackId[];
  return (time) => {
    timeline.time(time);
    return Object.fromEntries(ids.map((id) => [id, state[id]])) as TrackState;
  };
}

const samples = (plan: ScrollTimelinePlan, count = 600): number[] =>
  Array.from({ length: count + 1 }, (_, i) => (plan.duration * i) / count);

const lastValue = (plan: ScrollTimelinePlan, id: TrackId): number =>
  plan.tracks[id].steps.at(-1)?.to ?? plan.tracks[id].from;

describe('disassembly order (BRIEF section 1 item 2, section 7)', () => {
  it('takes every object off once, at most 35', () => {
    const ids = DISASSEMBLY_LAYERS.flatMap((layer) => layer.objects);
    expect(ids.length).toBeLessThanOrEqual(MAX_OBJECTS);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...OBJECT_IDS].sort());
  });

  it('starts with the wheels and ends with the engine, in the order of the brief', () => {
    const order = DISASSEMBLY_LAYERS.map((layer) => layer.id);
    expect(order).toEqual([...LAYER_IDS]);
    const brief = ['wheels', 'tankSeat', 'handlebarsHeadlight', 'exhaust', 'forkBrakes', 'engine'];
    expect(order.filter((id) => brief.includes(id))).toEqual(brief);
    expect(order.at(-1)).toBe('engine');
  });

  it('has a name for every layer and a title with 2–3 facts for every object', () => {
    for (const layer of DISASSEMBLY_LAYERS) {
      expect(COPY.layers[layer.id].length).toBeGreaterThan(0);
      for (const id of layer.objects) {
        expect(OBJECT_SPECS[id].title.length).toBeGreaterThan(0);
        expect(OBJECT_SPECS[id].facts.length).toBeGreaterThanOrEqual(2);
        expect(OBJECT_SPECS[id].facts.length).toBeLessThanOrEqual(3);
      }
    }
  });
});

describe('scroll plan', () => {
  it('starts and ends on the hero view', () => {
    const hero = orbitOfView('threeQuarter');
    const view = CAMERA_CONFIG.views.threeQuarter;
    const az = (hero.azimuth * Math.PI) / 180;
    const el = (hero.elevation * Math.PI) / 180;
    expect(view.target.x + hero.distance * Math.cos(el) * Math.cos(az)).toBeCloseTo(
      view.position.x,
      9,
    );
    expect(view.target.y + hero.distance * Math.sin(el)).toBeCloseTo(view.position.y, 9);
    expect(view.target.z + hero.distance * Math.cos(el) * Math.sin(az)).toBeCloseTo(
      view.position.z,
      9,
    );
    for (const plan of Object.values(PLANS)) {
      const values = {
        azimuth: HERO.azimuth,
        elevation: HERO.elevation,
        distance: HERO.distance,
        targetX: HERO.target.x,
        targetY: HERO.target.y,
        targetZ: HERO.target.z,
        fov: HERO.fov,
      };
      for (const id of CAMERA_TRACKS) {
        expect(plan.tracks[id].from).toBe(values[id]);
        expect(lastValue(plan, id)).toBeCloseTo(values[id], 9);
      }
      expect(plan.tracks.focusRange.from).toBe(POSTFX_CONFIG.dof.focusRange);
      expect(lastValue(plan, 'focusRange')).toBe(POSTFX_CONFIG.dof.focusRange);
      expect(lastValue(plan, 'bokehScale')).toBe(POSTFX_CONFIG.dof.bokehScale);
    }
  });

  it('takes the parts off over 6–8 screens, then the exploded view and the reassembly', () => {
    for (const plan of Object.values(PLANS)) {
      const { firstStep, explodedStart, holdStart, reassemblyStart, reassemblyEnd } = plan.phases;
      expect(explodedStart - firstStep).toBeGreaterThanOrEqual(6);
      expect(explodedStart - firstStep).toBeLessThanOrEqual(8);
      expect(firstStep).toBeLessThan(explodedStart);
      expect(explodedStart).toBeLessThan(holdStart);
      expect(holdStart).toBeLessThan(reassemblyStart);
      expect(reassemblyStart).toBeLessThan(reassemblyEnd);
      expect(reassemblyEnd).toBeLessThan(plan.duration);
      expect(phaseAt(plan.phases, 0)).toBe('hero');
      expect(phaseAt(plan.phases, firstStep)).toBe('disassembly');
      expect(phaseAt(plan.phases, explodedStart)).toBe('exploded');
      expect(phaseAt(plan.phases, reassemblyStart)).toBe('reassembly');
      expect(phaseAt(plan.phases, plan.duration)).toBe('assembled');
    }
  });

  it('never overlaps two tweens of one track, so any seek shows one frame', () => {
    for (const plan of Object.values(PLANS)) {
      for (const [id, track] of Object.entries(plan.tracks)) {
        let end = 0;
        for (const step of track.steps) {
          expect(step.at, id).toBeGreaterThanOrEqual(end - 1e-9);
          expect(step.duration, id).toBeGreaterThan(0);
          end = step.at + step.duration;
        }
        expect(end, id).toBeLessThanOrEqual(plan.duration);
      }
    }
  });

  it('takes each object off in its own step and brings it back', () => {
    for (const plan of Object.values(PLANS)) {
      const at = player(plan);
      for (const step of plan.steps) {
        expect(plan.tracks[amountTrack(step.id)].from).toBe(0);
        expect(lastValue(plan, amountTrack(step.id))).toBe(0);
        const held = at(step.hold);
        expect(held[labelTrack(step.id)]).toBe(1);
        expect(held[amountTrack(step.id)]).toBeGreaterThan(0.9);
        for (const later of plan.steps.filter((other) => other.index > step.index)) {
          expect(held[amountTrack(later.id)], later.id).toBe(0);
        }
      }
      const exploded = at((plan.phases.holdStart + plan.phases.reassemblyStart) / 2);
      for (const id of OBJECT_IDS) {
        expect(exploded[amountTrack(id)]).toBe(1);
        expect(exploded[labelTrack(id)]).toBe(0);
      }
      const end = at(plan.duration);
      for (const id of OBJECT_IDS) {
        expect(end[amountTrack(id)]).toBe(0);
      }
    }
  });

  it('shows one callout at a time, and the parts list only while the scene runs', () => {
    for (const plan of Object.values(PLANS)) {
      const at = player(plan);
      for (const time of samples(plan)) {
        const state = at(time);
        const shown = OBJECT_IDS.filter((id) => state[labelTrack(id)] > 0);
        expect(shown.length, `t = ${time.toFixed(3)}`).toBeLessThanOrEqual(1);
      }
      expect(at(0).hud).toBe(0);
      expect(at(0).hero).toBe(1);
      expect(at(plan.steps[0]?.hold ?? 0).hud).toBe(1);
      expect(at(plan.steps[0]?.hold ?? 0).hero).toBe(0);
      expect(at(plan.duration).hud).toBe(0);
    }
  });

  it('flies in on the engine with a shallow focus, and turns the exploded view with the mouse', () => {
    const plan = PLANS.full;
    const at = player(plan);
    const { cameras } = DISASSEMBLY_CONFIG.full;
    const closest = Math.min(
      ...LAYER_IDS.filter((id) => id !== 'engine').map((id) => cameras[id].distance),
    );
    const engine = plan.steps.filter((step) => step.layer === 'engine');
    for (const step of engine.slice(1)) {
      const state = at(step.hold);
      expect(state.distance).toBeLessThan(closest * 0.6);
      expect(state.focusRange).toBeLessThan(POSTFX_CONFIG.dof.focusRange);
    }
    const hold = at((plan.phases.holdStart + plan.phases.reassemblyStart) / 2);
    expect(hold.orbit).toBe(1);
    expect(hold.distance).toBeGreaterThan(closest);
    expect(at(plan.phases.reassemblyEnd).orbit).toBe(0);
  });

  it('clicks the camera as each layer lands and flashes the headlight at the end', () => {
    const plan = PLANS.full;
    expect(plan.tracks.kick.steps.filter((step) => step.to === 1)).toHaveLength(
      DISASSEMBLY_LAYERS.length,
    );
    const flashes = plan.tracks.flash.steps;
    expect(flashes.map((step) => step.to)).toEqual([1, 0]);
    expect(flashes[0]?.at ?? 0).toBeGreaterThan(plan.phases.reassemblyStart);
    const kicks = plan.tracks.kick.steps;
    expect(kicks.at(-1)?.to).toBe(0);
  });

  it('keeps the reduced variant to a straight dolly: no orbit, click, flash or drag', () => {
    const plan = PLANS.reduced;
    for (const id of ['azimuth', 'elevation', 'fov', 'kick', 'flash', 'orbit'] as const) {
      expect(plan.tracks[id].steps, id).toHaveLength(0);
    }
    expect(plan.tracks.focusRange.steps).toHaveLength(0);
    const distances = plan.tracks.distance.steps.map((step) => step.to);
    expect(new Set(distances)).toEqual(
      new Set([DISASSEMBLY_CONFIG.reducedOverview.distance, HERO.distance]),
    );
  });

  it('shows the same frame for the same time, whatever the order of the seeks', () => {
    const plan = PLANS.full;
    const at = player(plan);
    const times = [5.1, 0.7, 9.3, 2.2, 10.9, 7.95];
    const first = times.map((time) => at(time));
    const again = [...times].reverse().map((time) => at(time));
    again.reverse();
    for (const [i, state] of first.entries()) {
      for (const [id, value] of Object.entries(state)) {
        expect(again[i]?.[id as TrackId], `${id} at ${String(times[i])}`).toBeCloseTo(value, 9);
      }
    }
  });
});
