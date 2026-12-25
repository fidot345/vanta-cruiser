import { describe, expect, it } from 'vitest';
import { MAX_OBJECTS, OBJECT_IDS, type ObjectId } from '../bike/object-ids.ts';
import { CAMERA_CONFIG } from '../config/camera.ts';
import {
  DISASSEMBLY_CONFIG,
  DISASSEMBLY_LAYERS,
  LAYER_IDS,
  type OrbitKey,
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
  scrollStops,
  type ScrollTimelinePlan,
  type TrackId,
  type TrackState,
} from './timeline.ts';

const HERO = orbitOfView(DISASSEMBLY_CONFIG.heroView);
/** Parts on the bike's left side, away from the hero view: the camera flies round to them. */
const LEFT_SIDE: readonly ObjectId[] = ['brake-front', 'primary-drive', 'belt-drive'];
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
      /* The three flights round the bike take their own time on top. */
      const extra = plan.steps.reduce((sum, step) => sum + step.extra, 0);
      expect(explodedStart - firstStep - extra).toBeGreaterThanOrEqual(6);
      expect(explodedStart - firstStep - extra).toBeLessThanOrEqual(8);
      expect(extra).toBeLessThan(1.5);
      expect(firstStep).toBeLessThan(explodedStart);
      expect(explodedStart).toBeLessThan(holdStart);
      expect(holdStart).toBeLessThan(reassemblyStart);
      expect(reassemblyStart).toBeLessThan(reassemblyEnd);
      const { finalHold, finalHoldEnd, finalEnd } = plan.phases;
      expect(reassemblyEnd).toBeLessThan(finalHold);
      expect(finalHold).toBeLessThan(finalHoldEnd);
      expect(finalHoldEnd).toBeLessThan(finalEnd);
      expect(finalEnd).toBeLessThan(plan.duration);
      expect(phaseAt(plan.phases, 0)).toBe('hero');
      expect(phaseAt(plan.phases, firstStep)).toBe('disassembly');
      expect(phaseAt(plan.phases, explodedStart)).toBe('exploded');
      expect(phaseAt(plan.phases, reassemblyStart)).toBe('reassembly');
      expect(phaseAt(plan.phases, reassemblyEnd)).toBe('final');
      expect(phaseAt(plan.phases, finalEnd - 1e-9)).toBe('final');
      expect(phaseAt(plan.phases, finalEnd)).toBe('assembled');
      expect(phaseAt(plan.phases, plan.duration)).toBe('assembled');
    }
  });

  it('knows the phase of every stop, also from its share of the scroll, rounded', () => {
    for (const plan of Object.values(PLANS)) {
      const [exploded, whole, final, end] = scrollStops(plan).slice(-4);
      for (const [stop = Number.NaN, phase] of [
        [exploded, 'exploded'],
        [whole, 'final'],
        [final, 'final'],
        [end, 'assembled'],
      ] as const) {
        const share = stop / plan.duration;
        /* The next number down stands for a rounding the lengths of today may not show. */
        for (const time of [stop, share * plan.duration, stop * (1 - Number.EPSILON)]) {
          expect(phaseAt(plan.phases, time)).toBe(phase);
        }
      }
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

  it('shows a callout only while its part stands still off the bike, either way of the scroll', () => {
    for (const [name, plan] of Object.entries(PLANS)) {
      const at = player(plan);
      for (const step of plan.steps) {
        const [move] = plan.tracks[amountTrack(step.id)].steps;
        const [labelIn, labelOut] = plan.tracks[labelTrack(step.id)].steps;
        if (move === undefined || labelIn === undefined || labelOut === undefined) {
          throw new Error(`${step.id} does not come off or has no label`);
        }
        const where = `${name} ${step.id}`;
        expect(labelIn.at, where).toBeGreaterThanOrEqual(move.at + move.duration - 1e-9);
        for (let i = 0; i <= 40; i += 1) {
          const state = at(step.start + (1.4 * step.length * i) / 40);
          if (state[labelTrack(step.id)] > 0) {
            expect(state[amountTrack(step.id)], where).toBeCloseTo(1, 5);
          }
        }
        /* The camera has landed too (off the frame, the slow start of the engine fly-in is on). */
        const held = at(step.hold);
        const before = at(labelIn.at);
        for (const id of CAMERA_TRACKS) {
          expect(Math.abs(before[id] - held[id]), `${where} ${id}`).toBeLessThan(0.2);
        }
      }
    }
  });

  it('goes to the left side of the bike for the parts there and nowhere else', () => {
    const at = player(PLANS.full);
    for (const step of PLANS.full.steps) {
      const { azimuth } = at(step.hold);
      if (LEFT_SIDE.includes(step.id)) {
        expect(azimuth, step.id).toBeLessThan(-30);
        expect(azimuth, step.id).toBeGreaterThan(-90);
      } else {
        expect(azimuth, step.id).toBeGreaterThan(20);
      }
    }
    /* Reduced motion has no flights round the bike. */
    expect(PLANS.reduced.tracks.azimuth.steps).toHaveLength(0);
  });

  it('keeps the camera back while the parts go home, and flies in to the hero after the last one', () => {
    for (const [name, plan] of Object.entries(PLANS)) {
      const at = player(plan);
      const { reassemblyStart, homeEnd, reassemblyEnd } = plan.phases;
      const start = at(reassemblyStart).distance;
      for (let i = 0; i <= 40; i += 1) {
        const { distance } = at(reassemblyStart + ((homeEnd - reassemblyStart) * i) / 40);
        expect(distance, name).toBeGreaterThanOrEqual(start - 1e-6);
      }
      expect(at(reassemblyEnd).distance, name).toBeCloseTo(HERO.distance, 5);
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

  it('flies the camera to each part as it comes off, the background slightly out of focus', () => {
    const plan = PLANS.full;
    const at = player(plan);
    const { shots, focus } = DISASSEMBLY_CONFIG.full;
    const keys: Partial<Record<ObjectId, OrbitKey>> = shots.keys;
    const shown = plan.steps.filter((step) =>
      step.layer === 'engine' ? LEFT_SIDE.includes(step.id) : step.id !== 'frame',
    );
    expect(Object.keys(keys).sort()).toEqual(shown.map((step) => step.id).sort());
    for (const step of shown) {
      const key = keys[step.id];
      if (key === undefined) {
        throw new Error(`no close-up for ${step.id}`);
      }
      const state = at(step.hold);
      const values = {
        azimuth: key.azimuth,
        elevation: key.elevation,
        distance: key.distance,
        targetX: key.target.x,
        targetY: key.target.y,
        targetZ: key.target.z,
        fov: key.fov,
      };
      for (const id of CAMERA_TRACKS) {
        expect(state[id], `${step.id} ${id}`).toBeCloseTo(values[id], 9);
      }
      const { focusRange, bokehScale } = step.layer === 'engine' ? focus.engine : shots.focus;
      expect(state.focusRange, step.id).toBe(focusRange);
      expect(state.bokehScale, step.id).toBe(bokehScale);
    }
    /* A slight blur: shallower than at rest, far softer than the engine's. */
    expect(shots.focus.focusRange).toBeLessThan(POSTFX_CONFIG.dof.focusRange);
    expect(shots.focus.focusRange).toBeGreaterThan(focus.engine.focusRange * 2);
    expect(shots.focus.bokehScale).toBeLessThan(focus.engine.bokehScale);
  });

  it('flies in on the engine with a shallow focus, and turns the exploded view with the mouse', () => {
    const plan = PLANS.full;
    const at = player(plan);
    const { cameras, shots, focus } = DISASSEMBLY_CONFIG.full;
    const keys: Partial<Record<ObjectId, OrbitKey>> = shots.keys;
    const closest = Math.min(
      cameras.chassis.distance,
      ...plan.steps
        .filter((step) => step.layer !== 'engine')
        .flatMap(({ id }) => (keys[id] === undefined ? [] : [keys[id].distance])),
    );
    const engine = plan.steps.filter(
      (step) => step.layer === 'engine' && !LEFT_SIDE.includes(step.id),
    );
    for (const step of engine.slice(1)) {
      const state = at(step.hold);
      expect(state.distance).toBeCloseTo(cameras.engine.distance, 9);
      expect(state.distance).toBeLessThan(closest);
      expect(state.focusRange).toBe(focus.engine.focusRange);
    }
    const hold = at((plan.phases.holdStart + plan.phases.reassemblyStart) / 2);
    expect(hold.orbit).toBe(1);
    expect(hold.distance).toBeGreaterThan(cameras.chassis.distance);
    expect(at(plan.phases.reassemblyEnd).orbit).toBe(0);
  });

  it('keeps the engine fly-in of stage 5 as it was, from the frame view', () => {
    /* Stage 5: 0.2-screen steps; the camera from the chassis key 0.25 before the first one, over two. */
    const plan = PLANS.full;
    const { cameras, focus } = DISASSEMBLY_CONFIG.full;
    const engine = plan.steps.filter((step) => step.layer === 'engine');
    const first = engine[0]?.start ?? Number.NaN;
    /* Since session 31m the flight round to the primary drive takes longer, its part with it. */
    expect(engine.filter((step) => step.extra > 0).map((step) => step.id)).toEqual([
      'primary-drive',
    ]);
    let longer = 0;
    for (const [k, step] of engine.entries()) {
      expect(step.start - first).toBeCloseTo(k * 0.2 + longer, 9);
      longer += step.extra;
      const steps = (id: TrackId) =>
        plan.tracks[id].steps.filter((s) => s.at < plan.phases.holdStart);
      const [out] = steps(amountTrack(step.id));
      expect(out?.at).toBeCloseTo(step.start, 9);
      expect(out?.duration).toBeCloseTo(0.16 + step.extra, 9);
      expect(out?.ease).toBe('power2.inOut');
      const [labelIn, labelOut] = steps(labelTrack(step.id));
      /* Since session 31g the label waits for the part to stop. */
      expect(labelIn?.at).toBeCloseTo(step.start + step.extra + 0.16, 9);
      expect(labelIn?.ease).toBe('power2.out');
      expect(labelOut?.at).toBeCloseTo(step.start + step.extra + 0.2, 9);
      expect(labelOut?.duration).toBeCloseTo(0.04, 9);
      expect(labelOut?.ease).toBe('power1.in');
    }
    const engineKey = {
      azimuth: cameras.engine.azimuth,
      elevation: cameras.engine.elevation,
      distance: cameras.engine.distance,
      targetX: cameras.engine.target.x,
      targetY: cameras.engine.target.y,
      targetZ: cameras.engine.target.z,
      fov: cameras.engine.fov,
      focusRange: focus.engine.focusRange,
      bokehScale: focus.engine.bokehScale,
    };
    const frameKey = {
      azimuth: cameras.chassis.azimuth,
      elevation: cameras.chassis.elevation,
      distance: cameras.chassis.distance,
      targetX: cameras.chassis.target.x,
      targetY: cameras.chassis.target.y,
      targetZ: cameras.chassis.target.z,
      fov: cameras.chassis.fov,
      focusRange: POSTFX_CONFIG.dof.focusRange,
      bokehScale: POSTFX_CONFIG.dof.bokehScale,
    };
    for (const id of Object.keys(engineKey) as (keyof typeof engineKey)[]) {
      const track = plan.tracks[id];
      const index = track.steps.findIndex((s) => Math.abs(s.at - (first - 0.25)) < 1e-9);
      const fly = track.steps[index];
      const before = track.steps[index - 1];
      if (fly === undefined) {
        /* Tracks the two keys share (the FOV) do not move. */
        expect(engineKey[id], id).toBe(frameKey[id]);
        continue;
      }
      expect(fly.to, id).toBe(engineKey[id]);
      expect(fly.duration, id).toBeCloseTo(0.4, 9);
      expect(fly.ease, id).toBe('sine.inOut');
      const from = before?.to ?? track.from;
      expect(from, id).toBeCloseTo(frameKey[id], 9);
      expect((before?.at ?? 0) + (before?.duration ?? 0), id).toBeLessThanOrEqual(first - 0.25);
    }
  });

  it('moves the parts and the camera softly: longer travels that start and end at rest', () => {
    for (const plan of Object.values(PLANS)) {
      const moving: TrackId[] = [
        ...CAMERA_TRACKS,
        'focusRange',
        'bokehScale',
        ...OBJECT_IDS.map(amountTrack),
      ];
      for (const id of moving) {
        for (const step of plan.tracks[id].steps) {
          expect(step.ease, id).toMatch(/\.inOut$/);
        }
      }
    }
    /* Stage 5 slid a part out in 0.16 screens and home in 0.16, with a camera click per layer. */
    const plan = PLANS.full;
    for (const step of plan.steps.filter((each) => each.layer !== 'engine')) {
      const [out, home] = plan.tracks[amountTrack(step.id)].steps;
      expect(out?.duration, step.id).toBeGreaterThan(0.19);
      expect(home?.duration, step.id).toBeGreaterThan(0.3);
    }
  });

  it('glides the layers home, then flashes the headlight once the bike is whole', () => {
    const plan = PLANS.full;
    expect(Object.keys(plan.tracks)).not.toContain('kick');
    const landed = Math.max(
      ...OBJECT_IDS.map((id) => {
        const home = plan.tracks[amountTrack(id)].steps.at(-1);
        return (home?.at ?? 0) + (home?.duration ?? 0);
      }),
    );
    const flashes = plan.tracks.flash.steps;
    expect(flashes.map((step) => step.to)).toEqual([1, 0]);
    expect(flashes[0]?.at ?? 0).toBeGreaterThanOrEqual(landed - 1e-9);
    const fall = flashes[1];
    expect((fall?.at ?? 0) + (fall?.duration ?? 0)).toBeLessThanOrEqual(
      plan.phases.reassemblyEnd + 1e-9,
    );
  });

  it('shows the final screen after the flash: the bike in profile, the light dimmed, the text up', () => {
    const profile = CAMERA_CONFIG.views.profile;
    const { key } = DISASSEMBLY_CONFIG.full.final.camera;
    /* The right-hand profile of the stills (?view=profile): straight from the side. */
    expect(profile.position.x).toBe(profile.target.x);
    expect(profile.position.z).toBeGreaterThan(0);
    expect(key.azimuth).toBe(90);
    expect(Math.abs(key.elevation)).toBeLessThanOrEqual(5);
    for (const [name, plan] of Object.entries(PLANS)) {
      const at = player(plan);
      const { reassemblyEnd, finalHold, finalHoldEnd, finalEnd } = plan.phases;
      const flash = plan.tracks.flash.steps.at(-1);
      const firstDim = plan.tracks.dim.steps[0];
      expect(firstDim?.at ?? 0, name).toBeGreaterThanOrEqual(
        (flash?.at ?? 0) + (flash?.duration ?? 0) - 1e-9,
      );
      for (const time of samples(plan)) {
        const state = at(time);
        const inside = time > reassemblyEnd && time < finalEnd;
        if (!inside) {
          expect(state.cta, `${name} t = ${time.toFixed(3)}`).toBe(0);
          expect(state.dim, `${name} t = ${time.toFixed(3)}`).toBe(0);
        }
      }
      for (const time of [finalHold, (finalHold + finalHoldEnd) / 2, finalHoldEnd]) {
        const state = at(time);
        expect(state.cta, name).toBe(1);
        expect(state.dim, name).toBe(1);
        expect(state.hud, name).toBe(0);
        expect(state.hero, name).toBe(0);
        expect(state.orbit, name).toBe(0);
        for (const id of OBJECT_IDS) {
          expect(state[amountTrack(id)], `${name} ${id}`).toBe(0);
          expect(state[labelTrack(id)], `${name} ${id}`).toBe(0);
        }
        expect(state.focusRange, name).toBe(POSTFX_CONFIG.dof.focusRange);
      }
      /* Back at the hero scene where the ride-off starts (GSAP rounds tweened values to 1e-6). */
      const end = at(finalEnd);
      expect(end.azimuth, name).toBeCloseTo(HERO.azimuth, 5);
      expect(end.distance, name).toBeCloseTo(HERO.distance, 5);
      expect(end.targetY, name).toBeCloseTo(HERO.target.y, 5);
    }
    const hold = player(PLANS.full)(
      (PLANS.full.phases.finalHold + PLANS.full.phases.finalHoldEnd) / 2,
    );
    expect(hold.azimuth).toBe(key.azimuth);
    expect(hold.elevation).toBe(key.elevation);
    expect(hold.distance).toBe(key.distance);
    expect(hold.targetY).toBe(key.target.y);
    /* The light dims, it does not go out. */
    const { lights, reflections } = DISASSEMBLY_CONFIG.finalLight;
    for (const share of [lights, reflections]) {
      expect(share).toBeGreaterThan(0.2);
      expect(share).toBeLessThan(0.6);
    }
  });

  it('keeps the reduced variant to a straight dolly: no orbit, close-up, flash or drag', () => {
    const plan = PLANS.reduced;
    for (const id of ['azimuth', 'elevation', 'fov', 'flash', 'orbit'] as const) {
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
