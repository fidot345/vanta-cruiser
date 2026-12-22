import type { WebGLRenderer } from 'three';

/**
 * The tone mapping exposure of the frame, read by the AgX pass: the studio's own at rest times
 * the share the drive-in or the ride-off fades it to. Each of the two is set by itself, so the
 * studio can turn into the other one whatever the drive-in and the ride-off do.
 */
export interface SceneExposure {
  /** The studio's exposure at rest (src/scene/studio-look.ts). */
  studio: number;
  /** Share of it that shows: 0 black … 1 at rest. */
  share: number;
}

/** The exposure of a renderer, at rest in a studio of this exposure. */
export function createSceneExposure(
  renderer: Pick<WebGLRenderer, 'toneMappingExposure'>,
  studio: number,
): SceneExposure {
  let rest = studio;
  let shown = 1;
  const apply = (): void => {
    renderer.toneMappingExposure = rest * shown;
  };
  apply();
  return {
    get studio() {
      return rest;
    },
    set studio(value) {
      rest = value;
      apply();
    },
    get share() {
      return shown;
    },
    set share(value) {
      shown = value;
      apply();
    },
  };
}
