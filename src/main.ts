import './styles/tokens.css';
import './styles/base.css';
import { DEVICE_CONFIG } from './config/device.ts';
import {
  isDesktopCapable,
  isTouchOnly,
  readDeviceSignals,
  readWebGL2Support,
  REDUCED_MOTION,
} from './core/device.ts';
import { setPageState } from './core/page-state.ts';
import { COPY } from './data/copy.ts';
import { createLoader } from './ui/loader.ts';
import { createGate } from './ui/mobile-gate.ts';

/**
 * The entry: it checks the device before anything heavy is fetched. The scene (three.js, the
 * post-processing, GSAP, Lenis and the model) is a chunk of its own, src/boot.ts, imported
 * only on a desktop whose graphics card draws WebGL 2: phones, touch-only screens and narrow
 * windows get the notice without downloading it.
 */

/** Resolves once the window is wide enough for the scene: a desktop window made wider. */
function whenDesktopCapable(): Promise<void> {
  return new Promise((resolve) => {
    const check = (): void => {
      if (isDesktopCapable(readDeviceSignals())) {
        window.removeEventListener('resize', check);
        resolve();
      }
    };
    window.addEventListener('resize', check);
  });
}

/**
 * `container` takes the scene's canvas; `ui`, next to it in <main>, the notices, the loader
 * and the text over the scene. Not inside the container: it listens for the drag orbit.
 */
async function start(container: HTMLElement, ui: HTMLElement): Promise<void> {
  const signals = readDeviceSignals();
  if (isTouchOnly(signals)) {
    createGate(ui, COPY.gate, DEVICE_CONFIG.stillFrame).show();
    setPageState('gated');
    return;
  }
  /*
   * A desktop window below the breakpoint waits behind the notice until it is made wider; the
   * same notice covers the paused scene whenever the window is narrowed later (src/boot.ts).
   */
  const gate = createGate(ui, COPY.narrowWindow, DEVICE_CONFIG.stillFrame);
  if (!isDesktopCapable(signals)) {
    gate.show();
    setPageState('gated');
    await whenDesktopCapable();
    gate.hide();
  }

  /* Drawn without a graphics card, the scene would be a slide show: the same notice. */
  if (readWebGL2Support() !== 'hardware') {
    createGate(ui, COPY.webglUnavailable).show();
    setPageState('no-webgl');
    return;
  }

  /*
   * The loader and the scene read the motion setting once, as they are made: turned on or off
   * in the system while the page is open, it would leave the CSS and the scroll on the new
   * setting and the scene on the old one. The page starts again on the new setting instead.
   */
  window.matchMedia(REDUCED_MOTION).addEventListener('change', () => {
    window.location.reload();
  });

  setPageState('loading');
  const loader = createLoader(ui);
  try {
    const { boot } = await import('./boot.ts');
    await boot({ container, ui, gate, loader });
  } catch (error: unknown) {
    /* A failed download, shader or start: a notice instead of a loader that never ends. */
    loader.dispose();
    createGate(ui, COPY.loadError).show();
    setPageState('error');
    console.error(error);
  }
}

const container = document.getElementById('stage');
const ui = document.getElementById('ui');
if (container === null || ui === null) {
  throw new Error('#stage or #ui is missing from index.html');
}

start(container, ui).catch((error: unknown) => {
  setPageState('error');
  console.error(error);
});
