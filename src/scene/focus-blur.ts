import {
  HalfFloatType,
  NoBlending,
  type PerspectiveCamera,
  ShaderMaterial,
  type Texture,
  Uniform,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { Effect, EffectAttribute, ShaderPass } from 'postprocessing';
import { POSTFX_CONFIG } from '../config/postfx.ts';

/*
 * Depth of field at full resolution. The blur of the scene is a few pixels wide at most
 * (POSTFX_CONFIG.dof.bokehScale), so a blur drawn at half resolution shows its own blocks
 * instead: a part out of focus came out in steps of two pixels. Two steps here:
 *
 * 1. the colour with its signed blur radius in alpha, pixels: negative in front of the focus,
 *    positive behind it. The radius is that of the nearest surface round the pixel: along the
 *    edge of a part a pixel mixes the part and the studio behind it (the smoothed edge) but has
 *    one depth, and with the studio's the blur would wash the edge away. Out of focus the
 *    colour is spread over 3 × 3 pixels, so the taps leave no gaps between them and a small
 *    highlight opens into an even disc;
 * 2. a disc of taps round each pixel. The nearer of the two surfaces decides whether a tap
 *    reaches the pixel: a part in front spreads over what is behind it, and nothing behind
 *    spreads over a sharp part. Highlights weigh more, so they open into discs.
 */

const { highlight: HIGHLIGHT, discRadius: DISC_RADIUS } = POSTFX_CONFIG.dof;
const GOLDEN_ANGLE = 2.39996323;

/** Taps of the disc, even in area, unit radius: [x, y, distance]. */
export function discTaps(count: number): readonly (readonly [number, number, number])[] {
  return Array.from({ length: count }, (_, index) => {
    const distance = Math.sqrt((index + 1) / count);
    const angle = index * GOLDEN_ANGLE;
    return [Math.cos(angle) * distance, Math.sin(angle) * distance, distance] as const;
  });
}

const prepareVertexShader = /* glsl */ `
void main() {
  gl_Position = vec4( position.xy, 1.0, 1.0 );
}
`;

const prepareFragmentShader = /* glsl */ `
#include <packing>
uniform highp sampler2D inputBuffer;
uniform highp sampler2D depthBuffer;
/* From the camera's projection: the offset of its axis on screen and 1 / its scale, x and y. */
uniform vec4 lens;
uniform float cameraNear;
uniform float cameraFar;
uniform float focusDistance;
uniform float focusRange;
uniform float discRadius;

float depthAt( const in ivec2 at, const in ivec2 last ) {
  return texelFetch( depthBuffer, clamp( at, ivec2( 0 ), last ), 0 ).r;
}

void main() {
  ivec2 at = ivec2( gl_FragCoord.xy );
  ivec2 size = textureSize( depthBuffer, 0 );
  ivec2 last = size - 1;
  float depth = min( depthAt( at, last ), min(
    min( depthAt( at + ivec2( 1, 0 ), last ), depthAt( at - ivec2( 1, 0 ), last ) ),
    min( depthAt( at + ivec2( 0, 1 ), last ), depthAt( at - ivec2( 0, 1 ), last ) )
  ) );
  vec2 ray = ( gl_FragCoord.xy / vec2( size ) * 2.0 - 1.0 + lens.xy ) * lens.zw;
  float range = length( vec3( ray, 1.0 ) ) *
    - perspectiveDepthToViewZ( depth, cameraNear, cameraFar );
  float offset = range - focusDistance;
  float blur = smoothstep( 0.0, focusRange, abs( offset ) ) * discRadius;
  vec3 color = texelFetch( inputBuffer, at, 0 ).rgb;
  if ( blur > 1.0 ) {
    vec2 texel = 1.0 / vec2( size );
    vec2 uv = gl_FragCoord.xy * texel;
    vec3 soft = 0.25 * (
      textureLod( inputBuffer, uv + vec2( 0.5, 0.5 ) * texel, 0.0 ).rgb +
      textureLod( inputBuffer, uv + vec2( - 0.5, 0.5 ) * texel, 0.0 ).rgb +
      textureLod( inputBuffer, uv + vec2( 0.5, - 0.5 ) * texel, 0.0 ).rgb +
      textureLod( inputBuffer, uv + vec2( - 0.5, - 0.5 ) * texel, 0.0 ).rgb
    );
    color = mix( color, soft, min( blur - 1.0, 1.0 ) );
  }
  gl_FragColor = vec4( color, offset < 0.0 ? - blur : blur );
}
`;

const tapsGlsl = (count: number): string => {
  const taps = discTaps(count).map((tap) => `vec3( ${tap.map((n) => n.toFixed(5)).join(', ')} )`);
  return `const vec3 TAPS[ ${String(count)} ] = vec3[ ${String(count)} ]( ${taps.join(', ')} );`;
};

const blurFragmentShader = (count: number): string => /* glsl */ `
uniform highp sampler2D prepared;
uniform float discRadius;

${tapsGlsl(count)}

/* A highlight out of focus opens into a disc instead of fading into the dark round it. */
float highlightShare( const in vec3 color ) {
  float brightest = max( color.r, max( color.g, color.b ) );
  return 1.0 + ${HIGHLIGHT.gain.toFixed(4)} * max( brightest - ${HIGHLIGHT.from.toFixed(4)}, 0.0 );
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec4 here = textureLod( prepared, uv, 0.0 );
  float own = abs( here.a );
  float total = highlightShare( here.rgb );
  vec3 sum = here.rgb * total;
  for ( int i = 0; i < ${String(count)}; i ++ ) {
    vec4 there = textureLod( prepared, uv + TAPS[ i ].xy * discRadius * texelSize, 0.0 );
    float reach = there.a > here.a ? own : abs( there.a );
    float share = clamp( reach - TAPS[ i ].z * discRadius + 0.5, 0.0, 1.0 ) *
      min( reach * 2.0, 1.0 ) * highlightShare( there.rgb );
    sum += there.rgb * share;
    total += share;
  }
  outputColor = vec4( sum / total, 1.0 );
}
`;

/** Blurs the scene in front of and behind the focus, which stays on `target`. */
export class FocusBlurEffect extends Effect {
  /** World point in focus. */
  readonly target: Vector3;
  private readonly camera: PerspectiveCamera;
  private readonly prepared: WebGLRenderTarget;
  private readonly preparePass: ShaderPass;
  private readonly eye = new Vector3();
  private readonly lens = new Uniform(new Vector4());
  private readonly depth = new Uniform<Texture | null>(null);
  private readonly near = new Uniform(0);
  private readonly far = new Uniform(0);
  private readonly distance = new Uniform(0);
  private readonly range: Uniform<number>;
  /** Radius of the full blur, pixels of the frame. */
  private readonly disc: Uniform<number>;

  constructor(camera: PerspectiveCamera, target: Vector3) {
    const { focusRange, bokehScale, taps } = POSTFX_CONFIG.dof;
    const prepared = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    prepared.texture.name = 'FocusBlur.Prepared';
    const disc = new Uniform<number>(bokehScale * DISC_RADIUS);
    super('FocusBlurEffect', blurFragmentShader(taps), {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['prepared', new Uniform(prepared.texture)],
        ['discRadius', disc],
      ]),
    });
    this.camera = camera;
    this.target = target;
    this.prepared = prepared;
    this.disc = disc;
    this.range = new Uniform<number>(focusRange);
    this.preparePass = new ShaderPass(
      new ShaderMaterial({
        name: 'focus-blur-prepare',
        uniforms: {
          inputBuffer: new Uniform(null),
          depthBuffer: this.depth,
          lens: this.lens,
          cameraNear: this.near,
          cameraFar: this.far,
          focusDistance: this.distance,
          focusRange: this.range,
          discRadius: disc,
        },
        vertexShader: prepareVertexShader,
        fragmentShader: prepareFragmentShader,
        blending: NoBlending,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
  }

  /** Depth round the focus over which the scene goes fully out of focus, metres. */
  get focusRange(): number {
    return this.range.value;
  }

  set focusRange(value: number) {
    this.range.value = value;
  }

  /** Scale of the full blur: its disc is POSTFX_CONFIG.dof.discRadius pixels at 1. */
  get bokehScale(): number {
    return this.disc.value / DISC_RADIUS;
  }

  set bokehScale(value: number) {
    this.disc.value = value * DISC_RADIUS;
  }

  override setDepthTexture(depthTexture: Texture): void {
    this.depth.value = depthTexture;
  }

  override setSize(width: number, height: number): void {
    this.prepared.setSize(width, height);
  }

  override update(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget): void {
    const { camera } = this;
    const p = camera.projectionMatrix.elements;
    this.lens.value.set(p[8], p[9], 1 / p[0], 1 / p[5]);
    this.near.value = camera.near;
    this.far.value = camera.far;
    this.distance.value = camera.getWorldPosition(this.eye).distanceTo(this.target);
    this.preparePass.render(renderer, inputBuffer, this.prepared);
  }

  override dispose(): void {
    this.preparePass.dispose();
    super.dispose();
  }
}
