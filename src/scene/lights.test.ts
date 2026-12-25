import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { orbitOfView } from '../animation/timeline.ts';
import { createBike } from '../bike/bike.ts';
import { TEST_COLORS, worldBox } from '../bike/test-utils.ts';
import { DISASSEMBLY_CONFIG } from '../config/disassembly.ts';
import { EXPLODE_CONFIG } from '../config/explode.ts';
import { LIGHTING_CONFIG, type SpotConfig } from '../config/lighting.ts';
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

  const accents: readonly SpotConfig[] = [
    LIGHTING_CONFIG.accentLeftRear,
    LIGHTING_CONFIG.accentLeftFront,
  ];
  const toDegrees = 180 / Math.PI;
  /* Azimuth as the scroll scene's orbit keys count it: from +x (forward) towards +z. */
  const azimuthOf = (light: SpotConfig): number =>
    Math.atan2(light.position.z - light.target.z, light.position.x - light.target.x) * toDegrees;
  const apart = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);
  const { full, orbit } = DISASSEMBLY_CONFIG;
  const cameraAzimuths = [
    orbitOfView(DISASSEMBLY_CONFIG.heroView).azimuth,
    full.cameras.chassis.azimuth,
    full.cameras.engine.azimuth,
    full.exploded.camera.azimuth - orbit.maxAzimuth,
    full.exploded.camera.azimuth + orbit.maxAzimuth,
    /* But for the close-ups of the parts on the left, which face the accent lights. */
    ...Object.values(full.shots.keys)
      .map((key) => key.azimuth)
      .filter((azimuth) => azimuth > 0),
  ];

  it('set the accent lights on the left, behind the parts for every camera on the right', () => {
    for (const light of accents) {
      expect(light.position.z).toBeLessThan(assembled.min.z - 2);
    }
    for (const camera of cameraAzimuths) {
      const angles = accents.map((light) => apart(azimuthOf(light), camera));
      /* One of them is a back light, and neither turns into a front light. */
      expect(Math.max(...angles)).toBeGreaterThan(120);
      expect(Math.min(...angles)).toBeGreaterThan(75);
    }
  });

  it('keep the accent beams level with the parts, a little up, so the floor only gets grazing light', () => {
    for (const light of accents) {
      expect(light.position.y).toBeGreaterThan(0.5);
      expect(light.position.y).toBeLessThan(assembled.max.y);
      expect(light.target.y).toBeGreaterThanOrEqual(light.position.y);
      /* The floor under the bike sees the light from less than 15° above the horizon. */
      const centre = assembled.getCenter(new Vector3());
      const reach = Math.hypot(light.position.x - centre.x, light.position.z - centre.z);
      expect(Math.atan2(light.position.y, reach) * toDegrees).toBeLessThan(15);
    }
  });

  it('reach both ends of the exploded view between the two accent beams', () => {
    const middle = exploded.getCenter(new Vector3()).y;
    for (const x of [exploded.min.x, exploded.max.x]) {
      const offAxis = accents.map((light) => {
        const origin = toVector(light.position);
        const axis = toVector(light.target).sub(origin).normalize();
        const end = new Vector3(x, middle, 0).sub(origin).normalize();
        return Math.acos(end.dot(axis)) / light.angle;
      });
      /* Well inside a beam, where its soft edge has not yet faded it out. */
      expect(Math.min(...offAxis)).toBeLessThan(0.8);
    }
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
