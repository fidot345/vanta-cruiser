import {
  Box3,
  DoubleSide,
  InstancedMesh,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Raycaster,
  Texture,
  Vector2,
  Vector3,
  type BufferGeometry,
  type MeshPhysicalMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';
import {
  BIKE_LAYOUT,
  BIKE_MATERIAL_CONFIG,
  BIKE_REFLECTIONS,
  BRAKE_DIMENSIONS,
  CABLE_DIMENSIONS,
  ENGINE_DIMENSIONS,
  EXHAUST_DIMENSIONS,
  FORK_DIMENSIONS,
  FRAME_DIMENSIONS,
  HANDLEBAR_DIMENSIONS,
  LOWER_FAIRING_DIMENSIONS,
  TYRES,
  WHEEL_DIMENSIONS,
  WHEEL_FACE_DETAIL,
} from '../config/bike.ts';
import { CAMERA_CONFIG } from '../config/camera.ts';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { OBJECT_SPECS } from '../data/specs.ts';
import { ASSEMBLY } from './assembly.ts';
import { createBike } from './bike.ts';
import { degToRad, mirrorZ } from './geometry.ts';
import { LAYOUT, tyreSize } from './layout.ts';
import { BIKE_MATERIAL_IDS } from './materials.ts';
import { GROUP_IDS, OBJECT_IDS, type ObjectId } from './object-ids.ts';
import { beltTeeth } from './parts/belt-drive.ts';
import { rearFenderTop } from './shared/fender.ts';
import { BAR_CORNERS, handlebarSide, uprightTube } from './shared/handlebar.ts';
import { seatSurface } from './shared/seat.ts';
import { tyreSection } from './tyre.ts';
import {
  barClearance,
  beltSeats,
  countTriangles,
  facing,
  insideOut,
  meshBoxes,
  meshes,
  openEdges,
  pathDistance,
  smallest,
  splitNormals,
  surfacePoints,
  TEST_COLORS,
  worldBox,
} from './test-utils.ts';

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

  it('draws every part from the outside, none inside out', () => {
    /*
     * Two open sheets have no outside to measure a volume from: the bowl of the headlight's
     * reflector, seen from inside, and the panel lying on the seat. They face the viewer.
     */
    const sheets: Readonly<Record<string, Vector3>> = {
      'headlight-reflector': new Vector3(1, 0, 0),
      'seat-panel': new Vector3(0, 1, 0),
    };
    bike.group.updateWorldMatrix(true, true);
    const all = meshes(bike.group);
    const found = all
      .filter((mesh) => !(mesh.name in sheets))
      .flatMap((mesh) => {
        const reason = insideOut(mesh);
        return reason === null ? [] : [`${mesh.name}: ${reason}`];
      });
    expect(found).toEqual([]);
    for (const [name, viewer] of Object.entries(sheets)) {
      const sheet = all.find((mesh) => mesh.name === name);
      if (sheet === undefined) {
        throw new Error(`${name} missing`);
      }
      const { against, toward } = facing(sheet.geometry);
      expect(against, name).toBe(0);
      expect(toward.transformDirection(sheet.matrixWorld).dot(viewer), name).toBeGreaterThan(0.9);
    }
  });

  it('softens the coats of long thin parts: the bar, the master cylinder, the belt guard, the levers', () => {
    /* Session 31c-2: turned outwards, they caught the lamps as a blown-out spot or as beads. */
    const { lacquer, leverChrome, paint, darkChrome } = bike.materials;
    const users = (material: MeshPhysicalMaterial): string[] =>
      meshes(bike.group)
        .filter((mesh) => mesh.material === material)
        .map((mesh) => mesh.name)
        .sort();
    expect(users(lacquer)).toEqual([
      'belt-guard',
      'belt-guard-lip',
      'handlebar-bar',
      'handlebar-master-cylinder',
    ]);
    expect(users(leverChrome)).toEqual(['handlebar-lever']);
    expect(lacquer.clearcoat).toBe(BIKE_MATERIAL_CONFIG.lacquer.clearcoat);
    expect(lacquer.clearcoat).toBeLessThan(paint.clearcoat);
    expect(lacquer.clearcoatRoughness).toBeGreaterThan(paint.clearcoatRoughness);
    expect(leverChrome.roughness).toBe(BIKE_MATERIAL_CONFIG.leverChrome.roughness);
    expect(leverChrome.roughness).toBeGreaterThan(darkChrome.roughness);
    expect(leverChrome.color.equals(darkChrome.color)).toBe(true);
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

  it('machines the front wheel face clear of its brake; the rear keeps the plain face', () => {
    const front = bike.objects['wheel-front'];
    const named = (name: string) => meshes(front).find((each) => each.name === name);
    for (const part of ['lip', 'face', 'hub', 'hub-flange', 'hub-bolts', 'ribs']) {
      expect(named(`wheel-front-${part}`), part).toBeDefined();
    }
    expect(meshes(bike.objects['wheel-rear']).map((each) => each.name)).toEqual([
      'wheel-rear-tyre',
      'wheel-rear-body',
      'wheel-rear-rings',
      'wheel-rear-inserts',
    ]);
    /* Points in the frame of the front axle, where both the wheel and its brake sit. */
    const axle = LAYOUT.frontAxle;
    const local = (box: Box3): Box3 => box.clone().translate(axle.clone().negate());
    const boxesOf = (root: Mesh | undefined): Box3[] =>
      root === undefined ? [] : meshBoxes(root).map(local);
    const ribs = boxesOf(named('wheel-front-ribs'));
    expect(ribs).toHaveLength(WHEEL_FACE_DETAIL.ribs.count);
    expect(ribs.every((box) => box.min.z > 0)).toBe(true);
    /* The brake side: the disc carrier over the hub and the caliper's inner half over the face. */
    const brake = bike.objects['brake-front'];
    const nearest = (part: string): number => {
      const found = meshes(brake).find((each) => each.name === `brake-front-${part}`);
      expect(found, part).toBeDefined();
      return Math.min(...boxesOf(found).map((box) => -box.max.z));
    };
    const carrier = nearest('carrier');
    const caliper = nearest('caliper-inner');
    const caliperInner = BRAKE_DIMENSIONS.caliper.inner;
    for (const part of ['lip', 'face', 'hub', 'hub-flange', 'hub-bolts']) {
      const mesh = named(`wheel-front-${part}`);
      const left = meshBoxes(mesh ?? front).map(local);
      for (const box of left.filter((each) => each.min.z < 0)) {
        expect(-box.min.z, part).toBeLessThan(carrier);
      }
      if (mesh !== undefined && !('isInstancedMesh' in mesh)) {
        const position = mesh.geometry.getAttribute('position');
        for (let i = 0; i < position.count; i += 1) {
          const p = new Vector3().fromBufferAttribute(position, i);
          if (p.z < 0 && Math.hypot(p.x, p.y) > caliperInner) {
            expect(-p.z, part).toBeLessThan(caliper);
          }
        }
      }
    }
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
    expect(BIKE_LAYOUT.seatHeight).toBeCloseTo(0.66, 3);
    expect(OBJECT_SPECS.seat.facts).toContain('660 mm seat height');
    expect(LAYOUT.forkOffset).toBeGreaterThan(0);
    expect(LAYOUT.forkOffset).toBeLessThan(0.08);
    expect(LAYOUT.upperClamp.y).toBeCloseTo(BIKE_LAYOUT.upperClampHeight, 6);
  });

  it('runs the exhaust on the right side', () => {
    expect(worldBox(bike.objects['exhaust-headers']).min.z).toBeGreaterThan(0);
    expect(worldBox(bike.objects.mufflers).min.z).toBeGreaterThan(0);
  });

  it('builds the bar from the photo: 2 in uprights bowed back, 1 in where it is clamped', () => {
    const { bar } = HANDLEBAR_DIMENSIONS;
    expect(bar.radius * 2).toBeCloseTo(0.0508, 6);
    expect(bar.thinRadius * 2).toBeCloseTo(0.0254, 6);
    const tubes = meshes(bike.objects.handlebar).find((mesh) => mesh.name === 'handlebar-bar');
    expect(tubes?.material).toBe(bike.materials.lacquer);
    /* Both corners are welded points: the tubes turn sharply on them, with no arc. */
    const { bottom, top, knee, end } = BAR_CORNERS;
    const side = handlebarSide(1);
    const { path } = uprightTube(side);
    const [foot, next, before, head] = [path[0], path[1], path.at(-2), path.at(-1)];
    if (!foot || !next || !before || !head) {
      throw new Error('the upright has no path');
    }
    const angle = (a: Vector3, c: Vector3): number => (a.angleTo(c) * 180) / Math.PI;
    expect(angle(new Vector3(0, 0, 1), next.clone().sub(foot))).toBeGreaterThan(70);
    expect(angle(head.clone().sub(before), knee.clone().sub(top))).toBeGreaterThan(90);
    /* The middle of the upright bows back off its chord by 15 mm or so, as on the photo. */
    const chord = top.clone().sub(bottom).normalize();
    const bows = path.map((point) => {
      const off = point.clone().sub(bottom);
      return off.addScaledVector(chord, -off.dot(chord));
    });
    const bow = bows.reduce((a, c) => (c.length() > a.length() ? c : a));
    expect(bow.length()).toBeGreaterThan(0.012);
    expect(bow.length()).toBeLessThan(0.02);
    expect(bow.x).toBeLessThan(0);
    /* From the point the bar runs back to the grip almost level (within 15°). */
    const drop = Math.asin(-side.along.y) * (180 / Math.PI);
    expect(drop).toBeGreaterThan(0);
    expect(drop).toBeLessThan(15);
    expect(side.along.x).toBeLessThan(0);
    /* The callout says what the model is. */
    expect(top.y - bottom.y).toBeCloseTo(0.3, 3);
    expect(end.z * 2).toBeCloseTo(1.2, 3);
    expect(OBJECT_SPECS.handlebar.facts).toEqual([
      '2 in (51 mm) steel ape-hanger',
      'Tapers to 1 in at the grips',
      '300 mm rise, 1,200 mm wide',
    ]);
  });

  /** Points of a mesh in the handlebar frame, about `step` apart. */
  const barPoints = (mesh: Mesh, step: number): Vector3[] =>
    surfacePoints(mesh, step).map((point) => point.sub(LAYOUT.upperClamp));

  it('welds the tubes of the bar without cracks, on the axes the clearances are taken from', () => {
    const clearance = barClearance();
    const bars = meshes(bike.objects.handlebar).filter((mesh) => mesh.name === 'handlebar-bar');
    const vertices = bars.flatMap((mesh) => {
      const position = mesh.geometry.getAttribute('position');
      return Array.from({ length: position.count }, (_, i) =>
        new Vector3().fromBufferAttribute(position, i),
      );
    });
    const { radial, radius, thinRadius } = HANDLEBAR_DIMENSIONS.bar;
    /* Only the four points of the welds stand proud of the round tubes. */
    const proud = vertices.filter((point) => clearance(point) > 0.0005);
    const { bottom, top } = BAR_CORNERS;
    const corners = [bottom, top].flatMap((corner) => [corner, mirrorZ(corner)]);
    for (const point of proud) {
      expect(Math.min(...corners.map((each) => each.distanceTo(point)))).toBeLessThan(radius * 1.8);
    }
    /* On each mitre plane the rings of the two tubes are one ring. */
    const side = handlebarSide(1);
    const { path } = uprightTube(side);
    const rise = (path[1] ?? top).clone().sub(bottom).normalize();
    const crest = top
      .clone()
      .sub(path.at(-2) ?? bottom)
      .normalize();
    const reach = side.knee.clone().sub(top).normalize();
    for (const [corner, plane] of [
      [bottom, new Vector3(0, 0, 1).add(rise).normalize()],
      [top, crest.add(reach).normalize()],
    ] as const) {
      const ring = vertices.filter(
        (point) =>
          point.distanceTo(corner) < radius * 2 &&
          Math.abs(point.clone().sub(corner).dot(plane)) < 2e-6,
      );
      const distinct: Vector3[] = [];
      for (const point of ring) {
        if (!distinct.some((each) => each.distanceTo(point) < 5e-6)) {
          distinct.push(point);
        }
      }
      expect(ring.length).toBeGreaterThanOrEqual(2 * radial);
      expect(distinct.length).toBe(radial);
    }
    expect(smallest(vertices.map(clearance))).toBeGreaterThan(-thinRadius - 1e-6);
  });

  it('sits the controls, the mirrors and the risers on the bar and the clamp, no cuts, no gaps', () => {
    const clearance = barClearance();
    const nearest = (id: ObjectId, name?: string): number => {
      const found = meshes(bike.objects[id]).filter(
        (mesh) => name === undefined || mesh.name === name,
      );
      expect(found.length, name ?? id).toBeGreaterThan(0);
      return smallest(found.flatMap((mesh) => barPoints(mesh, 0.008).map(clearance)));
    };
    /* Nothing cuts the 2 in tube: the parts beside it stay clear, what holds it has a bore. */
    for (const id of [
      'headlight-nacelle',
      'fork',
      'triple-clamps',
      'tank',
      'tank-gauge',
    ] as const) {
      expect(nearest(id), id).toBeGreaterThan(0.003);
    }
    for (const name of new Set(meshes(bike.objects.controls).map((mesh) => mesh.name))) {
      expect(nearest('controls', name), name).toBeGreaterThan(0);
    }
    for (const name of ['handlebar-grip', 'handlebar-switch', 'handlebar-perch']) {
      expect(nearest('controls', name), name).toBeLessThan(0.0005);
    }
    /* The mirror's boss is let into the perch, short of the tube. */
    const { perch, bar } = HANDLEBAR_DIMENSIONS;
    const wall = perch.radius - bar.thinRadius;
    expect(nearest('mirrors', 'mirror-mount')).toBeLessThan(wall);
    expect(nearest('mirrors', 'mirror-mount')).toBeGreaterThan(wall / 2);
    /* Both risers stand flat on the raked upper clamp. */
    const plate = meshes(bike.objects['triple-clamps']).find(
      (mesh) => mesh.name === 'fork-clamp-upper',
    );
    const riser = meshes(bike.objects.handlebar).find((mesh) => mesh.name === 'handlebar-riser');
    if (plate === undefined || riser === undefined) {
      throw new Error('the riser or the clamp is missing');
    }
    const down = LAYOUT.steeringUp.clone().negate();
    const feet = surfacePoints(riser, 0.004).filter(
      (point) => Math.abs(point.clone().sub(LAYOUT.upperClamp).dot(LAYOUT.steeringUp)) < 1e-5,
    );
    expect(feet.length).toBeGreaterThan(32);
    for (const foot of feet) {
      const from = foot.clone().addScaledVector(down, -0.001);
      const [hit] = new Raycaster(from, down).intersectObject(plate, false);
      expect(hit?.distance ?? Infinity).toBeLessThan(0.0012);
    }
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

  /** The first mesh of that name on the right side (the side the hero camera sees). */
  const rightMesh = (objectId: ObjectId, name: string): Mesh => {
    bike.group.updateMatrixWorld(true);
    const found = meshes(bike.objects[objectId]).find(
      (mesh) => mesh.name === name && mesh.matrixWorld.determinant() > 0,
    );
    if (found === undefined) {
      throw new Error(`${name} missing`);
    }
    return found;
  };
  const localBox = (mesh: Mesh): Box3 => {
    mesh.geometry.computeBoundingBox();
    return mesh.geometry.boundingBox ?? new Box3();
  };

  it('rounds the lower clamp deep underneath on the outline and thickness of the upper one', () => {
    const lower = rightMesh('triple-clamps', 'fork-clamp-lower');
    const box = localBox(lower);
    const upper = localBox(rightMesh('triple-clamps', 'fork-clamp-upper'));
    const { lowerThickness, lowerRound } = FORK_DIMENSIONS.clamp;
    expect(box.min.y).toBeCloseTo(0, 6);
    expect(box.max.y).toBeCloseTo(lowerThickness, 6);
    for (const axis of ['x', 'z'] as const) {
      expect(Math.abs(box.min[axis] - upper.min[axis])).toBeLessThan(0.001);
      expect(Math.abs(box.max[axis] - upper.max[axis])).toBeLessThan(0.001);
    }
    /* The flat underside stops where the deep round begins: that far in from the front. */
    const position = lower.geometry.getAttribute('position');
    let underside = -Infinity;
    for (let i = 0; i < position.count; i += 1) {
      if (position.getY(i) < 1e-6) {
        underside = Math.max(underside, position.getX(i));
      }
    }
    expect(box.max.x - underside).toBeCloseTo(lowerRound.bottom.inset, 3);
    expect(splitNormals(lower.geometry)).toBe(0);
  });

  it('crowns the lower fairing faces and keeps the size of the flat fairing', () => {
    /* Precise box of the flat faces of stage 3g: the crown is set back, the size is kept. */
    const flat = new Box3(new Vector3(0.2717, 0.0939, -0.1494), new Vector3(0.46, 0.6413, 0.1494));
    const fairing = new Box3().setFromObject(bike.objects['lower-fairing'], true);
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(Math.abs(fairing.min[axis] - flat.min[axis])).toBeLessThan(0.001);
      expect(Math.abs(fairing.max[axis] - flat.max[axis])).toBeLessThan(0.001);
    }
    /* The outer face turns across and up the panel: its normals fan out from the mean. */
    for (const name of ['lower-fairing-vent-face', 'lower-fairing-side-face']) {
      const { geometry } = rightMesh('lower-fairing', name);
      const normal = geometry.getAttribute('normal');
      const face: Vector3[] = [];
      for (let i = 0; i < normal.count; i += 1) {
        const n = new Vector3().fromBufferAttribute(normal, i);
        if (n.z > 0.8) {
          face.push(n);
        }
      }
      const mean = face.reduce((sum, n) => sum.add(n), new Vector3()).normalize();
      const spread = Math.max(...face.map((n) => n.angleTo(mean)));
      expect(spread).toBeGreaterThan(degToRad(8));
    }
  });

  it('closes the crowned fairing faces and the rounded clamp: no cracks along the grid', () => {
    for (const [id, name] of [
      ['lower-fairing', 'lower-fairing-vent-face'],
      ['lower-fairing', 'lower-fairing-side-face'],
      ['lower-fairing', 'lower-fairing-vent-plate'],
      ['triple-clamps', 'fork-clamp-lower'],
    ] as const) {
      expect(openEdges(rightMesh(id, name).geometry)).toBe(0);
    }
  });

  it('lets the crowned fairing faces mirror the studio panels to the hero camera', () => {
    /* Each face is sampled over its triangles, weighted by how large it looks from the
       camera; a sample counts when its mirror ray from the clear coat meets a softbox (the
       environment is looked up by direction from the origin). The flat faces of stage 3g
       mirrored a panel over 0–3% of what the camera saw of them. */
    const view = CAMERA_CONFIG.views.threeQuarter;
    const eye = new Vector3(view.position.x, view.position.y, view.position.z);
    const material = new MeshBasicMaterial({ side: DoubleSide });
    const panels = LIGHTING_CONFIG.environment.softboxes.map((box) => {
      const panel = new Mesh(new PlaneGeometry(...box.size), material);
      panel.position.set(...box.position);
      panel.lookAt(...box.aim);
      panel.updateMatrixWorld(true);
      return panel;
    });
    const mirror = new Raycaster();
    const samples = 2;
    for (const name of [
      'lower-fairing-vent-face',
      'lower-fairing-side-face',
      'lower-fairing-vent-plate',
    ]) {
      const face = rightMesh('lower-fairing', name);
      const position = face.geometry.getAttribute('position');
      const normal = face.geometry.getAttribute('normal');
      const index = face.geometry.index;
      const normalMatrix = new Matrix3().getNormalMatrix(face.matrixWorld);
      const corners = [0, 1, 2].map(() => ({ p: new Vector3(), n: new Vector3() }));
      let seen = 0;
      let lit = 0;
      for (let t = 0; t < (index?.count ?? position.count); t += 3) {
        corners.forEach((corner, k) => {
          const i = index?.getX(t + k) ?? t + k;
          corner.p.fromBufferAttribute(position, i).applyMatrix4(face.matrixWorld);
          corner.n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
        });
        const [a, b, c] = corners;
        if (a === undefined || b === undefined || c === undefined) {
          continue;
        }
        const area = b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p)).length() / 2;
        for (let i = 0; i <= samples; i += 1) {
          for (let j = 0; j <= samples - i; j += 1) {
            const u = (i + 1 / 3) / (samples + 1);
            const v = (j + 1 / 3) / (samples + 1);
            const w = 1 - u - v;
            const p = a.p.clone().multiplyScalar(w).addScaledVector(b.p, u).addScaledVector(c.p, v);
            const n = a.n.clone().multiplyScalar(w).addScaledVector(b.n, u).addScaledVector(c.n, v);
            n.normalize();
            const look = p.clone().sub(eye);
            const distance = look.length();
            look.normalize();
            const facing = -look.dot(n);
            if (facing <= 0) {
              continue;
            }
            const weight = (area * facing) / (distance * distance);
            seen += weight;
            mirror.set(new Vector3(), look.addScaledVector(n, 2 * facing));
            if (mirror.intersectObjects(panels, false).length > 0) {
              lit += weight;
            }
          }
        }
      }
      expect(lit / seen, name).toBeGreaterThan(0.15);
    }
    for (const panel of panels) {
      panel.geometry.dispose();
    }
    material.dispose();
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

  it('wraps the rear fender closely round the tyre, in gloss black (session 31i)', () => {
    const shell = meshes(bike.objects['fender-rear']).find((m) => m.name === 'fender-rear-shell');
    if (shell === undefined) {
      throw new Error('fender-rear-shell missing');
    }
    expect(shell.material).toBe(bike.materials.paint);
    const fender = FRAME_DIMENSIONS.rearFender;
    /* Distance of every point of the shell from the tyre's own section. */
    const tyre = tyreSection(TYRES.rear).points;
    const position = shell.geometry.getAttribute('position');
    const gaps = Array.from({ length: position.count }, (_, i) =>
      pathDistance(
        new Vector2(Math.hypot(position.getX(i), position.getY(i)), position.getZ(i)),
        tyre,
      ),
    );
    expect(Math.min(...gaps)).toBeGreaterThan(0.01);
    expect(Math.max(...gaps)).toBeLessThan(0.028);
    const crown = rearFenderTop(LAYOUT.rearAxle.x, 0) ?? 0;
    const tyreTop = LAYOUT.rearAxle.y + LAYOUT.rearTyre.outerRadius;
    expect(crown - tyreTop).toBeCloseTo(fender.crownGap + fender.thickness, 6);
    /* Its label states the sizes it is built to. */
    const width = Math.round(fender.halfWidth * 2000);
    const gap = Math.round(fender.crownGap * 1000);
    expect(fender.halfWidth).toBeGreaterThan(LAYOUT.rearTyre.halfWidth);
    expect(OBJECT_SPECS['fender-rear'].facts).toContain(
      `${String(width)} mm wide, ${String(gap)} mm over the tyre`,
    );
  });

  it('hangs the tail light on the fender tail, clear of the tyre', () => {
    const tyre = tyreSection(TYRES.rear).points;
    bike.group.updateMatrixWorld(true);
    const vertex = new Vector3();
    for (const part of meshes(bike.objects['tail-light'])) {
      const position = part.geometry.getAttribute('position');
      if (part instanceof InstancedMesh) {
        continue;
      }
      let nearest = Infinity;
      for (let i = 0; i < position.count; i += 1) {
        vertex.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld).sub(LAYOUT.rearAxle);
        const radius = Math.hypot(vertex.x, vertex.y);
        nearest = Math.min(nearest, pathDistance(new Vector2(radius, vertex.z), tyre));
      }
      expect(nearest, part.name).toBeGreaterThan(0.006);
    }
    const bracket = worldBox(
      bike.objects['tail-light'].getObjectByName('tail-light-bracket') ?? bike.group,
    );
    const shell = worldBox(
      bike.objects['fender-rear'].getObjectByName('fender-rear-shell') ?? bike.group,
    );
    expect(bracket.max.x).toBeGreaterThan(shell.min.x + 0.02);
  });

  it('keeps the seat low: its hump is a few centimetres above the fender', () => {
    const surface = seatSurface();
    const tops = Array.from({ length: 101 }, (_, k) => surface.pointAt(k / 100, Math.PI / 2));
    const crest = tops.reduce(
      (best, p) => (p.x < -0.1 && p.y > best.y ? p : best),
      new Vector3(0, -1, 0),
    );
    const crown = rearFenderTop(LAYOUT.rearAxle.x, 0) ?? 0;
    expect(crest.y + LAYOUT.seatLow.y - crown).toBeLessThan(0.05);
    /* The back runs out on the fender: no step where the seat ends. */
    const end = surface.pointAt(1, Math.PI / 2).add(LAYOUT.seatLow);
    expect(end.y - (rearFenderTop(end.x, 0) ?? 0)).toBeLessThan(0.015);
  });

  it('closes the junction of the tank and the seat: no bare tubes, no loose cable end', () => {
    bike.group.updateMatrixWorld(true);
    const bridge = worldBox(bike.objects.seat.getObjectByName('seat-bridge') ?? bike.group);
    const tank = worldBox(bike.objects.tank.getObjectByName('tank-shell') ?? bike.group);
    /* The hood reaches up into the underside of the tank and back under the cushion. */
    expect(bridge.max.y).toBeGreaterThan(tank.min.y);
    expect(bridge.max.x).toBeGreaterThan(tank.min.x + 0.1);
    expect(bridge.min.x).toBeLessThan(LAYOUT.seatLow.x + seatSurface().pointAt(0, 0).x - 0.05);

    /* From the hero camera and the photo's: the ends of the tubes and of the loom are hidden. */
    const ofFrame = (name: string): boolean => /^(frame|cable)-/.test(name);
    const ends = [
      FRAME_DIMENSIONS.backbone.at(-1),
      FRAME_DIMENSIONS.seatRail[0],
      CABLE_DIMENSIONS.loom.at(-1),
    ];
    const targets = [...meshes(bike.group)];
    const raycaster = new Raycaster();
    for (const view of ['threeQuarter', 'reference'] as const) {
      const { x, y, z } = CAMERA_CONFIG.views[view].position;
      const eye = new Vector3(x, y, z);
      for (const end of ends) {
        const point = new Vector3(...(end ?? [0, 0, 0]));
        raycaster.set(eye, point.clone().sub(eye).normalize());
        const [first] = raycaster.intersectObjects(targets, false);
        expect(first, view).toBeDefined();
        expect(ofFrame(first?.object.name ?? ''), `${view}: ${first?.object.name ?? ''}`).toBe(
          false,
        );
      }
    }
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

  it('paints the parts marked in the hero view deep gloss, and only them', () => {
    /* The parts marked on the hero-view screenshots (stages 3g and 10): the clamps (the
       lower one over the front wheel), the mufflers, the forward pegs, the lower fairing with
       its vent plate, the crankcase with its ribs and the gearbox side cover with its fins
       and bearing cap by the forward peg. Session 15, the zone under the tank and over the
       cylinders: the rocker covers with their ribs and lower housings, the tank mounting
       tabs, and the frame's backbone, steering head gussets and front engine mount. */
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
      ],
      'cylinder-heads': [
        'engine-rocker-front',
        'engine-rocker-rear',
        'engine-rocker-rib-front',
        'engine-rocker-rib-rear',
        'engine-rocker-lower-front',
        'engine-rocker-lower-rear',
      ],
      tank: ['tank-mount-front', 'tank-mount-rear'],
      frame: [
        'frame-backbone',
        'frame-head-gusset',
        'frame-engine-mount-member',
        'frame-engine-mount-plate',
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
    /* The rocker boxes keep their copper edging and matte gasket. */
    const heads = meshes(bike.objects['cylinder-heads']);
    for (const side of ['front', 'rear']) {
      const accent = heads.find((m) => m.name === `engine-rocker-accent-${side}`);
      const gasket = heads.find((m) => m.name === `engine-rocker-gasket-${side}`);
      expect(accent?.material).toBe(bike.materials.copper);
      expect(gasket?.material).toBe(bike.materials.matte);
    }
  });

  it('polishes the nose of the lower fairing: its own gloss coat, drawn from the outside', () => {
    /* Session 31c, the tall panel behind the front wheel in the hero view. */
    const { fairingNose, deepGloss, paint } = bike.materials;
    const users = meshes(bike.group).filter((m) => m.material === fairingNose);
    expect(users.map((m) => m.name)).toEqual(['lower-fairing-nose']);
    expect(fairingNose.roughness).toBe(BIKE_MATERIAL_CONFIG.fairingNose.roughness);
    expect(fairingNose.clearcoatRoughness).toBe(
      BIKE_MATERIAL_CONFIG.fairingNose.clearcoatRoughness,
    );
    expect(fairingNose.clearcoat).toBe(1);
    expect(fairingNose.roughness).toBeLessThan(Math.min(paint.roughness, deepGloss.roughness));
    expect(fairingNose.clearcoatRoughness).toBeLessThan(paint.clearcoatRoughness);
    expect(BIKE_REFLECTIONS.fairingNose).toBe(BIKE_REFLECTIONS.paint);
    /* The hero camera meets its front, and the normals there face the camera. */
    const nose = users[0];
    if (nose === undefined) {
      throw new Error('lower-fairing-nose missing');
    }
    const { position } = CAMERA_CONFIG.views.threeQuarter;
    const eye = new Vector3(position.x, position.y, position.z);
    const aim = new Vector3(LOWER_FAIRING_DIMENSIONS.noseX, 0.4, 0);
    const [hit] = new Raycaster(eye, aim.clone().sub(eye).normalize()).intersectObject(nose);
    expect(hit?.point.x).toBeGreaterThan(LOWER_FAIRING_DIMENSIONS.noseX);
    const seen = new Vector3().fromBufferAttribute(
      nose.geometry.getAttribute('normal'),
      hit?.face?.a ?? 0,
    );
    expect(seen.dot(eye.clone().sub(aim).normalize())).toBeGreaterThan(0.5);
  });

  it('paints both exhaust headers like the tank, and nothing around them', () => {
    /* Session 16: the slanted tube right of the engine in the hero view, from the forward
       peg up towards the fork, found by a ray from the hero camera: the front exhaust header
       and its heat shield. Session 17: the rear header and its shield too, so the pair
       matches. The copper parts behind them, the frame tubes and the front engine mount stay
       as they were. */
    const { paint, gloss, deepGloss, copper } = bike.materials;
    const tank = bike.objects.tank.getObjectByName('tank-shell');
    expect(tank !== undefined && 'material' in tank ? tank.material : null).toBe(paint);
    const byName = (id: ObjectId, name: string) => {
      const found = meshes(bike.objects[id]).filter((m) => m.name === name);
      expect(found.length).toBeGreaterThan(0);
      return new Set(found.map((m) => m.material));
    };
    for (const name of [
      'exhaust-header-front',
      'exhaust-header-front-shield',
      'exhaust-header-rear',
      'exhaust-header-rear-shield',
    ]) {
      expect(byName('exhaust-headers', name)).toEqual(new Set([paint]));
    }
    for (const name of ['frame-down-tube-right', 'frame-down-tube-left']) {
      expect(byName('frame', name)).toEqual(new Set([gloss]));
    }
    for (const name of ['frame-engine-mount-member', 'frame-engine-mount-plate']) {
      expect(byName('frame', name)).toEqual(new Set([deepGloss]));
    }
    for (const name of ['engine-pushrod-front', 'engine-pushrod-rear']) {
      expect(byName('pushrod-covers', name)).toEqual(new Set([copper]));
    }
    for (const name of ['engine-rocker-accent-front', 'engine-rocker-accent-rear']) {
      expect(byName('cylinder-heads', name)).toEqual(new Set([copper]));
    }
  });

  it('keeps the engine bay black and glossy: hard clear coats, weak studio reflections', () => {
    const { satin, cast, gloss } = bike.materials;
    for (const material of [satin, cast, gloss]) {
      expect(material.clearcoat).toBe(1);
      expect(material.clearcoatRoughness).toBeLessThanOrEqual(0.04);
      expect(material.specularIntensity).toBeLessThanOrEqual(0.4);
    }
    for (const id of ['satin', 'cast', 'gloss'] as const) {
      expect(BIKE_REFLECTIONS[id]).toBeLessThan(BIKE_REFLECTIONS.paint);
    }
    /* The air cleaner face is a smooth gloss casting. */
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

  it('fits the belt to a 69-tooth pulley: one belt tooth per pulley tooth round a turn', () => {
    const belt = ENGINE_DIMENSIONS.belt;
    const pulley = WHEEL_DIMENSIONS.pulley;
    const teeth = beltTeeth();
    /* One set of teeth: the belt mesh and both drive rigs place the same. */
    expect(beltTeeth()).toBe(teeth);
    const mesh = bike.objects['belt-drive'].getObjectByName('engine-belt-teeth');
    expect(mesh instanceof InstancedMesh ? mesh.count : 0).toBe(teeth.count);
    expect(pulley.teeth).toBe(69);
    expect(teeth.count).toBe(130);
    /* The config's pitch, fitted to the loop. */
    expect(Math.abs(teeth.pitch / belt.teeth.pitch - 1)).toBeLessThan(0.01);
    /* The pulley's count is the one the belt's pitch gives round its centre line. */
    expect(Math.round((Math.PI * 2 * (pulley.tip + belt.halfThickness)) / teeth.pitch)).toBe(
      pulley.teeth,
    );
    /* A turn of the pulley runs the belt on by exactly one pitch per pulley tooth... */
    expect((Math.PI * 2 * teeth.pitchRadius) / teeth.pitch).toBeCloseTo(pulley.teeth, 9);
    /* ...on a pitch line inside the belt's thickness. */
    expect(Math.abs(teeth.pitchRadius - (pulley.tip + belt.halfThickness))).toBeLessThan(
      belt.halfThickness,
    );
  });

  it('spaces the belt teeth one pitch apart round the loop, the seam too', () => {
    const teeth = bike.objects['belt-drive'].getObjectByName('engine-belt-teeth');
    if (!(teeth instanceof InstancedMesh)) {
      throw new Error('belt teeth are instanced');
    }
    const { pitch } = beltTeeth();
    const matrix = new Matrix4();
    const centres = Array.from({ length: teeth.count }, (_, index) => {
      teeth.getMatrixAt(index, matrix);
      return new Vector3().setFromMatrixPosition(matrix);
    });
    const gaps = centres.map((centre, index) =>
      centre.distanceTo(centres[(index + 1) % centres.length] ?? centre),
    );
    /* Exactly a pitch on the straight runs, a shorter chord round the wraps. */
    expect(gaps.filter((gap) => Math.abs(gap - pitch) < 2e-6).length).toBeGreaterThan(70);
    for (const gap of gaps) {
      expect(gap).toBeLessThan(pitch + 2e-6);
      expect(gap).toBeGreaterThan(pitch * 0.85);
    }
  });

  it('seats every belt tooth on the wrap in the middle of a pulley groove', () => {
    const pulley = WHEEL_DIMENSIONS.pulley;
    const seats = beltSeats(bike.objects['belt-drive'], LAYOUT.rearAxle, pulley.root);
    expect(seats.rootCorners).toBe(pulley.teeth * 2);
    expect(seats.teeth.length).toBeGreaterThan(30);
    for (const { offset, width } of seats.teeth) {
      /* Over a groove's root, not over a pulley tooth (a root is the narrower span). */
      expect(width).toBeLessThan(Math.PI / pulley.teeth);
      /* 0.2 mrad: 0.03 mm at the pulley's rim. */
      expect(Math.abs(offset)).toBeLessThan(2e-4);
    }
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

  it('frees every geometry, material and texture on dispose', () => {
    const disposable = createBike(TEST_COLORS);
    const all = meshes(disposable.group);
    const geometries = new Set<BufferGeometry>(all.map((m) => m.geometry));
    let freed = 0;
    for (const geometry of geometries) {
      geometry.addEventListener('dispose', () => {
        freed += 1;
      });
    }
    /* Every mesh draws with a material of the library, which the bike frees as a whole. */
    const library = new Set<unknown>(BIKE_MATERIAL_IDS.map((id) => disposable.materials[id]));
    expect(all.flatMap((m) => [m.material].flat()).filter((m) => !library.has(m))).toEqual([]);
    let materialsFreed = 0;
    for (const id of BIKE_MATERIAL_IDS) {
      disposable.materials[id].addEventListener('dispose', () => {
        materialsFreed += 1;
      });
    }
    const textures = new Set<Texture>(
      BIKE_MATERIAL_IDS.flatMap((id) =>
        Object.values(disposable.materials[id]).filter((value) => value instanceof Texture),
      ),
    );
    expect(textures.size).toBeGreaterThan(0);
    const texturesFreed = new Set<Texture>();
    for (const texture of textures) {
      texture.addEventListener('dispose', () => {
        texturesFreed.add(texture);
      });
    }
    disposable.dispose();
    expect(freed).toBe(geometries.size);
    expect(materialsFreed).toBe(BIKE_MATERIAL_IDS.length);
    expect(texturesFreed.size).toBe(textures.size);
  });
});
