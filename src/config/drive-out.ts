import type { IntroTrack } from './intro.ts';

/** The scalars the drive-out animates (seconds, as the drive-in). */
export interface DriveOutTracks {
  /** Ride-off progress: 0 standing at the hero mark … 1 at `distance`, out of the frame. */
  roll: IntroTrack;
  /**
   * Tone mapping exposure as a share of the rest exposure. It ends at 0, black: the first
   * frame of the drive-in, which then plays again.
   */
  exposure: IntroTrack;
}

export interface DriveOutPlan {
  /** Length, s. */
  duration: number;
  /** How far the bike rides forward, metres. */
  distance: number;
  tracks: DriveOutTracks;
  camera: {
    /** Share of the bike's travel the look-at point follows (0 a fixed aim). */
    followBike: number;
  };
}

/**
 * The end of the scroll scene (stage 5b): once the bike is whole again and the headlight has
 * flashed, it rides forward out of the frame past the camera while the studio goes dark;
 * then the drive-in of stage 4 plays again, unchanged, and the page is back at the hero.
 */
export const DRIVE_OUT_CONFIG = {
  full: {
    duration: 3,
    distance: 6,
    tracks: {
      /*
       * Constant acceleration from a standstill to the last frame (quadratic ease): the nose
       * lifts as it pulls away; the bike is out of the frame by about 2.35 s.
       */
      roll: { from: 0, steps: [{ to: 1, at: 0.4, duration: 2.6, ease: 'power1.in' }] },
      exposure: { from: 1, steps: [{ to: 0, at: 1.9, duration: 1.1, ease: 'sine.inOut' }] },
    },
    camera: { followBike: 0.15 },
  },
  /** prefers-reduced-motion: the bike stays, the studio fades out, the reduced drive-in follows. */
  reduced: {
    duration: 1,
    distance: 0,
    tracks: {
      roll: { from: 0, steps: [] },
      exposure: { from: 1, steps: [{ to: 0, at: 0, duration: 1, ease: 'sine.inOut' }] },
    },
    camera: { followBike: 0 },
  },
  /** A longer frame (a hitch) advances the drive-out by at most this much, ms. */
  maxFrameStepMs: 50,
} as const satisfies {
  full: DriveOutPlan;
  reduced: DriveOutPlan;
  maxFrameStepMs: number;
};
