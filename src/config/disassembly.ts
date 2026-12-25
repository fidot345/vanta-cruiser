import type { ObjectId } from '../bike/object-ids.ts';
import type { CameraViewId, Point3 } from './camera.ts';
import type { EaseName } from './intro.ts';
import type { QualityTier } from './quality.ts';

/**
 * Camera on an orbit round a look-at point: azimuth from +x (forward) towards +z (the right,
 * exhaust side), elevation above the horizontal, degrees; distance in metres.
 */
export interface OrbitKey {
  azimuth: number;
  elevation: number;
  distance: number;
  target: Point3;
  /** Vertical field of view, degrees. */
  fov: number;
}

/** Depth of field: in-focus depth round the look-at point, metres, and the bokeh scale. */
export interface FocusKey {
  focusRange: number;
  bokehScale: number;
}

export const LAYER_IDS = [
  'wheels',
  'tankSeat',
  'handlebarsHeadlight',
  'exhaust',
  'forkBrakes',
  'chassis',
  'engine',
] as const;

export type LayerId = (typeof LAYER_IDS)[number];

/** A tween: start and length (shares of a window or screens, as documented) and its ease. */
export interface Span {
  at: number;
  duration: number;
  ease: EaseName;
}

/** One object's step of the disassembly. */
export interface StepPlan {
  /**
   * Length of the step, screens; its label holds until the next one starts. A flight round the
   * bike makes the step longer (ShotPlan.arcLength).
   */
  length: number;
  /** Shares of the length from the start of the step: the object slides out, its label fades in. */
  move: Span;
  /** The camera's flight to the part's close-up (shots): it lands with the part. */
  flight: Omit<Span, 'ease'>;
  /** The label waits for the part to stop: it starts where `move` ends, or later. */
  labelIn: Span;
  /** The label fades out from the end of the step (the start of the next one), share of the length. */
  labelOut: Span;
}

/**
 * Half-way point of a flight between the two sides of the bike. The camera passes in front of
 * it; here it is this far from its look-at point and this high above it, clear of the parts
 * that hang ahead of the bike.
 */
export type FlightArc = Pick<OrbitKey, 'distance' | 'elevation'>;

/**
 * Close-ups of the disassembly: as each part comes off, the camera flies to it, the part in
 * the free part of the frame, its callout beside it and the background slightly out of focus.
 */
export interface ShotPlan {
  /** The camera of each part; a part without one gets its layer's key (cameras). */
  keys: Readonly<Partial<Record<ObjectId, OrbitKey>>>;
  /** Flights that change sides of the bike, by the part they go to. */
  arcs: Readonly<Partial<Record<ObjectId, FlightArc>>>;
  /**
   * Length of a flight that changes sides, screens. The step grows by what this is longer than
   * its layer's flight; the part travels with the camera, the label keeps its time.
   */
  arcLength: number;
  ease: EaseName;
  /** Depth of field on a part's close-up: shallow enough to soften what is behind it. */
  focus: FocusKey;
}

/**
 * A part's turn about the vertical: `deg` once it is off, on the way `deg` × the share of its
 * travel to the `power`. Above 1 the part comes off straight first and turns later.
 */
export interface PartTurn {
  deg: number;
  power: number;
}

/** Headlight flash at the end of the reassembly, per quality tier (cf. INTRO_CONFIG.flash). */
export interface ReassemblyFlash {
  ledPeak: number;
  bloomPeak: number;
}

/** Limited mouse orbit of the exploded view, with a spring back on release. */
export interface DragOrbitConfig {
  /** Drag limits from the exploded camera, degrees. */
  maxAzimuth: number;
  maxElevation: number;
  /** Degrees per pixel of drag. */
  degreesPerPixel: number;
  /** Time constant of the follow while dragging and of the return after release, ms. */
  followMs: number;
  returnMs: number;
  /** Back within this many degrees of the exploded camera, the orbit is at rest. */
  restDeg: number;
}

/**
 * Scroll scene of stage 5 (BRIEF section 1, items 2–4). Time is measured in screens of
 * scroll: one unit is one viewport height of the page track, so the plan's length sets
 * the page length (src/config/scroll.ts).
 */
export interface ScrollPlan {
  /** The hero text fades out and the parts list fades in as the scroll starts; screens. */
  heroFade: Span;
  hudIn: Span;
  /** The first object starts coming off here, screens. */
  firstStep: number;
  /** Every object's step, except in the layers of layerSteps. */
  step: StepPlan;
  layerSteps: Readonly<Partial<Record<LayerId, StepPlan>>>;
  /** Still screens before a layer's first step. */
  layerGaps: Readonly<Partial<Record<LayerId, number>>>;
  /**
   * Camera on a layer without close-ups. The move to it starts cameraLead screens before the
   * layer's first step and lasts as long as the layer, or as cameraSteps of its steps (the
   * engine fly-in). Null: the camera only dollies straight back from the hero view (reduced
   * motion).
   */
  cameras: Readonly<Partial<Record<LayerId, OrbitKey>>> | null;
  cameraLead: number;
  cameraSteps: Readonly<Partial<Record<LayerId, number>>>;
  cameraEase: EaseName;
  /** Close-ups of the parts; null: the layer cameras only. */
  shots: ShotPlan | null;
  /** Depth of field while a layer is shown (the engine); the rest value elsewhere. */
  focus: Readonly<Partial<Record<LayerId, FocusKey>>>;
  /** Parts that turn about the vertical to face the camera as they come off. */
  partTurn: Readonly<Partial<Record<ObjectId, PartTurn>>>;
  /** Exploded view: the camera pulls back, the parts hang in the air; screens. */
  exploded: {
    /** Null: the reduced overview (DISASSEMBLY_CONFIG.reducedOverview). */
    camera: OrbitKey | null;
    pullBack: Span;
    /** Pause after the pull-back. */
    hold: number;
    /** The mouse orbit fades in and out over this round the pause; null: no orbit. */
    orbitFade: number | null;
  };
  /** Reassembly: layers glide back in reverse order; screens. */
  reassembly: {
    /** Gap from the end of the pause to the first layer. */
    lead: number;
    /** Spacing of the layers. */
    layerLength: number;
    /** One object's travel home, and the stagger inside a layer. */
    move: Span;
    stagger: number;
    /**
     * The view the parts come home in: all of them inside the frame and clear of the parts
     * list. Null: the camera stays in the exploded view.
     */
    wide: { key: OrbitKey; move: Span } | null;
    /** The camera flies in to the hero view; from the last landing, once nothing hangs far out. */
    camera: Span;
    /** Headlight flash once the bike is whole (shares after the last landing). */
    flash: { rise: Span; fall: Span } | null;
    /** The parts list fades out; from the last landing, clear of the camera's way in. */
    hudOut: Span;
    /** Still time at the end of the track, after the final screen. */
    tail: number;
  };
  /** Final screen once the bike is whole and the headlight has flashed. */
  final: FinalPlan;
}

/** A move there (`in`, screens from the start of its window) and back (`out`). */
export interface InOut {
  in: Span;
  out: Span;
}

/**
 * Final screen (BRIEF section 1 item 5), after the reassembly and its flash: the camera
 * turns to the bike in profile, the light dims and the call to action fades in over the
 * frame; it holds, then all of it goes back to the hero scene, where the ride-off starts.
 * The in-moves are timed from the end of the reassembly, the out-moves from the end of the
 * hold; screens.
 */
export interface FinalPlan {
  /**
   * The camera's move there and back: to a view of its own (the profile), or a dolly along
   * the hero line of sight to a distance and look-at point (reduced motion: no orbit).
   */
  camera: InOut & ({ key: OrbitKey } | { dolly: { distance: number; target: Point3 } });
  /** The light dims to DISASSEMBLY_CONFIG.finalLight and comes back up. */
  dim: InOut;
  /** The text and the buttons of the final screen. */
  text: InOut;
  /** Still screens from the end of the in-moves, the text up. */
  hold: number;
}

/** Light of the final screen: shares of the rest intensities (lighting.ts) at full dim. */
export interface FinalLight {
  /** Every spot light of the studio. */
  lights: number;
  /** Reflections of the studio environment on the bike and the floor (envMapIntensity). */
  reflections: number;
}

/** Callout: copper leader line from the part to its label, CSS pixels. */
export interface CalloutLayout {
  /** Diagonal leg from the anchor dot to the elbow; the rise grows up to maxRise to clear the part. */
  rise: number;
  maxRise: number;
  run: number;
  /** Horizontal leg under the label: the label's width. */
  width: number;
  /** Space between the horizontal leg and the text. */
  gap: number;
  /** Space kept free at the frame edges, and for the parts list on the right. */
  margin: number;
  listReserve: number;
  /** Radius of the anchor dot. */
  dot: number;
}

const FOV = 32;

/** DISASSEMBLY_CONFIG.reducedOverview; the reduced final screen dollies to its distance. */
const REDUCED_OVERVIEW = { distance: 6.3, target: { x: 0.05, y: 0.95, z: 0 } } as const;

/**
 * Disassembly order (BRIEF section 1 item 2, section 7): wheels; tank and seat; handlebars
 * and headlight; exhaust; fork and brakes; the engine last. The chassis parts (rear fender,
 * tail light, swingarm, shock, lower fairing, footpegs, frame) are not in the brief's six
 * layers; they come off just before the engine, which they hide. The frame stays put.
 */
export const DISASSEMBLY_LAYERS: readonly { id: LayerId; objects: readonly ObjectId[] }[] = [
  { id: 'wheels', objects: ['wheel-front', 'wheel-rear', 'axles-hubs'] },
  { id: 'tankSeat', objects: ['tank', 'tank-gauge', 'tank-cap', 'seat'] },
  {
    id: 'handlebarsHeadlight',
    objects: ['handlebar', 'controls', 'mirrors', 'cables', 'headlight-nacelle', 'headlight'],
  },
  { id: 'exhaust', objects: ['exhaust-headers', 'mufflers'] },
  {
    id: 'forkBrakes',
    objects: ['fork', 'triple-clamps', 'fender-front', 'brake-front', 'brake-rear'],
  },
  {
    id: 'chassis',
    objects: [
      'fender-rear',
      'tail-light',
      'swingarm',
      'rear-shock',
      'lower-fairing',
      'footpegs',
      'frame',
    ],
  },
  {
    id: 'engine',
    objects: [
      'engine-block',
      'cylinder-heads',
      'pushrod-covers',
      'air-cleaner',
      'starter',
      'oil-tank',
      'primary-drive',
      'belt-drive',
    ],
  },
];

/**
 * The engine layer's steps: the parts and the fly-in move as stage 5 set them; the label waits
 * for the part to stop.
 */
const ENGINE_STEP: StepPlan = {
  length: 0.2,
  move: { at: 0, duration: 0.8, ease: 'power2.inOut' },
  flight: { at: -0.05, duration: 0.85 },
  labelIn: { at: 0.8, duration: 0.08, ease: 'power2.out' },
  labelOut: { at: 0, duration: 0.2, ease: 'power1.in' },
};

/** A close-up of a part at its exploded position (src/config/explode.ts), metres and degrees. */
const shot = (
  azimuth: number,
  elevation: number,
  distance: number,
  x: number,
  y: number,
  z: number,
): OrbitKey => ({ azimuth, elevation, distance, target: { x, y, z }, fov: FOV });

/**
 * Disassembly, exploded view and reassembly (BRIEF section 1 items 2–4). The disassembly
 * takes 8 screens, one step per object, and 1.4 more for the three flights round the bike,
 * which are longer than a step's. As each part comes off the camera flies to it and the
 * depth of field softens what is behind it; the frame is shown whole, then the camera flies in
 * on the engine as in stage 5. It circles the right side of the bike and goes round the front
 * to the left one only for the parts that sit there (the front brake, the primary and the
 * belt drive), where the bike would hide them. The exploded view pulls back and holds for 1.5
 * screens; the reassembly glides the layers home over 3.2 screens.
 */
export const DISASSEMBLY_CONFIG = {
  full: {
    heroFade: { at: 0, duration: 0.25, ease: 'power1.in' },
    hudIn: { at: 0.1, duration: 0.3, ease: 'sine.inOut' },
    firstStep: 0.3,
    /*
     * The part and the camera travel together and settle; only then the label fades in, for
     * the last quarter of the step. The slide starts a little before the step, as the previous
     * label goes, so it is long and soft.
     */
    step: {
      length: 0.229,
      move: { at: -0.1, duration: 0.85, ease: 'sine.inOut' },
      flight: { at: -0.1, duration: 0.85 },
      labelIn: { at: 0.75, duration: 0.08, ease: 'sine.out' },
      labelOut: { at: -0.1, duration: 0.2, ease: 'sine.in' },
    },
    layerSteps: { engine: ENGINE_STEP },
    /* The camera rests on the whole frame (chassis) before the engine fly-in starts from it. */
    layerGaps: { engine: 0.2 },
    cameras: {
      /* The frame's view: the whole chassis, where the engine fly-in starts (stage 5). */
      chassis: {
        azimuth: 100,
        elevation: 12,
        distance: 5.2,
        target: { x: -0.35, y: 0.62, z: 0 },
        fov: FOV,
      },
      engine: {
        azimuth: 74,
        elevation: 6,
        distance: 2.05,
        target: { x: -0.04, y: 0.6, z: 0.08 },
        fov: FOV,
      },
    },
    cameraLead: 0.25,
    cameraSteps: { engine: 2 },
    cameraEase: 'sine.inOut',
    shots: {
      keys: {
        'wheel-front': shot(46, 7, 3.1, 1.78, 0.36, 0),
        'wheel-rear': shot(52, 7, 3.1, -1.68, 0.36, 0),
        'axles-hubs': shot(62, 10, 3.6, 0, 0.4, 0.56),
        tank: shot(58, 12, 2.8, 0.06, 1.33, 0),
        'tank-gauge': shot(60, 18, 2.3, 0.18, 1.82, 0),
        'tank-cap': shot(62, 18, 2.3, -0.04, 1.9, 0),
        seat: shot(66, 14, 2.6, -0.79, 1.42, 0),
        handlebar: shot(66, 12, 3.1, 0.41, 1.95, 0),
        controls: shot(68, 14, 3.1, -0.06, 2.15, 0),
        mirrors: shot(64, 12, 3.1, 0.74, 1.88, 0),
        cables: shot(30, 30, 3.6, -0.12, 0.72, -0.95),
        'headlight-nacelle': shot(60, 10, 2.5, 1.19, 1.25, 0),
        headlight: shot(56, 8, 2.3, 1.62, 1.38, 0),
        'exhaust-headers': shot(74, 10, 2.6, 0.11, 0.32, 0.62),
        mufflers: shot(80, 10, 2.7, -0.71, 0.27, 0.86),
        fork: shot(70, 6, 3.2, 1.06, 0.64, 0),
        'triple-clamps': shot(74, 10, 2.5, 0.47, 1.08, 0.03),
        'fender-front': shot(66, 8, 2.5, 1.72, 1, 0),
        /* On the left side of the bike. */
        'brake-front': shot(-50, 8, 2.4, 1.74, 0.4, -0.67),
        'brake-rear': shot(82, 8, 2.4, -1.68, 0.32, 0.49),
        'fender-rear': shot(96, 12, 2.6, -1.09, 1.08, 0),
        'tail-light': shot(104, 10, 2.3, -1.96, 0.89, 0),
        swingarm: shot(118, 24, 2.6, -0.94, 0.3, 0),
        'rear-shock': shot(110, 30, 2.5, -0.34, 0.46, -0.49),
        'lower-fairing': shot(90, 8, 2.4, 0.76, 0.37, 0),
        footpegs: shot(94, 12, 2.6, 0.42, 0.28, 0),
        /* On the left side too, off the engine's own view. */
        'primary-drive': shot(-60, 8, 2.05, -0.2, 0.42, -0.57),
        'belt-drive': shot(-66, 8, 2.2, -0.62, 0.34, -0.72),
      },
      arcs: {
        'brake-front': { distance: 3.4, elevation: 14 },
        'brake-rear': { distance: 4.6, elevation: 18 },
        'primary-drive': { distance: 4.6, elevation: 18 },
      },
      /*
       * 4.2 s at the pace of the scene. These flights turn the view by 116–134°, the others by
       * 34° at most: in a step's own flight (1.1–1.3 s) they whipped round at up to 180°/s. Now
       * they turn as the pull-back to the exploded view does, at under 50°/s.
       */
      arcLength: 0.64,
      ease: 'sine.inOut',
      focus: { focusRange: 1.4, bokehScale: 2.4 },
    },
    focus: { engine: { focusRange: 0.55, bokehScale: 3.6 } },
    /*
     * The lower fairing shows its openings, which face forward, to a camera at its side; it
     * turns once its mounts are clear of the down tubes.
     */
    partTurn: {
      'wheel-front': { deg: 38, power: 1 },
      'wheel-rear': { deg: 42, power: 1 },
      'lower-fairing': { deg: -45, power: 2 },
    },
    exploded: {
      camera: {
        azimuth: 50,
        elevation: 15,
        distance: 6.3,
        target: { x: 0.05, y: 0.95, z: 0 },
        fov: FOV,
      },
      pullBack: { at: 0, duration: 0.6, ease: 'sine.inOut' },
      hold: 0.9,
      orbitFade: 0.15,
    },
    /*
     * Each layer glides home as the previous one lands. The wheels come last and hang furthest
     * out, so the camera keeps its distance until they are home and only then flies in.
     */
    reassembly: {
      lead: 0.15,
      layerLength: 0.36,
      move: { at: 0, duration: 0.36, ease: 'sine.inOut' },
      stagger: 0.03,
      wide: {
        key: {
          azimuth: 46,
          elevation: 8,
          distance: 6.8,
          target: { x: 0.12, y: 0.95, z: -0.07 },
          fov: FOV,
        },
        move: { at: 0, duration: 2.5, ease: 'sine.inOut' },
      },
      camera: { at: 0, duration: 0.45, ease: 'sine.inOut' },
      flash: {
        rise: { at: 0, duration: 0.03, ease: 'power2.out' },
        fall: { at: 0.03, duration: 0.3, ease: 'power3.out' },
      },
      hudOut: { at: 0, duration: 0.25, ease: 'sine.inOut' },
      tail: 0.45,
    },
    /*
     * The camera swings round to the right-hand profile and pulls back above the bike, so
     * the bike sits low in the frame and the text has the studio above it.
     */
    final: {
      camera: {
        key: { azimuth: 90, elevation: 4, distance: 6, target: { x: 0, y: 1.3, z: 0 }, fov: FOV },
        in: { at: 0, duration: 1.2, ease: 'sine.inOut' },
        out: { at: 0, duration: 1.1, ease: 'sine.inOut' },
      },
      dim: {
        in: { at: 0.2, duration: 0.9, ease: 'sine.inOut' },
        out: { at: 0.1, duration: 0.8, ease: 'sine.inOut' },
      },
      text: {
        in: { at: 0.85, duration: 0.35, ease: 'sine.out' },
        out: { at: 0, duration: 0.25, ease: 'sine.in' },
      },
      hold: 1,
    },
  },
  /**
   * prefers-reduced-motion: no camera orbit, no close-ups, no fly-in, no flash peak, no
   * mouse orbit. The camera only dollies straight back from the hero view to frame the parts
   * as the scroll starts and forward again at the end; the parts still follow the scroll.
   */
  reduced: {
    heroFade: { at: 0, duration: 0.25, ease: 'none' },
    hudIn: { at: 0.1, duration: 0.25, ease: 'none' },
    firstStep: 0.3,
    step: {
      length: 0.2,
      move: { at: 0, duration: 0.8, ease: 'power1.inOut' },
      flight: { at: 0, duration: 0.8 },
      labelIn: { at: 0.8, duration: 0.08, ease: 'none' },
      labelOut: { at: 0, duration: 0.2, ease: 'none' },
    },
    layerSteps: {},
    layerGaps: {},
    cameras: null,
    cameraLead: 0.25,
    cameraSteps: {},
    cameraEase: 'sine.inOut',
    shots: null,
    focus: {},
    partTurn: {},
    exploded: {
      camera: null,
      pullBack: { at: 0, duration: 0.6, ease: 'sine.inOut' },
      hold: 0.9,
      orbitFade: null,
    },
    reassembly: {
      lead: 0.1,
      layerLength: 0.22,
      move: { at: 0, duration: 0.16, ease: 'power1.inOut' },
      stagger: 0.012,
      wide: null,
      camera: { at: 0, duration: 0.4, ease: 'sine.inOut' },
      flash: null,
      hudOut: { at: 0, duration: 0.2, ease: 'none' },
      tail: 0.45,
    },
    /*
     * No orbit to the profile: the camera dollies back along the hero line of sight to the
     * overview distance and rises with its look-at point, so the bike sits low in the frame,
     * under the text.
     */
    final: {
      camera: {
        dolly: { distance: REDUCED_OVERVIEW.distance, target: { x: 0.05, y: 1.45, z: 0 } },
        in: { at: 0, duration: 0.6, ease: 'sine.inOut' },
        out: { at: 0, duration: 0.6, ease: 'sine.inOut' },
      },
      dim: {
        in: { at: 0, duration: 0.5, ease: 'none' },
        out: { at: 0, duration: 0.4, ease: 'none' },
      },
      text: {
        in: { at: 0.3, duration: 0.3, ease: 'none' },
        out: { at: 0, duration: 0.2, ease: 'none' },
      },
      hold: 1,
    },
  },
  /**
   * Reduced motion: the hero azimuth and elevation, pulled back along the line of sight to
   * this distance and look-at point, which frames every part.
   */
  reducedOverview: REDUCED_OVERVIEW,
  /** The view the scroll scene starts from and returns to: where the drive-in stops. */
  heroView: 'threeQuarter',
  flash: {
    high: { ledPeak: 160, bloomPeak: 2.2 },
    medium: { ledPeak: 160, bloomPeak: 2.2 },
    low: { ledPeak: 90, bloomPeak: 1.4 },
  },
  /*
   * The final screen's dimmed light. The backdrop, the fog and the floor's own glow are not
   * lit (src/scene/stage.ts), so the studio keeps its tone; the bike, its reflections and the
   * light spot on the floor go darker.
   */
  finalLight: { lights: 0.35, reflections: 0.45 },
  /*
   * The final screen cannot be skipped by the End key or a fling of the wheel: the ride-off
   * starts once its text has been fully up this long in the pass, ms; arriving at the end of
   * the scroll earlier glides the scroll back to it (src/animation/final-guard.ts).
   */
  finalMinShownMs: 1500,
  orbit: {
    maxAzimuth: 28,
    maxElevation: 12,
    degreesPerPixel: 0.12,
    followMs: 90,
    returnMs: 450,
    restDeg: 1e-4,
  },
  /**
   * Parts whose middle is in the air (between two sides, inside a loop) or behind another part:
   * the dot of the callout sits on the assembly point instead, a point of the part's surface
   * (src/config/explode.ts).
   */
  dotOnPoint: [
    'axles-hubs',
    'seat',
    'handlebar',
    'controls',
    'mirrors',
    'cables',
    'exhaust-headers',
    'mufflers',
    'fork',
    'triple-clamps',
    'brake-front',
    'brake-rear',
    'fender-rear',
    'swingarm',
    'footpegs',
    'frame',
    'primary-drive',
    'belt-drive',
  ],
  callout: {
    rise: 70,
    maxRise: 240,
    run: 46,
    width: 280,
    gap: 10,
    margin: 28,
    listReserve: 300,
    dot: 3.5,
  },
  /**
   * While the parts list is up the picture slides left by this share of its reserve (a lens
   * shift: the camera does not turn), so the bike sits in the free part of the frame.
   */
  lensShift: 0.5,
  /**
   * A longer frame (a hitch) advances the drag orbit, and counts towards the final screen's
   * time up, by at most this much, ms.
   */
  maxFrameStepMs: 50,
} as const satisfies {
  full: ScrollPlan;
  reduced: ScrollPlan;
  reducedOverview: { distance: number; target: Point3 };
  heroView: CameraViewId;
  flash: Readonly<Record<QualityTier, ReassemblyFlash>>;
  finalLight: FinalLight;
  finalMinShownMs: number;
  orbit: DragOrbitConfig;
  dotOnPoint: readonly ObjectId[];
  callout: CalloutLayout;
  lensShift: number;
  maxFrameStepMs: number;
};
