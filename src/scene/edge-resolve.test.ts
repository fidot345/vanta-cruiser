import {
  Camera,
  Color,
  CustomBlending,
  DstAlphaFactor,
  Group,
  Mesh,
  MeshStandardMaterial,
  OneFactor,
  Scene,
  ShaderLib,
  Texture,
  WebGLRenderer,
  ZeroFactor,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createBike } from '../bike/bike.ts';
import { TEST_COLORS } from '../bike/test-utils.ts';
import { BIKE_MATERIAL_CONFIG } from '../config/bike.ts';
import { INTRO_CONFIG } from '../config/intro.ts';
import { LIGHT_STUDIO_CONFIG } from '../config/studio.ts';
import {
  createEdgeWeightScale,
  edgeWeight,
  edgeWeightGlsl,
  edgeWeightScaleFor,
  weighSceneEdges,
} from './edge-resolve.ts';
import { createGlowUniforms } from './glow.ts';
import { createStudio } from './stage.ts';
import { agxToneMap, sceneColorForDisplay } from './tone-mapping.ts';

const { exposure } = LIGHT_STUDIO_CONFIG;
/** Luma of 255 on screen for a grey of the scene, in the light studio. */
const onScreen = (grey: number): number => {
  const [, shown] = agxToneMap([grey, grey, grey], exposure);
  return new Color(shown, shown, shown).convertLinearToSRGB().g * 255;
};
/** What a pixel shows with a share of its samples on the studio, the rest on a black part. */
const mixed = (part: number, studio: number, share: number, weigh: (v: number) => number) =>
  (studio * weigh(studio) * share + part * weigh(part) * (1 - share)) /
  (weigh(studio) * share + weigh(part) * (1 - share));

describe('edge weights', () => {
  const studio = sceneColorForDisplay(TEST_COLORS.studioGlow, exposure).g;
  const black = 0.004;

  it('lead from a black part to the light studio in even steps on screen', () => {
    const span = onScreen(studio) - onScreen(black);
    const shares = [0.25, 0.5, 0.75];
    const steps = (weigh: (v: number) => number): number[] =>
      [0, ...shares, 1]
        .map((share) => onScreen(mixed(black, studio, share, weigh)))
        .map((value, index, all) => value - (all[index - 1] ?? value))
        .slice(1);
    /* A plain average jumps most of the way on the first sample. */
    expect(Math.max(...steps(() => 1))).toBeGreaterThan(span * 0.7);
    expect(Math.max(...steps(edgeWeight))).toBeLessThan(span * 0.6);
    expect(onScreen(mixed(black, studio, 0.5, edgeWeight))).toBeLessThan(180);
    expect(onScreen(mixed(black, studio, 0.5, () => 1))).toBeGreaterThan(190);
  });

  it('leave a pixel of one surface as it is', () => {
    for (const value of [0, 0.004, 0.5, studio, 8, 5000]) {
      expect(mixed(value, value, 0.5, edgeWeight)).toBeCloseTo(value, 6);
    }
  });

  it('keep the light of the lamp and of the headlight flash for the bloom', () => {
    const peak = INTRO_CONFIG.flash.high.ledPeak * LIGHT_STUDIO_CONFIG.driveIn.flashLedScale;
    expect(mixed(black, peak, 0.25, edgeWeight)).toBeGreaterThan(peak * 0.25 * 0.95);
    /* rgb · weight · scale in a half-float buffer, with room to spare. */
    const scale = edgeWeightScaleFor(new Color(studio, studio, studio));
    expect(peak * edgeWeight(peak) * scale).toBeLessThan(65504 / 2);
    expect(peak).toBeGreaterThan(BIKE_MATERIAL_CONFIG.led.emissiveIntensity);
  });

  it('are scaled for the background to weigh 1, its clear value', () => {
    const tone = new Color(0.6, 0.68, 0.65);
    expect(edgeWeight(0.68) * edgeWeightScaleFor(tone)).toBeCloseTo(1, 9);
  });
});

/** A renderer in name only: these hooks never touch it. */
const RENDERER = Object.create(WebGLRenderer.prototype) as WebGLRenderer;
const flat = (glsl: string): string => glsl.replace(/\s+/g, ' ').trim();

describe('weighSceneEdges', () => {
  const setUp = (look: 'obsidian' | 'light') => {
    const glow = createGlowUniforms(look);
    const scale = createEdgeWeightScale();
    const studio = createStudio(TEST_COLORS, new Texture(), look, glow, scale);
    const bike = createBike(TEST_COLORS);
    studio.scene.add(bike.group);
    weighSceneEdges(studio.scene, scale, glow);
    const materials = new Set<MeshStandardMaterial>();
    studio.scene.traverse((object) => {
      if (object instanceof Mesh && object.material instanceof MeshStandardMaterial) {
        materials.add(object.material);
      }
    });
    return { scale, materials: [...materials], bike };
  };

  it.each(['obsidian', 'light'] as const)(
    'has every opaque surface of the %s studio write weighed samples',
    (look) => {
      const { scale, materials } = setUp(look);
      const opaque = materials.filter((material) => !material.transparent);
      expect(opaque.length).toBeGreaterThan(10);
      for (const material of opaque) {
        const shader = {
          fragmentShader: ShaderLib.physical.fragmentShader,
          uniforms: {},
        } as WebGLProgramParametersWithUniforms;
        material.onBeforeCompile(shader, RENDERER);
        const body = flat(shader.fragmentShader);
        /* After the fog and everything else that sets the colour. */
        expect(body.endsWith(`${flat(edgeWeightGlsl)} }`), material.name).toBe(true);
        expect(shader.uniforms.edgeWeightScale).toBe(scale);
      }
    },
  );

  it('adds the glass at the weight of what is behind it, and masks the occlusion with it', () => {
    const { bike } = setUp('light');
    const { glass } = bike.materials;
    expect(glass.blending).toBe(CustomBlending);
    expect(glass.blendSrc).toBe(DstAlphaFactor);
    expect(glass.blendDst).toBe(OneFactor);
    expect(glass.blendDstAlpha).toBe(OneFactor);
    const draw = (scene: Scene): void => {
      const mesh = new Mesh();
      glass.onBeforeRender(RENDERER, scene, new Camera(), mesh.geometry, mesh, new Group());
    };
    const scene = new Scene();
    scene.background = new Color();
    draw(scene);
    expect(glass.blendSrcAlpha).toBe(ZeroFactor);
    scene.background = null;
    draw(scene);
    expect(glass.blendSrcAlpha).toBe(OneFactor);
  });
});
