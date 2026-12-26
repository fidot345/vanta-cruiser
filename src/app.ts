import type { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { createScrollScene, type ScrollScene } from './animation/disassembly.ts';
import { createDriveOut, type DriveOut } from './animation/drive-out.ts';
import { createFinalGuard } from './animation/final-guard.ts';
import { createFinaleChain, type FinaleChain, type FinaleHooks } from './animation/finale.ts';
import { createIntro, type Intro, type IntroMode } from './animation/intro.ts';
import { createStudioReveal, type StudioReveal } from './animation/studio-reveal.ts';
import type { ScrollTimelinePlan } from './animation/timeline.ts';
import { createBike, type Bike } from './bike/bike.ts';
import { BIKE_MATERIAL_IDS } from './bike/materials.ts';
import { CAMERA_CONFIG, type CameraViewId } from './config/camera.ts';
import { DEVICE_CONFIG } from './config/device.ts';
import { DISASSEMBLY_CONFIG, type ScrollPlan } from './config/disassembly.ts';
import type { DriveOutPlan } from './config/drive-out.ts';
import { EXPLODE_CONFIG } from './config/explode.ts';
import { INTRO_CONFIG, type IntroPlan } from './config/intro.ts';
import { LOADER_CONFIG } from './config/loader.ts';
import { POSTFX_CONFIG } from './config/postfx.ts';
import {
  ADAPTIVE_CONFIG,
  QUALITY_PRESETS,
  QUALITY_TIERS,
  type QualityTier,
} from './config/quality.ts';
import type { StudioRevealPlan } from './config/studio.ts';
import { createCamera, updateCameraAspect } from './core/camera.ts';
import { watchContextLoss } from './core/context-loss.ts';
import { Loop } from './core/loop.ts';
import { ProgressTracker } from './core/progress.ts';
import { AdaptiveQuality, type QualityState } from './core/quality.ts';
import { browserStorage, createQualityMemory } from './core/quality-memory.ts';
import { createRenderer } from './core/renderer.ts';
import { measure, observeDevicePixelRatio, observeResize } from './core/resize.ts';
import type { ScrollSource } from './core/scroll.ts';
import { readSceneColors } from './core/tokens.ts';
import { createBackdrop, type Backdrop } from './scene/backdrop.ts';
import { createEdgeWeightScale, weighSceneEdges } from './scene/edge-resolve.ts';
import { createEnvironment } from './scene/environment.ts';
import { createSceneExposure, type SceneExposure } from './scene/exposure.ts';
import { createGlowUniforms } from './scene/glow.ts';
import { createLights, type StudioLights } from './scene/lights.ts';
import { createPostFx, type PostFx } from './scene/postprocessing.ts';
import { createStudio } from './scene/stage.ts';
import { STUDIO_LOOK, studioLookValues } from './scene/studio-look.ts';
import { createStudioMix } from './scene/studio-mix.ts';
import type { FinalUi } from './ui/final.ts';
import type { HeroUi } from './ui/hero.ts';
import type { Callouts } from './ui/labels.ts';
import type { OrbitHint, PartsList } from './ui/progress.ts';
import type { StudioText } from './ui/studio-text.ts';

export interface App {
  start: () => void;
  stop: () => void;
  /** Starts measuring the frame rate for the adaptive quality: the drive-in has started. */
  watchQuality: () => void;
  /**
   * Releases what the scene holds on the GPU (geometry, materials, textures, shadow maps,
   * the passes and the environment map) and stops the loop. The page never calls it: the
   * scene lives as long as the page, and so do the DOM interface and the smoothed scroll,
   * which have nothing to release (decisions.md, session 21).
   */
  dispose: () => void;
  /** Drive-in of the hero scene; at rest from the start for ?view= stills. */
  intro: Intro;
  /** Disassembly, exploded view and reassembly on the scroll; null for stills of the views. */
  scroll: ScrollScene | null;
  /** The ride-off after the reassembly; null without the scroll scene. */
  driveOut: DriveOut | null;
  /** Handles for the dev GUI. */
  readonly debug: {
    renderer: WebGLRenderer;
    exposure: SceneExposure;
    scene: Scene;
    camera: PerspectiveCamera;
    target: Vector3;
    lights: StudioLights;
    backdrop: Backdrop;
    postFx: PostFx;
    quality: AdaptiveQuality;
    bike: Bike;
    applyQualityState: (state: QualityState) => void;
  };
}

export interface AppOptions {
  container: HTMLElement;
  onProgress: (fraction: number) => void;
  /** True once a lost WebGL context has failed to come back; false if it does after all. */
  onStopped: (stopped: boolean) => void;
  /** Locks the quality tier and disables adaptation. */
  qualityOverride: QualityTier | null;
  /** Camera view override; null keeps the hero view. */
  cameraView: CameraViewId | null;
  /** A still of the previews and tests (src/core/page-mode.ts): its film noise held still. */
  still: boolean;
  intro: {
    mode: IntroMode;
    /** The full drive-in or its reduced-motion variant (INTRO_CONFIG). */
    plan: IntroPlan;
    /**
     * How the obsidian studio of the drive-in turns into the light one after it; null while the
     * light studio is off (LIGHT_STUDIO_CONFIG.enabled).
     */
    reveal: { plan: StudioRevealPlan; text: StudioText } | null;
    /** Hero text the drive-in reveals; null for ?view= stills. */
    ui: HeroUi | null;
  };
  /** The scroll scene of stage 5; null for stills of the views and of the drive-in. */
  scroll: {
    timeline: ScrollTimelinePlan;
    plan: ScrollPlan;
    source: ScrollSource;
    ui: { callouts: Callouts; parts: PartsList; hint: OrbitHint; final: FinalUi };
    /** The ride-off after the reassembly (the full or the reduced-motion plan). */
    driveOut: DriveOutPlan;
    /** The page's side of the chain at the end of the scroll; null for stills (no chain). */
    finale: FinaleHooks | null;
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
  onStopped,
  qualityOverride,
  cameraView,
  still,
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
  /* The tier this device stepped down to on a recent visit; none under ?quality=. */
  const memory = qualityOverride === null ? createQualityMemory(browserStorage()) : null;
  const remembered = memory?.read(Date.now()) ?? null;
  const quality = new AdaptiveQuality({
    deviceDpr: window.devicePixelRatio,
    initialTier: qualityOverride ?? remembered ?? ADAPTIVE_CONFIG.initialTier,
    locked: qualityOverride !== null,
  });
  renderer.setPixelRatio(quality.current.dpr);
  renderer.setSize(size.width, size.height, false);
  await done('renderer');

  let environment = createEnvironment(renderer, colors, STUDIO_LOOK);
  await done('environment');

  const glow = createGlowUniforms(STUDIO_LOOK);
  const edgeScale = createEdgeWeightScale();
  const studio = createStudio(colors, environment.texture, STUDIO_LOOK, glow, edgeScale);
  const { scene } = studio;
  scene.environment = environment.texture;
  scene.environmentIntensity = environment.intensity;
  const lights = createLights(colors);
  scene.add(lights.group);
  const { camera, target } = createCamera(size.width / size.height, cameraView ?? undefined);
  const backdrop = createBackdrop(studio, camera, colors, STUDIO_LOOK, glow, edgeScale);
  const exposure = createSceneExposure(renderer, studioLookValues(STUDIO_LOOK).exposure);
  const postFx = createPostFx(renderer, scene, camera, target, size, {
    still,
    look: STUDIO_LOOK,
  });
  await done('scene');

  const bike = createBike(colors, environment.texture);
  if (cameraView === 'exploded') {
    bike.setExplode(EXPLODE_CONFIG.previewAmount);
  }
  if (STUDIO_LOOK === 'light') {
    /*
     * The fog is there for the drive-in: for its dark floor, and for the lamp, whose flash it
     * dims from afar. The rest of the bike looks the same without it, and the scene at rest does
     * not pay for it in every shader.
     */
    for (const id of BIKE_MATERIAL_IDS) {
      bike.materials[id].fog = id === 'led';
    }
  }
  scene.add(bike.group);
  weighSceneEdges(scene, edgeScale, glow);
  await done('model');

  /* The light studio at a share of the change from the obsidian one of the drive-in. */
  const mixStudio = createStudioMix({
    colors,
    studio,
    backdrop,
    environment: () => environment,
    exposure,
    bloom: postFx.bloom,
    vignette: postFx.vignette,
  });
  let reveal: StudioReveal | null = null;
  if (introOptions.reveal !== null) {
    const { plan, text } = introOptions.reveal;
    reveal = createStudioReveal(plan, (amount) => {
      mixStudio(amount);
      text.set(amount);
    });
    /* Half-way for the frames under the loader: what either studio draws is in them. */
    mixStudio(0.5);
  }

  let publishedTier: QualityTier = quality.current.tier;
  const applyQualityState = (state: QualityState): void => {
    publishedTier = state.tier;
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
  /*
   * The tiers the adaptive quality can still step down to, drawn once under the loader. A
   * step down otherwise compiles shaders in the middle of the scene, on a machine already
   * short of time: the ambient occlusion of medium (its denoise and half-resolution passes)
   * and, for low without the top light's shadow, a program for every material. three.js
   * keeps a material's programs for good, and the browser keeps compiled shaders, so the
   * switch later finds them ready. Nothing of it shows: the loader covers the canvas.
   */
  if (qualityOverride === null) {
    for (const tier of QUALITY_TIERS.slice(QUALITY_TIERS.indexOf(quality.current.tier) + 1)) {
      lights.applyQuality(QUALITY_PRESETS[tier]);
      postFx.applyQuality(QUALITY_PRESETS[tier]);
      await renderer.compileAsync(scene, camera);
      postFx.render(0);
    }
    applyQualityState(quality.current);
  }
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
            dimmed: {
              lights: lights.spots,
              reflective: [
                ...BIKE_MATERIAL_IDS.map((id) => bike.materials[id]),
                ...studio.reflective,
              ],
            },
            element: container,
            ui: { hero: introOptions.ui, ...scrollOptions.ui },
          },
          {
            timeline: scrollOptions.timeline,
            plan: scrollOptions.plan,
            /* The tier the adaptive quality is at now, which can drop after the start. */
            flash: () => DISASSEMBLY_CONFIG.flash[quality.current.tier],
            orbit: DISASSEMBLY_CONFIG.orbit,
            finalLight: DISASSEMBLY_CONFIG.finalLight,
          },
        );

  /* Made from the rest scene too, which is where the reassembly ends. */
  const driveOut: DriveOut | null =
    scrollOptions === null
      ? null
      : createDriveOut(
          {
            bike,
            camera,
            target,
            view: cameraView ?? CAMERA_CONFIG.defaultView,
            exposure,
          },
          scrollOptions.driveOut,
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
      exposure,
      ui: introOptions.ui,
    },
    {
      plan: introOptions.plan,
      flash: () => INTRO_CONFIG.flash[quality.current.tier],
    },
  );
  const { mode } = introOptions;
  if (mode.kind === 'skip') {
    intro.complete();
    reveal?.complete();
  } else {
    const at = mode.kind === 'freeze' ? mode.at : 0;
    intro.seek(at);
    /* A still past the drive-in: the studio on its way to the light one. */
    reveal?.seek(at - intro.duration);
  }

  /*
   * The scroll scene takes over once the drive-in has ended, from the same rest scene, and the
   * studio starts to turn light.
   */
  let introDone = false;
  void intro.finished.then(() => {
    introDone = true;
    if (mode.kind === 'play') {
      reveal?.play();
    }
  });
  const scrollSource = scrollOptions?.source ?? null;
  const finale = scrollOptions?.finale ?? null;
  /* The final screen cannot be skipped on the way to the ride-off. */
  const finalGuard =
    scrollOptions === null || finale === null
      ? null
      : createFinalGuard(scrollOptions.timeline, {
          minShownMs: DISASSEMBLY_CONFIG.finalMinShownMs,
          maxFrameMs: DISASSEMBLY_CONFIG.maxFrameStepMs,
        });

  /*
   * End of the scroll: the bike rides off, then the drive-in plays again from black, in the
   * obsidian studio, which turns light again after it. The scroll scene stands still
   * meanwhile; once the page is back at the top it shows the hero, the very scene the drive-in
   * ends on.
   */
  const driveInAgain = async (): Promise<void> => {
    reveal?.reset();
    await intro.replay();
    reveal?.play();
  };
  const finaleChain: FinaleChain | null =
    finale === null || driveOut === null
      ? null
      : createFinaleChain(
          { rideOff: () => driveOut.play(), driveIn: driveInAgain },
          finale,
          (error: unknown) => {
            console.error(error);
          },
        );

  const loop = new Loop(renderer, (deltaMs, timeMs) => {
    const change = quality.sample(deltaMs);
    if (change !== null) {
      /* Only a step down changes the tier: remember it for the next visits. */
      if (change.tier !== publishedTier) {
        memory?.write(change.tier, Date.now());
      }
      applyQualityState(change);
    }
    scrollSource?.raf(timeMs);
    intro.update(deltaMs);
    reveal?.update(deltaMs);
    if (scroll !== null && scrollSource !== null && introDone && finaleChain?.running !== true) {
      scroll.update(deltaMs, scrollSource.progress);
      if (finaleChain !== null && finalGuard !== null) {
        const verdict = finalGuard.update(deltaMs, scroll.time, scroll.phase);
        if (verdict === 'driveOut') {
          finalGuard.reset();
          void finaleChain.run();
        } else if (verdict === 'backToFinal') {
          scrollSource.scrollTo(finalGuard.holdProgress, { lock: true });
        }
      }
    }
    driveOut?.update(deltaMs);
    postFx.render(deltaMs / 1000);
  });

  /*
   * The loop runs while the page wants it (start / stop: the desktop-only notice) and the
   * WebGL context is there. A lost context (a driver reset, a GPU switch, video memory
   * running out) stops it; three.js keeps the context restorable and re-creates its GPU
   * objects from the scene on the next frames, but not what was only ever drawn once: the
   * studio environment, rendered into a texture through PMREM. It is made again here and
   * given back to the scene and to every surface that reflects it. A context that stays away
   * is reported to the page, which says so (src/core/context-loss.ts).
   */
  let wanted = false;
  let contextLost = false;
  const syncLoop = (): void => {
    if (wanted && !contextLost) {
      loop.start();
    } else {
      loop.stop();
    }
  };
  const reflective = [...BIKE_MATERIAL_IDS.map((id) => bike.materials[id]), ...studio.reflective];
  const onContextLost = (): void => {
    contextLost = true;
    syncLoop();
    /* Its texture went with the context; freed now, while GL calls are no-ops. */
    environment.dispose();
  };
  const onContextRestored = (): void => {
    const lost = environment.texture;
    environment = createEnvironment(renderer, colors, STUDIO_LOOK);
    scene.environment = environment.texture;
    for (const material of reflective) {
      if (material.envMap === lost) {
        material.envMap = environment.texture;
      }
    }
    if (reveal !== null) {
      mixStudio(reveal.amount);
    }
    contextLost = false;
    syncLoop();
  };
  const stopContextWatch = watchContextLoss(
    renderer.domElement,
    () => renderer.getContext().isContextLost(),
    DEVICE_CONFIG.contextRestoreMs,
    { onLost: onContextLost, onRestored: onContextRestored, onStopped },
  );

  /*
   * The camera and the callouts follow the new size at once; the drawing buffers (the canvas
   * and every pass of the composer) once the size has held for a moment: dragging the edge
   * of the window would otherwise reallocate them all on every frame. Meanwhile the browser
   * stretches the canvas, and the new aspect of the camera keeps the bike in proportion.
   */
  let settle = 0;
  const stopResize = observeResize(container, ({ width, height }) => {
    updateCameraAspect(camera, width, height);
    scroll?.resize(width, height);
    window.clearTimeout(settle);
    settle = window.setTimeout(() => {
      renderer.setSize(width, height, false);
      postFx.setSize(width, height);
    }, POSTFX_CONFIG.resizeSettleMs);
  });
  const stopDprWatch = observeDevicePixelRatio((dpr) => {
    applyQualityState(quality.setDeviceDpr(dpr));
    /* The text of the callouts takes another size when the page is zoomed. */
    const current = measure(container);
    scroll?.resize(current.width, current.height);
  });

  return {
    start: () => {
      wanted = true;
      syncLoop();
    },
    stop: () => {
      wanted = false;
      syncLoop();
    },
    watchQuality: () => {
      quality.watch();
    },
    dispose: () => {
      wanted = false;
      loop.stop();
      window.clearTimeout(settle);
      stopContextWatch();
      intro.dispose();
      driveOut?.dispose();
      scroll?.dispose();
      stopResize();
      stopDprWatch();
      bike.dispose();
      lights.dispose();
      backdrop.dispose();
      studio.dispose();
      postFx.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
    intro,
    scroll,
    driveOut,
    debug: {
      renderer,
      exposure,
      scene,
      camera,
      target,
      lights,
      backdrop,
      postFx,
      quality,
      bike,
      applyQualityState,
    },
  };
}
