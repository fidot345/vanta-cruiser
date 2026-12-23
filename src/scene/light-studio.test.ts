import tokensCss from '../styles/tokens.css?raw';
import {
  Color,
  ConstantAlphaFactor,
  CustomBlending,
  MeshPhysicalMaterial,
  OneMinusConstantAlphaFactor,
  ShaderMaterial,
  Texture,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createBike } from '../bike/bike.ts';
import { TEST_COLORS, worldBox } from '../bike/test-utils.ts';
import { BACKDROP_CONFIG } from '../config/backdrop.ts';
import { BIKE_LAYOUT } from '../config/bike.ts';
import { CAMERA_CONFIG } from '../config/camera.ts';
import { DISASSEMBLY_CONFIG } from '../config/disassembly.ts';
import { INTRO_CONFIG } from '../config/intro.ts';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { QUALITY_TIERS } from '../config/quality.ts';
import { LIGHT_STUDIO_CONFIG } from '../config/studio.ts';
import { createCamera } from '../core/camera.ts';
import { createBackdrop } from './backdrop.ts';
import { createEdgeWeightScale } from './edge-resolve.ts';
import { createGlowUniforms } from './glow.ts';
import { createStudio } from './stage.ts';
import { studioLookValues } from './studio-look.ts';
import { agxToneMap, sceneColorForDisplay, type Rgb } from './tone-mapping.ts';

const LIGHT = studioLookValues('light');
const luma = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const onScreen = (color: Color, exposure = LIGHT.exposure): Color =>
  new Color(...agxToneMap([color.r, color.g, color.b], exposure));
const expectSame = (actual: Color, expected: Color, digits = 7): void => {
  expect(actual.r).toBeCloseTo(expected.r, digits);
  expect(actual.g).toBeCloseTo(expected.g, digits);
  expect(actual.b).toBeCloseTo(expected.b, digits);
};
const DEG = Math.PI / 180;

interface Aim {
  distance: number;
  target: { x: number; y: number; z: number };
}
interface Orbit extends Aim {
  azimuth: number;
  elevation: number;
}
const isAim = (value: object): value is Aim =>
  'distance' in value &&
  typeof value.distance === 'number' &&
  'target' in value &&
  typeof value.target === 'object';
const isOrbit = (value: Aim): value is Orbit =>
  'azimuth' in value &&
  typeof value.azimuth === 'number' &&
  'elevation' in value &&
  typeof value.elevation === 'number';

/** Every camera aim of the scroll scene's configs: close-ups, the exploded view, the final. */
function aimsOf(value: unknown, found: Aim[] = []): Aim[] {
  if (typeof value === 'object' && value !== null) {
    if (isAim(value)) {
      found.push(value);
    }
    Object.values(value).forEach((child) => aimsOf(child, found));
  }
  return found;
}

const cameraOf = (orbit: Orbit, azimuth = 0, elevation = 0): Vector3 => {
  const a = (orbit.azimuth + azimuth) * DEG;
  const e = (orbit.elevation + elevation) * DEG;
  const { x, y, z } = orbit.target;
  return new Vector3(x, y, z).add(
    new Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)).multiplyScalar(
      orbit.distance,
    ),
  );
};

describe('studio looks', () => {
  it('leave the obsidian studio as it was when the light one is off', () => {
    const { room } = LIGHTING_CONFIG.environment;
    expect(studioLookValues('obsidian')).toEqual({
      tones: BACKDROP_CONFIG.tones,
      glowRadius: BACKDROP_CONFIG.glow.radius,
      glowDepth: LIGHTING_CONFIG.fog,
      floorSize: LIGHTING_CONFIG.floor.size,
      room: { floorLevel: room.floorLevel, ceilingLevel: room.ceilingLevel },
      exposure: POSTFX_CONFIG.toneMapping.exposure,
      bloomThreshold: POSTFX_CONFIG.bloom.luminanceThreshold,
      vignette: POSTFX_CONFIG.vignette,
    });
  });

  it('give the light studio its tokens, the test colours the same', () => {
    for (const name of ['studio', 'studioGlow'] as const) {
      const token = name === 'studio' ? '--color-studio' : '--color-studio-glow';
      const hex = new RegExp(`${token}:\\s*#([0-9a-f]{6});`).exec(tokensCss)?.[1];
      expect(`#${TEST_COLORS[name].getHexString()}`).toBe(`#${hex ?? ''}`);
    }
    expect(LIGHT.tones).toEqual({ base: 'studio', glow: 'studioGlow' });
  });
});

describe('light studio', () => {
  const glow = createGlowUniforms('light');
  const edgeScale = createEdgeWeightScale();
  const studio = createStudio(TEST_COLORS, new Texture(), 'light', glow, edgeScale);
  const { camera } = createCamera(16 / 9);
  const backdrop = createBackdrop(studio, camera, TEST_COLORS, 'light', glow, edgeScale);
  const { background } = studio.scene;
  if (!(background instanceof Color)) {
    throw new Error('no background colour');
  }

  it('shows its grey edge tone and its light middle, lighter in every channel', () => {
    expectSame(onScreen(background), TEST_COLORS.studio);
    const { lift } = backdrop.glow;
    expect(Math.min(lift.r, lift.g, lift.b)).toBeGreaterThan(0);
    expectSame(onScreen(background.clone().add(lift)), TEST_COLORS.studioGlow, 6);
    const { radius } = LIGHT_STUDIO_CONFIG.glow;
    expect(radius.x).toBeGreaterThan(radius.y);
  });

  it('starts its fog past the bike, and lays the backdrop on the floor with the same glow', () => {
    /* That no part reaches it is checked below, with the glow's range. */
    expect(studio.scene.fog).toBe(studio.fog);
    expect(studio.fog.near).toBe(LIGHT_STUDIO_CONFIG.glow.depth.near);
    expect(studio.fog.far).toBe(LIGHT_STUDIO_CONFIG.glow.depth.far);
    expectSame(studio.fog.color, background);
    const floor = studio.floor.material;
    expect(floor).toBeInstanceOf(ShaderMaterial);
    expect(floor).not.toBeInstanceOf(MeshPhysicalMaterial);
    if (!(floor instanceof ShaderMaterial)) {
      return;
    }
    expect(floor.lights).toBe(true);
    expect(floor.fog).toBe(false);
    expect(studio.floor.receiveShadow).toBe(true);
    const uniforms = floor.uniforms;
    expect(uniforms.glowLift).toBe(glow.lift);
    expect(uniforms.glowCentre).toBe(glow.centre);
    expect(uniforms.glowRadius).toBe(glow.radius);
    expect(uniforms.fogNear).toBe(glow.near);
    expect(uniforms.fogFar).toBe(glow.far);
    expect(uniforms.edgeWeightScale).toBe(edgeScale);
    expect(backdrop.glow.lift).toBe(glow.lift.value);
    const base = uniforms.studioBase?.value as unknown;
    expect(base).toBeInstanceOf(Color);
    if (base instanceof Color) {
      expectSame(base, background);
    }
    /* The bike's shadow, baked right before the floor is drawn (src/scene/floor-shadow.ts). */
    expect(Array.isArray(uniforms.floorShadows?.value)).toBe(true);
    expect(Object.hasOwn(studio.floor, 'onBeforeRender')).toBe(true);
    const { strength, softness, bake } = LIGHT_STUDIO_CONFIG.shadow;
    expect(strength).toBeGreaterThan(0);
    expect(strength).toBeLessThanOrEqual(1);
    /* A blur of several texels of the baked target, each texel over a whole block of taps. */
    expect(softness * bake.size).toBeGreaterThanOrEqual(4);
    expect(bake.taps).toBeGreaterThanOrEqual(2);
  });

  it('keeps the obsidian floor of the drive-in over its own, and draws it only until it is light', () => {
    const { floor, darkFloor } = studio;
    const dark = darkFloor?.material;
    expect(dark).toBeInstanceOf(MeshPhysicalMaterial);
    if (darkFloor === null || dark === undefined) {
      return;
    }
    expect(studio.reflective).toEqual([dark]);
    expectSame(dark.emissive, background);
    /* Blended as a whole: its alpha is the weight of its samples (edge-resolve.ts). */
    expect(dark.transparent).toBe(false);
    expect(dark.blending).toBe(CustomBlending);
    expect(dark.blendSrc).toBe(ConstantAlphaFactor);
    expect(dark.blendDst).toBe(OneMinusConstantAlphaFactor);
    expect(darkFloor.renderOrder).toBeGreaterThan(floor.renderOrder);
    expect(darkFloor.position.y).toBe(floor.position.y);
    const shown = (light: number): [boolean, boolean, number] => {
      studio.setFloor(light);
      return [floor.visible, darkFloor.visible, dark.blendAlpha];
    };
    expect([floor.visible, darkFloor.visible]).toEqual([true, false]);
    expect(shown(0)).toEqual([false, true, 1]);
    expect(shown(0.25)).toEqual([true, true, 0.75]);
    expect(shown(1)).toEqual([true, false, 0]);
  });

  it('greys the floor a little under the bike, from nothing at the horizon', () => {
    const { strength, slope } = LIGHT_STUDIO_CONFIG.floor.shade;
    const floor = studio.floor.material;
    expect(floor).toBeInstanceOf(ShaderMaterial);
    if (floor instanceof ShaderMaterial) {
      expect(floor.uniforms.shadeStrength?.value).toBe(strength);
      expect(floor.uniforms.shadeSlope?.value).toBe(slope);
    }
    /* A step down from the backdrop on screen that the eye takes for a surface, not a band. */
    const { lift } = backdrop.glow;
    for (const tone of [background.clone(), background.clone().add(lift)]) {
      const level = (color: Color): number => onScreen(color).convertLinearToSRGB().g * 255;
      const step = level(tone) - level(tone.clone().multiplyScalar(1 - strength));
      expect(step).toBeGreaterThan(6);
      expect(step).toBeLessThan(24);
    }
    /* In the hero the floor has taken over half of its grey where both tyres stand on it. */
    const { x, y, z } = CAMERA_CONFIG.views.threeQuarter.position;
    for (const wheel of [BIKE_LAYOUT.wheelbase / 2, -BIKE_LAYOUT.wheelbase / 2]) {
      const t = Math.min(y / Math.hypot(x - wheel, y, z) / slope, 1);
      expect(t * t * (3 - 2 * t)).toBeGreaterThan(0.5);
    }
  });

  it('meets the backdrop at the floor edge every camera sees, past the glow range', () => {
    const reaches = aimsOf(DISASSEMBLY_CONFIG).map(
      ({ distance, target }) => Math.hypot(target.x, target.z) + distance,
    );
    for (const view of Object.values(CAMERA_CONFIG.views)) {
      const { x, z } = view.position;
      const { startOffset } = INTRO_CONFIG.full.camera;
      reaches.push(Math.hypot(x + startOffset.x, z + startOffset.z), Math.hypot(x, z));
    }
    const reach = Math.max(...reaches);
    expect(reach).toBeGreaterThan(5);
    const { depth } = LIGHT_STUDIO_CONFIG.glow;
    expect(depth.near).toBeLessThan(depth.far);
    /* The nearest point of the floor's edge is at least this far from any camera. */
    expect(depth.far).toBeLessThanOrEqual(LIGHT_STUDIO_CONFIG.floor.size / 2 - reach);
    expect(LIGHT_STUDIO_CONFIG.floor.size).toBeGreaterThan(LIGHTING_CONFIG.floor.size);
  });

  it('leaves every part of the exploded view out of the glow range, the orbit included', () => {
    const bike = createBike(TEST_COLORS);
    bike.setExplode(1);
    const box = worldBox(bike.group);
    bike.dispose();
    const corners = [box.min.x, box.max.x].flatMap((x) =>
      [box.min.y, box.max.y].flatMap((y) =>
        [box.min.z, box.max.z].map((z) => new Vector3(x, y, z)),
      ),
    );
    const orbits = aimsOf(DISASSEMBLY_CONFIG.full).filter(isOrbit);
    expect(orbits.length).toBeGreaterThan(10);
    const { maxAzimuth, maxElevation } = DISASSEMBLY_CONFIG.orbit;
    let farthest = 0;
    for (const orbit of orbits) {
      for (const azimuth of [-maxAzimuth, 0, maxAzimuth]) {
        for (const elevation of [-maxElevation, 0, maxElevation]) {
          const eye = cameraOf(orbit, azimuth, elevation);
          for (const corner of corners) {
            farthest = Math.max(farthest, eye.distanceTo(corner));
          }
        }
      }
    }
    expect(farthest).toBeGreaterThan(5);
    expect(farthest).toBeLessThan(LIGHT_STUDIO_CONFIG.glow.depth.near);
  });

  it('keeps the studio out of the bloom and the headlight flashes in it', () => {
    const white = sceneColorForDisplay(TEST_COLORS.studioGlow, LIGHT.exposure);
    expect(luma([white.r, white.g, white.b])).toBeLessThan(LIGHT.bloomThreshold);
    for (const tier of QUALITY_TIERS) {
      expect(DISASSEMBLY_CONFIG.flash[tier].ledPeak).toBeGreaterThan(LIGHT.bloomThreshold);
      expect(INTRO_CONFIG.flash[tier].ledPeak).toBeGreaterThan(LIGHT.bloomThreshold);
    }
  });
});
