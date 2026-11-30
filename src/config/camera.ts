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
  'closeExhaust',
  'closeRear',
  'closeTank',
  'closeEngine',
  'closeEngineLeft',
  'closeEngineBay',
  'closeEngineBayLeft',
  'closeSideCover',
  'closeTankSide',
  'closeSeatLeft',
  'closeSeatRear',
  'closeLowerEngine',
  'closeLowerEngineLeft',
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
    /*
     * Close-ups for the shape previews (stage 3c): exhaust run on the right, rear fender
     * with the seat, tank from above, the engine and air cleaner on the right, the primary
     * and belt side on the left.
     */
    closeExhaust: {
      position: { x: 0.55, y: 0.62, z: 2.05 },
      target: { x: -0.22, y: 0.36, z: 0.18 },
      up: Y_UP,
    },
    closeRear: {
      position: { x: -1.75, y: 1.22, z: 1.25 },
      target: { x: -0.62, y: 0.62, z: 0 },
      up: Y_UP,
    },
    closeTank: {
      position: { x: 0.95, y: 1.5, z: 1.15 },
      target: { x: 0.08, y: 0.83, z: 0 },
      up: Y_UP,
    },
    closeEngine: {
      position: { x: 0.85, y: 0.58, z: 1.5 },
      target: { x: 0.0, y: 0.44, z: 0.1 },
      up: Y_UP,
    },
    closeEngineLeft: {
      position: { x: 0.45, y: 0.62, z: -1.65 },
      target: { x: -0.15, y: 0.4, z: -0.1 },
      up: Y_UP,
    },
    /*
     * Close-ups for the stage 3d previews: the whole engine bay down to the frame rails on
     * the right and on the left, the oil tank side cover, the tank from the side, and the
     * seat over the frame from the left and from behind.
     */
    closeEngineBay: {
      position: { x: 1.3, y: 0.52, z: 1.8 },
      target: { x: 0.0, y: 0.36, z: 0.05 },
      up: Y_UP,
    },
    closeEngineBayLeft: {
      position: { x: 0.9, y: 0.52, z: -1.8 },
      target: { x: -0.02, y: 0.36, z: -0.05 },
      up: Y_UP,
    },
    closeSideCover: {
      position: { x: 0.1, y: 0.66, z: 1.3 },
      target: { x: -0.3, y: 0.54, z: 0.1 },
      up: Y_UP,
    },
    closeTankSide: {
      position: { x: 0.35, y: 1.0, z: 1.75 },
      target: { x: 0.05, y: 0.84, z: 0 },
      up: Y_UP,
    },
    closeSeatLeft: {
      position: { x: -0.3, y: 0.9, z: -1.45 },
      target: { x: -0.45, y: 0.62, z: 0 },
      up: Y_UP,
    },
    closeSeatRear: {
      position: { x: -1.9, y: 1.05, z: -0.7 },
      target: { x: -0.45, y: 0.62, z: 0 },
      up: Y_UP,
    },
    /*
     * Close-ups for the stage 3e previews: the lower engine at knee height — crankcase,
     * gearbox, oil pan, the exhaust hanger and joints, the foot controls — on the right and
     * on the left (primary cover).
     */
    closeLowerEngine: {
      position: { x: 0.62, y: 0.38, z: 1.2 },
      target: { x: -0.06, y: 0.29, z: 0.1 },
      up: Y_UP,
    },
    closeLowerEngineLeft: {
      position: { x: 0.5, y: 0.38, z: -1.2 },
      target: { x: -0.06, y: 0.29, z: -0.1 },
      up: Y_UP,
    },
  } satisfies Readonly<Record<CameraViewId, CameraView>>,
} as const;
