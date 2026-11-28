import { BufferGeometry, Material, Mesh, Texture, type Object3D } from 'three';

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

/** Frees GPU resources of every mesh under `root` and detaches it from its parent. */
export function disposeObject(root: Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) {
      return;
    }
    const geometry: unknown = object.geometry;
    if (geometry instanceof BufferGeometry) {
      geometry.dispose();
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
