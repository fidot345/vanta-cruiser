import { Group, Mesh, MeshPhysicalMaterial, SphereGeometry } from 'three';
import { disposeObject } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';

/**
 * Stage 1 only: neutral look-dev swatches to check light, reflections and post-processing
 * before the bike exists. Gloss black lacquer, copper metal and an emissive ball for bloom.
 * Remove together with its import in app.ts when the bike model lands (stage 2).
 */
const SWATCH = {
  radius: 0.34,
  segments: 64,
  spacing: 0.95,
  emissiveIntensity: 2.5,
} as const;

export function createLookdevPlaceholder(colors: SceneColors): {
  group: Group;
  dispose: () => void;
} {
  const group = new Group();
  group.name = 'lookdev-placeholder';
  const geometry = new SphereGeometry(SWATCH.radius, SWATCH.segments, SWATCH.segments / 2);

  const lacquer = new Mesh(
    geometry,
    new MeshPhysicalMaterial({
      color: colors.black,
      roughness: 0.32,
      metalness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    }),
  );
  const copper = new Mesh(
    geometry,
    new MeshPhysicalMaterial({ color: colors.copper, roughness: 0.28, metalness: 1 }),
  );
  const emissive = new Mesh(
    geometry,
    new MeshPhysicalMaterial({
      color: colors.black,
      emissive: colors.text,
      emissiveIntensity: SWATCH.emissiveIntensity,
    }),
  );

  [copper, lacquer, emissive].forEach((mesh, index) => {
    mesh.position.set((index - 1) * SWATCH.spacing, SWATCH.radius, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  return {
    group,
    dispose: () => {
      disposeObject(group);
    },
  };
}
