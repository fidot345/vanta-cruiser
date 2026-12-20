import GUI from 'lil-gui';
import Stats from 'stats.js';
import { Color } from 'three';
import type { App } from '../app.ts';
import { QUALITY_TIERS, type QualityTier } from '../config/quality.ts';
import { STUDIO_LOOK, studioLookValues } from '../scene/studio-look.ts';
import { SCENE_COLOR_TOKENS, type SceneColorName } from './tokens.ts';

/**
 * Dev-only tooling (stats panel + lil-gui). Loaded through a dynamic import guarded by
 * import.meta.env.DEV, so it never reaches the production bundle.
 */
export function mountDevtools(app: App): () => void {
  const { renderer, lights, postFx, quality, applyQualityState, bike, backdrop } = app.debug;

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

  /*
   * The studio of the page (obsidian or light): the tones as they show on screen (the scene
   * takes their pre-images through AgX, and the shade behind the text follows the main tone),
   * the glow's anchor and size, and the output dithering.
   */
  const root = document.documentElement;
  const tokenOf = (name: SceneColorName): string => SCENE_COLOR_TOKENS[name];
  const studioTones = studioLookValues(STUDIO_LOOK).tones;
  const tones = {
    base: getComputedStyle(root).getPropertyValue(tokenOf(studioTones.base)).trim(),
    glow: getComputedStyle(root).getPropertyValue(tokenOf(studioTones.glow)).trim(),
  };
  const applyTones = (): void => {
    backdrop.setTones(new Color(tones.base), new Color(tones.glow));
    root.style.setProperty(tokenOf(studioTones.base), tones.base);
  };
  const backdropFolder = gui.addFolder('Backdrop');
  backdropFolder.addColor(tones, 'base').name('main tone').onChange(applyTones);
  backdropFolder.addColor(tones, 'glow').name('glow').onChange(applyTones);
  backdropFolder.add(backdrop.effect.anchor, 'x', -3, 3, 0.05).name('glow anchor x');
  backdropFolder.add(backdrop.effect.anchor, 'y', 0, 3, 0.05).name('glow anchor y');
  backdropFolder.add(backdrop.effect.anchor, 'z', -3, 3, 0.05).name('glow anchor z');
  backdropFolder.add(backdrop.effect.radius, 'x', 0.1, 2, 0.01).name('glow half-width');
  backdropFolder.add(backdrop.effect.radius, 'y', 0.1, 2, 0.01).name('glow half-height');
  backdropFolder.add(postFx.output, 'dithering').name('dithering');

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
