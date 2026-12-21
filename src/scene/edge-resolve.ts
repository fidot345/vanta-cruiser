import {
  CustomBlending,
  DstAlphaFactor,
  Mesh,
  MeshStandardMaterial,
  OneFactor,
  Uniform,
  ZeroFactor,
  type Color,
  type Material,
  type Object3D,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { Effect } from 'postprocessing';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { glowGlsl, type GlowUniforms } from './glow.ts';

/*
 * Smooth edges in a linear HDR scene. MSAA averages the samples of a pixel before the tone
 * mapping: with the light studio about a hundred times brighter than the black lacquer, a pixel
 * half covered by a part averages to a light grey that AgX shows as almost the studio itself,
 * and the edge steps like one without any anti-aliasing. So every sample is written weighed by
 * its tone, about w = 1 / (brightest channel + knee), as (rgb · w, w): the average of the samples is
 * then a weighed one, and the first pass divides the weight out again (EdgeResolveEffect). A
 * pixel covered by one surface comes out exactly as it was; only the mix at an edge changes,
 * to an even step between the two tones on screen. The passes after it see plain linear light.
 * Far above what the screen shows (the lamp, a hard highlight) the weight comes back up, so the
 * light of a highlight smaller than a pixel still reaches the bloom.
 *
 * The background is cleared in its plain tone with an alpha of 1, so all weights are scaled for
 * its own weight to be 1.
 */

/** Scale of the weights: one over the background's own, so that it weighs 1. */
export type EdgeWeightScale = Uniform<number>;

const { knee: KNEE, highlight: HIGHLIGHT } = POSTFX_CONFIG.edgeResolve;

/** Weight of a sample by its brightest channel, before the scale; the shader's twin. */
export function edgeWeight(brightest: number): number {
  return 1 / (brightest / (1 + (brightest / HIGHLIGHT) ** 2) + KNEE);
}

/** Declares what `edgeWeightGlsl` reads. */
export const edgeWeightParsGlsl = /* glsl */ `
uniform float edgeWeightScale;

float edgeWeight( const in vec3 color ) {
  float brightest = max( color.r, max( color.g, color.b ) );
  float over = brightest / ${HIGHLIGHT.toFixed(4)};
  return edgeWeightScale / ( brightest / ( 1.0 + over * over ) + ${KNEE.toFixed(4)} );
}
`;

/** Last lines of a scene shader: the opaque colour in gl_FragColor, weighed by its tone. */
export const edgeWeightGlsl = /* glsl */ `
  gl_FragColor = vec4( gl_FragColor.rgb, 1.0 ) * edgeWeight( gl_FragColor.rgb );
`;

export function createEdgeWeightScale(): EdgeWeightScale {
  return new Uniform(1);
}

/** The scale at which a background of this tone, linear scene light, weighs 1. */
export function edgeWeightScaleFor(background: Color): number {
  return 1 / edgeWeight(Math.max(background.r, background.g, background.b));
}

const LAST_CHUNK = '#include <dithering_fragment>';

/**
 * Makes the lit materials of a scene write weighed samples. In a scene with fog they also take
 * the glow behind the bike at the fog's share, like the backdrop the fog carries them into.
 * An additive material (the headlight glass) keeps the weight of what is behind it and adds
 * its light at that weight, so the sum stays the plain sum. Shader materials of the scene
 * (the light floor, the backdrop) end with `edgeWeightGlsl` themselves.
 */
export function weighSceneEdges(root: Object3D, scale: EdgeWeightScale, glow: GlowUniforms): void {
  const onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
    if (!shader.fragmentShader.includes(LAST_CHUNK)) {
      throw new Error(`No ${LAST_CHUNK} in ${shader.shaderName}`);
    }
    Object.assign(shader.uniforms, {
      edgeWeightScale: scale,
      glowLift: glow.lift,
      glowCentre: glow.centre,
      glowRadius: glow.radius,
      glowFrame: glow.frame,
    });
    shader.fragmentShader = `${edgeWeightParsGlsl}
#ifdef USE_FOG
uniform vec2 glowFrame;
${glowGlsl}
#endif
${shader.fragmentShader.replace(
  LAST_CHUNK,
  `${LAST_CHUNK}
#ifdef USE_FOG
  gl_FragColor.rgb += fogFactor *
    backdropGlow( gl_FragCoord.xy / glowFrame, glowFrame.x / glowFrame.y );
#endif
${edgeWeightGlsl}`,
)}`;
  };
  const weighed = new Set<Material>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) {
      return;
    }
    const own: unknown = object.material;
    for (const material of Array.isArray(own) ? own : [own]) {
      if (!(material instanceof MeshStandardMaterial) || weighed.has(material)) {
        continue;
      }
      weighed.add(material);
      if (material.transparent) {
        material.blending = CustomBlending;
        material.blendSrc = DstAlphaFactor;
        material.blendDst = OneFactor;
        material.blendDstAlpha = OneFactor;
        /*
         * The ambient occlusion draws the see-through parts once more, over nothing (it takes
         * the background away), and reads their own alpha as the mask it leaves them out by.
         */
        material.onBeforeRender = (_renderer, scene) => {
          material.blendSrcAlpha = scene.background === null ? OneFactor : ZeroFactor;
        };
      } else {
        material.onBeforeCompile = onBeforeCompile;
      }
      material.needsUpdate = true;
    }
  });
}

/** The first effect after the scene: divides the weights out, back to plain linear light. */
export class EdgeResolveEffect extends Effect {
  constructor() {
    super(
      'EdgeResolveEffect',
      /* glsl */ `
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = vec4(inputColor.rgb / inputColor.a, 1.0);
}
`,
    );
  }
}
