import { describe, expect, it } from 'vitest';
import {
  amountTrack,
  buildScrollPlan,
  buildTrackTimeline,
  longSteps,
  orbitOfView,
  reassemblyStep,
  scrollStops,
} from '../animation/timeline.ts';
import { DISASSEMBLY_CONFIG } from '../config/disassembly.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { SCROLL_CONFIG, followPace, type FollowConfig } from '../config/scroll.ts';
import {
  backlogOver,
  createFollower,
  createInputSeries,
  heldAim,
  heldPoint,
  homewardLimit,
  nextPoint,
  notchTarget,
  onPoint,
  reassemblyEnd,
  settleTarget,
  turnsBack,
  type SpeedLimit,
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
/** The top speed of parts going home. */
const HOMEWARD = homewardLimit(REASSEMBLY, SCROLL_CONFIG.reassembly, FOLLOW.maxSpeed);
/** The backlog as the page counts it, the flights round the bike as ordinary steps. */
const BACKLOG = backlogOver(longSteps(PLAN));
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
    limit,
  }: {
    fps?: number;
    seconds?: number;
    from?: number;
    config?: FollowConfig;
    far?: boolean;
    limit?: SpeedLimit;
  } = {},
): Run {
  const follower = createFollower(config, from);
  const positions: number[] = [];
  const speeds: number[] = [];
  let arrived: number | null = null;
  for (let frame = 1; frame <= fps * seconds; frame += 1) {
    const time = frame / fps;
    const to = target(time);
    follower.update(to, 1 / fps, { far: far && frame === 1, limit });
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
      follower.update(PLAN.duration, 1 / 60, { far: frame === 0 });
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
    expect(REASSEMBLY).toMatchObject({ from: exploded, to: whole });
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
    heldAim(REASSEMBLY, scene, notchTarget(STOPS, at, delta, tolerance), tolerance);

  it('a burst of notches on the way to the exploded view ends on it, however long', () => {
    for (const scene of [engine, (engine + exploded) / 2, exploded - 2 * tolerance, exploded]) {
      let at = engine;
      for (let i = 0; i < 8; i += 1) {
        at = notch(scene, at, NOTCH);
      }
      expect(at).toBe(exploded);
      /* A fling and a swipe that would run to the end of the page too. */
      expect(notch(scene, engine, 60)).toBe(exploded);
      expect(heldAim(REASSEMBLY, scene, PLAN.duration, tolerance)).toBe(exploded);
    }
  });

  it('a burst on the way back up from the final screen ends on the whole bike', () => {
    for (const scene of [final, (whole + final) / 2, whole]) {
      let at = final;
      for (let i = 0; i < 5; i += 1) {
        at = notch(scene, at, -NOTCH);
      }
      expect(at).toBe(whole);
      expect(heldAim(REASSEMBLY, scene, 0, tolerance)).toBe(whole);
    }
  });

  it('out of the reassembly the steps are as before', () => {
    expect(notch(exploded, exploded, -NOTCH)).toBe(engine);
    expect(notch(whole, whole, NOTCH)).toBe(final);
    const [, first = 0, second = 0] = STOPS;
    expect(notch(first, first, NOTCH)).toBe(second);
  });

  it('from the exploded view input down goes to the whole bike, from there input up back', () => {
    const middle = (exploded + whole) / 2;
    expect(reassemblyEnd(REASSEMBLY, exploded, 1, tolerance)).toBe(whole);
    expect(reassemblyEnd(REASSEMBLY, whole, -1, tolerance)).toBe(exploded);
    /* Half-way it turns the scene back. */
    expect(reassemblyEnd(REASSEMBLY, middle, 1, tolerance)).toBe(whole);
    expect(reassemblyEnd(REASSEMBLY, middle, -1, tolerance)).toBe(exploded);
    /* Away from it, or with the scene elsewhere, the steps go on as usual. */
    expect(reassemblyEnd(REASSEMBLY, exploded, -1, tolerance)).toBeNull();
    expect(reassemblyEnd(REASSEMBLY, whole, 1, tolerance)).toBeNull();
    expect(reassemblyEnd(REASSEMBLY, engine, 1, tolerance)).toBeNull();
    expect(reassemblyEnd(REASSEMBLY, final, -1, tolerance)).toBeNull();
    expect(reassemblyEnd(REASSEMBLY, middle, 0, tolerance)).toBeNull();
  });

  it('fresh input down is taken as soon as the parts stand still, older input in the middle', () => {
    const { still } = REASSEMBLY;
    expect(still).toBeLessThan(exploded - tolerance);
    for (const scene of [still, (still + exploded) / 2]) {
      expect(reassemblyEnd(REASSEMBLY, scene, 1, tolerance, true)).toBe(whole);
      expect(reassemblyEnd(REASSEMBLY, scene, 1, tolerance, false)).toBeNull();
      /* Up, the steps of the disassembly go on as usual. */
      expect(reassemblyEnd(REASSEMBLY, scene, -1, tolerance, true)).toBeNull();
    }
    /* While the camera still pulls back, nothing starts the reassembly. */
    expect(reassemblyEnd(REASSEMBLY, still - 2 * tolerance, 1, tolerance, true)).toBeNull();
    expect(reassemblyEnd(REASSEMBLY, exploded, 1, tolerance, false)).toBe(whole);
  });

  describe('a burst or a swipe begun on the way there', () => {
    const { idleMs, idleFrameMs } = SCROLL_CONFIG.snap;
    const FRAME = 1000 / 60;
    /** A swipe with its momentum, an input a frame, on past the standstill at frame 20. */
    const swipe = () => {
      const series = createInputSeries(idleMs, idleFrameMs);
      for (let frame = 0; frame < 90; frame += 1) {
        expect(series.input(frame >= 20)).toBe(false);
        series.frame(FRAME);
      }
      return series;
    };
    const wait = (series: ReturnType<typeof swipe>, ms: number): void => {
      for (let waited = 0; waited < ms; waited += FRAME) {
        series.frame(FRAME);
      }
    };

    it('stays old until it breaks off; the notch after the break is new', () => {
      const series = swipe();
      wait(series, idleMs / 2);
      expect(series.input(true)).toBe(false);
      wait(series, idleMs + 2 * FRAME);
      expect(series.input(true)).toBe(true);
      /* More of them belong to it. */
      series.frame(FRAME);
      expect(series.input(true)).toBe(true);
      /* The first input of all, on a scene that stands still. */
      expect(createInputSeries(idleMs, idleFrameMs).input(true)).toBe(true);
    });

    it('is not broken in two by a hitch, however long', () => {
      const series = swipe();
      /* The frame that holds the page, then one before the input that waited for it. */
      series.frame(5000);
      series.frame(5000);
      expect(series.input(true)).toBe(false);
    });
  });

  it('a notch down turns the scene back only while the parts go home', () => {
    const scene = (exploded + engine) / 2;
    expect(turnsBack(REASSEMBLY, scene, STOPS[4] ?? 0, 1, tolerance)).toBe(true);
    /* More of the same way, a scene going down or at rest, and one past the reassembly: no. */
    expect(turnsBack(REASSEMBLY, scene, STOPS[4] ?? 0, -1, tolerance)).toBe(false);
    expect(turnsBack(REASSEMBLY, scene, exploded, 1, tolerance)).toBe(false);
    expect(turnsBack(REASSEMBLY, engine, engine, 1, tolerance)).toBe(false);
    expect(turnsBack(REASSEMBLY, final, whole, 1, tolerance)).toBe(false);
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
});

describe('the flights round the bike (session 31m)', () => {
  const DEG = Math.PI / 180;
  const { timeline, state } = buildTrackTimeline(PLAN.tracks);
  /** Where the camera stands and which way it looks at a point of the scene. */
  const cameraAt = (at: number): { position: number[]; look: number[] } => {
    timeline.time(at);
    const azimuth = state.azimuth * DEG;
    const elevation = state.elevation * DEG;
    const look = [
      Math.cos(elevation) * Math.cos(azimuth),
      Math.sin(elevation),
      Math.cos(elevation) * Math.sin(azimuth),
    ];
    const target = [state.targetX, state.targetY, state.targetZ];
    return { position: look.map((x, i) => (target[i] ?? 0) + x * state.distance), look };
  };
  const apart = (a: number[], b: number[]): number =>
    Math.hypot(...a.map((x, i) => x - (b[i] ?? 0)));

  /** The camera along a run of the scene: how fast it turns, °/s, and moves, m/s, each frame. */
  function flown(target: (seconds: number) => number, from: number, up = false) {
    const follower = createFollower(FOLLOW, from, BACKLOG);
    const turns: number[] = [];
    const speeds: number[] = [];
    let before = cameraAt(from);
    for (let frame = 1; frame <= 60 * 20; frame += 1) {
      follower.update(target(frame / 60), 1 / 60, up ? { limit: HOMEWARD } : {});
      const now = cameraAt(follower.position);
      turns.push((apart(now.look, before.look) * 60) / DEG);
      speeds.push(apart(now.position, before.position) * 60);
      before = now;
    }
    return { turns, speeds };
  }
  /** Largest change between two frames, per second. */
  const change = (values: number[]): number => speedJump(values) * 60;

  const order = PLAN.steps.map(({ id }) => id);
  const stopOf = (id: (typeof order)[number]): number => 1 + order.indexOf(id);
  const flights = (['brake-front', 'brake-rear', 'primary-drive'] as const).map(
    (id) => [id, stopOf(id)] as const,
  );

  it('turn no faster than the pull-back to the exploded view, with no jolt, either way', () => {
    const last = stopOf('belt-drive');
    const calm = flown(() => STOPS[last + 1] ?? 0, STOPS[last] ?? 0);
    expect(maxOf(calm.turns)).toBeLessThan(50);
    for (const [id, stop] of [...flights, ['belt-drive', last] as const]) {
      const before = STOPS[stop - 1] ?? 0;
      const there = STOPS[stop] ?? 0;
      for (const [way, run] of [
        ['down', flown(() => there, before)],
        ['up', flown(() => before, there, true)],
      ] as const) {
        expect(maxOf(run.turns), `${id} ${way}`).toBeLessThan(maxOf(calm.turns) * 1.1);
        expect(change(run.turns), `${id} ${way}`).toBeLessThan(80);
        expect(change(run.speeds), `${id} ${way}`).toBeLessThan(8);
      }
    }
  });

  it('gather way once and lose it once: no stop and no second push half-way', () => {
    for (const [id, stop] of flights) {
      const { speeds } = flown(() => STOPS[stop] ?? 0, STOPS[stop - 1] ?? 0);
      const top = speeds.indexOf(Math.max(...speeds));
      const slips = speeds
        .slice(1)
        .filter((speed, i) =>
          i + 1 <= top ? speed < (speeds[i] ?? 0) - 0.02 : speed > (speeds[i] ?? 0) + 0.02,
        );
      expect(slips, id).toHaveLength(0);
    }
  });

  it('keep their time under a burst of notches and turn back softly half-way', () => {
    for (const [id, stop] of flights) {
      const before = STOPS[stop - 1] ?? 0;
      const burst = flown(() => STOPS[Math.min(stop + 5, STOPS.length - 4)] ?? 0, before);
      expect(maxOf(burst.turns), id).toBeLessThan(55);
      for (const seconds of [1, 2, 3]) {
        const back = flown((t) => (t < seconds ? (STOPS[stop] ?? 0) : before), before);
        expect(maxOf(back.turns), id).toBeLessThan(55);
        expect(change(back.turns), id).toBeLessThan(130);
      }
    }
  });

  it('count as one step of the backlog each, partly flown ones in part', () => {
    const [long] = longSteps(PLAN);
    if (long === undefined) {
      throw new Error('no flight round the bike');
    }
    const { from, to, extra } = long;
    expect(BACKLOG(from, to)).toBeCloseTo(STEP, 9);
    expect(BACKLOG(to, from)).toBeCloseTo(STEP, 9);
    expect(BACKLOG((from + to) / 2, to)).toBeCloseTo(STEP / 2, 9);
    expect(BACKLOG(from - 0.3, from)).toBeCloseTo(0.3, 9);
    expect(BACKLOG(0, PLAN.duration)).toBeCloseTo(
      PLAN.duration - longSteps(PLAN).reduce((sum, step) => sum + step.extra, 0),
      9,
    );
    expect(extra).toBeGreaterThan(0);
  });
});

describe('the pace of parts going home', () => {
  const { start, homeStart, homeEnd, from, to } = REASSEMBLY;
  const { leadSeconds, partsSeconds, tailSeconds } = SCROLL_CONFIG.reassembly;
  const reassembled = run(() => to, { from: start, seconds: 90, limit: HOMEWARD });

  /** Seconds between two points of a run, passed either way. */
  const between = ({ positions }: Run, a: number, b: number): number => {
    const passed = (at: number): number =>
      positions.findIndex((position) => (b > a ? position >= at : position <= at));
    return (passed(b) - passed(a)) / 60;
  };
  /** Every part's trip home in the reassembly. */
  const trips = PLAN.steps.map((step) => {
    const [, home] = PLAN.tracks[amountTrack(step.id)].steps;
    if (home === undefined) {
      throw new Error(`${step.id} does not come off and go home`);
    }
    return { home };
  });

  it('the reassembly takes its seconds, about half a minute in all', () => {
    expect(Math.abs(between(reassembled, homeStart, homeEnd) - partsSeconds)).toBeLessThan(0.5);
    const total = leadSeconds + partsSeconds + tailSeconds;
    expect(Math.abs(total - 30)).toBeLessThanOrEqual(2);
    expect(reassembled.arrived).not.toBeNull();
    expect(Math.abs((reassembled.arrived ?? 0) - total)).toBeLessThan(1.5);
    expect(reassembled.positions.at(-1)).toBe(to);
  });

  it('brings each part home at least twice as slowly as a step takes one off', () => {
    /* The layers overlap: the whole goes together sooner than apart, no part of it in a hurry. */
    const { length, move } = DISASSEMBLY_CONFIG.full.step;
    const off = (move.duration * length) / FOLLOW.maxSpeed;
    for (const { home } of trips) {
      expect(between(reassembled, home.at, home.at + home.duration)).toBeGreaterThan(2 * off);
    }
  });

  it('gathers no speed: whatever the target, the scene keeps to the limit', () => {
    for (const target of [to, PLAN.duration, 50]) {
      const { speeds } = run(() => target, { from: start, seconds: 60, limit: HOMEWARD });
      expect(maxOf(speeds)).toBeLessThanOrEqual(FOLLOW.maxSpeed + 1e-9);
      expect(speedJump(speeds)).toBeLessThanOrEqual(MAX_SPEED_CHANGE);
    }
    /* Up through the steps of the disassembly: forty notches at once, then a far move. */
    const back = run(() => 0, { from: start, seconds: 90, limit: HOMEWARD, far: true });
    expect(maxOf(back.speeds)).toBeLessThanOrEqual(FOLLOW.maxSpeed + 1e-9);
    expect(speedJump(back.speeds)).toBeLessThanOrEqual(MAX_SPEED_CHANGE);
    expect(back.arrived ?? 0).toBeGreaterThan(start / FOLLOW.maxSpeed);
  });

  it('turns back half-way without a jolt, at the same pace', () => {
    const turn = 20;
    const { positions, speeds, arrived } = run((t) => (t < turn ? to : start), {
      from: start,
      seconds: 60,
      limit: HOMEWARD,
    });
    expect(speedJump(speeds)).toBeLessThanOrEqual(MAX_SPEED_CHANGE);
    expect(positions.at(-1)).toBe(start);
    expect(Math.abs((arrived ?? 0) - 2 * turn)).toBeLessThan(1);
  });

  it('brakes what is left of a far move and never runs past the end', () => {
    const follower = createFollower(FOLLOW, start);
    follower.track(start + 0.1, 0.02);
    expect(follower.velocity).toBeGreaterThan(20 * FOLLOW.maxSpeed);
    let furthest = 0;
    for (let frame = 0; frame < 60 * 4; frame += 1) {
      follower.update(to, 1 / 60, { limit: HOMEWARD });
      furthest = Math.max(furthest, follower.position);
    }
    expect(furthest).toBeLessThanOrEqual(to);
    expect(Math.abs(follower.velocity)).toBeLessThanOrEqual(FOLLOW.maxSpeed + 1e-9);
  });

  it('the exploded view rests in the middle of its pause, whose frames are all alike', () => {
    expect(REASSEMBLY.still).toBeLessThan(from);
    expect(from).toBeLessThan(start);
    for (const { steps } of Object.values(PLAN.tracks)) {
      for (const { at, duration } of steps) {
        expect(at >= start - 1e-9 || at + duration <= REASSEMBLY.still + 1e-9).toBe(true);
      }
    }
  });
});
