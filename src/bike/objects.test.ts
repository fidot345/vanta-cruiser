import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FORK_DIMENSIONS } from '../config/bike.ts';
import { EXPLODE_CONFIG } from '../config/explode.ts';
import { COPY } from '../data/copy.ts';
import { OBJECT_SPECS } from '../data/specs.ts';
import { ASSEMBLY, explodeObject } from './assembly.ts';
import { createBike } from './bike.ts';
import { LAYOUT } from './layout.ts';
import { GROUP_IDS, MAX_OBJECTS, OBJECT_IDS, type ObjectId } from './object-ids.ts';
import { BIKE_OBJECTS } from './objects.ts';
import {
  barClearance,
  meshBoxes,
  meshes,
  overlapRatio,
  smallest,
  surfacePoints,
  TEST_COLORS,
  worldBox,
} from './test-utils.ts';

/**
 * Maker and model names that must never reach the site (AGENTS.md rule 7): motorcycle,
 * engine, tyre and parts brands. Kept as SHA-256 hashes of the lower-case word (or word
 * pair) so the names themselves never appear in the repository.
 */
const BRAND_HASHES: ReadonlySet<string> = new Set([
  '37bfdcb4c50793a6286fa0efe07b9e6bba8605b2c32e329fb9f71f225545f027',
  '733c0de9bb34380988d22095b3d0faa61075e16c3c4796e24d57fa0fd63e45e7',
  '1cf1a7f24ea659b13f42e1ba50b23606637767cea45fb60276184de7c4b07aab',
  'd8ac991a81885894255ee4c718acf7811a8a10c5c194a86900e1a9f4199c22a2',
  '81b8c84b83a8f5dbd68b02528503bae8629bb13726eab5e68612014d21a9f78c',
  'a2df5a5ecf449661d3fad0c18919374296f75f059f9bb6bc0a46cafb14837093',
  '6106568e8cedbba50c79f1df0ed570222672c79d9822f3b692178643f6736190',
  'e12924c52bb481595659cb4b4e850b390dc24053f6bfc7fcce6e5f7d6a311d15',
  '262d5bf6b0eef814b366a3cd265d618df0994a8a59354cf9dab79541ffed9c83',
  'fe3754377c1823da369271c7b6420e1713e2ef7f748b2f40bc0a85a1d9e75403',
  'e2fd4410c00e8dab63101d86177a71941ca78a6d948eb9e976a5d172f56aba1e',
  '4a96e4e5cc78c9ae8961c80a034ffed2ea49db15db2afee87db07eb33731c70c',
  'a1a02b3b16e471e09c3604d8e8793acb72edbcbb6345f8990d265d8baa621208',
  'cc5a92ba2195fb746fee885fe56efd7b2397a2e4a682062929ba99b87bcf80b4',
  '2ddddccc49826132d4c33e067f5da39ba05dc932e3e2da9254fc14c79af7343b',
  '0bd8b2e19931fe065ab5bc50a5e0880f89f4cc812bb6b31a68c4e723cf7633f7',
  '3d7062535a4ece98b88cdcf8bc26f0489fdd4a2012c9408582258dd9e2606be8',
  '6c427c44ac2b3bb64feb6b2e86535c48f9acf18d2a89f9de37779b5240aeac1e',
  '70b1c52a7ab58824922ad192dac068cf28ff35c577390a9eb15123b29886bf6e',
  '60d441f5d7a589e3d87b223c7babcdba854c6a4e389e870125cd356b2fe2f4ad',
  'a394477ed2c2124f36bed911c756f15952a1fd49907c6b60af9ffe219fd4f964',
  'fb14cc55ca0818eef2b4263be53e619ba4bf0a4c9d347fa84094636edf7f8158',
  '3f703a8dd95c6210d1c051658c43bae7c31d54ec7fff7cc8a7ce2e1d64ed713c',
  '055435cb7ee0629f53710531d2f0285065d699f6bd5e981d7235f3f23cdf183a',
  'f5c1f28262e9cb532f8476faf37d357414e593a34a8b44fc611dbcfe7b40d072',
  '10d60944e4b319b9f75e2304f38f8a30d138b50319bff674dac4a6924f4455d6',
  '16bbbf3d290c634bdae6d9e7ad3635912a07a4c302f46407d438deff0a07b85c',
  '1c9e746ac050cf7133c139cbcf671b9a26d96f181d2c18241068b26f73ec1ce5',
  'b13d59940b645154bf1168f8da3afdfc7295a9b72a8590a40cfbc1bca944acbe',
  'fb9ebf18103e119e819b5ebbd637958db338fe2821156a51e1b691015615e984',
  '8417659f46b5b43b2bb9396f794ab19728546f699babdb914d97bc5adcb9f528',
  '80537d65d479a2f986a78e859cc2bcaaf6a62f6df7a6ba2c5dd192cfcb2ff790',
  'e697c5113ce58b708b7c1f31f0423cc021d0bf3aacd3d63865c53a5f817ce278',
  'd222a18d6474d0819d8ee5da0c2c524f31ff0903a4e6abc3f7957f84f1ee3f0f',
  'e4873839d496eba54b2b88e8f145551e638b1300056ca3cc09edf22747f5c3ab',
  '27df9ed9a477af0fcfe369c8ef3474a75cebf357d8b421ca40f1de6cfd4cbb06',
  '9bb8c09c1ccb03a9e01d46fa617658ff7c2c002f52c2920244d2e829d0d45100',
  'cb69e5ea43e8201680a8a9a6f01399ce30a4c027026c1f050904820da07a4243',
  'acdec1fb085cb708e7a0cede17a26fcb81a90597ba8dad5f1d1bb28eaabeab0c',
  'aafc5561d5b01df62830af6ad32c74ccdca336bb48d5fbfc9b8019b35ce28f40',
  '1937c2d0cf823834b2688f2f9e0e987dbb418f50e50ade55a18ad5fdfe8ee4a5',
  '7c43ed48929b891f893a8e8bca0265d2d46f2507d374944ceb9bcd174466101f',
  '6376ac26b9f8d73aca43259d75150f2b5a598bf63b6fa136c6fb711b21b173c9',
  '317701cec9210ce2b6378cb4df42dc3456060590bdee5582e86d9d4123387595',
  '7449a32d016326b3f730e1e50ea29f7f30ad69607fcf3e5813837b80d562cb13',
  'ae7c7ae20913908cca1c43ae72a0bb956800f75982e9e13f3f4e8f6910a4355e',
  '162588cda49aad71425930d7b633f7c7d61885a1b2e59536560f59b70a9b1d3a',
]);

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Every string in a piece of copy, however deep it is nested. */
function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(stringsOf) : [];
}

/** Words, their hyphen parts and neighbouring word pairs of a text, lower case. */
function brandCandidates(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\d&]+(?:-[\p{L}\d&]+)*/gu) ?? [];
  const pairs = words.slice(1).map((word, i) => `${words[i] ?? ''} ${word}`);
  return [...words, ...words.flatMap((word) => word.split('-')), ...pairs];
}

/** Texts that name a brand (empty when clean). */
async function brandHits(texts: readonly string[]): Promise<string[]> {
  const hits: string[] = [];
  for (const text of texts) {
    for (const candidate of brandCandidates(text)) {
      if (BRAND_HASHES.has(await sha256(candidate))) {
        hits.push(text);
      }
    }
  }
  return hits;
}

describe('object registry (BRIEF section 7)', () => {
  it('has unique ids, at most 35 objects, one definition each', () => {
    expect(new Set(OBJECT_IDS).size).toBe(OBJECT_IDS.length);
    expect(OBJECT_IDS.length).toBeLessThanOrEqual(MAX_OBJECTS);
    expect(BIKE_OBJECTS.map((object) => object.id)).toEqual([...OBJECT_IDS]);
  });

  it('puts every object in one group and keeps every group as a node', () => {
    for (const object of BIKE_OBJECTS) {
      expect(GROUP_IDS).toContain(object.group);
    }
    for (const group of GROUP_IDS) {
      expect(BIKE_OBJECTS.some((object) => object.group === group)).toBe(true);
    }
  });

  it('gives every object an assembly point, an explode vector and a description', () => {
    for (const object of BIKE_OBJECTS) {
      const placement = ASSEMBLY[object.id];
      expect(placement.point.every(Number.isFinite)).toBe(true);
      expect(placement.explode.every(Number.isFinite)).toBe(true);
      const travel = Math.hypot(...placement.explode);
      if (object.id === 'frame') {
        expect(travel).toBe(0);
      } else {
        expect(travel).toBeGreaterThan(0.1);
        expect(travel).toBeCloseTo(EXPLODE_CONFIG.vectors[object.id].distance, 9);
      }
      const spec = OBJECT_SPECS[object.id];
      expect(object.name).toBe(spec.title);
      expect(spec.title.length).toBeGreaterThan(0);
      expect(spec.facts.length).toBeGreaterThanOrEqual(2);
      expect(spec.facts.length).toBeLessThanOrEqual(3);
      for (const text of [spec.title, ...spec.facts]) {
        expect(text.trim()).toBe(text);
        expect(text.length).toBeGreaterThan(0);
      }
    }
  });

  it('names no brand in the labels or the page copy', async () => {
    const texts = [
      ...Object.values(OBJECT_SPECS).flatMap((spec) => [spec.title, ...spec.facts]),
      ...stringsOf(COPY),
    ];
    expect(await brandHits(texts)).toEqual([]);
    /* The check itself works: the digest is standard SHA-256 and the list is loaded. */
    expect(await sha256('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(brandCandidates('Low-profile tyre')).toContain('low-profile tyre');
    expect(BRAND_HASHES.size).toBeGreaterThan(40);
  });

  const bike = createBike(TEST_COLORS);

  it('keeps each assembly point on its object', () => {
    for (const id of OBJECT_IDS) {
      const box = worldBox(bike.objects[id]).expandByScalar(0.06);
      expect(box.containsPoint(new Vector3(...ASSEMBLY[id].point))).toBe(true);
    }
  });

  it('lifts the seat with its bridge clear of the tail of the lifted tank (step 7)', () => {
    explodeObject(bike.objects.tank, 'tank', 1);
    explodeObject(bike.objects.seat, 'seat', 1);
    bike.group.updateMatrixWorld(true);
    const gap = worldBox(bike.objects.tank).min.x - worldBox(bike.objects.seat).max.x;
    explodeObject(bike.objects.tank, 'tank', 0);
    explodeObject(bike.objects.seat, 'seat', 0);
    bike.group.updateMatrixWorld(true);
    expect(gap).toBeGreaterThan(0.1);
  });

  const toBar = barClearance();
  const lift = new Vector3(...ASSEMBLY.handlebar.explode);
  /** Points of whole objects where they stand now, in the frame of the bar on the bike. */
  const around = (ids: readonly ObjectId[]): Vector3[] =>
    ids.flatMap((id) =>
      meshes(bike.objects[id]).flatMap((mesh) =>
        surfacePoints(mesh, 0.02).map((point) => point.sub(LAYOUT.upperClamp)),
      ),
    );
  /** Their clearance from the bar while it stands `offset` off its place. */
  const barGap = (points: readonly Vector3[], offset: Vector3): number =>
    smallest(points.map((point) => toBar(point.clone().sub(offset))));

  it('lifts the bar clear of the lifted tank and of everything round it (step 8)', () => {
    const off = ['tank', 'tank-gauge', 'tank-cap'] as const;
    for (const id of off) {
      explodeObject(bike.objects[id], id, 1);
    }
    /* What the bar cannot reach on its way is left out: all that lies lower than its base. */
    const reachable = (points: Vector3[]): Vector3[] => points.filter((point) => point.y > -0.05);
    const lifted = reachable(around(off));
    /* The controls stay out: their clamps and grips are closed round the tube. */
    const rest = reachable(around(['mirrors', 'headlight-nacelle', 'fork', 'triple-clamps']));
    for (const id of off) {
      explodeObject(bike.objects[id], id, 0);
    }
    bike.group.updateMatrixWorld(true);
    for (let k = 0; k <= 10; k += 1) {
      const offset = lift.clone().multiplyScalar(k / 10);
      expect(barGap(lifted, offset), `tank at ${String(k / 10)}`).toBeGreaterThan(0.015);
      expect(barGap(rest, offset), `the rest at ${String(k / 10)}`).toBeGreaterThan(0.003);
    }
  });

  it('flies the controls and the mirrors past the lifted bar (steps 9 and 10)', () => {
    for (const id of ['controls', 'mirrors'] as const) {
      let gap = Infinity;
      for (let k = 0; k <= 10; k += 1) {
        explodeObject(bike.objects[id], id, k / 10);
        gap = Math.min(gap, barGap(around([id]), lift));
      }
      explodeObject(bike.objects[id], id, 0);
      expect(gap, id).toBeGreaterThan(0.1);
    }
    bike.group.updateMatrixWorld(true);
  });

  it('takes the front brake off clear of both fork legs, the fork already off (step 19)', () => {
    /* The disc sits between the wheel and the left leg, 5 cm inboard of it: on its way out
       to the left it must clear that leg's slider and axle lug before it reaches them. */
    const fork = FORK_DIMENSIONS;
    const slider = fork.sliderProfile.map(([radius, height]) => ({ radius, height }));
    const sliderRadius = Math.max(...slider.map((point) => point.radius));
    const from = Math.min(...slider.map((point) => point.height));
    const to = Math.max(...slider.map((point) => point.height));
    explodeObject(bike.objects.fork, 'fork', 1);
    const brake = bike.objects['brake-front'];
    let clearance = Infinity;
    for (let k = 0; k <= 50; k += 1) {
      explodeObject(brake, 'brake-front', k / 50);
      bike.group.updateMatrixWorld(true);
      for (const name of ['fork-leg-left', 'fork-leg-right']) {
        const leg = bike.objects.fork.getObjectByName(name);
        if (leg === undefined) {
          throw new Error(`${name} missing`);
        }
        const toLeg = leg.matrixWorld.clone().invert();
        for (const mesh of meshes(brake).filter((each) => !('isInstancedMesh' in each))) {
          const position = mesh.geometry.getAttribute('position');
          for (let i = 0; i < position.count; i += 1) {
            /* Leg frame: y up the leg from the axle, the lug along z round the axle. */
            const p = new Vector3()
              .fromBufferAttribute(position, i)
              .applyMatrix4(mesh.matrixWorld)
              .applyMatrix4(toLeg);
            if (p.y > from && p.y < to) {
              clearance = Math.min(clearance, Math.hypot(p.x, p.z) - sliderRadius);
            }
            if (Math.abs(p.z) < fork.lug.length / 2) {
              clearance = Math.min(clearance, Math.hypot(p.x, p.y) - fork.lug.radius);
            }
          }
        }
      }
    }
    explodeObject(brake, 'brake-front', 0);
    explodeObject(bike.objects.fork, 'fork', 0);
    bike.group.updateMatrixWorld(true);
    expect(clearance).toBeGreaterThan(0.02);
  });

  it('separates neighbouring objects in the exploded view', () => {
    bike.setExplode(1);
    const boxes = Object.fromEntries(
      OBJECT_IDS.map((id) => [id, meshBoxes(bike.objects[id])]),
    ) as Record<ObjectId, ReturnType<typeof meshBoxes>>;
    /* The frame stays as the core: the engine block sits in its cradle by design, and the
       boxes of its long diagonal tubes would flag everything around them. */
    const moving = OBJECT_IDS.filter((id) => id !== 'frame');
    const crossings: string[] = [];
    for (const [i, a] of moving.entries()) {
      for (const b of moving.slice(i + 1)) {
        const ratio = overlapRatio(boxes[a], boxes[b]);
        if (ratio > 0.02) {
          crossings.push(`${a} × ${b}: ${ratio.toFixed(3)}`);
        }
      }
    }
    expect(crossings).toEqual([]);
    bike.setExplode(0);
  });
});
