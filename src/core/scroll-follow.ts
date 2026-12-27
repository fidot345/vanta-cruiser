import type { LongStep, ReassemblyStep } from '../animation/timeline.ts';
import type { FollowConfig, ReassemblyConfig } from '../config/scroll.ts';

/** Top speed of the scene at a position, screens/s. */
export type SpeedLimit = (position: number) => number;

/** How far the scene at `from` is behind a target at `to`, screens. */
export type Backlog = (from: number, to: number) => number;

/**
 * The backlog with a long step (a flight round the bike) counted as any other one: a few
 * notches over it are no reason to hurry, and the flight keeps its own time.
 */
export function backlogOver(steps: readonly LongStep[]): Backlog {
  const counted = (at: number): number =>
    steps.reduce(
      (sum, { from, to, extra }) =>
        sum - extra * Math.min(Math.max((at - from) / (to - from), 0), 1),
      at,
    );
  return (from, to) => Math.abs(counted(to) - counted(from));
}

export interface FollowInput {
  /** A far move (the keys, a finger, a fling of the wheel) moved the target this frame. */
  far?: boolean;
  /** The parts are going home: this top speed instead of the scene's own, no backlog made up. */
  limit?: SpeedLimit | undefined;
}

export interface Follower {
  /** Position, screens of the scene, and speed, screens/s. */
  readonly position: number;
  readonly velocity: number;
  /** Moves towards the target over the frame; returns the new position. */
  update: (target: number, dtSeconds: number, input?: FollowInput) => number;
  /** Shows a position moved from outside (a jump under way); its speed comes from the move. */
  track: (position: number, dtSeconds: number) => void;
  /** Stands still at a position. */
  reset: (position: number) => void;
}

/**
 * The scene's position chasing the scroll target: it speeds up and brakes at a limited rate
 * (the speed never jumps), cruises at a limited speed and brakes to land on the target
 * without overshooting it. A target that reverses mid-way is met by braking, never by a
 * sudden stop. A backlog of the wheel (notches, the touchpad) is made up only past
 * catchUpAfter; after a far move it is made up until the last farCatchUpAfter, which goes at
 * the scene's own pace. Under a limit no backlog is made up, however long.
 */
export function createFollower(
  config: FollowConfig,
  position = 0,
  backlog: Backlog = (from, to) => Math.abs(to - from),
): Follower {
  let x = position;
  let v = 0;
  /** A far move is being made up. */
  let far = false;

  const step = (target: number, h: number, limit: SpeedLimit | undefined): void => {
    const d = target - x;
    if (d === 0 && v === 0) {
      return;
    }
    const distance = Math.abs(d);
    const after = far ? config.farCatchUpAfter : config.catchUpAfter;
    const cap =
      limit?.(x) ??
      config.maxSpeed + Math.max(0, backlog(x, target) - after) / config.catchUpSeconds;
    /*
     * The acceleration grows with the speed it has to deal with: the top speed of a backlog,
     * and what is left of one when the scene is turned back or comes under a limit.
     */
    const left = limit !== undefined || v * d < 0 ? Math.abs(v) : 0;
    const acceleration =
      (config.acceleration * Math.max(cap, left, config.maxSpeed)) / config.maxSpeed;
    const change = acceleration * h;
    /*
     * The fastest speed from which braking by `change` a substep still stops on the target
     * (the discrete form of √(2·a·d)), and never more than reaches it in this substep.
     */
    const stopping = Math.min(
      Math.sqrt((change * change) / 4 + 2 * acceleration * distance) - change / 2,
      distance / h,
    );
    const wanted = Math.sign(d) * Math.min(cap, stopping);
    v += Math.min(Math.max(wanted - v, -change), change);
    const next = x + v * h;
    /* Arrived at a crawl: stand on the target. Under a limit the scene never goes past it. */
    const crawls = limit !== undefined || Math.abs(v) <= change * (1 + 1e-9);
    if ((target - next) * d <= 0 && crawls) {
      x = target;
      v = 0;
      return;
    }
    x = next;
  };

  const clampFrame = (dtSeconds: number): number =>
    Math.min(Math.max(Number.isFinite(dtSeconds) ? dtSeconds : 0, 0), config.maxFrameSeconds);

  return {
    get position() {
      return x;
    },
    get velocity() {
      return v;
    },
    update: (target, dtSeconds, { far: farMove = false, limit } = {}) => {
      far = limit === undefined && (far || farMove);
      const dt = clampFrame(dtSeconds);
      if (dt > 0) {
        const count = Math.ceil(dt / config.substepSeconds - 1e-9);
        for (let i = 0; i < count; i += 1) {
          step(target, dt / count, limit);
        }
      }
      /* Made up: from here on, as for any backlog (the top speed is the same either way). */
      if (backlog(x, target) <= config.farCatchUpAfter) {
        far = false;
      }
      return x;
    },
    track: (next, dtSeconds) => {
      const dt = clampFrame(dtSeconds);
      v = dt > 0 ? (next - x) / dt : 0;
      x = next;
      far = false;
    },
    reset: (next) => {
      x = next;
      v = 0;
      far = false;
    },
  };
}

/**
 * The first point past `at` in `direction` (sorted points, screens), farther than
 * `tolerance` from it; null when there is none.
 */
export function nextPoint(
  points: readonly number[],
  at: number,
  direction: number,
  tolerance: number,
): number | null {
  if (direction > 0) {
    return points.find((point) => point > at + tolerance) ?? null;
  }
  if (direction < 0) {
    return points.findLast((point) => point < at - tolerance) ?? null;
  }
  return null;
}

/**
 * The point `at` stands on, within `tolerance`, or `at` itself. The page scroll is rounded to
 * whole pixels, so the scene aims at the exact point and rests on it.
 */
export function onPoint(points: readonly number[], at: number, tolerance: number): number {
  return points.find((point) => Math.abs(point - at) <= tolerance) ?? at;
}

const inside = (points: readonly number[], at: number, tolerance: number): boolean => {
  const first = points[0];
  const last = points.at(-1);
  return (
    first !== undefined && last !== undefined && at >= first - tolerance && at <= last + tolerance
  );
};

/**
 * Where one notch of the wheel takes the scroll target (screens). Ending among the points it
 * lands on a point: the farthest one its delta reaches, and at least the next one (one step,
 * however short the notch). A notch that ends past the points (a fling to the end or to the
 * top) moves the target as it is.
 */
export function notchTarget(
  points: readonly number[],
  at: number,
  delta: number,
  tolerance: number,
): number {
  const direction = Math.sign(delta);
  const free = at + delta;
  if (!inside(points, free, tolerance)) {
    return free;
  }
  const reached =
    direction > 0
      ? points.findLast((point) => point > at + tolerance && point <= free + tolerance)
      : points.find((point) => point < at - tolerance && point >= free - tolerance);
  return reached ?? nextPoint(points, at, direction, tolerance) ?? free;
}

/**
 * Where the scene may go for a scroll target on the far side of the reassembly: a burst of
 * the wheel or a swipe on the way to the exploded view ends there, and so does one on the way
 * back to the whole bike. Past that end the scene goes only by the reassembly itself
 * (reassemblyEnd). Any other target is left as it is.
 */
export function heldAim(
  step: ReassemblyStep,
  scene: number,
  target: number,
  tolerance: number,
): number {
  if (scene <= step.from + tolerance && target > step.from + tolerance) {
    return step.from;
  }
  if (scene >= step.to - tolerance && target < step.to - tolerance) {
    return step.to;
  }
  return target;
}

/** Input without a break is one series: a burst of notches, a swipe with its momentum. */
export interface InputSeries {
  /** Input came; true if its series began with the parts at a standstill. */
  input: (still: boolean) => boolean;
  /** A frame has passed. */
  frame: (deltaMs: number) => void;
}

/**
 * Tells a move made on the exploded view from what is left of the way there. A series ends
 * after `idleMs` of frames without input, each counted as at most `idleFrameMs`: a hitch does
 * not end it, however long, as what came meanwhile is only seen after it.
 */
export function createInputSeries(idleMs: number, idleFrameMs: number): InputSeries {
  let idle = Number.POSITIVE_INFINITY;
  let moved = false;
  let fresh = false;
  return {
    input: (still) => {
      if (idle >= idleMs) {
        fresh = still;
      }
      idle = 0;
      moved = true;
      return fresh;
    },
    frame: (deltaMs) => {
      idle = moved ? 0 : idle + Math.min(deltaMs, idleFrameMs);
      moved = false;
    },
  };
}

/**
 * The end of the reassembly that input in `direction` takes the scene to, from the other end
 * or from anywhere on the way; null when the scene is not there or the input leads away. The
 * scene comes to a standstill before it gets to the middle of the exploded view's pause: from
 * then on it takes `fresh` input down, and only in the middle what began on the way there.
 */
export function reassemblyEnd(
  step: ReassemblyStep,
  scene: number,
  direction: number,
  tolerance: number,
  fresh = false,
): number | null {
  const { still, from, to } = step;
  const first = fresh && direction > 0 ? still : from;
  if (scene < first - tolerance || scene > to + tolerance) {
    return null;
  }
  if (direction > 0 && scene < to - tolerance) {
    return to;
  }
  return direction < 0 && scene > from + tolerance ? from : null;
}

/**
 * Whether input in `direction` turns the scene back while the parts go home through the steps
 * of the disassembly: the scene is on its way up to a target, and the visitor scrolls down.
 */
export function turnsBack(
  step: ReassemblyStep,
  scene: number,
  target: number,
  direction: number,
  tolerance: number,
): boolean {
  return direction > 0 && scene <= step.from + tolerance && target < scene - tolerance;
}

/**
 * Top speed of the scene while the parts go home, either way: each part of the reassembly in
 * its own seconds, and `pace` through the steps of the disassembly.
 */
export function homewardLimit(
  step: ReassemblyStep,
  seconds: ReassemblyConfig,
  pace: number,
): SpeedLimit {
  const { start, homeStart, homeEnd, to } = step;
  const lead = (homeStart - start) / seconds.leadSeconds;
  const parts = (homeEnd - homeStart) / seconds.partsSeconds;
  const tail = (to - homeEnd) / seconds.tailSeconds;
  return (at) => {
    if (at < start || at > to) {
      return pace;
    }
    if (at < homeStart) {
      return lead;
    }
    return at < homeEnd ? parts : tail;
  };
}

/**
 * A touch of the wheel shorter than `short` that stopped off a point from `from` on (the
 * exploded view and the points after it) goes back to that point: the visitor brushed the
 * wheel while looking. The point, or null.
 */
export function heldPoint(
  points: readonly number[],
  at: number,
  from: number,
  short: number,
  tolerance: number,
): number | null {
  return (
    points.find(
      (point) =>
        point >= from - tolerance &&
        Math.abs(point - at) > tolerance &&
        Math.abs(point - at) < short,
    ) ?? null
  );
}

/**
 * Where the scroll target settles once the scroll has stopped between two points: on the
 * next point in the direction it was going. Null on a point and outside the points.
 */
export function settleTarget(
  points: readonly number[],
  at: number,
  direction: number,
  tolerance: number,
): number | null {
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined || at <= first + tolerance) {
    return null;
  }
  if (at >= last - tolerance || points.some((point) => Math.abs(point - at) <= tolerance)) {
    return null;
  }
  return nextPoint(points, at, direction, tolerance);
}
