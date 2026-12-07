import './styles/tokens.css';
import './styles/base.css';
import { DEVICE_CONFIG } from './config/device.ts';
import {
  isDesktopCapable,
  isTouchOnly,
  isWebGL2Available,
  readDeviceSignals,
  REDUCED_MOTION,
} from './core/device.ts';
import { setPageState } from './core/page-state.ts';
import { COPY } from './data/copy.ts';
import { createLoader } from './ui/loader.ts';
import { createGate } from './ui/mobile-gate.ts';

/**
 * The entry: it checks the device before anything heavy is fetched. The scene (three.js, the
 * post-processing, GSAP, Lenis and the model) is a chunk of its own, src/boot.ts, imported
 * only on a desktop with WebGL 2: phones, touch-only screens and narrow windows get the
 * notice without downloading it.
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

async function start(container: HTMLElement): Promise<void> {
  const signals = readDeviceSignals();
  if (isTouchOnly(signals)) {
    createGate(document.body, COPY.gate, DEVICE_CONFIG.stillFrame).show();
    setPageState('gated');
    return;
  }
  /*
   * A desktop window below the breakpoint waits behind the notice until it is made wider; the
   * same notice covers the paused scene whenever the window is narrowed later (src/boot.ts).
   */
  const gate = createGate(document.body, COPY.narrowWindow, DEVICE_CONFIG.stillFrame);
  if (!isDesktopCapable(signals)) {
    gate.show();
    setPageState('gated');
    await whenDesktopCapable();
    gate.hide();
  }

  if (!isWebGL2Available()) {
    createGate(document.body, COPY.webglUnavailable).show();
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
  const loader = createLoader(document.body);
  try {
    const { boot } = await import('./boot.ts');
    await boot({ container, gate, loader });
  } catch (error: unknown) {
    /* A failed download, shader or start: a notice instead of a loader that never ends. */
    loader.dispose();
    createGate(document.body, COPY.loadError).show();
    setPageState('error');
    console.error(error);
  }
}

const container = document.getElementById('stage');
if (container === null) {
  throw new Error('#stage container is missing from index.html');
}

start(container).catch((error: unknown) => {
  setPageState('error');
  console.error(error);
});
