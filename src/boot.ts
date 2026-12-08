import { parseIntroMode, type IntroMode } from './animation/intro.ts';
import { buildScrollPlan, orbitOfView, type ScrollTimelinePlan } from './animation/timeline.ts';
import { parseDriveOutAt } from './animation/drive-out.ts';
import { createPageFinaleHooks, type FinaleHooks } from './animation/finale.ts';
import { createApp, type App } from './app.ts';
import { DISASSEMBLY_CONFIG } from './config/disassembly.ts';
import { DRIVE_OUT_CONFIG } from './config/drive-out.ts';
import { INTRO_CONFIG } from './config/intro.ts';
import { POSTFX_CONFIG } from './config/postfx.ts';
import { SCROLL_CONFIG } from './config/scroll.ts';
import { parseCameraView } from './core/camera.ts';
import { isDesktopCapable, readDeviceSignals, REDUCED_MOTION } from './core/device.ts';
import { setPageState } from './core/page-state.ts';
import { parseQualityOverride } from './core/quality.ts';
import {
  createScrollLock,
  createScrollTrack,
  createSmoothScroll,
  frozenScroll,
  parseScrollAt,
  resetScroll,
  type ScrollSource,
} from './core/scroll.ts';
import type { ObjectId } from './bike/object-ids.ts';
import { COPY } from './data/copy.ts';
import { OBJECT_SPECS } from './data/specs.ts';
import { createFinalUi } from './ui/final.ts';
import { createHeroUi } from './ui/hero.ts';
import { createCallouts } from './ui/labels.ts';
import type { Loader } from './ui/loader.ts';
import type { Gate } from './ui/mobile-gate.ts';
import { createOrbitHint, createPartsList } from './ui/progress.ts';
import { createRasterPrime } from './ui/raster-prime.ts';

export interface BootOptions {
  /** Takes the scene's canvas. */
  container: HTMLElement;
  /** Takes the text over the scene: next to the container in <main>, not inside it. */
  ui: HTMLElement;
  /** The desktop-only notice: over the paused scene while the window is too narrow. */
  gate: Gate;
  /** Up since the entry started fetching this chunk. */
  loader: Loader;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** Callouts, the parts list and the orbit hint of the scroll scene, hidden until it runs. */
function createScrollUi(
  parent: HTMLElement,
  timeline: ScrollTimelinePlan,
  onSelect: Parameters<typeof createPartsList>[3],
) {
  const total = timeline.steps.length;
  const callouts = createCallouts(
    parent,
    timeline.steps.map((step) => ({
      id: step.id,
      index: `${pad(step.index + 1)} / ${pad(total)}`,
      layer: COPY.layers[step.layer],
      title: OBJECT_SPECS[step.id].title,
      facts: OBJECT_SPECS[step.id].facts,
    })),
    DISASSEMBLY_CONFIG.callout,
  );
  const parts = createPartsList(
    parent,
    timeline.steps.map((step, index) => ({
      id: step.id,
      number: step.index + 1,
      name: OBJECT_SPECS[step.id].title,
      layerStart: index > 0 && timeline.steps[index - 1]?.layer !== step.layer,
    })),
    COPY.parts,
    onSelect,
  );
  const hint = createOrbitHint(parent, COPY.exploded.hint);
  const final = createFinalUi(parent, COPY.final);
  return { callouts, parts, hint, final };
}

/** Builds and runs the scene on a desktop with WebGL 2 (src/main.ts has checked both). */
export async function boot({ container, ui, gate, loader }: BootOptions): Promise<void> {
  const scroll = createScrollLock();
  resetScroll();

  const search = window.location.search;
  const cameraView = parseCameraView(search);
  /* ?driveOutAt= is a still of the ride-off: the scroll scene at its end, the bike on its way. */
  const driveOutAt = cameraView === null ? parseDriveOutAt(search) : null;
  /* ?scrollAt= is a still of the scroll scene: the drive-in is skipped, the scene at rest. */
  const scrollAt = cameraView === null ? (driveOutAt === null ? parseScrollAt(search) : 1) : null;
  const introMode: IntroMode =
    scrollAt === null ? parseIntroMode(search, cameraView) : { kind: 'skip' };
  const reducedMotion = window.matchMedia(REDUCED_MOTION).matches;
  const plan = reducedMotion ? INTRO_CONFIG.reduced : INTRO_CONFIG.full;
  const scrollPlan = reducedMotion ? DISASSEMBLY_CONFIG.reduced : DISASSEMBLY_CONFIG.full;
  const driveOutPlan = reducedMotion ? DRIVE_OUT_CONFIG.reduced : DRIVE_OUT_CONFIG.full;
  const scrollTimeline = buildScrollPlan({
    plan: scrollPlan,
    hero: orbitOfView(DISASSEMBLY_CONFIG.heroView),
    restFocus: POSTFX_CONFIG.dof,
    overview: DISASSEMBLY_CONFIG.reducedOverview,
  });
  createScrollTrack(document.body, scrollTimeline.duration + SCROLL_CONFIG.viewportScreens);
  const hero =
    cameraView === null
      ? createHeroUi(ui, COPY.hero, {
          slideRem: plan.ui.slideRem,
          pulse: plan.ui.hintPulse ? INTRO_CONFIG.hintPulse : null,
        })
      : null;
  /* Stills of the views and of the drive-in have no scroll scene. */
  let source: ScrollSource | null = null;
  if (cameraView === null && introMode.kind !== 'freeze') {
    source =
      scrollAt === null
        ? createSmoothScroll({ ...SCROLL_CONFIG.lenis, jumpSeconds: SCROLL_CONFIG.jumpSeconds })
        : frozenScroll(scrollAt);
  }
  let app: App | null = null;
  const jumpTo = (id: ObjectId): void => {
    const scene = app?.scroll ?? null;
    if (scene !== null && source !== null) {
      source.scrollTo(scene.progressOf(id));
    }
  };
  const scrollUi = source === null ? null : createScrollUi(ui, scrollTimeline, jumpTo);
  /* What the scroll scene's overlay draws, painted unseen under cover of the loader. */
  const prime = scrollUi === null ? null : createRasterPrime(ui);

  /* The chain at the end of the scroll; stills of the scroll scene and the ride-off have none. */
  const finale = (smooth: ScrollSource): FinaleHooks =>
    createPageFinaleHooks({
      lock: scroll.lock,
      unlock: scroll.unlock,
      scroll: smooth,
      setState: setPageState,
    });

  /*
   * A desktop window narrowed below the breakpoint pauses the scene behind the notice, and
   * made wider again resumes it; from the start of the loading, so a window narrowed while
   * the scene loads gets the notice too and the scene starts once it is wide again.
   */
  window.addEventListener('resize', () => {
    const capable = isDesktopCapable(readDeviceSignals());
    if (!capable && !gate.visible) {
      gate.show();
      app?.stop();
    } else if (capable && gate.visible) {
      gate.hide();
      app?.start();
    }
  });

  app = await createApp({
    container,
    onProgress: loader.setProgress,
    qualityOverride: parseQualityOverride(search),
    cameraView,
    intro: { mode: introMode, plan, ui: hero },
    scroll:
      source === null || scrollUi === null
        ? null
        : {
            timeline: scrollTimeline,
            plan: scrollPlan,
            source,
            ui: scrollUi,
            driveOut: driveOutPlan,
            finale: scrollAt === null ? finale(source) : null,
          },
  });
  prime?.dispose();
  if (driveOutAt !== null) {
    app.driveOut?.seek(driveOutAt);
  }
  if (!gate.visible) {
    app.start();
  }

  if (import.meta.env.DEV) {
    const { mountDevtools } = await import('./core/devtools.ts');
    mountDevtools(app);
  }

  await loader.finish();
  /* Frame times count from the drive-in on, not under the loader (src/core/quality.ts). */
  app.watchQuality();
  if (introMode.kind === 'play') {
    setPageState('intro');
    app.intro.play();
    await Promise.all([app.intro.finished, loader.faded]);
  } else {
    await loader.faded;
  }
  /* Frozen drive-in and scroll scene frames are stills for previews; their scroll stays locked. */
  if (introMode.kind !== 'freeze' && scrollAt === null) {
    scroll.unlock();
    source?.start();
  }
  setPageState('ready');
}
