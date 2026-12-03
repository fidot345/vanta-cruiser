import type { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { createScrollScene, type ScrollScene } from './animation/disassembly.ts';
import { createIntro, type Intro, type IntroMode } from './animation/intro.ts';
import type { ScrollTimelinePlan } from './animation/timeline.ts';
import { createBike, type Bike } from './bike/bike.ts';
import { CAMERA_CONFIG, type CameraViewId } from './config/camera.ts';
import { DISASSEMBLY_CONFIG, type ScrollPlan } from './config/disassembly.ts';
import { EXPLODE_CONFIG } from './config/explode.ts';
import { INTRO_CONFIG, type IntroPlan } from './config/intro.ts';
import { LOADER_CONFIG } from './config/loader.ts';
import type { QualityTier } from './config/quality.ts';
import { createCamera, updateCameraAspect } from './core/camera.ts';
import { Loop } from './core/loop.ts';
import { ProgressTracker } from './core/progress.ts';
import { AdaptiveQuality, type QualityState } from './core/quality.ts';
import { createRenderer } from './core/renderer.ts';
import { measure, observeDevicePixelRatio, observeResize } from './core/resize.ts';
import type { ScrollSource } from './core/scroll.ts';
import { readSceneColors } from './core/tokens.ts';
import { createEnvironment } from './scene/environment.ts';
import { createLights, type StudioLights } from './scene/lights.ts';
import { createPostFx, type PostFx } from './scene/postprocessing.ts';
import { createStudio } from './scene/stage.ts';
import type { HeroUi } from './ui/hero.ts';
import type { Callouts } from './ui/labels.ts';
import type { OrbitHint, PartsList } from './ui/progress.ts';

export interface App {
  start: () => void;
  stop: () => void;
  dispose: () => void;
  /** Drive-in of the hero scene; at rest from the start for ?view= stills. */
  intro: Intro;
  /** Disassembly, exploded view and reassembly on the scroll; null for stills of the views. */
  scroll: ScrollScene | null;
  /** Handles for the dev GUI. */
  readonly debug: {
    renderer: WebGLRenderer;
    scene: Scene;
    camera: PerspectiveCamera;
    target: Vector3;
    lights: StudioLights;
    postFx: PostFx;
    quality: AdaptiveQuality;
    bike: Bike;
    applyQualityState: (state: QualityState) => void;
  };
}

export interface AppOptions {
  container: HTMLElement;
  onProgress: (fraction: number) => void;
  /** Locks the quality tier and disables adaptation. */
  qualityOverride: QualityTier | null;
  /** Camera view override; null keeps the hero view. */
  cameraView: CameraViewId | null;
  intro: {
    mode: IntroMode;
    /** The full drive-in or its reduced-motion variant (INTRO_CONFIG). */
    plan: IntroPlan;
    /** Hero text the drive-in reveals; null for ?view= stills. */
    ui: HeroUi | null;
  };
  /** The scroll scene of stage 5; null for stills of the views and of the drive-in. */
  scroll: {
    timeline: ScrollTimelinePlan;
    plan: ScrollPlan;
    source: ScrollSource;
    ui: { callouts: Callouts; parts: PartsList; hint: OrbitHint };
  } | null;
}

type BootTask = keyof typeof LOADER_CONFIG.weights;

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });

function publishQuality(state: QualityState): void {
  document.documentElement.dataset.quality = state.tier;
  document.documentElement.dataset.dpr = String(state.dpr);
}

/** Builds the scene step by step, reporting real progress to the loader. */
export async function createApp({
  container,
  onProgress,
  qualityOverride,
  cameraView,
  intro: introOptions,
  scroll: scrollOptions,
}: AppOptions): Promise<App> {
  const progress = new ProgressTracker<BootTask>(LOADER_CONFIG.weights);
  const done = async (task: BootTask): Promise<void> => {
    onProgress(progress.complete(task));
    await nextFrame();
  };

  await document.fonts.ready;
  await done('fonts');

  const colors = readSceneColors();
  const renderer = createRenderer(container);
  const size = measure(container);
  const quality = new AdaptiveQuality({
    deviceDpr: window.devicePixelRatio,
    ...(qualityOverride === null ? {} : { initialTier: qualityOverride, locked: true }),
  });
  renderer.setPixelRatio(quality.current.dpr);
  renderer.setSize(size.width, size.height, false);
  await done('renderer');

  const environment = createEnvironment(renderer, colors);
  await done('environment');

  const studio = createStudio(colors, environment.texture);
  const { scene } = studio;
  scene.environment = environment.texture;
  scene.environmentIntensity = environment.intensity;
  const lights = createLights(colors);
  scene.add(lights.group);
  const { camera, target } = createCamera(size.width / size.height, cameraView ?? undefined);
  const postFx = createPostFx(renderer, scene, camera, target, size);
  await done('scene');

  const bike = createBike(colors, environment.texture);
  if (cameraView === 'exploded') {
    bike.setExplode(EXPLODE_CONFIG.previewAmount);
  }
  scene.add(bike.group);
  await done('model');

  const applyQualityState = (state: QualityState): void => {
    const preset = quality.preset;
    renderer.setPixelRatio(state.dpr);
    lights.applyQuality(preset);
    postFx.applyQuality(preset);
    const current = measure(container);
    renderer.setSize(current.width, current.height, false);
    postFx.setSize(current.width, current.height);
    publishQuality(state);
  };
  applyQualityState(quality.current);

  await renderer.compileAsync(scene, camera);
  await done('shaders');

  postFx.render(0);
  await nextFrame();
  postFx.render(0);
  await done('warmup');

  /* Made from the rest scene, before the drive-in moves it: at scroll 0 it is that scene. */
  const scroll: ScrollScene | null =
    scrollOptions === null
      ? null
      : createScrollScene(
          {
            bike,
            camera,
            target,
            dof: postFx.dof,
            bloom: postFx.bloom,
            element: container,
            ui: { hero: introOptions.ui, ...scrollOptions.ui },
          },
          {
            timeline: scrollOptions.timeline,
            plan: scrollOptions.plan,
            flash: DISASSEMBLY_CONFIG.flash[quality.current.tier],
            orbit: DISASSEMBLY_CONFIG.orbit,
          },
        );

  /* Made after the warm-up, from the rest scene; it ends exactly there. */
  const intro = createIntro(
    {
      bike,
      camera,
      target,
      view: cameraView ?? CAMERA_CONFIG.defaultView,
      lights,
      bloom: postFx.bloom,
      renderer,
      ui: introOptions.ui,
    },
    { plan: introOptions.plan, flash: INTRO_CONFIG.flash[quality.current.tier] },
  );
  const { mode } = introOptions;
  if (mode.kind === 'skip') {
    intro.complete();
  } else {
    intro.seek(mode.kind === 'freeze' ? mode.at : 0);
  }

  /* The scroll scene takes over once the drive-in has ended, from the same rest scene. */
  let introDone = false;
  void intro.finished.then(() => {
    introDone = true;
  });
  const scrollSource = scrollOptions?.source ?? null;

  const loop = new Loop(renderer, (deltaMs, timeMs) => {
    const change = quality.sample(deltaMs);
    if (change !== null) {
      applyQualityState(change);
    }
    scrollSource?.raf(timeMs);
    intro.update(deltaMs);
    if (scroll !== null && scrollSource !== null && introDone) {
      scroll.update(deltaMs, scrollSource.progress);
    }
    postFx.render(deltaMs / 1000);
  });

  const stopResize = observeResize(container, ({ width, height }) => {
    updateCameraAspect(camera, width, height);
    renderer.setSize(width, height, false);
    postFx.setSize(width, height);
    scroll?.resize(width, height);
  });
  const stopDprWatch = observeDevicePixelRatio((dpr) => {
    applyQualityState(quality.setDeviceDpr(dpr));
  });

  return {
    start: () => {
      loop.start();
    },
    stop: () => {
      loop.stop();
    },
    dispose: () => {
      loop.stop();
      intro.dispose();
      scroll?.dispose();
      stopResize();
      stopDprWatch();
      bike.dispose();
      lights.dispose();
      studio.dispose();
      postFx.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
    intro,
    scroll,
    debug: { renderer, scene, camera, target, lights, postFx, quality, bike, applyQualityState },
  };
}
