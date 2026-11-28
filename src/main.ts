import './styles/tokens.css';
import './styles/base.css';
import { createApp, type App } from './app.ts';
import { parseCameraView } from './core/camera.ts';
import { isDesktopCapable, isWebGL2Available, readDeviceSignals } from './core/device.ts';
import { parseQualityOverride } from './core/quality.ts';
import { COPY } from './data/copy.ts';
import { createLoader } from './ui/loader.ts';
import { createGate } from './ui/mobile-gate.ts';

type AppState = 'booting' | 'gated' | 'no-webgl' | 'loading' | 'ready' | 'error';

function setState(state: AppState): void {
  document.documentElement.dataset.state = state;
}

async function boot(container: HTMLElement): Promise<void> {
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
  const loader = createLoader(document.body);
  const app: App = await createApp({
    container,
    onProgress: loader.setProgress,
    qualityOverride: parseQualityOverride(window.location.search),
    cameraView: parseCameraView(window.location.search),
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
