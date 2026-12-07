import { gsap } from 'gsap';
import type { PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import type { BloomEffect } from 'postprocessing';
import type { Bike } from '../bike/bike.ts';
import { CAMERA_CONFIG, type CameraView, type CameraViewId } from '../config/camera.ts';
import {
  INTRO_CONFIG,
  type FlashProfile,
  type IntroPlan,
  type IntroTrackId,
} from '../config/intro.ts';
import { applyCameraView } from '../core/camera.ts';
import type { StudioLights } from '../scene/lights.ts';
import type { HeroUi } from '../ui/hero.ts';
import { BIKE_DRIVE_GEOMETRY, createBikeRig } from './bike-rig.ts';
import { createDrive, type Drive, type DrivePose } from './drive.ts';

export const INTRO_TRACK_IDS: readonly IntroTrackId[] = [
  'exposure',
  'lamp',
  'flash',
  'roll',
  'camera',
  'rims',
  'title',
  'byline',
  'hint',
];

/** Values of the intro tracks at the current time of the timeline. */
export type IntroState = Record<IntroTrackId, number>;

/**
 * play: the drive-in runs from the first frame after the loader. skip: the scene starts at
 * rest (?view= stills). freeze: the intro is held at `at` seconds (?introAt=, previews).
 */
export type IntroMode = { kind: 'play' } | { kind: 'skip' } | { kind: 'freeze'; at: number };

/** Named views are stills of the rest scene; `?introAt=<s>` freezes the drive-in. */
export function parseIntroMode(search: string, cameraView: CameraViewId | null): IntroMode {
  if (cameraView !== null) {
    return { kind: 'skip' };
  }
  const value = new URLSearchParams(search).get('introAt');
  const at = value === null || value.trim() === '' ? Number.NaN : Number(value);
  return Number.isFinite(at) && at >= 0 ? { kind: 'freeze', at } : { kind: 'play' };
}

/**
 * The master timeline of the drive-in: one GSAP tween per step of every track, on a plain
 * state object. Steps tween from explicit start values, so the timeline can be played or
 * sought in any order and always shows the same frame for the same time.
 */
export function buildIntroTimeline(plan: IntroPlan): {
  timeline: gsap.core.Timeline;
  state: IntroState;
} {
  const state = Object.fromEntries(
    INTRO_TRACK_IDS.map((id) => [id, plan.tracks[id].from]),
  ) as IntroState;
  const timeline = gsap.timeline({ paused: true });
  for (const id of INTRO_TRACK_IDS) {
    let start = plan.tracks[id].from;
    for (const step of plan.tracks[id].steps) {
      timeline.fromTo(
        state,
        { [id]: start },
        { [id]: step.to, duration: step.duration, ease: step.ease, immediateRender: false },
        step.at,
      );
      start = step.to;
    }
  }
  return { timeline, state };
}

/** What the drive-in moves. Every value it sets ends at what the scene had at creation. */
export interface IntroScene {
  bike: Bike;
  camera: PerspectiveCamera;
  /** Look-at point; also the depth-of-field focus. */
  target: Vector3;
  /** The view the bike stops in. */
  view: CameraViewId;
  lights: StudioLights;
  bloom: Pick<BloomEffect, 'intensity'> & { mipmapBlurPass: { radius: number } };
  /** Its tone mapping exposure is read by the AgX pass. */
  renderer: Pick<WebGLRenderer, 'toneMappingExposure'>;
  ui: HeroUi | null;
}

export interface IntroOptions {
  plan: IntroPlan;
  /**
   * The headlight flash for the quality tier the scene is at; read as each drive-in starts,
   * since the adaptive quality can step down between the first one and a replay.
   */
  flash: () => FlashProfile;
}

export interface Intro {
  readonly duration: number;
  /** Current time of the drive-in, s. */
  readonly time: number;
  /** Resolves once, when the drive-in has ended (or was completed). */
  readonly finished: Promise<void>;
  /** Starts advancing the drive-in with the render loop. */
  play: () => void;
  /**
   * Plays the drive-in again from its first, black frame (after the drive-out, stage 5b);
   * resolves when it has ended at the rest scene.
   */
  replay: () => Promise<void>;
  /** Holds the drive-in at a time, s. */
  seek: (time: number) => void;
  /** Jumps to the end: the scene at rest. */
  complete: () => void;
  /** Called by the render loop before each frame. */
  update: (deltaMs: number) => void;
  /** Stops the drive-in and releases its timeline. */
  dispose: () => void;
}

/**
 * Drive-in of stage 4 (BRIEF section 1, item 1). Driven by the render loop rather than the
 * GSAP ticker, so the scene and the timeline move in the same frame; a long frame advances
 * it by at most INTRO_CONFIG.maxFrameStepMs.
 */
export function createIntro(scene: IntroScene, options: IntroOptions): Intro {
  const { plan } = options;
  const { bike, camera, target, lights, bloom, renderer, ui } = scene;
  const view: CameraView = CAMERA_CONFIG.views[scene.view];
  const rest = {
    exposure: renderer.toneMappingExposure,
    led: bike.materials.led.emissiveIntensity,
    bloom: bloom.intensity,
    bloomRadius: bloom.mipmapBlurPass.radius,
    rimRight: lights.rimRight.intensity,
  };
  const { timeline, state } = buildIntroTimeline(plan);
  const drive: Drive = createDrive(plan, INTRO_CONFIG.suspension, BIKE_DRIVE_GEOMETRY);
  const rig = createBikeRig(bike);
  let flash = options.flash();

  let time = 0;
  let playing = false;
  let done = false;
  let resolveFinished: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });
  let resolveReplay: (() => void) | null = null;

  const placeCamera = (pose: DrivePose): void => {
    const away = 1 - state.camera;
    const { startOffset, followBike } = plan.camera;
    camera.position.set(
      view.position.x + startOffset.x * away,
      view.position.y + startOffset.y * away,
      view.position.z + startOffset.z * away,
    );
    target.set(view.target.x + followBike * pose.x, view.target.y, view.target.z);
    camera.lookAt(target);
  };

  const applyState = (pose: DrivePose): void => {
    renderer.toneMappingExposure = rest.exposure * state.exposure;
    bike.materials.led.emissiveIntensity =
      state.lamp * (rest.led + state.flash * (flash.ledPeak - rest.led));
    bloom.intensity = rest.bloom + state.flash * (flash.bloomPeak - rest.bloom);
    bloom.mipmapBlurPass.radius =
      rest.bloomRadius + state.flash * (flash.bloomRadiusPeak - rest.bloomRadius);
    lights.rimRight.intensity = rest.rimRight * state.rims;
    ui?.reveal({ title: state.title, byline: state.byline, hint: state.hint });
    placeCamera(pose);
  };

  /** The exact rest scene, not the last tween values. */
  const applyRest = (): void => {
    timeline.progress(1);
    rig.rest();
    renderer.toneMappingExposure = rest.exposure;
    bike.materials.led.emissiveIntensity = rest.led;
    bloom.intensity = rest.bloom;
    bloom.mipmapBlurPass.radius = rest.bloomRadius;
    lights.rimRight.intensity = rest.rimRight;
    ui?.reveal({ title: 1, byline: 1, hint: 1 });
    applyCameraView(camera, target, scene.view);
  };

  const render = (at: number): void => {
    timeline.time(at);
    const pose = drive.pose(at, state.roll);
    rig.apply(pose);
    applyState(pose);
  };

  const complete = (): void => {
    playing = false;
    time = plan.duration;
    applyRest();
    if (!done) {
      done = true;
      resolveFinished();
    }
    resolveReplay?.();
    resolveReplay = null;
  };

  const seek = (at: number): void => {
    playing = false;
    flash = options.flash();
    time = Math.min(Math.max(at, 0), plan.duration);
    if (time >= plan.duration) {
      applyRest();
    } else {
      render(time);
    }
  };

  return {
    duration: plan.duration,
    get time() {
      return time;
    },
    finished,
    play: () => {
      if (!done) {
        flash = options.flash();
        playing = true;
      }
    },
    replay: () =>
      new Promise<void>((resolve) => {
        resolveReplay = resolve;
        seek(0);
        playing = true;
      }),
    seek,
    complete,
    update: (deltaMs) => {
      if (!playing) {
        return;
      }
      time += Math.min(Math.max(deltaMs, 0), INTRO_CONFIG.maxFrameStepMs) / 1000;
      if (time >= plan.duration) {
        complete();
      } else {
        render(time);
      }
    },
    dispose: () => {
      playing = false;
      timeline.kill();
    },
  };
}
