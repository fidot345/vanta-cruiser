import { gsap } from 'gsap';
import { InstancedMesh, Matrix4, PerspectiveCamera, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { createBike } from '../bike/bike.ts';
import { LAYOUT } from '../bike/layout.ts';
import { beltSeats, TEST_COLORS } from '../bike/test-utils.ts';
import { BIKE_MATERIAL_CONFIG, WHEEL_DIMENSIONS } from '../config/bike.ts';
import { CAMERA_CONFIG } from '../config/camera.ts';
import { INTRO_CONFIG, type IntroPlan, type IntroTrackId } from '../config/intro.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { QUALITY_TIERS, type QualityTier } from '../config/quality.ts';
import { applyCameraView } from '../core/camera.ts';
import { createLights } from '../scene/lights.ts';
import { BIKE_DRIVE_GEOMETRY, createBikeRig } from './bike-rig.ts';
import {
  createDrive,
  frontEnd,
  REST_POSE,
  rollDistance,
  trackValue,
  wrapAngle,
  type DrivePose,
} from './drive.ts';
import { buildIntroTimeline, createIntro, INTRO_TRACK_IDS, parseIntroMode } from './intro.ts';

const FULL: IntroPlan = INTRO_CONFIG.full;
const REDUCED: IntroPlan = INTRO_CONFIG.reduced;
const PLANS = { full: FULL, reduced: REDUCED } as const;

/** Every track ends here: the rest scene, the still of ?view=threeQuarter. */
const REST: Readonly<Record<IntroTrackId, number>> = {
  exposure: 1,
  lamp: 1,
  flash: 0,
  roll: 1,
  camera: 1,
  rims: 1,
  title: 1,
  byline: 1,
  hint: 1,
};

const lastValue = (plan: IntroPlan, id: IntroTrackId): number => {
  const { from, steps } = plan.tracks[id];
  return steps.at(-1)?.to ?? from;
};
const firstStep = (plan: IntroPlan, id: IntroTrackId): number =>
  plan.tracks[id].steps[0]?.at ?? Number.POSITIVE_INFINITY;
const lastEnd = (plan: IntroPlan, id: IntroTrackId): number => {
  const step = plan.tracks[id].steps.at(-1);
  return step === undefined ? 0 : step.at + step.duration;
};
const times = (plan: IntroPlan, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, index) => (plan.duration * index) / count);

describe('drive-in config', () => {
  it('lasts about 4 s and ends every track at its rest value', () => {
    expect(FULL.duration).toBeGreaterThanOrEqual(3.5);
    expect(FULL.duration).toBeLessThanOrEqual(4.6);
    for (const [name, plan] of Object.entries(PLANS)) {
      for (const id of INTRO_TRACK_IDS) {
        expect(lastValue(plan, id), `${name} ${id}`).toBe(REST[id]);
        let previousEnd = 0;
        for (const step of plan.tracks[id].steps) {
          expect(step.duration, `${name} ${id}`).toBeGreaterThan(0);
          expect(step.at, `${name} ${id}: steps overlap`).toBeGreaterThanOrEqual(previousEnd);
          expect(typeof gsap.parseEase(step.ease)).toBe('function');
          previousEnd = step.at + step.duration;
        }
        expect(previousEnd, `${name} ${id}`).toBeLessThanOrEqual(plan.duration);
      }
    }
  });

  it('runs darkness, flash, roll-in, stop, copper rims, then the text', () => {
    expect(trackValue(FULL.tracks.exposure, 0)).toBe(0);
    expect(trackValue(FULL.tracks.lamp, 0)).toBe(0);
    const flashAt = firstStep(FULL, 'flash');
    expect(flashAt).toBeGreaterThan(0);
    expect(firstStep(FULL, 'lamp')).toBe(flashAt);
    /* The bike is already rolling in the dark when the lamp flashes on. */
    expect(firstStep(FULL, 'roll')).toBeLessThan(flashAt);
    const stop = lastEnd(FULL, 'roll');
    expect(stop).toBeGreaterThan(flashAt + 1.5);
    /* The rims swell while the bike comes to its mark and settle after it has stopped. */
    expect(firstStep(FULL, 'rims')).toBeLessThan(stop);
    expect(lastEnd(FULL, 'rims')).toBeGreaterThan(stop);
    expect(firstStep(FULL, 'title')).toBeLessThan(firstStep(FULL, 'byline'));
    expect(firstStep(FULL, 'byline')).toBeLessThan(firstStep(FULL, 'hint'));
    expect(firstStep(FULL, 'title')).toBeGreaterThan(stop - 0.5);
    expect(Number.isInteger(FULL.rollTurns)).toBe(true);
    expect(FULL.rollTurns).toBeGreaterThan(0);
  });

  it('reduced motion: no roll-in, no camera move, no flash peak, no pulse, shorter', () => {
    expect(REDUCED.duration).toBeLessThan(FULL.duration);
    expect(REDUCED.rollTurns).toBe(0);
    expect(REDUCED.tracks.roll.steps).toHaveLength(0);
    expect(REDUCED.tracks.camera.steps).toHaveLength(0);
    expect(REDUCED.tracks.flash.steps).toHaveLength(0);
    expect(REDUCED.camera.startOffset).toEqual({ x: 0, y: 0, z: 0 });
    expect(REDUCED.camera.followBike).toBe(0);
    expect(REDUCED.ui).toEqual({ slideRem: 0, hintPulse: false });
  });

  it('flashes above the rest glow on every tier, milder on low', () => {
    const { high, low } = INTRO_CONFIG.flash;
    for (const tier of QUALITY_TIERS) {
      const profile = INTRO_CONFIG.flash[tier];
      expect(profile.ledPeak).toBeGreaterThan(BIKE_MATERIAL_CONFIG.led.emissiveIntensity);
      expect(profile.bloomPeak).toBeGreaterThan(POSTFX_CONFIG.bloom.intensity);
      expect(profile.bloomRadiusPeak).toBeGreaterThanOrEqual(POSTFX_CONFIG.bloom.radius);
      expect(profile.bloomRadiusPeak).toBeLessThanOrEqual(1);
    }
    expect(low.ledPeak).toBeLessThan(high.ledPeak);
    expect(low.bloomPeak).toBeLessThan(high.bloomPeak);
    expect(low.bloomRadiusPeak).toBe(POSTFX_CONFIG.bloom.radius);
  });

  it('plays for the hero view, holds for ?introAt= and skips for ?view= stills', () => {
    expect(parseIntroMode('', null)).toEqual({ kind: 'play' });
    expect(parseIntroMode('?quality=high', null)).toEqual({ kind: 'play' });
    expect(parseIntroMode('?introAt=1.25', null)).toEqual({ kind: 'freeze', at: 1.25 });
    expect(parseIntroMode('?introAt=abc', null)).toEqual({ kind: 'play' });
    expect(parseIntroMode('?introAt=', null)).toEqual({ kind: 'play' });
    expect(parseIntroMode('?view=profile&introAt=1', 'profile')).toEqual({ kind: 'skip' });
    expect(CAMERA_CONFIG.defaultView).toBe('threeQuarter');
  });
});

describe('drive-in timeline', () => {
  it('plays the config curves, also when sought backwards and out of order', () => {
    for (const plan of [FULL, REDUCED]) {
      const { timeline, state } = buildIntroTimeline(plan);
      const order = times(plan, 43);
      const shuffled = [...order.slice(30), ...order.slice(0, 30).reverse(), ...order];
      /* GSAP keeps tweened values to six decimals. */
      for (const time of shuffled) {
        timeline.time(time);
        for (const id of INTRO_TRACK_IDS) {
          expect(state[id], `${id} at ${time.toFixed(2)} s`).toBeCloseTo(
            trackValue(plan.tracks[id], time),
            5,
          );
        }
      }
      timeline.kill();
    }
  });

  it('starts black and ends at the rest scene', () => {
    const { timeline, state } = buildIntroTimeline(FULL);
    timeline.time(0);
    expect(state.exposure).toBe(0);
    expect(state.lamp).toBe(0);
    expect(state.roll).toBe(0);
    const flash = FULL.tracks.flash.steps[0];
    if (flash === undefined) {
      throw new Error('the full drive-in has a flash');
    }
    timeline.time(flash.at + flash.duration);
    expect(state.flash).toBeCloseTo(1, 9);
    timeline.time(FULL.duration);
    for (const id of INTRO_TRACK_IDS) {
      expect(state[id], id).toBe(REST[id]);
    }
    timeline.kill();
  });
});

describe('drive-in kinematics', () => {
  const geometry = BIKE_DRIVE_GEOMETRY;
  const drive = createDrive(FULL, INTRO_CONFIG.suspension, geometry);
  const poseAt = (time: number): DrivePose => drive.pose(time, trackValue(FULL.tracks.roll, time));
  const stop = lastEnd(FULL, 'roll');

  it('rolls in whole wheel turns from the depth to the hero mark', () => {
    expect(geometry.frontRadius).toBeCloseTo(geometry.rearRadius, 12);
    expect(drive.distance).toBeCloseTo(FULL.rollTurns * 2 * Math.PI * geometry.rearRadius, 12);
    expect(drive.distance).toBeGreaterThan(5);
    expect(poseAt(0).x).toBeCloseTo(-drive.distance, 12);
    const end = poseAt(FULL.duration);
    expect(end.x).toBe(0);
    expect(Math.abs(end.rearWheelAngle)).toBeLessThan(1e-9);
    /* The front keeps the residual of the settled dive; the rest pose snaps it to 0. */
    expect(Math.abs(end.frontWheelAngle)).toBeLessThan(2e-3);
  });

  it('turns the wheels with the road speed, without slipping', () => {
    const step = 1 / 240;
    for (let time = 0; time < FULL.duration; time += step) {
      const a = poseAt(time);
      const b = poseAt(time + step);
      const rear = wrapAngle(b.rearWheelAngle - a.rearWheelAngle) * geometry.rearRadius;
      expect(rear + (b.x - a.x)).toBeCloseTo(0, 9);
      const front = wrapAngle(b.frontWheelAngle - a.frontWheelAngle) * geometry.frontRadius;
      expect(front + (b.x + b.frontShift - (a.x + a.frontShift))).toBeCloseTo(0, 9);
    }
  });

  it('dips the front under braking, rocks back at the stop and settles', () => {
    const during = times(FULL, 400).filter((time) => time < stop);
    const after = times(FULL, 400).filter((time) => time > stop);
    const maxDive = Math.max(...during.map(drive.dive));
    expect(maxDive).toBeGreaterThan(0.006);
    expect(maxDive).toBeLessThan(0.025);
    expect(Math.min(...during.map(drive.dive))).toBeGreaterThan(0);
    expect(Math.min(...after.map(drive.dive))).toBeLessThan(-0.001);
    expect(Math.abs(drive.dive(FULL.duration))).toBeLessThan(0.0005);
  });

  it('keeps the front axle at its height while the fork compresses', () => {
    const still = frontEnd(0, geometry);
    expect(still.pitch).toBeCloseTo(0, 15);
    expect(still.forkCompression).toBeCloseTo(0, 15);
    expect(still.frontShift).toBeCloseTo(0, 15);
    const dive = 0.015;
    const { pitch, forkCompression, frontShift } = frontEnd(dive, geometry);
    expect(pitch).toBeLessThan(0);
    expect(forkCompression).toBeGreaterThan(dive);
    expect(frontShift).toBeLessThan(0);
    const { frontAxle, rearAxle, steeringUp } = geometry;
    const cos = Math.cos(pitch);
    const sin = Math.sin(pitch);
    const rx = frontAxle.x - rearAxle.x;
    const ry = frontAxle.y - rearAxle.y;
    const lugY =
      rearAxle.y +
      rx * sin +
      ry * cos +
      forkCompression * (steeringUp.x * sin + steeringUp.y * cos);
    expect(lugY).toBeCloseTo(frontAxle.y, 12);
  });

  it('reduced motion stands still at the hero mark', () => {
    const still = createDrive(REDUCED, INTRO_CONFIG.suspension, geometry);
    expect(rollDistance(REDUCED, geometry)).toBe(0);
    for (const time of times(REDUCED, 20)) {
      const pose = still.pose(time, trackValue(REDUCED.tracks.roll, time));
      expect(pose.x).toBe(0);
      expect(Math.abs(pose.pitch)).toBe(0);
      expect(Math.abs(pose.forkCompression)).toBe(0);
      expect(Math.abs(pose.rearWheelAngle)).toBe(0);
    }
  });
});

describe('drive-in rig on the bike', () => {
  const bike = createBike(TEST_COLORS);
  const rig = createBikeRig(bike);
  const worldOf = (object: Object3D): Vector3 => object.getWorldPosition(new Vector3());
  const find = (root: Object3D, name: string): Object3D => {
    const found = root.getObjectByName(name);
    if (found === undefined) {
      throw new Error(`${name} is missing`);
    }
    return found;
  };

  /** World matrices of every node and every instance, in traversal order. */
  const snapshot = (): number[] => {
    bike.group.updateMatrixWorld(true);
    const values: number[] = [];
    const matrix = new Matrix4();
    bike.group.traverse((object) => {
      values.push(...object.matrixWorld.elements);
      if (object instanceof InstancedMesh) {
        for (let index = 0; index < object.count; index += 1) {
          object.getMatrixAt(index, matrix);
          values.push(...matrix.elements);
        }
      }
    });
    return values;
  };

  const braking = (x: number): DrivePose => ({
    x,
    ...frontEnd(0.015, BIKE_DRIVE_GEOMETRY),
    frontWheelAngle: 1.1,
    rearWheelAngle: -2.3,
  });

  it('returns every node exactly to the assembled pose', () => {
    const before = snapshot();
    rig.apply(braking(-3.2));
    expect(snapshot()).not.toEqual(before);
    rig.rest();
    expect(snapshot()).toEqual(before);
    rig.apply(REST_POSE);
    rig.rest();
    expect(snapshot()).toEqual(before);
  });

  it('keeps the fork lowers, the front axle and the hub seals on the front wheel', () => {
    const wheel = bike.objects['wheel-front'];
    rig.rest();
    bike.group.updateMatrixWorld(true);
    const restCentre = worldOf(wheel.children[0] ?? wheel);
    const pose = braking(0);
    rig.apply(pose);
    bike.group.updateMatrixWorld(true);
    const centre = worldOf(wheel.children[0] ?? wheel);
    expect(centre.x - restCentre.x).toBeCloseTo(pose.frontShift, 9);
    expect(centre.y).toBeCloseTo(restCentre.y, 9);
    for (const lug of bike.objects.fork.getObjectsByProperty('name', 'fork-lug')) {
      const lugCentre = worldOf(lug);
      expect(lugCentre.x).toBeCloseTo(centre.x, 4);
      expect(lugCentre.y).toBeCloseTo(centre.y, 4);
    }
    const axle = worldOf(find(bike.objects['axles-hubs'], 'axle-front'));
    expect(axle.distanceTo(centre)).toBeLessThan(1e-9);
    const seals = find(bike.objects['axles-hubs'], 'hub-seals');
    if (!(seals instanceof InstancedMesh)) {
      throw new Error('hub seals are instanced');
    }
    const matrix = new Matrix4();
    const position = new Vector3();
    let frontSeals = 0;
    for (let index = 0; index < seals.count; index += 1) {
      seals.getMatrixAt(index, matrix);
      position.setFromMatrixPosition(matrix);
      if (Math.abs(position.x - centre.x) < 0.01) {
        frontSeals += 1;
        /* Instance matrices are float32. */
        expect(position.y).toBeCloseTo(centre.y, 6);
      }
    }
    expect(frontSeals).toBe(2);
    rig.rest();
  });

  it('pitches the sprung part about the rear axle and leaves the rear wheel in place', () => {
    rig.rest();
    bike.group.updateMatrixWorld(true);
    const rearCentre = worldOf(bike.objects['wheel-rear'].children[0] ?? bike.group);
    const tankRest = worldOf(bike.objects.tank);
    const pose = braking(0);
    rig.apply(pose);
    bike.group.updateMatrixWorld(true);
    expect(worldOf(bike.objects['wheel-rear'].children[0] ?? bike.group)).toEqual(rearCentre);
    expect(worldOf(bike.objects.tank).y).toBeLessThan(tankRest.y);
    const swingarm = bike.objects.swingarm;
    expect(swingarm.rotation.z).toBeCloseTo(pose.pitch, 12);
    rig.rest();
  });

  it('turns the wheels and the disc rotors, not the calipers', () => {
    rig.rest();
    rig.apply(braking(0));
    expect(bike.objects['wheel-front'].children[0]?.rotation.z).toBeCloseTo(1.1, 12);
    expect(bike.objects['wheel-rear'].children[0]?.rotation.z).toBeCloseTo(-2.3, 12);
    expect(find(bike.objects['brake-front'], 'brake-front-rotor').rotation.z).toBeCloseTo(1.1, 12);
    expect(find(bike.objects['brake-rear'], 'brake-rear-rotor').rotation.z).toBeCloseTo(-2.3, 12);
    expect(find(bike.objects['brake-front'], 'brake-front-caliper-outer').rotation.z).toBe(0);
    expect(find(bike.objects['belt-drive'], 'wheel-rear-pulley').rotation.z).toBeCloseTo(-2.3, 12);
    rig.rest();
  });

  it('runs the belt teeth round the loop with the rear pulley, the same after a whole turn', () => {
    const teeth = find(bike.objects['belt-drive'], 'engine-belt-teeth');
    if (!(teeth instanceof InstancedMesh)) {
      throw new Error('belt teeth are instanced');
    }
    /* Instance matrices are in the belt module's frame, which is bike space. */
    const positions = (): Vector3[] => {
      const matrix = new Matrix4();
      return Array.from({ length: teeth.count }, (_, index) => {
        teeth.getMatrixAt(index, matrix);
        return new Vector3().setFromMatrixPosition(matrix);
      });
    };
    const axle = LAYOUT.rearAxle;
    rig.rest();
    const rest = positions();
    const angle = -0.05;
    rig.apply({ ...REST_POSE, rearWheelAngle: angle });
    const moved = positions();
    /* Teeth on the back of the pulley, clear of where the runs leave it. */
    let onPulley = 0;
    rest.forEach((point, index) => {
      const dx = point.x - axle.x;
      const dy = point.y - axle.y;
      if (Math.hypot(dx, dy) < 0.16 && dx < -0.06) {
        onPulley += 1;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const expected = new Vector3(
          axle.x + dx * cos - dy * sin,
          axle.y + dx * sin + dy * cos,
          point.z,
        );
        /* They move 7.4 mm with the pulley's rim; backwards would put them 15 mm off. */
        expect(moved[index]?.distanceTo(expected), `tooth ${String(index)}`).toBeLessThan(0.0005);
      }
    });
    expect(onPulley).toBeGreaterThan(10);
    rig.apply({ ...REST_POSE, rearWheelAngle: angle + Math.PI * 2 });
    positions().forEach((point, index) => {
      expect(point.distanceTo(moved[index] ?? point), `tooth ${String(index)}`).toBeLessThan(1e-5);
    });
    rig.rest();
    expect(positions()).toEqual(rest);
  });

  it('keeps the belt teeth in the middle of the pulley grooves as the rear wheel turns', () => {
    const pulley = WHEEL_DIMENSIONS.pulley;
    /* Both ways, small and large angles, up to the half turn the drive wraps the wheel to. */
    for (const angle of [-0.05, -0.7, -2.3, 0.01 - Math.PI, 1.9, Math.PI]) {
      rig.apply({ ...REST_POSE, rearWheelAngle: angle });
      const seats = beltSeats(bike.objects['belt-drive'], LAYOUT.rearAxle, pulley.root);
      expect(seats.teeth.length, `angle ${String(angle)}`).toBeGreaterThan(30);
      for (const { offset, width } of seats.teeth) {
        expect(width, `angle ${String(angle)}`).toBeLessThan(Math.PI / pulley.teeth);
        expect(Math.abs(offset), `angle ${String(angle)}`).toBeLessThan(2e-4);
      }
    }
    rig.rest();
  });
});

describe('the headlight flash of the drive-in', () => {
  it('peaks at the profile of the quality tier the scene is at as each drive-in starts', async () => {
    const view = CAMERA_CONFIG.defaultView;
    const camera = new PerspectiveCamera(CAMERA_CONFIG.fov, 16 / 9, 0.1, 100);
    const target = new Vector3();
    applyCameraView(camera, target, view);
    const bloom = {
      intensity: POSTFX_CONFIG.bloom.intensity,
      mipmapBlurPass: { radius: POSTFX_CONFIG.bloom.radius },
    };
    let tier: QualityTier = 'high';
    const intro = createIntro(
      {
        bike: createBike(TEST_COLORS),
        camera,
        target,
        view,
        lights: createLights(TEST_COLORS),
        bloom,
        renderer: { toneMappingExposure: POSTFX_CONFIG.toneMapping.exposure },
        ui: null,
      },
      { plan: FULL, flash: () => INTRO_CONFIG.flash[tier] },
    );
    const rise = FULL.tracks.flash.steps[0];
    if (rise === undefined) {
      throw new Error('the full drive-in has a flash');
    }
    /* Frames of 20 ms up to the peak of the flash. */
    const toPeak = (): void => {
      for (let ms = 0; ms < (rise.at + rise.duration) * 1000 - 1; ms += 20) {
        intro.update(20);
      }
    };

    intro.seek(0);
    intro.play();
    toPeak();
    expect(bloom.intensity).toBeCloseTo(INTRO_CONFIG.flash.high.bloomPeak, 3);
    expect(bloom.mipmapBlurPass.radius).toBeCloseTo(INTRO_CONFIG.flash.high.bloomRadiusPeak, 3);
    intro.complete();

    /* The adaptive quality stepped down to low: the replay after the ride-off is milder. */
    tier = 'low';
    const replayed = intro.replay();
    toPeak();
    expect(bloom.intensity).toBeCloseTo(INTRO_CONFIG.flash.low.bloomPeak, 3);
    expect(bloom.mipmapBlurPass.radius).toBeCloseTo(INTRO_CONFIG.flash.low.bloomRadiusPeak, 3);
    intro.complete();
    await replayed;
    expect(bloom.intensity).toBe(POSTFX_CONFIG.bloom.intensity);
    intro.dispose();
  });
});
