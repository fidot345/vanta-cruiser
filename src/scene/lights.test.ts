import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createBike } from '../bike/bike.ts';
import { TEST_COLORS, worldBox } from '../bike/test-utils.ts';
import { EXPLODE_CONFIG } from '../config/explode.ts';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { QUALITY_PRESETS } from '../config/quality.ts';
import { createLights } from './lights.ts';

const toVector = ({ x, y, z }: Readonly<{ x: number; y: number; z: number }>): Vector3 =>
  new Vector3(x, y, z);

describe('studio lights', () => {
  const lights = createLights(TEST_COLORS);
  const { top } = LIGHTING_CONFIG;
  const position = toVector(top.position);
  const beam = toVector(top.target).sub(position).normalize();

  const bike = createBike(TEST_COLORS);
  const assembled = worldBox(bike.group);
  bike.setExplode(EXPLODE_CONFIG.previewAmount);
  const exploded = worldBox(bike.group);
  bike.dispose();

  it('hang the top light over the bike, a little ahead of centre, aimed down', () => {
    const centre = assembled.getCenter(new Vector3());
    expect(position.y).toBeGreaterThan(exploded.max.y + 1);
    expect(position.x).toBeGreaterThan(centre.x);
    expect(position.x - centre.x).toBeLessThan(0.25 * (assembled.max.x - assembled.min.x));
    expect(Math.abs(position.z - centre.z)).toBeLessThan(0.1);
    /* Within 10° of straight down. */
    expect(beam.dot(new Vector3(0, -1, 0))).toBeGreaterThan(Math.cos((10 * Math.PI) / 180));
  });

  it('cover the whole bike with the soft top beam and leave a round pool that fades out', () => {
    expect(top.penumbra).toBe(1);
    for (const x of [assembled.min.x, assembled.max.x]) {
      for (const y of [0, assembled.max.y]) {
        const corner = new Vector3(x, y, 0).sub(position).normalize();
        expect(Math.acos(corner.dot(beam))).toBeLessThan(top.angle);
      }
    }
    /* The pool reaches past both tyres but stays a pool, not a lit stage. */
    const poolRadius = position.y * Math.tan(top.angle);
    const halfLength = (assembled.max.x - assembled.min.x) / 2;
    expect(poolRadius).toBeGreaterThan(halfLength);
    expect(poolRadius).toBeLessThan(2 * halfLength);
  });

  const casters = (): string[] =>
    lights.group.children
      .filter((child) => child.castShadow)
      .map((child) => child.name)
      .sort();

  it('cast shadows from the key and the top light on high, over the whole bike', () => {
    lights.applyQuality(QUALITY_PRESETS.high);
    expect(casters()).toEqual(['key', 'top']);
    expect(lights.top.shadow.mapSize.x).toBe(QUALITY_PRESETS.high.shadowMapSize);
    const { shadow } = lights.top;
    expect(shadow.camera.near).toBeLessThan(position.y - exploded.max.y);
    expect(shadow.camera.far).toBeGreaterThan(position.y / Math.cos(top.angle));
  });

  it('keep only the key shadow on the low tier, and bring the top one back', () => {
    for (const tier of ['medium', 'low', 'high'] as const) {
      const preset = QUALITY_PRESETS[tier];
      lights.applyQuality(preset);
      expect(casters()).toEqual(preset.topLightShadow ? ['key', 'top'] : ['key']);
      expect(lights.key.shadow.mapSize.x).toBe(preset.shadowMapSize);
    }
    expect(QUALITY_PRESETS.low.topLightShadow).toBe(false);
    lights.dispose();
  });
});
