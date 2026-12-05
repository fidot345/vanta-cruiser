import './styles/tokens.css';
import './styles/base.css';
import { parseIntroMode, type IntroMode } from './animation/intro.ts';
import { buildScrollPlan, orbitOfView, type ScrollTimelinePlan } from './animation/timeline.ts';
import { parseDriveOutAt } from './animation/drive-out.ts';
import { createApp, type App, type FinaleHooks } from './app.ts';
import { DISASSEMBLY_CONFIG } from './config/disassembly.ts';
import { DRIVE_OUT_CONFIG } from './config/drive-out.ts';
import { INTRO_CONFIG } from './config/intro.ts';
import { POSTFX_CONFIG } from './config/postfx.ts';
import { SCROLL_CONFIG } from './config/scroll.ts';
import { parseCameraView } from './core/camera.ts';
import { isDesktopCapable, isWebGL2Available, readDeviceSignals } from './core/device.ts';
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
import { createOrbitHint, createPartsList } from './ui/progress.ts';
import { createLoader } from './ui/loader.ts';
import { createRasterPrime } from './ui/raster-prime.ts';
import { createGate } from './ui/mobile-gate.ts';

/**
 * `intro`: the drive-in plays with the scroll locked; `outro`: the bike rides off at the end
 * of the scroll, the scroll locked (the drive-in follows); `ready`: the scroll is free.
 */
type AppState =
  'booting' | 'gated' | 'no-webgl' | 'loading' | 'intro' | 'outro' | 'ready' | 'error';

function setState(state: AppState): void {
  document.documentElement.dataset.state = state;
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

async function boot(container: HTMLElement): Promise<void> {
  const scroll = createScrollLock();
  resetScroll();
  const gate = createGate(document.body, COPY.gate);

  if (!isDesktopCapable(readDeviceSignals())) {
    gate.show();
    setState('gated');
    return;
  }

  if (!isWebGL2Available()) {
    createGate(document.body, COPY.webglUnavailable).show();
    setState('no-webgl');
    return;
  }

  setState('loading');
  const search = window.location.search;
  const cameraView = parseCameraView(search);
  /* ?driveOutAt= is a still of the ride-off: the scroll scene at its end, the bike on its way. */
  const driveOutAt = cameraView === null ? parseDriveOutAt(search) : null;
  /* ?scrollAt= is a still of the scroll scene: the drive-in is skipped, the scene at rest. */
  const scrollAt = cameraView === null ? (driveOutAt === null ? parseScrollAt(search) : 1) : null;
  const introMode: IntroMode =
    scrollAt === null ? parseIntroMode(search, cameraView) : { kind: 'skip' };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
      ? createHeroUi(document.body, COPY.hero, {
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
  let appRef: App | null = null;
  const jumpTo = (id: ObjectId): void => {
    const scene = appRef?.scroll ?? null;
    if (scene !== null && source !== null) {
      source.scrollTo(scene.progressOf(id));
    }
  };
  const scrollUi = source === null ? null : createScrollUi(document.body, scrollTimeline, jumpTo);
  /* What the scroll scene's overlay draws, painted unseen under cover of the loader. */
  const prime = scrollUi === null ? null : createRasterPrime(document.body);

  /* The chain at the end of the scroll; stills of the scroll scene and the ride-off have none. */
  const finale = (smooth: ScrollSource): FinaleHooks => ({
    onDriveOut: () => {
      scroll.lock();
      smooth.stop();
      setState('outro');
    },
    onDriveIn: () => {
      smooth.jump(0);
      setState('intro');
    },
    onDone: () => {
      setState('ready');
      scroll.unlock();
      smooth.start();
    },
  });

  const loader = createLoader(document.body);
  const app: App = await createApp({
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
  appRef = app;
  if (driveOutAt !== null) {
    app.driveOut?.seek(driveOutAt);
  }
  app.start();

  /* A desktop window narrowed below the breakpoint pauses the scene behind the gate. */
  window.addEventListener('resize', () => {
    const capable = isDesktopCapable(readDeviceSignals());
    if (!capable && !gate.visible) {
      gate.show();
      app.stop();
    } else if (capable && gate.visible) {
      gate.hide();
      app.start();
    }
  });

  if (import.meta.env.DEV) {
    const { mountDevtools } = await import('./core/devtools.ts');
    mountDevtools(app);
  }

  await loader.finish();
  if (introMode.kind === 'play') {
    setState('intro');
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
  setState('ready');
}

const container = document.getElementById('stage');
if (container === null) {
  throw new Error('#stage container is missing from index.html');
}

boot(container).catch((error: unknown) => {
  setState('error');
  console.error(error);
});
