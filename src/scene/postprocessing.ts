import {
  HalfFloatType,
  type PerspectiveCamera,
  type Scene,
  type Vector3,
  type WebGLRenderer,
} from 'three';
import {
  BlendFunction,
  BloomEffect,
  EffectComposer,
  EffectMaterial,
  EffectPass,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { BACKDROP_CONFIG } from '../config/backdrop.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import type { QualityPreset } from '../config/quality.ts';
import { EdgeResolveEffect } from './edge-resolve.ts';
import { FocusBlurEffect } from './focus-blur.ts';
import { studioLookValues, type StudioLook } from './studio-look.ts';

export interface PostFx {
  composer: EffectComposer;
  ao: N8AOPostPass;
  bloom: BloomEffect;
  dof: FocusBlurEffect;
  /** The last pass, to the screen: bloom, tone mapping, vignette, noise and dithering. */
  output: EffectPass;
  applyQuality: (preset: QualityPreset) => void;
  setSize: (width: number, height: number) => void;
  render: (deltaSeconds: number) => void;
  dispose: () => void;
}

/**
 * Chain: scene → edge resolve → N8AO → depth of field → bloom + AgX tone mapping + vignette
 * + film noise, dithered on output. The scene comes with weighed samples (src/scene/
 * edge-resolve.ts), so the resolve goes first and everything after it sees linear light; the
 * depth of field blurs a frame of its own, so it gets its own EffectPass; the rest merge into
 * one shader. The studio's look sets the exposure, the bloom threshold and
 * the vignette (src/scene/studio-look.ts).
 */
export function createPostFx(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  focusTarget: Vector3,
  size: { width: number; height: number },
  options: { still: boolean; look: StudioLook },
): PostFx {
  const look = studioLookValues(options.look);
  const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType });
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new EffectPass(camera, new EdgeResolveEffect()));

  const ao = new N8AOPostPass(scene, camera, size.width, size.height);
  ao.configuration.aoRadius = POSTFX_CONFIG.ao.radius;
  ao.configuration.distanceFalloff = POSTFX_CONFIG.ao.distanceFalloff;
  ao.configuration.intensity = POSTFX_CONFIG.ao.intensity;
  ao.autosetGamma = false;
  ao.configuration.gammaCorrection = false;
  composer.addPass(ao);

  const dof = new FocusBlurEffect(camera, focusTarget);
  const dofPass = new EffectPass(camera, dof);
  composer.addPass(dofPass);

  const bloom = new BloomEffect({
    mipmapBlur: true,
    luminanceThreshold: look.bloomThreshold,
    luminanceSmoothing: POSTFX_CONFIG.bloom.luminanceSmoothing,
    intensity: POSTFX_CONFIG.bloom.intensity,
    radius: POSTFX_CONFIG.bloom.radius,
    levels: POSTFX_CONFIG.bloom.levels,
  });
  const toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  /* The AgX shader reads the renderer's exposure; the scene materials are not tone mapped. */
  renderer.toneMappingExposure = look.exposure;
  const vignette = new VignetteEffect({
    offset: look.vignette.offset,
    darkness: look.vignette.darkness,
  });
  const noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
  noise.blendMode.opacity.value = POSTFX_CONFIG.noise.opacity;
  const output = new EffectPass(camera, bloom, toneMapping, vignette, noise);
  output.dithering = BACKDROP_CONFIG.dithering;
  composer.addPass(output);
  if (options.still && output.fullscreenMaterial instanceof EffectMaterial) {
    output.fullscreenMaterial.time = POSTFX_CONFIG.noise.stillTime;
  }

  const applyQuality = (preset: QualityPreset): void => {
    composer.multisampling = preset.multisampling;
    /* Only the scene has edges to smooth: the passes over the whole frame write plain buffers. */
    if (composer.outputBuffer.samples !== 0) {
      composer.outputBuffer.samples = 0;
      composer.outputBuffer.dispose();
    }
    if (preset.ao === false) {
      ao.enabled = false;
    } else {
      ao.enabled = true;
      ao.setQualityMode(preset.ao.mode);
      ao.configuration.halfRes = preset.ao.halfRes;
    }
    dofPass.enabled = preset.dof;
  };

  return {
    composer,
    ao,
    bloom,
    dof,
    output,
    applyQuality,
    setSize: (width, height) => {
      composer.setSize(width, height, false);
    },
    /*
     * The film noise follows the passes' time, so it is new in every frame. In a still that
     * time stands (at POSTFX_CONFIG.noise.stillTime): the grain stays as on the live page,
     * and the same still is the same picture. Nothing else in the chain reads it.
     */
    render: (deltaSeconds) => {
      composer.render(options.still ? 0 : deltaSeconds);
    },
    dispose: () => {
      composer.dispose();
    },
  };
}
