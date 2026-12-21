import {
  Color,
  Fog,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  Texture,
  type Vector2,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createBike } from '../bike/bike.ts';
import { TEST_COLORS, worldBox } from '../bike/test-utils.ts';
import { BACKDROP_CONFIG } from '../config/backdrop.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { createCamera } from '../core/camera.ts';
import { createBackdrop } from './backdrop.ts';
import { createEdgeWeightScale, edgeWeightScaleFor } from './edge-resolve.ts';
import { createGlowUniforms } from './glow.ts';
import { createStudio } from './stage.ts';
import { agxToneMap } from './tone-mapping.ts';

const EXPOSURE = POSTFX_CONFIG.toneMapping.exposure;
const onScreen = (color: Color): Color =>
  new Color(...agxToneMap([color.r, color.g, color.b], EXPOSURE));
const expectSame = (actual: Color, expected: Color, digits = 7): void => {
  expect(actual.r).toBeCloseTo(expected.r, digits);
  expect(actual.g).toBeCloseTo(expected.g, digits);
  expect(actual.b).toBeCloseTo(expected.b, digits);
};

describe('obsidian backdrop', () => {
  const glowUniforms = createGlowUniforms('obsidian');
  const edgeScale = createEdgeWeightScale();
  const studio = createStudio(TEST_COLORS, new Texture(), 'obsidian', glowUniforms, edgeScale);
  const { camera } = createCamera(16 / 9);
  const backdrop = createBackdrop(studio, camera, TEST_COLORS, 'obsidian', glowUniforms, edgeScale);
  const base = TEST_COLORS[BACKDROP_CONFIG.tones.base];
  const glow = TEST_COLORS[BACKDROP_CONFIG.tones.glow];

  it('shows the background, the fog and the unlit floor in the main tone', () => {
    const { background, fog } = studio.scene;
    expect(background).toBeInstanceOf(Color);
    expect(fog).toBeInstanceOf(Fog);
    if (!(background instanceof Color) || !(fog instanceof Fog)) {
      return;
    }
    expectSame(onScreen(background), base);
    expectSame(fog.color, background);
    const floor = studio.floor.material;
    expect(floor).toBeInstanceOf(MeshPhysicalMaterial);
    if (floor instanceof MeshPhysicalMaterial) {
      expectSame(floor.emissive, background);
      expect(floor.emissiveIntensity).toBe(1);
    }
    expect(studio.reflective).toEqual([floor]);
  });

  it('lifts the studio to the glow tone behind the bike, in every channel', () => {
    const { background } = studio.scene;
    if (!(background instanceof Color)) {
      throw new Error('no background colour');
    }
    const { lift } = backdrop.glow;
    expect(lift.r).toBeGreaterThan(0);
    expect(lift.g).toBeGreaterThan(0);
    expect(lift.b).toBeGreaterThan(0);
    expectSame(onScreen(background.clone().add(lift)), glow);
  });

  it('weighs the background as 1, the clear value of the frame', () => {
    expect(edgeScale.value).toBe(edgeWeightScaleFor(studio.background));
  });

  it('keeps the glow behind the middle of the bike, low and wide', () => {
    const bike = createBike(TEST_COLORS);
    const box = worldBox(bike.group);
    bike.dispose();
    expect(box.containsPoint(backdrop.glow.anchor)).toBe(true);
    const { radius } = BACKDROP_CONFIG.glow;
    expect(radius.x).toBeGreaterThan(radius.y);
  });

  it('centres the glow on its anchor and drops it while the anchor is behind the camera', () => {
    const look = new PerspectiveCamera(40, 16 / 9, 0.1, 60);
    const { anchor } = backdrop.glow;
    const check = createBackdrop(
      studio,
      look,
      TEST_COLORS,
      'obsidian',
      createGlowUniforms('obsidian'),
      createEdgeWeightScale(),
    ).glow;
    const centre = (): Vector2 => {
      look.updateMatrixWorld();
      check.update();
      return check.centre.clone();
    };
    look.position.copy(anchor).add(new Vector3(0, 0, 5));
    look.lookAt(anchor);
    const ahead = centre();
    expect(ahead.x).toBeCloseTo(0.5, 6);
    expect(ahead.y).toBeCloseTo(0.5, 6);
    look.lookAt(anchor.clone().add(new Vector3(0, 0, 10)));
    const behind = centre();
    expect(Math.min(behind.x, behind.y)).toBeGreaterThan(10);
  });
});
