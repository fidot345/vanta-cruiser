import type { FollowConfig } from '../config/scroll.ts';

export interface Follower {
  /** Position, screens of the scene, and speed, screens/s. */
  readonly position: number;
  readonly velocity: number;
  /**
   * Moves towards the target over the frame; returns the new position. `far`: a far move
   * (the keys, the scrollbar, a fling of the wheel) moved the target this frame.
   */
  update: (target: number, dtSeconds: number, far?: boolean) => number;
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
 * the scene's own pace.
 */
export function createFollower(config: FollowConfig, position = 0): Follower {
  let x = position;
  let v = 0;
  /** A far move is being made up. */
  let far = false;

  const step = (target: number, h: number): void => {
    const d = target - x;
    if (d === 0 && v === 0) {
      return;
    }
    const distance = Math.abs(d);
    const after = far ? config.farCatchUpAfter : config.catchUpAfter;
    const cap = config.maxSpeed + Math.max(0, distance - after) / config.catchUpSeconds;
    const acceleration = (config.acceleration * cap) / config.maxSpeed;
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
    /* Arrived at a crawl: stand on the target. */
    if ((target - next) * d <= 0 && Math.abs(v) <= change * (1 + 1e-9)) {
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
    update: (target, dtSeconds, farMove = false) => {
      if (farMove) {
        far = true;
      }
      const dt = clampFrame(dtSeconds);
      if (dt > 0) {
        const count = Math.ceil(dt / config.substepSeconds - 1e-9);
        for (let i = 0; i < count; i += 1) {
          step(target, dt / count);
        }
      }
      /* Made up: from here on, as for any backlog (the top speed is the same either way). */
      if (Math.abs(target - x) <= config.farCatchUpAfter) {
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

/** One step between two points that glides in its own time (the reassembly), screens. */
export interface GlideStep {
  from: number;
  to: number;
}

export interface Aim {
  /** Where the scroll target goes, screens. */
  to: number;
  /** The scene glides there in the step's own time instead of following the target. */
  glide: boolean;
}

/**
 * Where input takes the scroll target round the glided step, with the scene at `scene`.
 * The wheel (`wheel`) does not take the scene into the step or across it: a target past the
 * end the scene has yet to reach stops on that end, so a burst of notches on the way to the
 * exploded view ends there, and so does one on the way back to the whole bike. From an end
 * or from inside the step, a target at or past an end is a glide to that end. Anything else
 * is left as it is.
 */
export function aimAround(
  step: GlideStep,
  scene: number,
  to: number,
  wheel: boolean,
  tolerance: number,
): Aim {
  const { from, to: end } = step;
  if (wheel && scene < from - tolerance && to > from + tolerance) {
    return { to: from, glide: false };
  }
  if (wheel && scene > end + tolerance && to < end - tolerance) {
    return { to: end, glide: false };
  }
  const onStep = scene >= from - tolerance && scene <= end + tolerance;
  if (onStep && scene < end - tolerance && to >= end - tolerance) {
    return { to: end, glide: true };
  }
  if (onStep && scene > from + tolerance && to <= from + tolerance) {
    return { to: from, glide: true };
  }
  return { to, glide: false };
}

/**
 * Seconds of a glide from `start` to `end` within the glided step: the whole step takes
 * `seconds`, a part of it its share.
 */
export function glideSeconds(step: GlideStep, seconds: number, start: number, end: number): number {
  const span = Math.abs(step.to - step.from);
  return span > 0 ? (seconds * Math.abs(end - start)) / span : 0;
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
