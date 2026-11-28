import { Box3, Color, type BufferGeometry, type Mesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { BIKE_LAYOUT, TYRES } from '../config/bike.ts';
import { isMesh } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';
import { ASSEMBLY, PART_IDS } from './assembly.ts';
import { createBike } from './bike.ts';
import { LAYOUT, tyreSize } from './layout.ts';

const colors: SceneColors = {
  black: new Color(0x050505),
  graphite: new Color(0x1a1a1a),
  copper: new Color(0xb87333),
  copperLight: new Color(0xe0a070),
  text: new Color(0xf2f2f2),
};

function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((object) => {
    if (isMesh(object)) {
      found.push(object);
    }
  });
  return found;
}

const box = (object: Object3D): Box3 => {
  object.updateWorldMatrix(true, true);
  return new Box3().setFromObject(object);
};

describe('bike model (stage 2 silhouette)', () => {
  const bike = createBike(colors);

  it('builds all ten part groups with real geometry', () => {
    expect(Object.keys(bike.parts).sort()).toEqual([...PART_IDS].sort());
    for (const id of PART_IDS) {
      const part = bike.parts[id];
      expect(part.name).toBe(id);
      const partMeshes = meshes(part);
      expect(partMeshes.length).toBeGreaterThan(0);
      for (const mesh of partMeshes) {
        const position = mesh.geometry.getAttribute('position');
        expect(position.count).toBeGreaterThan(0);
        expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('has real-scale proportions', () => {
    const size = box(bike.group);
    const length = size.max.x - size.min.x;
    expect(length).toBeGreaterThan(2.25);
    expect(length).toBeLessThan(2.45);
    expect(size.min.y).toBeCloseTo(0, 2);
    expect(size.max.y).toBeGreaterThan(1.35);
    expect(size.max.y).toBeLessThan(1.6);
    expect(size.max.z - size.min.z).toBeLessThan(1);
  });

  it('uses 240/40 R18 tyres on a 1.665 m wheelbase', () => {
    for (const spec of [TYRES.front, TYRES.rear]) {
      expect(spec).toEqual({ widthMm: 240, aspectPct: 40, rimIn: 18 });
      expect(tyreSize(spec).outerRadius * 2).toBeCloseTo(0.6492, 4);
    }
    expect(LAYOUT.frontAxle.x - LAYOUT.rearAxle.x).toBeCloseTo(1.665, 6);
    const front = box(bike.parts.wheels.getObjectByName('wheel-front') ?? bike.group);
    expect(front.max.z - front.min.z).toBeCloseTo(0.24, 2);
  });

  it('places the seat low point at the seat height', () => {
    expect(ASSEMBLY.seat.position[1]).toBe(BIKE_LAYOUT.seatHeight);
    expect(BIKE_LAYOUT.seatHeight).toBeCloseTo(0.675, 3);
  });

  it('keeps the steering geometry consistent', () => {
    const forkOffset = LAYOUT.forkOffset;
    expect(forkOffset).toBeGreaterThan(0);
    expect(forkOffset).toBeLessThan(0.08);
    expect(LAYOUT.upperClamp.y).toBeCloseTo(BIKE_LAYOUT.upperClampHeight, 6);
  });

  it('runs the exhaust on the right side', () => {
    expect(box(bike.parts.exhaust).min.z).toBeGreaterThan(0);
  });

  it('has an explode vector for every part except the frame', () => {
    for (const id of PART_IDS) {
      const length = Math.hypot(...ASSEMBLY[id].explode);
      if (id === 'frame') {
        expect(length).toBe(0);
      } else {
        expect(length).toBeGreaterThan(0.2);
      }
    }
  });

  it('frees every geometry and material on dispose', () => {
    const disposable = createBike(colors);
    const geometries = new Set<BufferGeometry>(meshes(disposable.group).map((m) => m.geometry));
    let freed = 0;
    for (const geometry of geometries) {
      geometry.addEventListener('dispose', () => {
        freed += 1;
      });
    }
    let materialsFreed = 0;
    for (const material of [
      disposable.materials.matteBlack,
      disposable.materials.glossBlack,
      disposable.materials.copper,
      disposable.materials.rubber,
      disposable.materials.lens,
    ]) {
      material.addEventListener('dispose', () => {
        materialsFreed += 1;
      });
    }
    disposable.dispose();
    expect(freed).toBe(geometries.size);
    expect(materialsFreed).toBe(5);
  });
});
