import { InstancedMesh, Matrix4, Vector2, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
  BIKE_LAYOUT,
  BIKE_MATERIAL_CONFIG,
  BIKE_REFLECTIONS,
  ENGINE_DIMENSIONS,
  EXHAUST_DIMENSIONS,
  FRAME_DIMENSIONS,
  HANDLEBAR_DIMENSIONS,
  TYRES,
} from '../config/bike.ts';
import { ASSEMBLY } from './assembly.ts';
import { createBike } from './bike.ts';
import { LAYOUT, tyreSize } from './layout.ts';
import { BIKE_MATERIAL_IDS } from './materials.ts';
import { GROUP_IDS, OBJECT_IDS, type ObjectId } from './object-ids.ts';
import { rearFenderTop } from './shared/fender.ts';
import { BAR_CORNERS } from './shared/handlebar.ts';
import { seatSurface } from './shared/seat.ts';
import { countTriangles, meshes, TEST_COLORS, worldBox } from './test-utils.ts';

/** Positions that carry more than one distinct normal: the crisp edges of a mesh. */
function splitNormals(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const first = new Map<string, string>();
  const split = new Set<string>();
  for (let i = 0; i < position.count; i += 1) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((value) => value.toFixed(5))
      .join();
    const direction = [normal.getX(i), normal.getY(i), normal.getZ(i)]
      .map((value) => value.toFixed(2))
      .join();
    const seen = first.get(key);
    if (seen === undefined) {
      first.set(key, direction);
    } else if (seen !== direction) {
      split.add(key);
    }
  }
  return split.size;
}

describe('bike model (stage 3e lower engine)', () => {
  const bike = createBike(TEST_COLORS);

  it('builds every object with real geometry under one of the ten group nodes', () => {
    expect(Object.keys(bike.objects).sort()).toEqual([...OBJECT_IDS].sort());
    expect(bike.group.children.map((child) => child.name)).toEqual([...GROUP_IDS]);
    for (const id of OBJECT_IDS) {
      const node = bike.objects[id];
      expect(node.name).toBe(id);
      expect(GROUP_IDS).toContain(node.parent?.name);
      const objectMeshes = meshes(node);
      expect(objectMeshes.length).toBeGreaterThan(0);
      for (const mesh of objectMeshes) {
        const position = mesh.geometry.getAttribute('position');
        expect(position.count).toBeGreaterThan(0);
        expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('has real-scale proportions', () => {
    const size = worldBox(bike.group);
    const length = size.max.x - size.min.x;
    expect(length).toBeGreaterThan(2.25);
    expect(length).toBeLessThan(2.45);
    expect(size.min.y).toBeCloseTo(0, 2);
    expect(size.max.y).toBeGreaterThan(1.35);
    expect(size.max.y).toBeLessThan(1.6);
  });

  it('uses 240/40 R18 tyres on a 1.665 m wheelbase', () => {
    for (const spec of [TYRES.front, TYRES.rear]) {
      expect(spec).toEqual({ widthMm: 240, aspectPct: 40, rimIn: 18 });
      expect(tyreSize(spec).outerRadius * 2).toBeCloseTo(0.6492, 4);
    }
    expect(LAYOUT.frontAxle.x - LAYOUT.rearAxle.x).toBeCloseTo(1.665, 6);
    const front = worldBox(bike.objects['wheel-front']);
    expect(front.max.z - front.min.z).toBeCloseTo(0.24, 2);
  });

  it('stays within the 700k triangle budget (BRIEF 7.1)', () => {
    expect(countTriangles(bike.group)).toBeLessThan(700_000);
  });

  it('draws repeated details as instanced meshes', () => {
    const instancedNames: string[] = [];
    bike.group.traverse((object) => {
      if (object instanceof InstancedMesh) {
        instancedNames.push(object.name);
      }
    });
    for (const name of [
      'engine-fins',
      'wheel-front-inserts',
      'seat-stitches',
      'fork-bolts',
      'tank-gauge-ticks',
      'hub-seals',
      'exhaust-shield-clamps',
      'engine-rocker-bolts',
      'engine-primary-bolts',
      'engine-belt-teeth',
    ]) {
      expect(instancedNames).toContain(name);
    }
  });

  it('keeps the seat at its height and the steering geometry consistent', () => {
    expect(ASSEMBLY.seat.origin[1]).toBe(BIKE_LAYOUT.seatHeight);
    expect(BIKE_LAYOUT.seatHeight).toBeCloseTo(0.675, 3);
    expect(LAYOUT.forkOffset).toBeGreaterThan(0);
    expect(LAYOUT.forkOffset).toBeLessThan(0.08);
    expect(LAYOUT.upperClamp.y).toBeCloseTo(BIKE_LAYOUT.upperClampHeight, 6);
  });

  it('runs the exhaust on the right side', () => {
    expect(worldBox(bike.objects['exhaust-headers']).min.z).toBeGreaterThan(0);
    expect(worldBox(bike.objects.mufflers).min.z).toBeGreaterThan(0);
  });

  it('builds the bar from the photo: a 1 in gloss black lacquer tube, pointed top', () => {
    expect(HANDLEBAR_DIMENSIONS.barRadius * 2).toBeCloseTo(0.0254, 4);
    const bar = bike.objects.handlebar.getObjectByName('handlebar-bar');
    expect(bar !== undefined && 'material' in bar ? bar.material : null).toBe(
      bike.materials.lacquer,
    );
    /* Mitred top: the upright and the grip section meet at a sharp angle, no arc. */
    const [, bottom, top, end] = BAR_CORNERS;
    if (bottom === undefined || top === undefined || end === undefined) {
      throw new Error('bar corners missing');
    }
    const rise = top.clone().sub(bottom).normalize();
    const reach = end.clone().sub(top).normalize();
    expect((Math.acos(rise.dot(reach)) * 180) / Math.PI).toBeGreaterThan(90);
    /* From the point the bar runs back to the grip almost level (within 15°). */
    const drop = Math.asin(-reach.y) * (180 / Math.PI);
    expect(drop).toBeGreaterThan(0);
    expect(drop).toBeLessThan(15);
    expect(reach.x).toBeLessThan(0);
  });

  it('hangs the mirrors below the grips, glass facing back, tilted 10–15°', () => {
    const { tiltDeg } = HANDLEBAR_DIMENSIONS.mirror;
    expect(tiltDeg).toBeGreaterThanOrEqual(10);
    expect(tiltDeg).toBeLessThanOrEqual(15);
    for (const name of ['mirror-right', 'mirror-left']) {
      const head = bike.objects.mirrors.getObjectByName(name);
      if (head === undefined) {
        throw new Error(`${name} missing`);
      }
      head.updateWorldMatrix(true, false);
      const center = new Vector3().setFromMatrixPosition(head.matrixWorld);
      const facing = new Vector3().setFromMatrixColumn(head.matrixWorld, 2).normalize();
      expect(facing.x).toBeLessThan(-0.8);
      const grip = worldBox(bike.objects.controls);
      expect(center.y).toBeLessThan(grip.min.y);
    }
  });

  it('puts the lower fairing in front of the engine, from under the tank to the pegs', () => {
    const fairing = worldBox(bike.objects['lower-fairing']);
    const engine = worldBox(bike.objects['engine-block']);
    const pegs = worldBox(bike.objects.footpegs);
    expect(fairing.max.y).toBeGreaterThan(0.6);
    expect(fairing.max.y).toBeLessThan(LAYOUT.tankNose.y);
    expect(fairing.min.y).toBeLessThan(pegs.min.y);
    expect(fairing.max.x).toBeGreaterThan(engine.max.x);
    const vents = bike.objects['lower-fairing'].getObjectByName('lower-fairing-vent-face');
    expect(vents).toBeDefined();
  });

  /** Smallest distance from a bike-space point to the vertices of a named mesh. */
  const nearest = (objectId: (typeof OBJECT_IDS)[number], name: string, point: Vector3) => {
    const found = meshes(bike.objects[objectId]).find((mesh) => mesh.name === name);
    if (found === undefined) {
      throw new Error(`${name} missing`);
    }
    found.updateWorldMatrix(true, false);
    const position = found.geometry.getAttribute('position');
    const vertex = new Vector3();
    let best = Infinity;
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(found.matrixWorld);
      best = Math.min(best, vertex.distanceTo(point));
    }
    return best;
  };

  it('runs each 45 mm header from its port flange into its muffler without a gap', () => {
    const r = EXHAUST_DIMENSIONS.headerRadius;
    expect(r * 2).toBeCloseTo(0.045, 4);
    const boss = ENGINE_DIMENSIONS.portBoss.length;
    for (const [name, port, direction, inlet] of [
      [
        'exhaust-header-front',
        LAYOUT.frontExhaustPort,
        LAYOUT.frontExhaustDirection,
        EXHAUST_DIMENSIONS.lowerMuffler.from,
      ],
      [
        'exhaust-header-rear',
        LAYOUT.rearExhaustPort,
        LAYOUT.rearExhaustDirection,
        EXHAUST_DIMENSIONS.upperMuffler.from,
      ],
    ] as const) {
      const flange = port.clone().addScaledVector(direction, boss);
      expect(nearest('exhaust-headers', name, flange)).toBeLessThan(r * 1.1);
      expect(nearest('exhaust-headers', name, new Vector3(...inlet))).toBeLessThan(r * 1.1);
    }
    /* Front header feeds the lower muffler, rear header the upper one, stacked. */
    expect(EXHAUST_DIMENSIONS.upperMuffler.from[1]).toBeGreaterThan(
      EXHAUST_DIMENSIONS.lowerMuffler.from[1],
    );
  });

  it('builds the rear fender wider than the tyre and raised over it', () => {
    const shell = worldBox(
      bike.objects['fender-rear'].getObjectByName('fender-rear-shell') ?? bike.group,
    );
    expect(shell.max.z - shell.min.z).toBeGreaterThan(TYRES.rear.widthMm * 0.001 + 0.04);
    expect(FRAME_DIMENSIONS.rearFender.crownGap).toBeGreaterThanOrEqual(0.025);
    const crown = rearFenderTop(LAYOUT.rearAxle.x, 0);
    expect(crown).not.toBeNull();
    expect((crown ?? 0) - LAYOUT.rearAxle.y - LAYOUT.rearTyre.outerRadius).toBeGreaterThan(0.025);
  });

  it('lays the rear of the seat on the fender without a gap', () => {
    const surface = seatSurface();
    let checked = 0;
    for (let k = 0; k <= 40; k += 1) {
      const u = 0.6 + (0.4 * k) / 40;
      const bottom = surface.pointAt(u, -Math.PI / 2).add(LAYOUT.seatLow);
      const fender = rearFenderTop(bottom.x, bottom.z);
      if (fender === null || bottom.x > -0.57) {
        continue;
      }
      checked += 1;
      expect(bottom.y - fender).toBeGreaterThanOrEqual(-0.0005);
      expect(bottom.y - fender).toBeLessThan(0.002);
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('keeps the frame, the oil tank and the fender struts out of the seat cushion', () => {
    const surface = seatSurface();
    const front = surface.pointAt(0, 0).x;
    const rear = surface.pointAt(1, 0).x;
    /* Seat section at x (seat frame, to the millimetre) as a (z, y) polygon of the surface. */
    const sections = new Map<number, Vector2[]>();
    const section = (x: number): Vector2[] => {
      const key = Math.round(x * 1000);
      const cached = sections.get(key);
      if (cached !== undefined) {
        return cached;
      }
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 30; k += 1) {
        const mid = (lo + hi) / 2;
        if (surface.pointAt(mid, 0).x > key / 1000) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      const polygon = Array.from({ length: 96 }, (_, k) => {
        const p = surface.pointAt((lo + hi) / 2, (k / 96) * Math.PI * 2);
        return new Vector2(p.z, p.y);
      });
      sections.set(key, polygon);
      return polygon;
    };
    const inside = (p: Vector3): boolean => {
      if (p.x > front || p.x < rear) {
        return false;
      }
      const polygon = section(p.x);
      let result = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
        const a = polygon[i];
        const b = polygon[j];
        if (
          a !== undefined &&
          b !== undefined &&
          a.y > p.y !== b.y > p.y &&
          p.z < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
        ) {
          result = !result;
        }
      }
      return result;
    };
    bike.group.updateWorldMatrix(true, true);
    const parts = [
      ...meshes(bike.objects.frame),
      ...meshes(bike.objects['oil-tank']),
      ...meshes(bike.objects['fender-rear']).filter((m) => m.name === 'fender-rear-strut'),
    ];
    const offenders = new Set<string>();
    const vertex = new Vector3();
    const matrix = new Matrix4();
    for (const part of parts) {
      const position = part.geometry.getAttribute('position');
      const instances = part instanceof InstancedMesh ? part.count : 1;
      for (let k = 0; k < instances; k += 1) {
        if (part instanceof InstancedMesh) {
          part.getMatrixAt(k, matrix);
          matrix.premultiply(part.matrixWorld);
        } else {
          matrix.copy(part.matrixWorld);
        }
        for (let i = 0; i < position.count; i += 1) {
          vertex.fromBufferAttribute(position, i).applyMatrix4(matrix).sub(LAYOUT.seatLow);
          if (inside(vertex)) {
            offenders.add(part.name);
          }
        }
      }
    }
    expect([...offenders]).toEqual([]);
    /* The seat itself stays where it was: same height, same fit on the fender. */
    expect(LAYOUT.seatLow.y).toBeCloseTo(0.675, 6);
  });

  it('gives the cylinders dense, thin cooling fins', () => {
    const { barrel, head } = ENGINE_DIMENSIONS.fins;
    const pitch = (barrel.to - barrel.from) / (barrel.count - 1);
    expect(pitch).toBeLessThan(0.008);
    expect(ENGINE_DIMENSIONS.fins.thickness).toBeLessThan(0.003);
    const fins = bike.objects['engine-block'].getObjectByName('engine-fins');
    expect(fins instanceof InstancedMesh ? fins.count : 0).toBe((barrel.count + head.count) * 2);
  });

  it('builds the lower engine as gloss black castings, no satin grey on the cases', () => {
    const engine = bike.objects['engine-block'];
    /* The crankcase and the gearbox side cover are deep gloss (see the next test). */
    for (const name of [
      'engine-transmission',
      'engine-oil-pan',
      'engine-sump-ribs',
      'engine-cam-pad',
      'engine-pump-cover',
      'engine-case-bosses',
    ]) {
      const part = engine.getObjectByName(name);
      expect(part !== undefined && 'material' in part ? part.material : null).toBe(
        bike.materials.cast,
      );
    }
    const { cast } = bike.materials;
    expect(cast.roughness).toBeLessThan(0.2);
    expect(cast.clearcoat).toBe(1);
    expect(cast.clearcoatRoughness).toBeLessThan(0.05);
    expect(cast.color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.05);
    const lower = [
      ...meshes(engine).filter((m) => !/barrel|fins/.test(m.name)),
      ...meshes(bike.objects['primary-drive']),
    ];
    expect(lower.filter((m) => m.material === bike.materials.satin).map((m) => m.name)).toEqual([]);
  });

  it('paints the clamps, mufflers, pegs, lower fairing, crankcase and gearbox cover deep gloss only', () => {
    /* The parts marked on the hero-view screenshots (stages 3g and 10): the clamps (the
       lower one over the front wheel), the mufflers, the forward pegs, the lower fairing with
       its vent plate, the crankcase with its ribs and the gearbox side cover with its fins
       and bearing cap by the forward peg. */
    const marked: Partial<Record<ObjectId, readonly string[]>> = {
      'triple-clamps': ['fork-clamp-upper', 'fork-clamp-lower'],
      mufflers: [
        'exhaust-muffler-lower-shell',
        'exhaust-muffler-lower-seam',
        'exhaust-muffler-lower-tip',
        'exhaust-muffler-upper-shell',
        'exhaust-muffler-upper-seam',
        'exhaust-muffler-upper-tip',
      ],
      footpegs: [
        'frame-footpeg',
        'frame-footpeg-pads',
        'frame-footpeg-mount',
        'frame-footpeg-boss',
      ],
      'lower-fairing': [
        'lower-fairing-vent-face',
        'lower-fairing-side-face',
        'lower-fairing-vent-plate',
        'lower-fairing-nose',
      ],
      'engine-block': [
        'engine-crankcase',
        'engine-case-faces',
        'engine-case-ribs',
        'engine-transmission-cover',
        'engine-transmission-fins',
        'engine-transmission-cap',
      ],
    };
    const { deepGloss } = bike.materials;
    for (const id of OBJECT_IDS) {
      const names = marked[id] ?? [];
      const objectMeshes = meshes(bike.objects[id]);
      for (const name of names) {
        const parts = objectMeshes.filter((m) => m.name === name);
        expect(parts.length).toBeGreaterThan(0);
        expect(parts.every((m) => m.material === deepGloss)).toBe(true);
      }
      const others = objectMeshes.filter((m) => m.material === deepGloss);
      expect(others.map((m) => m.name).filter((name) => !names.includes(name))).toEqual([]);
    }
    expect(deepGloss.roughness).toBeGreaterThanOrEqual(0.15);
    expect(deepGloss.roughness).toBeLessThanOrEqual(0.25);
    expect(deepGloss.clearcoat).toBe(1);
    expect(deepGloss.clearcoatRoughness).toBeLessThan(0.05);
    expect(deepGloss.specularIntensity).toBeLessThanOrEqual(bike.materials.paint.specularIntensity);
    expect(deepGloss.color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.05);
  });

  it('keeps the engine bay black and glossy: hard clear coats, weak studio reflections', () => {
    const { satin, cast, ceramic, gloss } = bike.materials;
    for (const material of [satin, cast, ceramic, gloss]) {
      expect(material.clearcoat).toBe(1);
      expect(material.clearcoatRoughness).toBeLessThanOrEqual(0.04);
      expect(material.specularIntensity).toBeLessThanOrEqual(0.4);
    }
    expect(ceramic.roughness).toBeLessThanOrEqual(0.25);
    for (const id of ['satin', 'cast', 'ceramic', 'gloss'] as const) {
      expect(BIKE_REFLECTIONS[id]).toBeLessThan(BIKE_REFLECTIONS.paint);
    }
    /* The headers keep the ceramic coat; the air cleaner face is a smooth gloss casting. */
    const headers = meshes(bike.objects['exhaust-headers']).filter((m) => m.material === ceramic);
    expect(headers.length).toBeGreaterThan(0);
    const plate = bike.objects['air-cleaner'].getObjectByName('engine-air-cleaner-plate');
    expect(plate !== undefined && 'material' in plate ? plate.material : null).toBe(cast);
    /* Copper accents and black chrome stay as they were. */
    expect(bike.materials.copper.roughness).toBe(BIKE_MATERIAL_CONFIG.copper.roughness);
    expect(bike.materials.darkChrome.roughness).toBe(BIKE_MATERIAL_CONFIG.darkChrome.roughness);
    expect(BIKE_REFLECTIONS.copper).toBeGreaterThan(1);
    expect(BIKE_REFLECTIONS.darkChrome).toBe(1);
  });

  it('breaks the case faces and covers up with crisp cast relief', () => {
    const engine = bike.objects['engine-block'];
    const { caseFace, transmissionCover } = ENGINE_DIMENSIONS;
    expect(caseFace.ribs.length + caseFace.leftRibs.length).toBeGreaterThanOrEqual(8);
    const bosses = engine.getObjectByName('engine-case-bosses');
    expect(bosses instanceof InstancedMesh ? bosses.count : 0).toBeGreaterThanOrEqual(12);
    const fins = engine.getObjectByName('engine-transmission-fins');
    expect(fins !== undefined && 'geometry' in fins).toBe(true);
    /* The face is crowned, not flat: its height grows from the rim in to the middle. */
    const heights = caseFace.shell.profile.map(([, h]) => h);
    expect(Math.max(...heights) - (heights[3] ?? 0)).toBeGreaterThan(0.005);
    expect(transmissionCover.profile.length).toBeGreaterThanOrEqual(8);
    /* Creased shells keep their own normals either side of a step: some positions carry
       more than one normal (a smooth shell would have exactly one per position). */
    for (const [object, name] of [
      ['engine-block', 'engine-transmission-cover'],
      ['engine-block', 'engine-cam-cover'],
      ['primary-drive', 'engine-primary-cover'],
    ] as const) {
      const part = bike.objects[object].getObjectByName(name);
      const geometry = part !== undefined && 'geometry' in part ? part.geometry : null;
      expect(geometry).not.toBeNull();
      expect(splitNormals(geometry as BufferGeometry)).toBeGreaterThan(20);
    }
  });

  it('forges the pedal and the shifter and links them with rods, clevises and nuts', () => {
    const pegs = bike.objects.footpegs;
    for (const name of [
      'frame-brake-pedal',
      'frame-shifter',
      'frame-lever-hub',
      'frame-footpeg-bracket',
      'frame-brake-spring',
      'frame-shift-lever',
      'rear-master-boot',
      'rear-master-hose',
      'rear-master-mount',
    ]) {
      expect(pegs.getObjectByName(name)).toBeDefined();
    }
    const nuts = pegs.getObjectByName('frame-rod-nuts');
    expect(nuts instanceof InstancedMesh ? nuts.count : 0).toBe(4);
    /* Forged bar, not a round tube: thinner across the pivot axis than in the lever plane. */
    const { lever } = FRAME_DIMENSIONS.footpeg;
    expect(lever.half).toBeLessThan(lever.halfDepth * 0.7);
  });

  it('hangs the lower header from the pan ribs on an isolator, clear of the pan', () => {
    const headers = bike.objects['exhaust-headers'];
    const tab = headers.getObjectByName('exhaust-hanger-tab');
    expect(tab).toBeDefined();
    const panFace = ENGINE_DIMENSIONS.oilPan.halfDepth + ENGINE_DIMENSIONS.sump.ribs.out - 1e-6;
    expect(worldBox(tab ?? headers).min.z).toBeGreaterThan(panFace);
    expect(headers.getObjectByName('exhaust-hanger-isolator')).toBeDefined();
    const jointNuts = bike.objects.mufflers.getObjectByName('exhaust-joint-nuts');
    expect(jointNuts instanceof InstancedMesh ? jointNuts.count : 0).toBe(4);
  });

  it('stitches the seat with black thread', () => {
    const stitches = bike.objects.seat.getObjectByName('seat-stitches');
    expect(stitches !== undefined && 'material' in stitches ? stitches.material : null).toBe(
      bike.materials.thread,
    );
  });

  it('explodes along the assembly vectors and comes back together', () => {
    const disposable = createBike(TEST_COLORS);
    const before = disposable.objects.tank.position.clone();
    disposable.setExplode(1);
    const moved = disposable.objects.tank.position.clone().sub(before);
    expect(moved.toArray()).toEqual([...ASSEMBLY.tank.explode]);
    disposable.setExplode(0);
    expect(disposable.objects.tank.position.distanceTo(before)).toBeLessThan(1e-9);
    disposable.dispose();
  });

  it('frees every geometry and material on dispose', () => {
    const disposable = createBike(TEST_COLORS);
    const geometries = new Set<BufferGeometry>(meshes(disposable.group).map((m) => m.geometry));
    let freed = 0;
    for (const geometry of geometries) {
      geometry.addEventListener('dispose', () => {
        freed += 1;
      });
    }
    let materialsFreed = 0;
    for (const id of BIKE_MATERIAL_IDS) {
      disposable.materials[id].addEventListener('dispose', () => {
        materialsFreed += 1;
      });
    }
    disposable.dispose();
    expect(freed).toBe(geometries.size);
    expect(materialsFreed).toBe(BIKE_MATERIAL_IDS.length);
  });
});
