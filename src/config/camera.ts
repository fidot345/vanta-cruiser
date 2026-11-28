export type Point3 = Readonly<{ x: number; y: number; z: number }>;

export interface CameraView {
  position: Point3;
  target: Point3;
  /** Camera up vector; needed for the straight-down top view. */
  up: Point3;
}

/** Named views: the hero 3/4 and the orthogonal checks used for stage previews. */
export const CAMERA_VIEW_IDS = ['threeQuarter', 'profile', 'front', 'top'] as const;

export type CameraViewId = (typeof CAMERA_VIEW_IDS)[number];

const Y_UP: Point3 = { x: 0, y: 1, z: 0 };

/**
 * Studio camera. Metres, bike space: +x forward, +y up, +z the bike's right side;
 * the bike is ~2.35 m long and centred on the origin.
 */
export const CAMERA_CONFIG = {
  fov: 32,
  near: 0.1,
  far: 60,
  defaultView: 'threeQuarter' as CameraViewId,
  views: {
    /** Low 3/4 front view from the exhaust side, as in the reference photo. */
    threeQuarter: {
      position: { x: 2.6, y: 0.36, z: 2.25 },
      target: { x: 0.02, y: 0.7, z: 0 },
      up: Y_UP,
    },
    profile: {
      position: { x: 0, y: 0.72, z: 4.7 },
      target: { x: 0, y: 0.66, z: 0 },
      up: Y_UP,
    },
    front: {
      position: { x: 4.4, y: 0.78, z: 0 },
      target: { x: 0, y: 0.72, z: 0 },
      up: Y_UP,
    },
    /** Straight down, front of the bike to the right of the frame. */
    top: {
      position: { x: 0, y: 4.9, z: 0 },
      target: { x: 0, y: 0.6, z: 0 },
      up: { x: 0, y: 0, z: -1 },
    },
  } satisfies Readonly<Record<CameraViewId, CameraView>>,
} as const;
