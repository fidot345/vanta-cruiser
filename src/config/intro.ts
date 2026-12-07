import type { Point3 } from './camera.ts';
import type { QualityTier } from './quality.ts';

/** A GSAP ease name (gsap.parseEase), e.g. 'power2.out'. */
export type EaseName =
  | 'none'
  | 'power1.in'
  | 'power1.out'
  | 'power1.inOut'
  | 'power2.in'
  | 'power2.out'
  | 'power2.inOut'
  | 'power3.in'
  | 'power3.out'
  | 'power3.inOut'
  | 'sine.in'
  | 'sine.out'
  | 'sine.inOut'
  | 'expo.out';

/** One tween of a track: from the track's previous value to `to`. Seconds. */
export interface IntroStep {
  to: number;
  at: number;
  duration: number;
  ease: EaseName;
}

/** A scalar of the intro: its value before the first step and the steps in time order. */
export interface IntroTrack {
  from: number;
  steps: readonly IntroStep[];
}

/**
 * The scalars the intro timeline animates. Each one ends at its rest value (see the
 * comments), so the last frame of the intro is the rest scene, the still of
 * ?view=threeQuarter.
 */
export interface IntroTracks {
  /** Tone mapping exposure as a share of the rest exposure (postfx.ts); rest 1. */
  exposure: IntroTrack;
  /** Headlight LEDs switched on, 0 off … 1 at their rest glow (bike.ts); rest 1. */
  lamp: IntroTrack;
  /** Flash envelope: 0 rest … 1 at the peak of the tier's flash profile; rest 0. */
  flash: IntroTrack;
  /** Roll-in progress, 0 at the start mark … 1 stopped at the hero mark; rest 1. */
  roll: IntroTrack;
  /** Camera move from its start offset to the hero view; rest 1. */
  camera: IntroTrack;
  /** The copper rim light (rim-right) as a share of its intensity in lighting.ts; rest 1. */
  rims: IntroTrack;
  /** Reveal of the title, the byline and the scroll hint, 0 hidden … 1 shown; rest 1. */
  title: IntroTrack;
  byline: IntroTrack;
  hint: IntroTrack;
}

export type IntroTrackId = keyof IntroTracks;

export interface IntroPlan {
  /** Length of the drive-in, s; the scroll unlocks when it ends. */
  duration: number;
  tracks: IntroTracks;
  /** Distance the bike rolls in, in turns of the wheels (a whole number keeps the rest pose). */
  rollTurns: number;
  camera: {
    /** Camera position at the start, relative to the hero view, metres. */
    startOffset: Point3;
    /** Share of the bike's travel the look-at point follows (0 a fixed aim). */
    followBike: number;
  };
  ui: {
    /** The title slides in from the left by this much, rem. */
    slideRem: number;
    /** The scroll hint pulses (off under reduced motion). */
    hintPulse: boolean;
  };
}

/** Peak of the headlight flash per quality tier: LED glow, bloom strength and spread. */
export interface FlashProfile {
  /** LED emissive intensity at the peak (rest: BIKE_MATERIAL_CONFIG.led). */
  ledPeak: number;
  /** Bloom intensity at the peak (rest: POSTFX_CONFIG.bloom.intensity). */
  bloomPeak: number;
  /** Mipmap blur radius at the peak (rest: POSTFX_CONFIG.bloom.radius). */
  bloomRadiusPeak: number;
}

/**
 * Damped spring of the front suspension under braking (stage 4): the dive follows the
 * deceleration of the roll-in, the nose rocks back when the bike stops and settles.
 */
export interface SuspensionConfig {
  /** Front dive at the axle per 1 g of deceleration, metres (static weight transfer). */
  divePerG: number;
  /** Natural frequency of the pitch, Hz. */
  frequencyHz: number;
  /** Damping ratio (1 critical). */
  dampingRatio: number;
  /** Integration rate of the precomputed spring, steps per second. */
  stepHz: number;
}

/**
 * Drive-in (BRIEF section 1, item 1), about 4 s with the scroll locked. Seconds from the
 * moment the loader starts to fade out: darkness, the round headlight flashes on and the
 * bloom washes softly over the frame, the studio comes up while the bike rolls in from the
 * depth with its wheels turning with the road speed and the front dipping under braking;
 * it stops in the low 3/4 hero view, the copper rim light swells over the fork, the headlight
 * and the front wheel, then the title, the byline and the scroll hint appear.
 */
export const INTRO_CONFIG = {
  full: {
    duration: 4.3,
    rollTurns: 4,
    tracks: {
      exposure: {
        from: 0,
        steps: [
          { to: 0.05, at: 0.7, duration: 0.12, ease: 'power2.out' },
          { to: 1, at: 1.0, duration: 2.2, ease: 'power2.inOut' },
        ],
      },
      lamp: { from: 0, steps: [{ to: 1, at: 0.7, duration: 0.08, ease: 'power2.out' }] },
      flash: {
        from: 0,
        steps: [
          { to: 1, at: 0.7, duration: 0.14, ease: 'power2.out' },
          { to: 0, at: 0.9, duration: 1.7, ease: 'power3.out' },
        ],
      },
      /* Constant braking (quadratic ease): the nose rocks back when the bike stops. */
      roll: { from: 0, steps: [{ to: 1, at: 0.4, duration: 2.9, ease: 'power1.out' }] },
      camera: { from: 0, steps: [{ to: 1, at: 0.4, duration: 3.5, ease: 'power2.inOut' }] },
      rims: {
        from: 0,
        steps: [
          { to: 1.6, at: 2.0, duration: 1.2, ease: 'power2.inOut' },
          { to: 1, at: 3.2, duration: 1.0, ease: 'sine.inOut' },
        ],
      },
      title: { from: 0, steps: [{ to: 1, at: 3.0, duration: 0.9, ease: 'power3.out' }] },
      byline: { from: 0, steps: [{ to: 1, at: 3.25, duration: 0.8, ease: 'power3.out' }] },
      hint: { from: 0, steps: [{ to: 1, at: 3.6, duration: 0.6, ease: 'power2.out' }] },
    },
    camera: {
      startOffset: { x: 0.5, y: -0.06, z: 0.6 },
      followBike: 0.6,
    },
    ui: { slideRem: 1.5, hintPulse: true },
  },
  /**
   * prefers-reduced-motion: no roll-in, no camera move, no flash peak; the lamp and the
   * studio fade up on the bike standing at its mark, then the text appears.
   */
  reduced: {
    duration: 1.8,
    rollTurns: 0,
    tracks: {
      exposure: {
        from: 0,
        steps: [{ to: 1, at: 0.3, duration: 0.9, ease: 'sine.inOut' }],
      },
      lamp: { from: 0, steps: [{ to: 1, at: 0.3, duration: 0.4, ease: 'sine.inOut' }] },
      flash: { from: 0, steps: [] },
      roll: { from: 1, steps: [] },
      camera: { from: 1, steps: [] },
      rims: { from: 0, steps: [{ to: 1, at: 0.5, duration: 0.8, ease: 'sine.inOut' }] },
      title: { from: 0, steps: [{ to: 1, at: 1.0, duration: 0.6, ease: 'sine.out' }] },
      byline: { from: 0, steps: [{ to: 1, at: 1.1, duration: 0.6, ease: 'sine.out' }] },
      hint: { from: 0, steps: [{ to: 1, at: 1.2, duration: 0.5, ease: 'sine.out' }] },
    },
    camera: {
      startOffset: { x: 0, y: 0, z: 0 },
      followBike: 0,
    },
    ui: { slideRem: 0, hintPulse: false },
  },
  /**
   * The flash costs no extra pass on any tier: it drives the LED glow and the bloom that
   * runs anyway. On low the bloom wash is milder and keeps its rest spread.
   */
  flash: {
    high: { ledPeak: 420, bloomPeak: 5.5, bloomRadiusPeak: 0.93 },
    medium: { ledPeak: 420, bloomPeak: 5.5, bloomRadiusPeak: 0.93 },
    low: { ledPeak: 200, bloomPeak: 2.4, bloomRadiusPeak: 0.72 },
  },
  suspension: {
    divePerG: 0.06,
    frequencyHz: 1.6,
    dampingRatio: 0.38,
    stepHz: 240,
  },
  /** A longer frame (a hitch) advances the intro by at most this much, ms. */
  maxFrameStepMs: 50,
  /** Pulse of the scroll hint once it is shown: period, ms, and the dimmest opacity. */
  hintPulse: { periodMs: 2200, minOpacity: 0.35 },
} as const satisfies {
  full: IntroPlan;
  reduced: IntroPlan;
  flash: Readonly<Record<QualityTier, FlashProfile>>;
  suspension: SuspensionConfig;
  maxFrameStepMs: number;
  hintPulse: { periodMs: number; minOpacity: number };
};
