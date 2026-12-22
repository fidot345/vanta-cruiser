import { Color, Uniform, Vector2 } from 'three';
import { studioLookValues, type StudioLook } from './studio-look.ts';

/*
 * The glow behind the bike, in the scene's linear light, drawn with the scene itself: over the
 * empty studio by the backdrop (src/scene/backdrop.ts), over the floor of the light studio by
 * its own shader (src/scene/light-floor.ts), and over whatever the fog of the obsidian one
 * carries into the backdrop at the fog's share (src/scene/edge-resolve.ts). Not by a pass over
 * the finished frame: a pass has one depth for a pixel, so along the edge of a part it lit a
 * pixel as the empty studio or not at all, and the smoothed edge came out in steps.
 */

/** The glow at a point of the screen; `aspect` is the width of the frame over its height. */
export const glowGlsl = /* glsl */ `
uniform vec3 glowLift;
uniform vec2 glowCentre;
uniform vec2 glowRadius;

vec3 backdropGlow( const in vec2 uv, const in float aspect ) {
  vec2 offset = ( uv - glowCentre ) * vec2( aspect, 1.0 ) / glowRadius;
  return glowLift * ( 1.0 - smoothstep( 0.0, 1.0, length( offset ) ) );
}
`;

/** The glow's uniforms, shared by every shader that draws it. */
export interface GlowUniforms {
  /** Glow colour minus the main tone, linear scene light. */
  lift: Uniform<Color>;
  /** Where the anchor falls on screen, uv; far off the frame while it is behind the camera. */
  centre: Uniform<Vector2>;
  /** Half-width and half-height on screen, in frame heights. */
  radius: Uniform<Vector2>;
  /** Size of the frame being drawn, pixels. */
  frame: Uniform<Vector2>;
  /** View depths, metres, over which the light studio's floor turns into the backdrop. */
  near: Uniform<number>;
  far: Uniform<number>;
}

/** The glow's uniforms at the size of the studio's glow; the backdrop and the tones fill them. */
export function createGlowUniforms(look: StudioLook): GlowUniforms {
  const { glowRadius, glowDepth } = studioLookValues(look);
  return {
    lift: new Uniform(new Color()),
    centre: new Uniform(new Vector2()),
    radius: new Uniform(new Vector2(glowRadius.x, glowRadius.y)),
    frame: new Uniform(new Vector2(1, 1)),
    near: new Uniform(glowDepth.near),
    far: new Uniform(glowDepth.far),
  };
}
