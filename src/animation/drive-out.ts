import type { PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import type { Bike } from '../bike/bike.ts';
import { CAMERA_CONFIG, type CameraView, type CameraViewId } from '../config/camera.ts';
import { DRIVE_OUT_CONFIG, type DriveOutPlan, type DriveOutTracks } from '../config/drive-out.ts';
import { INTRO_CONFIG, type SuspensionConfig } from '../config/intro.ts';
import { BIKE_DRIVE_GEOMETRY, createBikeRig } from './bike-rig.ts';
import { frontEnd, trackValue, wrapAngle, type DriveGeometry, type DrivePose } from './drive.ts';
import { buildTrackTimeline } from './timeline.ts';

/** Standard gravity, m/s². */
const STANDARD_GRAVITY = 9.80665;

export type DriveOutTrackId = keyof DriveOutTracks;
export const DRIVE_OUT_TRACK_IDS: readonly DriveOutTrackId[] = ['roll', 'exposure'];

/** Reads `?driveOutAt=<s>`: a still of the drive-out; null when absent or invalid. */
export function parseDriveOutAt(search: string): number | null {
  const value = new URLSearchParams(search).get('driveOutAt');
  const at = value === null || value.trim() === '' ? Number.NaN : Number(value);
  return Number.isFinite(at) && at >= 0 ? at : null;
}

export interface RideOff {
  /** Front dive at the axle at `time`, metres (negative: the nose lifts). */
  dive: (time: number) => number;
  /** Pose at `time`, given the roll progress the timeline plays at that time. */
  pose: (time: number, roll: number) => DrivePose;
}

/**
 * Kinematics of the ride-off: the bike pulls away from the hero mark along +x. The front
 * suspension is the damped spring of the drive-in (INTRO_CONFIG.suspension), here driven by
 * the acceleration, so the nose lifts as the bike pulls away. It starts at rest: the first
 * frame is the rest pose exactly, the scene the reassembly ends on.
 */
export function createRideOff(
  plan: DriveOutPlan,
  suspension: SuspensionConfig,
  geometry: DriveGeometry,
): RideOff {
  const step = 1 / suspension.stepHz;
  const position = (time: number): number => plan.distance * trackValue(plan.tracks.roll, time);
  const staticDive = (time: number): number => {
    /* Central differences inside the drive-out: it keeps accelerating to its last frame. */
    const t = Math.min(Math.max(time, step), plan.duration - step);
    const acceleration = (position(t + step) - 2 * position(t) + position(t - step)) / step ** 2;
    return (suspension.divePerG * -acceleration) / STANDARD_GRAVITY;
  };
  const omega = 2 * Math.PI * suspension.frequencyHz;
  const damping = 2 * suspension.dampingRatio * omega;
  const count = Math.ceil(plan.duration * suspension.stepHz) + 1;
  const table = new Float64Array(count);
  let dive = 0;
  let speed = 0;
  for (let index = 1; index < count; index += 1) {
    speed += (omega ** 2 * (staticDive(index * step) - dive) - damping * speed) * step;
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
    dive: diveAt,
    pose: (time, roll) => {
      const x = plan.distance * roll;
      const front = frontEnd(diveAt(time), geometry);
      return {
        x,
        ...front,
        frontWheelAngle: wrapAngle(-(x + front.frontShift) / geometry.frontRadius),
        rearWheelAngle: wrapAngle(-x / geometry.rearRadius),
      };
    },
  };
}

/** What the drive-out moves; it starts from the rest scene the reassembly ends on. */
export interface DriveOutScene {
  bike: Bike;
  camera: PerspectiveCamera;
  /** Look-at point; also the depth-of-field focus. */
  target: Vector3;
  /** The view the bike stands in. */
  view: CameraViewId;
  /** Its tone mapping exposure is read by the AgX pass; the drive-out sets nothing else on it. */
  renderer: Pick<WebGLRenderer, 'toneMappingExposure'>;
}

export interface DriveOut {
  readonly duration: number;
  /** Current time, s. */
  readonly time: number;
  /** Plays from the start; resolves when the bike is gone and the screen is black. */
  play: () => Promise<void>;
  /** Holds the drive-out at a time, s (?driveOutAt=, previews). */
  seek: (time: number) => void;
  /** Called by the render loop before each frame. */
  update: (deltaMs: number) => void;
  dispose: () => void;
}

/**
 * Drive-out after the reassembly (stage 5b): the bike rides off out of the frame with its
 * wheels turning with the road and the studio fades to black. Driven by the render loop, as
 * the drive-in; a long frame advances it by at most DRIVE_OUT_CONFIG.maxFrameStepMs. It
 * leaves the scene where it ends: the drive-in that follows sets every value it touches.
 */
export function createDriveOut(scene: DriveOutScene, plan: DriveOutPlan): DriveOut {
  const { bike, camera, target, renderer } = scene;
  const view: CameraView = CAMERA_CONFIG.views[scene.view];
  const restExposure = renderer.toneMappingExposure;
  const { timeline, state } = buildTrackTimeline<DriveOutTrackId>(plan.tracks);
  const ride = createRideOff(plan, INTRO_CONFIG.suspension, BIKE_DRIVE_GEOMETRY);
  const rig = createBikeRig(bike);

  let time = 0;
  let mode: 'idle' | 'playing' | 'held' = 'idle';
  let resolveRun: (() => void) | null = null;

  const render = (at: number): void => {
    timeline.time(at);
    const pose = ride.pose(at, state.roll);
    rig.apply(pose);
    renderer.toneMappingExposure = restExposure * state.exposure;
    camera.position.set(view.position.x, view.position.y, view.position.z);
    target.set(view.target.x + plan.camera.followBike * pose.x, view.target.y, view.target.z);
    camera.lookAt(target);
  };

  return {
    duration: plan.duration,
    get time() {
      return time;
    },
    play: () =>
      new Promise<void>((resolve) => {
        resolveRun = resolve;
        time = 0;
        mode = 'playing';
        render(0);
      }),
    seek: (at) => {
      time = Math.min(Math.max(at, 0), plan.duration);
      mode = 'held';
      render(time);
    },
    update: (deltaMs) => {
      if (mode === 'held') {
        /* A still: kept on top of whatever the scroll scene set this frame. */
        render(time);
        return;
      }
      if (mode !== 'playing') {
        return;
      }
      time = Math.min(
        time + Math.min(Math.max(deltaMs, 0), DRIVE_OUT_CONFIG.maxFrameStepMs) / 1000,
        plan.duration,
      );
      render(time);
      if (time >= plan.duration) {
        mode = 'idle';
        resolveRun?.();
        resolveRun = null;
      }
    },
    dispose: () => {
      mode = 'idle';
      timeline.kill();
    },
  };
}
