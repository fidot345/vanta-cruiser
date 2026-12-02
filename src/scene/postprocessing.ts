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
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import type { QualityPreset } from '../config/quality.ts';

export interface PostFx {
  composer: EffectComposer;
  ao: N8AOPostPass;
  bloom: BloomEffect;
  dof: DepthOfFieldEffect;
  applyQuality: (preset: QualityPreset) => void;
  setSize: (width: number, height: number) => void;
  render: (deltaSeconds: number) => void;
  dispose: () => void;
}

/**
 * Chain: scene → N8AO → depth of field → bloom + AgX tone mapping + vignette + film noise.
 * DOF is a convolution effect, so it gets its own EffectPass; the rest merge into one shader.
 */
export function createPostFx(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  focusTarget: Vector3,
  size: { width: number; height: number },
): PostFx {
  const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType });
  composer.addPass(new RenderPass(scene, camera));

  const ao = new N8AOPostPass(scene, camera, size.width, size.height);
  ao.configuration.aoRadius = POSTFX_CONFIG.ao.radius;
  ao.configuration.distanceFalloff = POSTFX_CONFIG.ao.distanceFalloff;
  ao.configuration.intensity = POSTFX_CONFIG.ao.intensity;
  ao.autosetGamma = false;
  ao.configuration.gammaCorrection = false;
  composer.addPass(ao);

  const dof = new DepthOfFieldEffect(camera, {
    focusRange: POSTFX_CONFIG.dof.focusRange,
    bokehScale: POSTFX_CONFIG.dof.bokehScale,
    resolutionScale: POSTFX_CONFIG.dof.resolutionScale,
  });
  dof.target = focusTarget;
  const dofPass = new EffectPass(camera, dof);
  composer.addPass(dofPass);

  const bloom = new BloomEffect({
    mipmapBlur: true,
    luminanceThreshold: POSTFX_CONFIG.bloom.luminanceThreshold,
    luminanceSmoothing: POSTFX_CONFIG.bloom.luminanceSmoothing,
    intensity: POSTFX_CONFIG.bloom.intensity,
    radius: POSTFX_CONFIG.bloom.radius,
    levels: POSTFX_CONFIG.bloom.levels,
  });
  const toneMapping = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  /* The AgX shader reads the renderer's exposure; the scene materials are not tone mapped. */
  renderer.toneMappingExposure = POSTFX_CONFIG.toneMapping.exposure;
  const vignette = new VignetteEffect({
    offset: POSTFX_CONFIG.vignette.offset,
    darkness: POSTFX_CONFIG.vignette.darkness,
  });
  const noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
  noise.blendMode.opacity.value = POSTFX_CONFIG.noise.opacity;
  composer.addPass(new EffectPass(camera, bloom, toneMapping, vignette, noise));

  const applyQuality = (preset: QualityPreset): void => {
    composer.multisampling = preset.multisampling;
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
    applyQuality,
    setSize: (width, height) => {
      composer.setSize(width, height, false);
    },
    render: (deltaSeconds) => {
      composer.render(deltaSeconds);
    },
    dispose: () => {
      composer.dispose();
    },
  };
}
