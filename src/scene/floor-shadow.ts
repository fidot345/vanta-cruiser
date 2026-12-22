import {
  Color,
  LinearFilter,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  SpotLight,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { LIGHT_STUDIO_CONFIG } from '../config/studio.ts';

/*
 * The soft shadow of the bike on the light studio's flat floor, baked once a frame from the
 * shadow maps the renderer has just drawn: for every texel of a small target in a spot's
 * shadow map space, the share of the floor point under it that the spot sees (where its ray
 * meets the floor, depth compared in a block of taps), then blurred wide like the shadow of a
 * softbox. The floor reads it with one tap per spot. Sampling the shadow map that wide for
 * every pixel of the floor instead missed the texture cache on every tap and cost up to a
 * fifth of the frame on the high tier.
 */

const vertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

/* Share of the floor that the spot sees, a block of taps per texel of the target. */
const litShader = /* glsl */ `
uniform sampler2DShadow shadowMap;
uniform mat4 shadowInverse;
uniform float floorLevel;
uniform float bias;
uniform float tapStep;

varying vec2 vUv;

/* Depth in the spot's shadow map of the floor point its ray through uv meets; past 1, none. */
float floorDepth( vec2 uv ) {
  vec4 near = shadowInverse * vec4( uv, 0.0, 1.0 );
  vec4 far = shadowInverse * vec4( uv, 1.0, 1.0 );
  return ( floorLevel * near.w - near.y ) / ( ( far.y - near.y ) - floorLevel * ( far.w - near.w ) );
}

void main() {
  float lit = 0.0;
  for ( int j = 0; j < TAPS; j ++ ) {
    for ( int i = 0; i < TAPS; i ++ ) {
      vec2 uv = vUv + ( vec2( float( i ), float( j ) ) - 0.5 * float( TAPS - 1 ) ) * tapStep;
      float depth = floorDepth( uv );
      float seen = texture( shadowMap, vec3( uv, depth + bias ) );
      lit += depth >= 0.0 && depth <= 1.0 ? seen : 1.0;
    }
  }
  gl_FragColor = vec4( vec3( lit / float( TAPS * TAPS ) ), 1.0 );
}
`;

/* One direction of a Gaussian blur over the baked share. */
const blurShader = /* glsl */ `
uniform sampler2D source;
uniform vec2 direction;
uniform float sigma;

varying vec2 vUv;

void main() {
  float sum = 0.0;
  float weights = 0.0;
  for ( int k = - BLUR_RADIUS; k <= BLUR_RADIUS; k ++ ) {
    float x = float( k );
    float weight = exp( - 0.5 * x * x / ( sigma * sigma ) );
    sum += weight * texture( source, vUv + direction * x ).r;
    weights += weight;
  }
  gl_FragColor = vec4( vec3( sum / weights ), 1.0 );
}
`;

/** The baked shadow of one spot: the floor's share of its light, and a target to blur in. */
interface Slot {
  baked: WebGLRenderTarget;
  scratch: WebGLRenderTarget;
}

export interface FloorShadow {
  /**
   * The baked share of each shadow-casting spot's light on the floor, in its shadow map's
   * space, in three.js's order of shadow-casting spot lights (the floor shader's index).
   */
  textures: Texture[];
  /**
   * Bakes the shares from the shadow maps of this frame; called right before the floor is
   * drawn (its onBeforeRender), when the renderer has drawn them.
   */
  bake: (renderer: WebGLRenderer, scene: Object3D, floorLevel: number) => void;
  dispose: () => void;
}

/** Spot lights that cast a shadow, in the order three.js gives them to the shaders. */
function shadowSpots(scene: Object3D): SpotLight[] {
  const spots: SpotLight[] = [];
  scene.traverseVisible((object) => {
    if (object instanceof SpotLight && object.castShadow) {
      spots.push(object);
    }
  });
  return spots;
}

export function createFloorShadow(): FloorShadow {
  const { size, taps } = LIGHT_STUDIO_CONFIG.shadow.bake;
  const radius = LIGHT_STUDIO_CONFIG.shadow.softness * size;
  const litUniforms = {
    shadowMap: new Uniform<Texture | null>(null),
    shadowInverse: new Uniform(new Matrix4()),
    floorLevel: new Uniform(0),
    bias: new Uniform(0),
    tapStep: new Uniform(1 / (size * taps)),
  };
  const lit = new ShaderMaterial({
    name: 'light-studio-floor-shadow',
    uniforms: litUniforms,
    defines: { TAPS: taps },
    vertexShader,
    fragmentShader: litShader,
    depthTest: false,
    depthWrite: false,
  });
  const blurUniforms = {
    source: new Uniform<Texture | null>(null),
    direction: new Uniform(new Vector2()),
    sigma: new Uniform(radius / 2),
  };
  const blur = new ShaderMaterial({
    name: 'light-studio-floor-shadow-blur',
    uniforms: blurUniforms,
    defines: { BLUR_RADIUS: Math.ceil(radius) },
    vertexShader,
    fragmentShader: blurShader,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), lit);
  quad.frustumCulled = false;
  const pass = new Scene();
  pass.add(quad);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const slots = new Map<SpotLight, Slot>();
  const white = new Color(1, 1, 1);
  const clearColor = new Color();
  const textures: Texture[] = [];

  const target = (): WebGLRenderTarget =>
    new WebGLRenderTarget(size, size, {
      format: RedFormat,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });

  const draw = (renderer: WebGLRenderer, into: WebGLRenderTarget): void => {
    renderer.setRenderTarget(into);
    renderer.render(pass, camera);
  };

  return {
    textures,
    bake: (renderer, scene, floorLevel) => {
      const spots = shadowSpots(scene);
      const previousTarget = renderer.getRenderTarget();
      const previousAutoClear = renderer.autoClear;
      const previousShadows = renderer.shadowMap.autoUpdate;
      const previousAlpha = renderer.getClearAlpha();
      renderer.getClearColor(clearColor);
      renderer.autoClear = false;
      renderer.shadowMap.autoUpdate = false;
      textures.length = 0;
      for (const spot of spots) {
        let slot = slots.get(spot);
        if (slot === undefined) {
          slot = { baked: target(), scratch: target() };
          slots.set(spot, slot);
        }
        textures.push(slot.baked.texture);
        const map = spot.shadow.map?.depthTexture ?? null;
        if (map === null) {
          renderer.setRenderTarget(slot.baked);
          renderer.setClearColor(white, 1);
          renderer.clear(true, false, false);
          continue;
        }
        quad.material = lit;
        litUniforms.shadowMap.value = map;
        litUniforms.shadowInverse.value.copy(spot.shadow.matrix).invert();
        litUniforms.floorLevel.value = floorLevel;
        litUniforms.bias.value = spot.shadow.bias;
        draw(renderer, slot.baked);
        quad.material = blur;
        blurUniforms.source.value = slot.baked.texture;
        blurUniforms.direction.value.set(1 / size, 0);
        draw(renderer, slot.scratch);
        blurUniforms.source.value = slot.scratch.texture;
        blurUniforms.direction.value.set(0, 1 / size);
        draw(renderer, slot.baked);
      }
      renderer.setClearColor(clearColor, previousAlpha);
      renderer.shadowMap.autoUpdate = previousShadows;
      renderer.autoClear = previousAutoClear;
      renderer.setRenderTarget(previousTarget);
    },
    dispose: () => {
      for (const slot of slots.values()) {
        slot.baked.dispose();
        slot.scratch.dispose();
      }
      slots.clear();
      quad.geometry.dispose();
      lit.dispose();
      blur.dispose();
    },
  };
}
