import {
  Color,
  ShaderMaterial,
  Uniform,
  UniformsLib,
  UniformsUtils,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { LIGHT_STUDIO_CONFIG } from '../config/studio.ts';
import { edgeWeightGlsl, edgeWeightParsGlsl, type EdgeWeightScale } from './edge-resolve.ts';
import { createFloorShadow } from './floor-shadow.ts';
import { glowGlsl, type GlowUniforms } from './glow.ts';

/*
 * The floor of the light studio: the backdrop itself laid on the ground. Unlit, it shows at
 * each pixel the tone the backdrop shows there (the main tone plus the glow behind the bike,
 * src/scene/backdrop.ts), so it meets the backdrop without a horizon at any distance and in
 * any light. Towards the camera it greys a little, so the bike reads as standing on it: by the
 * angle below the horizon, from nothing at the horizon itself. Only the shadows of the lights
 * that cast them take more of it away, blurred wide like the shadow of a softbox (baked once a
 * frame, src/scene/floor-shadow.ts); over the glow's depths the floor turns into the backdrop,
 * its glow out of the shadow's reach.
 */

const vertexShader = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>

varying vec4 vClip;
varying vec3 vViewPosition;
varying vec3 vNormal;
varying float vAspect;

void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  vClip = gl_Position;
  vViewPosition = -mvPosition.xyz;
  vNormal = normalize( transformedNormal );
  vAspect = projectionMatrix[1][1] / projectionMatrix[0][0];
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 studioBase;
uniform float fogNear;
uniform float fogFar;
uniform float shadeStrength;
uniform float shadeSlope;
uniform float shadowStrength;
${glowGlsl}
${edgeWeightParsGlsl}
#include <common>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>

varying vec4 vClip;
varying vec3 vViewPosition;
varying vec3 vNormal;
varying float vAspect;

/* Rec. 709 luma weights: how bright a light's colour is. */
const vec3 LUMA = vec3( 0.2126, 0.7152, 0.0722 );

#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0

  /* The floor's share of each shadow-casting spot's light, baked in its shadow map's space. */
  uniform sampler2D floorShadows[ NUM_SPOT_LIGHT_SHADOWS ];

  /* Share of a spot's light that reaches the floor here: 1 outside its shadow map. */
  float bakedLight( sampler2D baked, vec4 coord ) {
    vec2 at = coord.xy / coord.w;
    float lit = textureLod( baked, at, 0.0 ).r;
    return all( greaterThanEqual( at, vec2( 0.0 ) ) ) && all( lessThanEqual( at, vec2( 1.0 ) ) ) ? lit : 1.0;
  }

#endif

/*
 * Share of the light of the shadow-casting spots that reaches the floor here, 0…1: each
 * spot's shadow weighed by the light it sheds on this point, so a shadow fades out with its
 * light towards the edge of the cone instead of ending at the edge of its shadow map. Where
 * none of them shines, the floor is the studio's tone. Shadow-casting spots come first in
 * three.js's spot lights, so index i is the same light in both arrays.
 */
float floorLight() {
  #if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
    vec3 position = - vViewPosition;
    vec3 normal = normalize( vNormal );
    float shed = 0.0;
    float lit = 0.0;
    float light;
    IncidentLight incident;
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
      getSpotLightInfo( spotLights[ i ], position, incident );
      light = dot( incident.color, LUMA ) * saturate( dot( normal, incident.direction ) );
      shed += light;
      lit += light * bakedLight( floorShadows[ i ], vSpotLightCoord[ i ] );
    }
    #pragma unroll_loop_end
    return receiveShadow && shed > 0.0 ? lit / shed : 1.0;
  #else
    return getShadowMask();
  #endif
}

void main() {
  vec2 uv = vClip.xy / vClip.w * 0.5 + 0.5;
  vec3 glow = backdropGlow( uv, vAspect );
  float fog = smoothstep( fogNear, fogFar, vViewPosition.z );
  float slope = dot( normalize( vViewPosition ), normalize( vNormal ) );
  float grey = shadeStrength * smoothstep( 0.0, shadeSlope, slope ) * ( 1.0 - fog );
  float shade = ( 1.0 - grey ) * ( 1.0 - shadowStrength * ( 1.0 - floorLight() ) );
  gl_FragColor = vec4( ( studioBase + glow * ( 1.0 - fog ) ) * shade + glow * fog, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${edgeWeightGlsl}
}
`;

/** The light studio's floor material; its main tone comes from the backdrop (setTone). */
export interface LightFloorMaterial {
  material: ShaderMaterial;
  /** Main tone of the studio, linear scene light. */
  base: Color;
  /**
   * Bakes the bike's shadow for this frame (src/scene/floor-shadow.ts): the floor mesh calls
   * it right before it is drawn, with the scene and the floor's height.
   */
  bake: (renderer: WebGLRenderer, scene: Object3D, floorLevel: number) => void;
  /** Frees the shadow's targets; the material goes with the floor's mesh. */
  dispose: () => void;
}

/** The floor of the light studio, sharing the glow's uniforms with the backdrop. */
export function createLightFloorMaterial(
  glow: GlowUniforms,
  edgeScale: EdgeWeightScale,
): LightFloorMaterial {
  const base = new Uniform(new Color());
  const shadow = createFloorShadow();
  const material = new ShaderMaterial({
    name: 'light-studio-floor',
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights),
      studioBase: base,
      glowLift: glow.lift,
      glowCentre: glow.centre,
      glowRadius: glow.radius,
      fogNear: glow.near,
      fogFar: glow.far,
      edgeWeightScale: edgeScale,
      shadeStrength: new Uniform(LIGHT_STUDIO_CONFIG.floor.shade.strength),
      shadeSlope: new Uniform(LIGHT_STUDIO_CONFIG.floor.shade.slope),
      shadowStrength: new Uniform(LIGHT_STUDIO_CONFIG.shadow.strength),
      floorShadows: new Uniform(shadow.textures),
    },
    vertexShader,
    fragmentShader,
    lights: true,
  });
  return {
    material,
    base: base.value,
    bake: shadow.bake,
    dispose: shadow.dispose,
  };
}
