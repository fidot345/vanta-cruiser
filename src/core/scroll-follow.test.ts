import { describe, expect, it } from 'vitest';
import { gsap } from 'gsap';
import {
  buildScrollPlan,
  orbitOfView,
  reassemblyStep,
  scrollStops,
} from '../animation/timeline.ts';
import { DISASSEMBLY_CONFIG } from '../config/disassembly.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { SCROLL_CONFIG, followPace, type FollowConfig } from '../config/scroll.ts';
import {
  aimAround,
  createFollower,
  glideSeconds,
  heldPoint,
  nextPoint,
  notchTarget,
  onPoint,
  settleTarget,
} from './scroll-follow.ts';

const FOLLOW: FollowConfig = SCROLL_CONFIG.follow;
const PACE = SCROLL_CONFIG.pace;
const PLAN = buildScrollPlan({
  plan: DISASSEMBLY_CONFIG.full,
  hero: orbitOfView(DISASSEMBLY_CONFIG.heroView),
  restFocus: POSTFX_CONFIG.dof,
  overview: DISASSEMBLY_CONFIG.reducedOverview,
});
const STEP = DISASSEMBLY_CONFIG.full.step.length;
const STOPS = scrollStops(PLAN);
const REASSEMBLY = reassemblyStep(PLAN);
/**
 * Most the speed may change from one 60 Hz frame to the next: the acceleration over the
 * frame, and one substep more on the frame that stands the scene on its target.
 */
const MAX_SPEED_CHANGE = FOLLOW.acceleration * (1 / 60 + FOLLOW.substepSeconds) + 1e-9;

interface Run {
  positions: number[];
  speeds: number[];
  /** Seconds until the follower stood on its target, or null. */
  arrived: number | null;
}

/** The follower chasing a target given per frame, at a frame rate, for some seconds. */
function run(
  target: (seconds: number) => number,
  {
    fps = 60,
    seconds = 6,
    from = 0,
    config = FOLLOW,
    far = false,
  }: { fps?: number; seconds?: number; from?: number; config?: FollowConfig; far?: boolean } = {},
): Run {
  const follower = createFollower(config, from);
  const positions: number[] = [];
  const speeds: number[] = [];
  let arrived: number | null = null;
  for (let frame = 1; frame <= fps * seconds; frame += 1) {
    const time = frame / fps;
    const to = target(time);
    follower.update(to, 1 / fps, far && frame === 1);
    positions.push(follower.position);
    speeds.push(follower.velocity);
    if (follower.position === to && follower.velocity === 0) {
      arrived ??= time;
    } else {
      arrived = null;
    }
  }
  return { positions, speeds, arrived };
}

const maxOf = (values: number[]): number => Math.max(...values.map(Math.abs));

/** Largest change of speed between two frames, screens/s per frame. */
function speedJump(speeds: number[]): number {
  let worst = Math.abs(speeds[0] ?? 0);
  for (let i = 1; i < speeds.length; i += 1) {
    worst = Math.max(worst, Math.abs((speeds[i] ?? 0) - (speeds[i - 1] ?? 0)));
  }
  return worst;
}

describe('the scene following the scroll', () => {
  it('glides one step in the pace seconds: starts and stops without a jolt and lands on it', () => {
    const { positions, speeds, arrived } = run(() => STEP);
    expect(arrived).not.toBeNull();
    expect(PACE.stepSeconds).toBeGreaterThanOrEqual(1.5);
    expect(PACE.stepSeconds).toBeLessThanOrEqual(2);
    expect(Math.abs((arrived ?? 0) - PACE.stepSeconds)).toBeLessThan(0.1);
    /* Never past the step, the speed under the limit and changing at most by the acceleration. */
    expect(Math.max(...positions)).toBeLessThanOrEqual(STEP);
    expect(maxOf(speeds)).toBeLessThanOrEqual(FOLLOW.maxSpeed + 1e-9);
    expect(speedJump(speeds)).toBeLessThanOrEqual(MAX_SPEED_CHANGE);
    expect(positions.at(-1)).toBe(STEP);
  });

  it('plays a burst of five notches one step after another, not all at once', () => {
    const { speeds, arrived } = run(() => 5 * STEP, { seconds: 12 });
    /* At most the top speed: each step of the burst takes 1.5 s or more. */
    const cruise = STEP / FOLLOW.maxSpeed;
    expect(cruise).toBeCloseTo((1 - PACE.easeShare) * PACE.stepSeconds);
    expect(cruise).toBeGreaterThanOrEqual(1.5 - 1e-9);
    expect(maxOf(speeds)).toBeLessThanOrEqual(FOLLOW.maxSpeed + 1e-9);
    expect(arrived ?? 0).toBeGreaterThan(5 * cruise);
    expect(speedJump(speeds)).toBeLessThanOrEqual(MAX_SPEED_CHANGE);
  });

  it('gathers no speed from more notches: a burst of eight goes no faster than one', () => {
    expect(8 * STEP).toBeLessThan(FOLLOW.catchUpAfter);
    const one = run(() => STEP);
    const eight = run(() => 8 * STEP, { seconds: 16 });
    expect(eight.arrived).not.toBeNull();
    expect(maxOf(eight.speeds)).toBeLessThanOrEqual(maxOf(one.speeds) + 1e-9);
    /* Backwards the same: the burst from the eighth step back home. */
    const back = run(() => 0, { seconds: 16, from: 8 * STEP });
    expect(maxOf(back.speeds)).toBeLessThanOrEqual(FOLLOW.maxSpeed + 1e-9);
    expect(Math.abs((back.arrived ?? 0) - (eight.arrived ?? 0))).toBeLessThan(0.05);
  });

  it('makes up a long run of notches only once it lags catchUpAfter behind', () => {
    /* Ten notches a second for three seconds: thirty steps, one at a time. */
    const target = (t: number): number => Math.min(Math.floor(t * 10) + 1, 30) * STEP;
    const { positions, speeds, arrived } = run(target, { seconds: 30 });
    expect(arrived).not.toBeNull();
    for (let i = 0; i < speeds.length; i += 1) {
      const lag = target((i + 1) / 60) - (positions[i] ?? 0);
      if (lag <= FOLLOW.catchUpAfter) {
        expect(Math.abs(speeds[i] ?? 0)).toBeLessThanOrEqual(
          FOLLOW.maxSpeed + (FOLLOW.acceleration * 3) / 60,
        );
      }
    }
    expect(maxOf(speeds)).toBeGreaterThan(FOLLOW.maxSpeed);
    expect(speedJump(speeds)).toBeLessThan(maxOf(speeds) / 10);
  });

  it('a far move of a couple of screens (End from the final screen) is made up too', () => {
    const near = run(() => 2 * FOLLOW.catchUpAfter, { seconds: 20 });
    const far = run(() => 2 * FOLLOW.catchUpAfter, { seconds: 20, far: true });
    expect(maxOf(near.speeds)).toBeGreaterThan(FOLLOW.maxSpeed);
    expect(far.arrived ?? 0).toBeLessThan((near.arrived ?? 0) - 3);
    /* Its last farCatchUpAfter at the scene's own pace. */
    const tail = far.positions.findIndex(
      (position) => 2 * FOLLOW.catchUpAfter - position <= FOLLOW.farCatchUpAfter,
    );
    expect(maxOf(far.speeds.slice(tail + 1))).toBeLessThanOrEqual(FOLLOW.maxSpeed + 1e-9);
  });

  it('the pace is one number: the seconds a notch takes to glide a step', () => {
    for (const stepSeconds of [1.5, 2, 2.5]) {
      const config = { ...FOLLOW, ...followPace({ ...PACE, stepSeconds }, STEP) };
      const { arrived } = run(() => STEP, { config });
      expect(Math.abs((arrived ?? 0) - stepSeconds)).toBeLessThan(0.1);
      expect(STEP / config.maxSpeed).toBeCloseTo((1 - PACE.easeShare) * stepSeconds);
    }
  });

  it('makes up a far move (the End key) in a few seconds, still without a jolt', () => {
    const end = PLAN.duration;
    const { positions, speeds, arrived } = run(() => end, { seconds: 15, far: true });
    expect(arrived).not.toBeNull();
    expect(arrived ?? 0).toBeLessThan(9);
    expect(Math.max(...positions)).toBeLessThanOrEqual(end);
    /* The acceleration grows with the backlog; the speed still changes smoothly frame to frame. */
    const steps = speeds.slice(1).map((speed, i) => Math.abs(speed - (speeds[i] ?? 0)));
    expect(Math.max(...steps)).toBeLessThan(maxOf(speeds) / 10);
  });

  it('after a far move, a notch goes at the scene own pace again', () => {
    const follower = createFollower(FOLLOW);
    for (let frame = 0; frame < 60 * 15; frame += 1) {
      follower.update(PLAN.duration, 1 / 60, frame === 0);
    }
    expect(follower.position).toBe(PLAN.duration);
    let fastest = 0;
    for (let frame = 0; frame < 60 * 4; frame += 1) {
      follower.update(PLAN.duration - STEP, 1 / 60);
      fastest = Math.max(fastest, Math.abs(follower.velocity));
    }
    expect(follower.position).toBe(PLAN.duration - STEP);
    expect(fastest).toBeLessThanOrEqual(FOLLOW.maxSpeed + 1e-9);
  });

  it('brakes and turns back when the scroll reverses mid-way, never stopping dead', () => {
    const { positions, speeds, arrived } = run((t) => (t < 0.4 ? 4 * STEP : 0), { seconds: 6 });
    expect(arrived).not.toBeNull();
    expect(positions.at(-1)).toBe(0);
    expect(Math.min(...positions)).toBeGreaterThanOrEqual(0);
    expect(speedJump(speeds)).toBeLessThanOrEqual(MAX_SPEED_CHANGE);
  });

  it('moves the same at 60 and 144 frames a second', () => {
    const at60 = run(() => 3 * STEP, { fps: 60, seconds: 7 });
    const at144 = run(() => 3 * STEP, { fps: 144, seconds: 7 });
    expect(at60.arrived).not.toBeNull();
    for (const t of [0.5, 1, 1.5, 2]) {
      const a = at60.positions[Math.round(t * 60) - 1] ?? 0;
      const b = at144.positions[Math.round(t * 144) - 1] ?? 0;
      expect(Math.abs(a - b)).toBeLessThan(0.01 * STEP);
    }
    expect(Math.abs((at60.arrived ?? 0) - (at144.arrived ?? 0))).toBeLessThan(0.05);
  });

  it('takes a hitch or a hidden tab as at most a short frame', () => {
    const follower = createFollower(FOLLOW);
    follower.update(PLAN.duration, 60);
    const once = createFollower(FOLLOW);
    once.update(PLAN.duration, FOLLOW.maxFrameSeconds);
    expect(follower.position).toBe(once.position);
    expect(Number.isFinite(follower.position)).toBe(true);
  });

  it('shows a jump as it is, with its speed, and stands still after a reset', () => {
    const follower = createFollower(FOLLOW);
    follower.track(0.1, 0.05);
    expect(follower.position).toBe(0.1);
    expect(follower.velocity).toBeCloseTo(2);
    follower.reset(3);
    expect(follower.position).toBe(3);
    expect(follower.velocity).toBe(0);
    follower.update(3, 1 / 60);
    expect(follower.position).toBe(3);
  });
});

describe('the steps the scroll settles on', () => {
  const tolerance = 1e-3;

  it('are the hero, every label, the exploded view, the whole bike, the final screen, the end', () => {
    const { phases } = PLAN;
    expect(STOPS).toHaveLength(PLAN.steps.length + 5);
    expect(STOPS[0]).toBe(0);
    expect(STOPS.slice(1, -4)).toEqual(PLAN.steps.map((step) => step.hold));
    const [exploded = 0, whole = 0, final = 0, end = 0] = STOPS.slice(-4);
    expect(exploded).toBeGreaterThan(phases.holdStart);
    expect(exploded).toBeLessThan(phases.reassemblyStart);
    expect(whole).toBe(phases.reassemblyEnd);
    expect(final).toBeGreaterThan(phases.finalHold);
    expect(final).toBeLessThan(phases.finalHoldEnd);
    expect(end).toBe(PLAN.duration);
    expect(REASSEMBLY).toEqual({ from: exploded, to: whole });
    for (let i = 1; i < STOPS.length; i += 1) {
      expect(STOPS[i] ?? 0).toBeGreaterThan(STOPS[i - 1] ?? 0);
    }
  });

  it('leave nowhere to rest between two of them: a stopped scroll always settles on a step', () => {
    const tolerance = 1e-3;
    for (let at = tolerance * 2; at < PLAN.duration - tolerance * 2; at += 0.01) {
      if (STOPS.some((point) => Math.abs(point - at) <= tolerance)) {
        continue;
      }
      for (const direction of [1, -1]) {
        const to = settleTarget(STOPS, at, direction, tolerance);
        expect(STOPS).toContain(to);
      }
    }
  });

  it('one notch of the wheel is one step, however short or long, and lands on a step', () => {
    const [hero = 0, first = 0, second = 0, third = 0] = STOPS;
    expect(notchTarget(STOPS, hero, 0.1 * STEP, tolerance)).toBe(first);
    expect(notchTarget(STOPS, first, 0.1 * STEP, tolerance)).toBe(second);
    expect(notchTarget(STOPS, second, -0.1 * STEP, tolerance)).toBe(first);
    expect(notchTarget(STOPS, first, -0.1 * STEP, tolerance)).toBe(hero);
    expect(notchTarget(STOPS, first, 1.5 * STEP, tolerance)).toBe(second);
    /* Notch after notch, each target the step after the last one: a burst queues the steps. */
    expect(notchTarget(STOPS, second, 0.4 * STEP, tolerance)).toBe(third);
    /* A delta of exactly the way to a step (a test's wheel) lands on that step. */
    expect(notchTarget(STOPS, hero, third - hero, tolerance)).toBe(third);
  });

  it('a long notch among the steps stops at the farthest one it reaches', () => {
    const first = STOPS[1] ?? 0;
    expect(notchTarget(STOPS, first, 3.5 * STEP, tolerance)).toBe(STOPS[4]);
    expect(notchTarget(STOPS, STOPS[4] ?? 0, -3.5 * STEP, tolerance)).toBe(first);
  });

  it('a fling past the steps runs free, to the end or to the top (the page clamps it)', () => {
    const [, first = 0, second = 0] = STOPS;
    expect(notchTarget(STOPS, first, 40, tolerance)).toBe(first + 40);
    expect(notchTarget(STOPS, second, -40, tolerance)).toBe(second - 40);
    expect(notchTarget(STOPS, PLAN.duration, -40, tolerance)).toBe(PLAN.duration - 40);
  });

  it('past the exploded view a notch is a step too: the whole bike, the final screen, the end', () => {
    const [exploded = 0, whole = 0, final = 0, end = 0] = STOPS.slice(-4);
    expect(notchTarget(STOPS, exploded, 0.1, tolerance)).toBe(whole);
    expect(notchTarget(STOPS, whole, 0.1, tolerance)).toBe(final);
    expect(notchTarget(STOPS, final, 0.1, tolerance)).toBe(end);
    expect(notchTarget(STOPS, end, -0.1, tolerance)).toBe(final);
    expect(notchTarget(STOPS, final, -0.1, tolerance)).toBe(whole);
    expect(notchTarget(STOPS, whole, -0.1, tolerance)).toBe(exploded);
  });

  it('a touchpad or the keys stopped between two steps settle on the next one their way', () => {
    const [, first = 0, second = 0] = STOPS;
    const between = (first + second) / 2;
    expect(settleTarget(STOPS, between, 1, tolerance)).toBe(second);
    expect(settleTarget(STOPS, between, -1, tolerance)).toBe(first);
    expect(settleTarget(STOPS, first + tolerance / 2, 1, tolerance)).toBeNull();
    expect(settleTarget(STOPS, 0, 1, tolerance)).toBeNull();
    expect(settleTarget(STOPS, PLAN.duration, -1, tolerance)).toBeNull();
    expect(settleTarget(STOPS, between, 0, tolerance)).toBeNull();
  });

  it('a scroll rounded to whole pixels still stands exactly on its step', () => {
    const [, first = 0] = STOPS;
    expect(onPoint(STOPS, first + tolerance / 2, tolerance)).toBe(first);
    expect(onPoint(STOPS, first - tolerance / 2, tolerance)).toBe(first);
    expect(onPoint(STOPS, first + 2 * tolerance, tolerance)).toBe(first + 2 * tolerance);
  });

  it('finds the next step either way and none past the ends', () => {
    expect(nextPoint([0, 1, 2], 1, 1, tolerance)).toBe(2);
    expect(nextPoint([0, 1, 2], 1, -1, tolerance)).toBe(0);
    expect(nextPoint([0, 1, 2], 2, 1, tolerance)).toBeNull();
    expect(nextPoint([0, 1, 2], 0, -1, tolerance)).toBeNull();
    expect(nextPoint([0, 1, 2], 1, 0, tolerance)).toBeNull();
  });
});

describe('the exploded view and the reassembly', () => {
  const tolerance = 1e-3;
  /** A notch of 100 px and the brush threshold on a 959 px window, screens. */
  const NOTCH = 100 / 959;
  const SHORT = SCROLL_CONFIG.snap.notchPx / 959;
  const [engine = 0, exploded = 0, whole = 0, final = 0] = STOPS.slice(-5);

  /** Where a notch takes the target from `at`, with the scene standing at `scene`. */
  const notch = (scene: number, at: number, delta: number) =>
    aimAround(REASSEMBLY, scene, notchTarget(STOPS, at, delta, tolerance), true, tolerance);

  it('a burst of notches on the way to the exploded view ends on it, however long', () => {
    for (const scene of [engine, (engine + exploded) / 2, exploded - 2 * tolerance]) {
      let at = engine;
      for (let i = 0; i < 8; i += 1) {
        const aim = notch(scene, at, NOTCH);
        expect(aim.glide).toBe(false);
        at = aim.to;
      }
      expect(at).toBe(exploded);
    }
  });

  it('standing on the exploded view, a notch glides the scene through the reassembly, and back', () => {
    expect(notch(exploded, exploded, NOTCH)).toEqual({ to: whole, glide: true });
    /* However long the notch: the glide ends on the whole bike, never past it. */
    expect(notch(exploded, exploded, 3 * (final - exploded))).toEqual({ to: whole, glide: true });
    expect(notch(whole, whole, -NOTCH)).toEqual({ to: exploded, glide: true });
    expect(notch(whole, whole, -3 * (whole - engine))).toEqual({ to: exploded, glide: true });
  });

  it('a burst on the way back up from the final screen ends on the whole bike', () => {
    for (const scene of [final, (whole + final) / 2]) {
      let at = final;
      for (let i = 0; i < 5; i += 1) {
        at = notch(scene, at, -NOTCH).to;
      }
      expect(at).toBe(whole);
    }
  });

  it('out of the reassembly the steps go at the scene pace as before', () => {
    expect(notch(exploded, exploded, -NOTCH)).toEqual({ to: engine, glide: false });
    expect(notch(whole, whole, NOTCH)).toEqual({ to: final, glide: false });
    const [, first = 0, second = 0] = STOPS;
    expect(notch(first, first, NOTCH)).toEqual({ to: second, glide: false });
  });

  it('the keys, the scrollbar and a fling are not held on the way: they are explicit', () => {
    expect(aimAround(REASSEMBLY, engine, final, false, tolerance)).toEqual({
      to: final,
      glide: false,
    });
    expect(aimAround(REASSEMBLY, final, engine, false, tolerance)).toEqual({
      to: engine,
      glide: false,
    });
  });

  it('a touchpad goes into the reassembly as it is, and once it stops glides on to a step', () => {
    const inside = exploded + NOTCH / 2;
    expect(aimAround(REASSEMBLY, exploded, inside, true, tolerance)).toEqual({
      to: inside,
      glide: false,
    });
    const settled = settleTarget(STOPS, inside, 1, tolerance) ?? 0;
    expect(aimAround(REASSEMBLY, inside, settled, true, tolerance)).toEqual({
      to: whole,
      glide: true,
    });
    expect(aimAround(REASSEMBLY, inside, exploded, true, tolerance)).toEqual({
      to: exploded,
      glide: true,
    });
  });

  it('a brush of the wheel shorter than a notch leaves the scene on its step', () => {
    for (const point of [exploded, whole, final]) {
      expect(heldPoint(STOPS, point + SHORT / 2, exploded, SHORT, tolerance)).toBe(point);
      expect(heldPoint(STOPS, point - SHORT / 2, exploded, SHORT, tolerance)).toBe(point);
      expect(heldPoint(STOPS, point + 1.5 * SHORT, exploded, SHORT, tolerance)).toBeNull();
    }
    /* On a step there is nothing to settle; before the exploded view the steps are as before. */
    expect(heldPoint(STOPS, exploded, exploded, SHORT, tolerance)).toBeNull();
    const [, first = 0] = STOPS;
    expect(heldPoint(STOPS, first + SHORT / 2, exploded, SHORT, tolerance)).toBeNull();
  });

  it('glides the whole reassembly in its own seconds, a part of it in its share', () => {
    const { seconds } = SCROLL_CONFIG.reassembly;
    const { from, to } = REASSEMBLY;
    expect(glideSeconds(REASSEMBLY, seconds, from, to)).toBeCloseTo(seconds, 9);
    expect(glideSeconds(REASSEMBLY, seconds, to, from)).toBeCloseTo(seconds, 9);
    expect(glideSeconds(REASSEMBLY, seconds, (from + to) / 2, to)).toBeCloseTo(seconds / 2, 9);
    /* Faster than the pace would take it (~24 s), slower than a step of the disassembly. */
    expect(seconds).toBeLessThan((to - from) / FOLLOW.maxSpeed);
    expect(seconds).toBeGreaterThan(PACE.stepSeconds);
  });

  it('starts and ends the glide at rest, the speed never jumping', () => {
    const ease = gsap.parseEase(SCROLL_CONFIG.reassembly.ease);
    const { seconds } = SCROLL_CONFIG.reassembly;
    const { from, to } = REASSEMBLY;
    const frames = Math.round(seconds * 60);
    const positions = Array.from(
      { length: frames + 1 },
      (_, i) => from + (to - from) * ease(i / frames),
    );
    const speeds = positions.slice(1).map((x, i) => (x - (positions[i] ?? 0)) * 60);
    expect(Math.abs(speeds[0] ?? 1)).toBeLessThan(0.01);
    expect(Math.abs(speeds.at(-1) ?? 1)).toBeLessThan(0.01);
    /* Under 0.01 screen/s a frame, about what the pace allows (MAX_SPEED_CHANGE, ~0.008). */
    expect(speedJump(speeds)).toBeLessThan(0.01);
  });
});
