import { Material, Mesh, Texture, type BufferGeometry, type Object3D } from 'three';

/** Narrows to a mesh with the default generics (instanceof Mesh yields Mesh<any>). */
export function isMesh(object: Object3D): object is Mesh {
  return object instanceof Mesh;
}

function disposeMaterial(material: unknown): void {
  if (!(material instanceof Material)) {
    return;
  }
  for (const value of Object.values(material) as unknown[]) {
    if (value instanceof Texture) {
      value.dispose();
    }
  }
  material.dispose();
}

/**
 * Frees every geometry under `root` once (shared geometry is common in the bike) and
 * returns how many were released. Materials are left alone: shared libraries own them.
 */
export function disposeGeometries(root: Object3D): number {
  const geometries = new Set<BufferGeometry>();
  root.traverse((object) => {
    if (isMesh(object)) {
      geometries.add(object.geometry);
    }
  });
  for (const geometry of geometries) {
    geometry.dispose();
  }
  return geometries.size;
}

/** Frees geometry and per-mesh materials under `root` and detaches it from its parent. */
export function disposeObject(root: Object3D): void {
  disposeGeometries(root);
  root.traverse((object) => {
    if (!isMesh(object)) {
      return;
    }
    const material: unknown = object.material;
    if (Array.isArray(material)) {
      material.forEach(disposeMaterial);
    } else {
      disposeMaterial(material);
    }
  });
  root.removeFromParent();
}
