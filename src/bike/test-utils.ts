import { Box3, Color, InstancedMesh, Matrix4, type Mesh, type Object3D } from 'three';
import { isMesh } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';

/** Token colours for tests (the app reads them from tokens.css). */
export const TEST_COLORS: SceneColors = {
  black: new Color(0x050505),
  graphite: new Color(0x1a1a1a),
  copper: new Color(0xb87333),
  copperLight: new Color(0xe0a070),
  text: new Color(0xf2f2f2),
  steel: new Color(0x8c9096),
  chromeDark: new Color(0x3c3f44),
  signalRed: new Color(0x8e0d0b),
};

/** Narrows to an instanced mesh with the default generics. */
function isInstanced(object: Object3D): object is InstancedMesh {
  return object instanceof InstancedMesh;
}

export function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((object) => {
    if (isMesh(object)) {
      found.push(object);
    }
  });
  return found;
}

export function worldBox(object: Object3D): Box3 {
  object.updateWorldMatrix(true, true);
  return new Box3().setFromObject(object);
}

/** Triangles drawn for one frame (instances counted). */
export function countTriangles(root: Object3D): number {
  let total = 0;
  root.traverse((object) => {
    if (isMesh(object)) {
      const { geometry } = object;
      const vertices = geometry.index?.count ?? geometry.getAttribute('position').count;
      const instances = isInstanced(object) ? object.count : 1;
      total += (vertices / 3) * instances;
    }
  });
  return total;
}

/** World boxes of every mesh under `root`, one box per instance of an instanced mesh. */
export function meshBoxes(root: Object3D): Box3[] {
  root.updateWorldMatrix(true, true);
  return meshes(root).flatMap((mesh) => {
    if (!isInstanced(mesh)) {
      return [new Box3().setFromObject(mesh)];
    }
    mesh.geometry.computeBoundingBox();
    const local = mesh.geometry.boundingBox ?? new Box3();
    const instance = new Matrix4();
    return Array.from({ length: mesh.count }, (_, index) => {
      mesh.getMatrixAt(index, instance);
      return local.clone().applyMatrix4(instance.premultiply(mesh.matrixWorld));
    });
  });
}

const volume = (box: Box3): number => {
  if (box.isEmpty()) {
    return 0;
  }
  const size = box.getSize(box.min.clone());
  return size.x * size.y * size.z;
};

/**
 * How much two objects interpenetrate, judged by their mesh boxes: the summed overlap of
 * mesh boxes over the smaller object's summed mesh-box volume (0 apart, 1 fully inside).
 */
export function overlapRatio(a: readonly Box3[], b: readonly Box3[]): number {
  let shared = 0;
  for (const boxA of a) {
    for (const boxB of b) {
      if (boxA.intersectsBox(boxB)) {
        shared += volume(boxA.clone().intersect(boxB));
      }
    }
  }
  const total = (boxes: readonly Box3[]): number =>
    boxes.reduce((sum, box) => sum + volume(box), 0);
  const smaller = Math.min(total(a), total(b));
  return smaller > 0 ? shared / smaller : 0;
}
