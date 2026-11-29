export type Point3 = Readonly<{ x: number; y: number; z: number }>;

export interface CameraView {
  position: Point3;
  target: Point3;
  /** Camera up vector; needed for the straight-down top view. */
  up: Point3;
  /** Vertical field of view for this view, degrees; the shared default otherwise. */
  fov?: number;
}

/**
 * Named views: the hero 3/4, the reference-photo match, the orthogonal checks used for
 * stage previews and the static exploded view (?view=exploded also explodes the model).
 */
export const CAMERA_VIEW_IDS = [
  'threeQuarter',
  'reference',
  'profile',
  'front',
  'top',
  'exploded',
] as const;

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
    /**
     * Camera of docs/reference.jpg: low front-right 3/4 with a phone wide angle. Solved
     * from 9 photo points (tyre contact patches, hub faces, headlight centre, the four bar
     * bends), 18 px RMS on the 1080×1350 frame;
     * compare at a 1080×1350 viewport, the photo's own frame.
     */
    reference: {
      position: { x: 1.813, y: 0.837, z: 2.003 },
      target: { x: -0.029, y: 0.561, z: -0.349 },
      up: Y_UP,
      fov: 48.3,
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
    /** Raised front-right 3/4, pulled back so the whole exploded diagram fits the frame. */
    exploded: {
      position: { x: 3.05, y: 2.3, z: 3.75 },
      target: { x: -0.05, y: 0.98, z: -0.05 },
      up: Y_UP,
      fov: 40,
    },
  } satisfies Readonly<Record<CameraViewId, CameraView>>,
} as const;
