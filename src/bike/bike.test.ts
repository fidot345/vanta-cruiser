import { InstancedMesh, Matrix4, Vector2, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
  BIKE_LAYOUT,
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
import { GROUP_IDS, OBJECT_IDS } from './object-ids.ts';
import { rearFenderTop } from './shared/fender.ts';
import { BAR_CORNERS } from './shared/handlebar.ts';
import { seatSurface } from './shared/seat.ts';
import { countTriangles, meshes, TEST_COLORS, worldBox } from './test-utils.ts';

describe('bike model (stage 3d polish)', () => {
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

  it('stays within the 500–600k triangle budget (BRIEF 7.1)', () => {
    expect(countTriangles(bike.group)).toBeLessThan(600_000);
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
