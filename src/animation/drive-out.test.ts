import { Box3, Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createBike } from '../bike/bike.ts';
import { TEST_COLORS } from '../bike/test-utils.ts';
import { CAMERA_CONFIG } from '../config/camera.ts';
import { DRIVE_OUT_CONFIG, type DriveOutPlan } from '../config/drive-out.ts';
import { INTRO_CONFIG } from '../config/intro.ts';
import { applyCameraView } from '../core/camera.ts';
import { BIKE_DRIVE_GEOMETRY } from './bike-rig.ts';
import { REST_POSE, trackValue, wrapAngle } from './drive.ts';
import {
  createDriveOut,
  createRideOff,
  DRIVE_OUT_TRACK_IDS,
  parseDriveOutAt,
} from './drive-out.ts';

const FULL: DriveOutPlan = DRIVE_OUT_CONFIG.full;
const REDUCED: DriveOutPlan = DRIVE_OUT_CONFIG.reduced;
const PLANS = { full: FULL, reduced: REDUCED } as const;
const rideOf = (plan: DriveOutPlan) =>
  createRideOff(plan, INTRO_CONFIG.suspension, BIKE_DRIVE_GEOMETRY);
const times = (plan: DriveOutPlan, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, index) => (plan.duration * index) / count);

describe('drive-out config', () => {
  it('rides off and goes black within its length; reduced motion only fades', () => {
    for (const [name, plan] of Object.entries(PLANS)) {
      for (const id of DRIVE_OUT_TRACK_IDS) {
        let end = 0;
        for (const step of plan.tracks[id].steps) {
          expect(step.at, `${name} ${id}`).toBeGreaterThanOrEqual(end);
          end = step.at + step.duration;
        }
        expect(end, `${name} ${id}`).toBeLessThanOrEqual(plan.duration);
      }
      expect(trackValue(plan.tracks.exposure, 0), name).toBe(1);
      expect(trackValue(plan.tracks.exposure, plan.duration), name).toBe(0);
    }
    expect(trackValue(FULL.tracks.roll, FULL.duration)).toBe(1);
    expect(FULL.distance).toBeGreaterThan(0);
    expect(REDUCED.distance).toBe(0);
    expect(REDUCED.tracks.roll.steps).toHaveLength(0);
    expect(REDUCED.camera.followBike).toBe(0);
    expect(REDUCED.duration).toBeLessThan(FULL.duration);
  });

  it('reads ?driveOutAt= for stills of the drive-out', () => {
    expect(parseDriveOutAt('?driveOutAt=1.5')).toBe(1.5);
    expect(parseDriveOutAt('?driveOutAt=0')).toBe(0);
    expect(parseDriveOutAt('')).toBeNull();
    expect(parseDriveOutAt('?driveOutAt=')).toBeNull();
    expect(parseDriveOutAt('?driveOutAt=-1')).toBeNull();
    expect(parseDriveOutAt('?driveOutAt=soon')).toBeNull();
  });
});

describe('drive-out kinematics', () => {
  it('starts at the rest pose, the scene the reassembly ends on', () => {
    for (const plan of Object.values(PLANS)) {
      const pose = rideOf(plan).pose(0, trackValue(plan.tracks.roll, 0));
      for (const [key, value] of Object.entries(REST_POSE)) {
        expect(pose[key as keyof typeof REST_POSE], key).toBeCloseTo(value, 12);
      }
    }
  });

  it('lifts the nose as it pulls away and keeps pulling to the full distance', () => {
    const ride = rideOf(FULL);
    const dives = times(FULL, 300).map((time) => ride.dive(time));
    expect(Math.min(...dives)).toBeLessThan(-0.005);
    expect(Math.max(...dives)).toBeLessThan(0.005);
    const end = ride.pose(FULL.duration, trackValue(FULL.tracks.roll, FULL.duration));
    expect(end.x).toBeCloseTo(FULL.distance, 9);
  });

  it('turns the wheels with the road, without slipping', () => {
    const ride = rideOf(FULL);
    for (const time of times(FULL, 60)) {
      const pose = ride.pose(time, trackValue(FULL.tracks.roll, time));
      expect(pose.rearWheelAngle).toBeCloseTo(
        wrapAngle(-pose.x / BIKE_DRIVE_GEOMETRY.rearRadius),
        9,
      );
      expect(pose.frontWheelAngle).toBeCloseTo(
        wrapAngle(-(pose.x + pose.frontShift) / BIKE_DRIVE_GEOMETRY.frontRadius),
        9,
      );
    }
  });

  it('reduced motion stands still at the hero mark', () => {
    const ride = rideOf(REDUCED);
    for (const time of times(REDUCED, 20)) {
      const pose = ride.pose(time, trackValue(REDUCED.tracks.roll, time));
      expect(pose.x).toBe(0);
      expect(pose.pitch).toBeCloseTo(0, 12);
    }
  });
});

describe('drive-out on the bike', () => {
  const view = CAMERA_CONFIG.defaultView;

  const setup = (plan: DriveOutPlan, aspect: number) => {
    const bike = createBike(TEST_COLORS);
    const camera = new PerspectiveCamera(CAMERA_CONFIG.fov, aspect, 0.1, 100);
    const target = new Vector3();
    applyCameraView(camera, target, view);
    const renderer = { toneMappingExposure: 0.9 };
    const driveOut = createDriveOut({ bike, camera, target, view, renderer }, plan);
    return { bike, camera, target, renderer, driveOut };
  };

  /** Whether any of the bike's bounds is in the camera's view. */
  const inView = (bike: ReturnType<typeof createBike>, camera: PerspectiveCamera): boolean => {
    bike.group.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    const frustum = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    return frustum.intersectsBox(new Box3().setFromObject(bike.group));
  };

  it('starts from the hero view and plays to black in real time, a hitch capped', async () => {
    const { camera, target, renderer, driveOut } = setup(FULL, 1.6);
    const position = camera.position.clone();
    const aim = target.clone();
    let ended = false;
    const run = driveOut.play().then(() => {
      ended = true;
    });
    expect(camera.position.distanceTo(position)).toBeLessThan(1e-9);
    expect(target.distanceTo(aim)).toBeLessThan(1e-9);
    expect(renderer.toneMappingExposure).toBeCloseTo(0.9, 12);
    driveOut.update(10_000);
    expect(driveOut.time).toBeCloseTo(DRIVE_OUT_CONFIG.maxFrameStepMs / 1000, 9);
    let frames = 0;
    while (driveOut.time < FULL.duration && frames < 1000) {
      driveOut.update(1000 / 60);
      frames += 1;
    }
    await run;
    expect(ended).toBe(true);
    expect(renderer.toneMappingExposure).toBe(0);
    const time = driveOut.time;
    driveOut.update(1000 / 60);
    expect(driveOut.time).toBe(time);
    driveOut.dispose();
  });

  it('leaves the frame while the studio is still lit, then goes black', () => {
    for (const aspect of [1440 / 900, 1920 / 1080]) {
      const { bike, camera, renderer, driveOut } = setup(FULL, aspect);
      driveOut.seek(0);
      expect(inView(bike, camera)).toBe(true);
      const gone = times(FULL, 300).find((time) => {
        driveOut.seek(time);
        return !inView(bike, camera);
      });
      expect(gone, String(aspect)).toBeDefined();
      driveOut.seek(gone ?? FULL.duration);
      /* More than half the rest exposure (0.9 here) as it goes. */
      expect(renderer.toneMappingExposure, String(aspect)).toBeGreaterThan(0.9 / 2);
      driveOut.dispose();
    }
  });
});
