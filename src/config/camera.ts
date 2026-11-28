/** Studio camera. Distances in metres; the bike is ~2.4 m long and centred at the origin. */
export const CAMERA_CONFIG = {
  fov: 32,
  near: 0.1,
  far: 60,
  /** Low 3/4 front view, as in the reference photo. */
  position: { x: 3.4, y: 0.75, z: 4.1 },
  target: { x: 0, y: 0.62, z: 0 },
} as const;
