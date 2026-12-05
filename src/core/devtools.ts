import GUI from 'lil-gui';
import Stats from 'stats.js';
import type { App } from '../app.ts';
import { QUALITY_TIERS, type QualityTier } from '../config/quality.ts';

/**
 * Dev-only tooling (stats panel + lil-gui). Loaded through a dynamic import guarded by
 * import.meta.env.DEV, so it never reaches the production bundle.
 */
export function mountDevtools(app: App): () => void {
  const { renderer, lights, postFx, quality, applyQualityState, bike } = app.debug;

  const stats = new Stats();
  stats.showPanel(0);
  stats.dom.style.left = 'auto';
  stats.dom.style.right = '0';
  document.body.appendChild(stats.dom);
  const statsLoop = (): void => {
    stats.update();
    frame = requestAnimationFrame(statsLoop);
  };
  let frame = requestAnimationFrame(statsLoop);

  const gui = new GUI({ title: 'Vanta Cruiser · dev' });
  gui.close();

  const qualityState = { tier: quality.current.tier, dpr: quality.current.dpr };
  const qualityFolder = gui.addFolder('Quality');
  qualityFolder.add(qualityState, 'tier', [...QUALITY_TIERS]).onChange((tier: QualityTier) => {
    const next = quality.setTier(tier);
    applyQualityState(next);
    qualityState.dpr = next.dpr;
  });
  qualityFolder.add(qualityState, 'dpr').disable().listen();
  const syncDpr = window.setInterval(() => {
    qualityState.dpr = renderer.getPixelRatio();
    qualityState.tier = quality.current.tier;
  }, 500);

  /* Static exploded view for checking the assembly; no animation (stage 5). */
  const model = { explode: 0 };
  gui
    .addFolder('Model')
    .add(model, 'explode', 0, 1, 0.01)
    .onChange((amount: number) => {
      bike.setExplode(amount);
    });

  const lightFolder = gui.addFolder('Lights');
  lightFolder.add(lights.key, 'intensity', 0, 400, 1).name('key');
  lightFolder.add(lights.top, 'intensity', 0, 400, 1).name('top');
  lightFolder.add(lights.fillRight, 'intensity', 0, 80, 0.1).name('fill right');
  lightFolder.add(lights.fillLeft, 'intensity', 0, 80, 0.1).name('fill left');
  lightFolder.add(lights.kicker, 'intensity', 0, 120, 0.1).name('kicker');
  lightFolder.add(lights.rimRight, 'intensity', 0, 80, 0.1).name('rim right (copper)');
  lightFolder.add(lights.accentLeftRear, 'intensity', 0, 80, 0.1).name('accent left rear');
  lightFolder.add(lights.accentLeftFront, 'intensity', 0, 80, 0.1).name('accent left front');

  const fxFolder = gui.addFolder('Post-processing');
  fxFolder.add(postFx.ao.configuration, 'intensity', 0, 8, 0.01).name('AO intensity');
  fxFolder.add(postFx.ao.configuration, 'aoRadius', 0.05, 2, 0.01).name('AO radius');
  fxFolder.add(postFx.bloom, 'intensity', 0, 4, 0.01).name('bloom');
  fxFolder.add(renderer, 'toneMappingExposure', 0.5, 2.5, 0.01).name('exposure');
  fxFolder.add(postFx.dof, 'bokehScale', 0, 8, 0.01).name('DOF bokeh');

  return () => {
    cancelAnimationFrame(frame);
    window.clearInterval(syncDpr);
    gui.destroy();
    stats.dom.remove();
  };
}
