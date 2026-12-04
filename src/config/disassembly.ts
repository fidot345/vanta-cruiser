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
  /** Every object has a step of this length, screens; its label holds until the next one. */
  stepLength: number;
  /** Inside a step, shares of stepLength: the object slides out, its label fades in. */
  move: Span;
  labelIn: Span;
  /** The label fades out from the start of the next step, share of stepLength. */
  labelOut: Span;
  /**
   * Camera on each layer. The move to it starts cameraLead screens before the layer's
   * first step and lasts as long as the layer, or as cameraSteps of its steps (the engine
   * fly-in). Null: the camera only dollies straight back from the hero view (reduced
   * motion).
   */
  cameras: Readonly<Record<LayerId, OrbitKey>> | null;
  cameraLead: number;
  cameraSteps: Readonly<Partial<Record<LayerId, number>>>;
  cameraEase: EaseName;
  /** Depth of field while a layer is shown (the engine); the rest value elsewhere. */
  focus: Readonly<Partial<Record<LayerId, FocusKey>>>;
  /** Wheels turn about the vertical to face the camera as they come off, degrees. */
  wheelTurn: Readonly<Partial<Record<ObjectId, number>>>;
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
  /** Reassembly: layers snap back in reverse order, the camera clicks on each; screens. */
  reassembly: {
    /** Gap from the end of the pause to the first layer. */
    lead: number;
    /** Spacing of the layers. */
    layerLength: number;
    /** One object's travel home, and the stagger inside a layer. */
    move: Span;
    stagger: number;
    /** Camera click as a layer lands: a jolt towards the bike, metres, rise and settle. */
    kick: { distance: number; rise: Span; settle: Span } | null;
    /** The camera flies from the exploded view back to the hero view. */
    camera: Span;
    /** Headlight flash once the bike is whole (shares after the last landing). */
    flash: { rise: Span; fall: Span } | null;
    /** The parts list fades out after the last landing. */
    hudOut: Span;
    /** Still time at the end of the track. */
    tail: number;
  };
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
 * Disassembly, exploded view and reassembly (BRIEF section 1 items 2–4). The disassembly
 * takes 7.3 screens, one step per object, the camera slowly circling from the hero view
 * round the right side; for the engine it flies in and the depth of field blurs the rest.
 * The exploded view pulls back and holds for 1.5 screens; the reassembly takes 2.2.
 */
export const DISASSEMBLY_CONFIG = {
  full: {
    heroFade: { at: 0, duration: 0.25, ease: 'power1.in' },
    hudIn: { at: 0.1, duration: 0.25, ease: 'power2.out' },
    firstStep: 0.3,
    stepLength: 0.2,
    move: { at: 0, duration: 0.8, ease: 'power2.inOut' },
    labelIn: { at: 0.2, duration: 0.3, ease: 'power2.out' },
    labelOut: { at: 0, duration: 0.2, ease: 'power1.in' },
    cameras: {
      wheels: {
        azimuth: 50,
        elevation: 6,
        distance: 5.4,
        target: { x: 0.1, y: 0.62, z: 0 },
        fov: FOV,
      },
      tankSeat: {
        azimuth: 60,
        elevation: 13,
        distance: 4.9,
        target: { x: 0.05, y: 1.05, z: 0 },
        fov: FOV,
      },
      handlebarsHeadlight: {
        azimuth: 68,
        elevation: 12,
        distance: 5.2,
        target: { x: 0.3, y: 1.2, z: 0 },
        fov: FOV,
      },
      exhaust: {
        azimuth: 78,
        elevation: 8,
        distance: 4.6,
        target: { x: -0.15, y: 0.6, z: 0.2 },
        fov: FOV,
      },
      forkBrakes: {
        azimuth: 86,
        elevation: 7,
        distance: 5.2,
        target: { x: 0.25, y: 0.62, z: 0 },
        fov: FOV,
      },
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
    focus: { engine: { focusRange: 0.55, bokehScale: 3.6 } },
    wheelTurn: { 'wheel-front': 38, 'wheel-rear': 42 },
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
    reassembly: {
      lead: 0.1,
      layerLength: 0.22,
      move: { at: 0, duration: 0.16, ease: 'power3.in' },
      stagger: 0.012,
      kick: {
        distance: 0.045,
        rise: { at: 0, duration: 0.012, ease: 'power2.out' },
        settle: { at: 0.012, duration: 0.07, ease: 'sine.out' },
      },
      camera: { at: 0, duration: 1.55, ease: 'sine.inOut' },
      flash: {
        rise: { at: 0, duration: 0.03, ease: 'power2.out' },
        fall: { at: 0.03, duration: 0.3, ease: 'power3.out' },
      },
      hudOut: { at: 0.15, duration: 0.25, ease: 'power1.in' },
      tail: 0.45,
    },
  },
  /**
   * prefers-reduced-motion: no camera orbit, no fly-in, no click, no flash peak, no mouse
   * orbit. The camera only dollies straight back from the hero view to frame the parts as
   * the scroll starts and forward again at the end; the parts still follow the scroll.
   */
  reduced: {
    heroFade: { at: 0, duration: 0.25, ease: 'none' },
    hudIn: { at: 0.1, duration: 0.25, ease: 'none' },
    firstStep: 0.3,
    stepLength: 0.2,
    move: { at: 0, duration: 0.8, ease: 'power1.inOut' },
    labelIn: { at: 0.2, duration: 0.3, ease: 'none' },
    labelOut: { at: 0, duration: 0.2, ease: 'none' },
    cameras: null,
    cameraLead: 0.25,
    cameraSteps: {},
    cameraEase: 'sine.inOut',
    focus: {},
    wheelTurn: {},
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
      kick: null,
      camera: { at: 0, duration: 1.55, ease: 'sine.inOut' },
      flash: null,
      hudOut: { at: 0.15, duration: 0.25, ease: 'none' },
      tail: 0.45,
    },
  },
  /**
   * Reduced motion: the hero azimuth and elevation, pulled back along the line of sight to
   * this distance and look-at point, which frames every part.
   */
  reducedOverview: { distance: 6.3, target: { x: 0.05, y: 0.95, z: 0 } },
  /** The view the scroll scene starts from and returns to: where the drive-in stops. */
  heroView: 'threeQuarter',
  flash: {
    high: { ledPeak: 160, bloomPeak: 2.2 },
    medium: { ledPeak: 160, bloomPeak: 2.2 },
    low: { ledPeak: 90, bloomPeak: 1.4 },
  },
  orbit: {
    maxAzimuth: 28,
    maxElevation: 12,
    degreesPerPixel: 0.12,
    followMs: 90,
    returnMs: 450,
  },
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
  /** A longer frame (a hitch) advances the drag orbit by at most this much, ms. */
  maxFrameStepMs: 50,
} as const satisfies {
  full: ScrollPlan;
  reduced: ScrollPlan;
  reducedOverview: { distance: number; target: Point3 };
  heroView: CameraViewId;
  flash: Readonly<Record<QualityTier, ReassemblyFlash>>;
  orbit: DragOrbitConfig;
  callout: CalloutLayout;
  lensShift: number;
  maxFrameStepMs: number;
};
