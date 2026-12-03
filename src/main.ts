import './styles/tokens.css';
import './styles/base.css';
import { parseIntroMode } from './animation/intro.ts';
import { createApp, type App } from './app.ts';
import { INTRO_CONFIG } from './config/intro.ts';
import { SCROLL_CONFIG } from './config/scroll.ts';
import { parseCameraView } from './core/camera.ts';
import { isDesktopCapable, isWebGL2Available, readDeviceSignals } from './core/device.ts';
import { parseQualityOverride } from './core/quality.ts';
import { createScrollLock, createScrollTrack, resetScroll } from './core/scroll.ts';
import { COPY } from './data/copy.ts';
import { createHeroUi } from './ui/hero.ts';
import { createLoader } from './ui/loader.ts';
import { createGate } from './ui/mobile-gate.ts';

/** `intro`: the drive-in plays with the scroll locked; `ready`: the scroll is free. */
type AppState = 'booting' | 'gated' | 'no-webgl' | 'loading' | 'intro' | 'ready' | 'error';

function setState(state: AppState): void {
  document.documentElement.dataset.state = state;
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
  const introMode = parseIntroMode(search, cameraView);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const plan = reducedMotion ? INTRO_CONFIG.reduced : INTRO_CONFIG.full;
  createScrollTrack(document.body, SCROLL_CONFIG.trackScreens);
  const hero =
    introMode.kind === 'skip'
      ? null
      : createHeroUi(document.body, COPY.hero, {
          slideRem: plan.ui.slideRem,
          pulse: plan.ui.hintPulse ? INTRO_CONFIG.hintPulse : null,
        });

  const loader = createLoader(document.body);
  const app: App = await createApp({
    container,
    onProgress: loader.setProgress,
    qualityOverride: parseQualityOverride(search),
    cameraView,
    intro: { mode: introMode, plan, ui: hero },
  });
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
  /* A frozen drive-in is a still for previews; its scroll stays locked. */
  if (introMode.kind !== 'freeze') {
    scroll.unlock();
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
