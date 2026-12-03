import { gsap } from 'gsap';
import type { IntroPlan, IntroTrack, SuspensionConfig } from '../config/intro.ts';

/** Standard gravity, m/s²: turns the deceleration into g for the suspension. */
const STANDARD_GRAVITY = 9.80665;
const TURN = Math.PI * 2;

/** A point or a direction in the bike's side plane: x forward, y up, metres. */
export interface PlanePoint {
  x: number;
  y: number;
}

/** What the drive-in needs to know of the bike (src/bike/layout.ts). */
export interface DriveGeometry {
  frontAxle: PlanePoint;
  rearAxle: PlanePoint;
  /** Unit vector up the steering axis. */
  steeringUp: PlanePoint;
  frontRadius: number;
  rearRadius: number;
}

/**
 * Pose of the bike at one moment of the drive-in. The sprung part (frame, engine, tank,
 * bar, upper fork…) pitches about the rear axle; the fork lowers slide up the stanchions so
 * the front axle stays at its height over the ground, which moves the front wheel back a
 * little (the wheelbase shortens as the fork compresses, as on a real bike).
 */
export interface DrivePose {
  /** Travel along +x, metres: minus the roll-in distance at the start, 0 at the hero mark. */
  x: number;
  /** Rotation of the sprung part about +z through the rear axle, rad; negative dips the nose. */
  pitch: number;
  /** Fork lowers slid up the stanchions along the steering axis, metres. */
  forkCompression: number;
  /** Front wheel, front brake, front fender and lowers moved along x, metres. */
  frontShift: number;
  /** Wheel rotations about +z, rad, in (−π, π]; rolling forward turns them negative. */
  frontWheelAngle: number;
  rearWheelAngle: number;
}

export const REST_POSE: Readonly<DrivePose> = {
  x: 0,
  pitch: 0,
  forkCompression: 0,
  frontShift: 0,
  frontWheelAngle: 0,
  rearWheelAngle: 0,
};

const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1);

/** Angle wrapped into (−π, π]. */
export function wrapAngle(angle: number): number {
  const wrapped = angle - TURN * Math.round(angle / TURN);
  return wrapped <= -Math.PI ? wrapped + TURN : wrapped;
}

/**
 * Value of an intro track at `time`, s: the curve the GSAP timeline plays (each step tweens
 * from the previous step's value with its ease). Steps of a track never overlap.
 */
export function trackValue(track: IntroTrack, time: number): number {
  let start = track.from;
  let value = track.from;
  for (const step of track.steps) {
    if (time < step.at) {
      break;
    }
    const progress = step.duration > 0 ? clamp01((time - step.at) / step.duration) : 1;
    value = start + (step.to - start) * gsap.parseEase(step.ease)(progress);
    start = step.to;
  }
  return value;
}

/** Roll-in distance: whole turns of the rear wheel, so the wheels end where they started. */
export function rollDistance(plan: IntroPlan, geometry: DriveGeometry): number {
  return plan.rollTurns * TURN * geometry.rearRadius;
}

/**
 * Front end at a given dive (metres at the front axle, positive down): pitch of the sprung
 * part about the rear axle, how far the lowers slide up the stanchions so the front axle
 * keeps its height, and how far that moves the front axle along x.
 */
export function frontEnd(
  dive: number,
  geometry: DriveGeometry,
): Pick<DrivePose, 'pitch' | 'forkCompression' | 'frontShift'> {
  const { frontAxle, rearAxle, steeringUp } = geometry;
  const rx = frontAxle.x - rearAxle.x;
  const ry = frontAxle.y - rearAxle.y;
  const pitch = -Math.asin(dive / Math.hypot(rx, ry));
  const cos = Math.cos(pitch);
  const sin = Math.sin(pitch);
  const turnedX = rx * cos - ry * sin;
  const turnedY = rx * sin + ry * cos;
  const axisX = steeringUp.x * cos - steeringUp.y * sin;
  const axisY = steeringUp.x * sin + steeringUp.y * cos;
  const forkCompression = (ry - turnedY) / axisY;
  const frontShift = rearAxle.x + turnedX + forkCompression * axisX - frontAxle.x;
  return { pitch, forkCompression, frontShift };
}

export interface Drive {
  /** Roll-in distance, metres. */
  readonly distance: number;
  /** Front dive at the axle at `time`, metres (positive: nose down). */
  dive: (time: number) => number;
  /** Pose at `time`, given the roll progress the timeline plays at that time. */
  pose: (time: number, roll: number) => DrivePose;
}

/**
 * Precomputes the drive-in of a plan. The suspension is a damped spring driven by the
 * deceleration of the roll curve, integrated once at a fixed rate, so any frame and any
 * seek read the same dive. The bike is already braking when the roll starts (the spring
 * starts at the static dive of that deceleration), so there is no jolt at the first frame.
 */
export function createDrive(
  plan: IntroPlan,
  suspension: SuspensionConfig,
  geometry: DriveGeometry,
): Drive {
  const distance = rollDistance(plan, geometry);
  const roll = plan.tracks.roll;
  const step = 1 / suspension.stepHz;
  const position = (time: number): number => distance * (trackValue(roll, time) - 1);
  const firstMove = (roll.steps[0]?.at ?? 0) + step;
  const staticDive = (time: number): number => {
    const t = Math.max(time, firstMove);
    const acceleration = (position(t + step) - 2 * position(t) + position(t - step)) / step ** 2;
    return (suspension.divePerG * -acceleration) / STANDARD_GRAVITY;
  };

  const omega = TURN * suspension.frequencyHz;
  const damping = 2 * suspension.dampingRatio * omega;
  const count = Math.ceil(plan.duration * suspension.stepHz) + 1;
  const table = new Float64Array(count);
  let dive = staticDive(0);
  let speed = 0;
  table[0] = dive;
  for (let index = 1; index < count; index += 1) {
    const time = index * step;
    speed += (omega ** 2 * (staticDive(time) - dive) - damping * speed) * step;
    dive += speed * step;
    table[index] = dive;
  }

  const diveAt = (time: number): number => {
    const scaled = Math.min(Math.max(time, 0) * suspension.stepHz, count - 1);
    const index = Math.floor(scaled);
    const low = table[index] ?? 0;
    const high = table[Math.min(index + 1, count - 1)] ?? low;
    return low + (high - low) * (scaled - index);
  };

  return {
    distance,
    dive: diveAt,
    pose: (time, rollProgress) => {
      const x = distance * (rollProgress - 1);
      const front = frontEnd(diveAt(time), geometry);
      const travel = x + distance;
      return {
        x,
        ...front,
        frontWheelAngle: wrapAngle(-(travel + front.frontShift) / geometry.frontRadius),
        rearWheelAngle: wrapAngle(-travel / geometry.rearRadius),
      };
    },
  };
}
