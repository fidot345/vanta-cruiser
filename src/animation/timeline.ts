import { gsap } from 'gsap';
import type { ObjectId } from '../bike/object-ids.ts';
import { CAMERA_CONFIG, type CameraViewId } from '../config/camera.ts';
import {
  DISASSEMBLY_LAYERS,
  type FlightArc,
  type FocusKey,
  type LayerId,
  type OrbitKey,
  type ScrollPlan,
  type Span,
  type StepPlan,
} from '../config/disassembly.ts';
import type { EaseName } from '../config/intro.ts';

/** One tween of a track: from the track's previous value to `to`, in screens of scroll. */
export interface TrackStep {
  to: number;
  at: number;
  duration: number;
  ease: EaseName;
}

/** A scalar of the scroll scene: its value before the first step and its steps in order. */
export interface Track {
  from: number;
  steps: TrackStep[];
}

export const CAMERA_TRACKS = [
  'azimuth',
  'elevation',
  'distance',
  'targetX',
  'targetY',
  'targetZ',
  'fov',
] as const;
export type CameraTrack = (typeof CAMERA_TRACKS)[number];

/** Scene-wide tracks; every object adds `amount:<id>` (0 on the bike … 1 off) and `label:<id>`. */
export type SceneTrack =
  | CameraTrack
  | 'focusRange'
  | 'bokehScale'
  /** Hero text shown, 1 … 0. */
  | 'hero'
  /** Parts list shown, 0 … 1. */
  | 'hud'
  /** Mouse orbit of the exploded view enabled, 0 … 1. */
  | 'orbit'
  /** Headlight flash envelope, 0 … 1 of the tier's peak. */
  | 'flash'
  /** Final screen's text and buttons shown, 0 … 1. */
  | 'cta'
  /** Final screen's dimmed light, 0 rest … 1 at DISASSEMBLY_CONFIG.finalLight. */
  | 'dim';

export type TrackId = SceneTrack | `amount:${ObjectId}` | `label:${ObjectId}`;

export const amountTrack = (id: ObjectId): TrackId => `amount:${id}`;
export const labelTrack = (id: ObjectId): TrackId => `label:${id}`;

export type ScrollPhase =
  'hero' | 'disassembly' | 'exploded' | 'reassembly' | 'final' | 'assembled';

/** One object's step of the disassembly: when it comes off and its label is up. */
export interface ObjectStep {
  id: ObjectId;
  layer: LayerId;
  /** 0-based position in the disassembly order. */
  index: number;
  /** Start and length of the step, screens. */
  start: number;
  length: number;
  /** Screens of the length that the camera's flight round the bike adds to its layer's step. */
  extra: number;
  /** Middle of the label's hold: where the parts list jumps to. */
  hold: number;
}

export interface ScrollTimelinePlan {
  /** Length of the scroll scene, screens. */
  duration: number;
  tracks: Record<TrackId, Track>;
  steps: readonly ObjectStep[];
  /** Phase boundaries, screens. */
  phases: {
    firstStep: number;
    explodedStart: number;
    holdStart: number;
    reassemblyStart: number;
    /** The first part of the reassembly leaves for the bike; the last one is home. */
    homeStart: number;
    homeEnd: number;
    /** The bike is whole and the flash is over: the final screen starts. */
    reassemblyEnd: number;
    /** The final screen's text is fully up from finalHold to finalHoldEnd. */
    finalHold: number;
    finalHoldEnd: number;
    /** Everything is back at the hero scene: the ride-off starts. */
    finalEnd: number;
  };
}

/** Where the scroll scene starts and ends: the hero view as an orbit. */
export function orbitOfView(view: CameraViewId): OrbitKey {
  const settings = CAMERA_CONFIG.views[view];
  const dx = settings.position.x - settings.target.x;
  const dy = settings.position.y - settings.target.y;
  const dz = settings.position.z - settings.target.z;
  const distance = Math.hypot(dx, dy, dz);
  const toDeg = 180 / Math.PI;
  return {
    azimuth: Math.atan2(dz, dx) * toDeg,
    elevation: Math.asin(dy / distance) * toDeg,
    distance,
    target: { ...settings.target },
    fov: 'fov' in settings ? settings.fov : CAMERA_CONFIG.fov,
  };
}

const cameraValues = (key: OrbitKey): Record<CameraTrack, number> => ({
  azimuth: key.azimuth,
  elevation: key.elevation,
  distance: key.distance,
  targetX: key.target.x,
  targetY: key.target.y,
  targetZ: key.target.z,
  fov: key.fov,
});

export interface ScrollTimelineInput {
  plan: ScrollPlan;
  /** The hero view as an orbit (orbitOfView). */
  hero: OrbitKey;
  /** Depth of field at rest (POSTFX_CONFIG.dof). */
  restFocus: FocusKey;
  /** Reduced motion: the hero line of sight pulled back to this distance and look-at point. */
  overview: { distance: number; target: OrbitKey['target'] };
}

const spanEnd = (span: Span): number => span.at + span.duration;

/**
 * Builds the tracks of the scroll scene from its plan: every object's step, the camera's
 * close-up of each part or its key per layer, the exploded view, the reassembly, the flash
 * and the final screen. Pure: the tests read the same tracks the scene plays.
 */
export function buildScrollPlan({
  plan,
  hero,
  restFocus,
  overview,
}: ScrollTimelineInput): ScrollTimelinePlan {
  const tracks = {} as Record<TrackId, Track>;
  const track = (id: TrackId, from: number): Track => {
    const created: Track = { from, steps: [] };
    tracks[id] = created;
    return created;
  };
  /** Adds a tween to `to`, skipped when the track already holds that value. */
  const tween = (id: TrackId, to: number, at: number, span: Omit<Span, 'at'>): void => {
    const current = tracks[id];
    const last = current.steps.at(-1)?.to ?? current.from;
    if (Math.abs(last - to) > 1e-9) {
      current.steps.push({ to, at, duration: span.duration, ease: span.ease });
    }
  };

  const stepOf = (layer: LayerId): StepPlan => plan.layerSteps[layer] ?? plan.step;
  const { shots } = plan;
  const steps: ObjectStep[] = [];
  let cursor = plan.firstStep;
  for (const layer of DISASSEMBLY_LAYERS) {
    cursor += plan.layerGaps[layer.id] ?? 0;
    const { length, flight, labelIn, labelOut } = stepOf(layer.id);
    for (const id of layer.objects) {
      const start = cursor;
      const extra = shots?.arcs[id] === undefined ? 0 : shots.arcLength - flight.duration * length;
      const labelUp = start + extra + (labelIn.at + labelIn.duration) * length;
      steps.push({
        id,
        layer: layer.id,
        index: steps.length,
        start,
        length: length + extra,
        extra,
        hold: (labelUp + start + extra + (1 + labelOut.at) * length) / 2,
      });
      cursor += length + extra;
    }
  }
  const explodedStart = cursor;
  const holdStart = explodedStart + plan.exploded.pullBack.at + plan.exploded.pullBack.duration;
  const reassemblyStart = holdStart + plan.exploded.hold;

  track('hero', 1);
  tween('hero', 0, plan.heroFade.at, plan.heroFade);
  track('hud', 0);
  tween('hud', 1, plan.hudIn.at, plan.hudIn);

  /*
   * Objects: out one step at a time, labels up while their step lasts. A longer flight takes
   * its part along; the label then keeps its own time.
   */
  for (const step of steps) {
    const { length: L, move, labelIn, labelOut } = stepOf(step.layer);
    track(amountTrack(step.id), 0);
    tween(amountTrack(step.id), 1, step.start + move.at * L, {
      duration: move.duration * L + step.extra,
      ease: move.ease,
    });
    track(labelTrack(step.id), 0);
    tween(labelTrack(step.id), 1, step.start + step.extra + labelIn.at * L, {
      duration: labelIn.duration * L,
      ease: labelIn.ease,
    });
    tween(labelTrack(step.id), 0, step.start + step.length + labelOut.at * L, {
      duration: labelOut.duration * L,
      ease: labelOut.ease,
    });
  }

  /* Camera: hero → each part's close-up or the layer's key → exploded view → hero. */
  const overviewKey: OrbitKey = {
    ...hero,
    distance: overview.distance,
    target: { ...overview.target },
  };
  for (const [id, value] of Object.entries(cameraValues(hero)) as [CameraTrack, number][]) {
    track(id, value);
  }
  track('focusRange', restFocus.focusRange);
  track('bokehScale', restFocus.bokehScale);
  const moveCamera = (
    key: OrbitKey,
    focus: FocusKey,
    at: number,
    span: Omit<Span, 'at'>,
    arc: Partial<FlightArc> = {},
  ) => {
    const bends: Partial<Record<CameraTrack, number>> = arc;
    for (const [id, value] of Object.entries(cameraValues(key)) as [CameraTrack, number][]) {
      const bend = bends[id];
      if (bend === undefined) {
        tween(id, value, at, span);
      } else {
        /* Out to the middle of the arc and in from it; the other tracks sail on through it. */
        const half = { duration: span.duration / 2, ease: span.ease };
        tween(id, bend, at, half);
        tween(id, value, at + half.duration, half);
      }
    }
    tween('focusRange', focus.focusRange, at, span);
    tween('bokehScale', focus.bokehScale, at, span);
  };
  const layerKey = (layer: LayerId): OrbitKey => {
    if (plan.cameras === null) {
      return overviewKey;
    }
    const key = plan.cameras[layer];
    if (key === undefined) {
      throw new Error(`Scroll plan: layer "${layer}" has neither close-ups nor a camera`);
    }
    return key;
  };
  for (const layer of DISASSEMBLY_LAYERS) {
    const layerSteps = steps.filter((step) => step.layer === layer.id);
    const first = layerSteps[0];
    if (first === undefined) {
      continue;
    }
    const layerFocus = plan.focus[layer.id] ?? restFocus;
    if (shots?.keys[first.id] === undefined) {
      /* The layer's own view, its parts coming off before it (the engine fly-in). */
      const length = (plan.cameraSteps[layer.id] ?? layer.objects.length) * first.length;
      const at = Math.max(first.start - plan.cameraLead, 0);
      moveCamera(layerKey(layer.id), layerFocus, at, {
        duration: first.start + length - plan.cameraLead - at,
        ease: plan.cameraEase,
      });
    }
    if (shots === null || !layerSteps.some((step) => shots.keys[step.id] !== undefined)) {
      continue;
    }
    /* Close-ups: the camera flies to each part as it comes off; a part without one gets the layer's key. */
    const { length, flight } = stepOf(layer.id);
    for (const step of layerSteps) {
      const key = shots.keys[step.id];
      moveCamera(
        key ?? layerKey(layer.id),
        key === undefined ? layerFocus : (plan.focus[layer.id] ?? shots.focus),
        step.start + flight.at * length,
        { duration: flight.duration * length + step.extra, ease: shots.ease },
        shots.arcs[step.id],
      );
    }
  }
  moveCamera(
    plan.exploded.camera ?? overviewKey,
    restFocus,
    explodedStart + plan.exploded.pullBack.at,
    plan.exploded.pullBack,
  );

  track('orbit', 0);
  const fade = plan.exploded.orbitFade;
  if (fade !== null) {
    tween('orbit', 1, holdStart - fade, { duration: fade, ease: 'sine.inOut' });
    tween('orbit', 0, reassemblyStart, { duration: fade, ease: 'sine.inOut' });
  }

  /* Reassembly: layers in reverse order, each gliding home as the one before lands. */
  const { reassembly } = plan;
  track('flash', 0);
  const homeStart = reassemblyStart + reassembly.lead + reassembly.move.at;
  let lastLanding = reassemblyStart;
  for (const [j, layer] of [...DISASSEMBLY_LAYERS].reverse().entries()) {
    const start = reassemblyStart + reassembly.lead + j * reassembly.layerLength;
    for (const [k, id] of layer.objects.entries()) {
      tween(
        amountTrack(id),
        0,
        start + reassembly.move.at + k * reassembly.stagger,
        reassembly.move,
      );
    }
    const landing =
      start +
      reassembly.move.at +
      (layer.objects.length - 1) * reassembly.stagger +
      reassembly.move.duration;
    lastLanding = Math.max(lastLanding, landing);
  }
  if (reassembly.wide !== null) {
    const { key, move } = reassembly.wide;
    moveCamera(key, restFocus, reassemblyStart + move.at, move);
  }
  moveCamera(hero, restFocus, lastLanding + reassembly.camera.at, reassembly.camera);
  let reassemblyEnd = lastLanding + reassembly.hudOut.at + reassembly.hudOut.duration;
  tween('hud', 0, lastLanding + reassembly.hudOut.at, reassembly.hudOut);
  if (reassembly.flash !== null) {
    const { rise, fall } = reassembly.flash;
    tween('flash', 1, lastLanding + rise.at, rise);
    tween('flash', 0, lastLanding + fall.at, fall);
    reassemblyEnd = Math.max(reassemblyEnd, lastLanding + fall.at + fall.duration);
  }
  for (const id of Object.keys(tracks) as TrackId[]) {
    for (const step of tracks[id].steps) {
      reassemblyEnd = Math.max(reassemblyEnd, step.at + step.duration);
    }
  }

  /*
   * Final screen: the camera turns to the profile, the light dims and the text fades in;
   * after the hold all of it returns to the hero scene, the one the ride-off starts from.
   */
  const { final } = plan;
  const { camera } = final;
  const finalKey: OrbitKey =
    'key' in camera
      ? camera.key
      : { ...hero, distance: camera.dolly.distance, target: { ...camera.dolly.target } };
  track('cta', 0);
  track('dim', 0);
  tween('dim', 1, reassemblyEnd + final.dim.in.at, final.dim.in);
  tween('cta', 1, reassemblyEnd + final.text.in.at, final.text.in);
  moveCamera(finalKey, restFocus, reassemblyEnd + camera.in.at, camera.in);
  const finalHold =
    reassemblyEnd + Math.max(...[final.dim.in, final.text.in, camera.in].map(spanEnd));
  const finalHoldEnd = finalHold + final.hold;
  tween('cta', 0, finalHoldEnd + final.text.out.at, final.text.out);
  tween('dim', 0, finalHoldEnd + final.dim.out.at, final.dim.out);
  moveCamera(hero, restFocus, finalHoldEnd + camera.out.at, camera.out);
  const finalEnd =
    finalHoldEnd + Math.max(...[final.dim.out, final.text.out, camera.out].map(spanEnd));

  return {
    duration: finalEnd + reassembly.tail,
    tracks,
    steps,
    phases: {
      firstStep: plan.firstStep,
      explodedStart,
      holdStart,
      reassemblyStart,
      homeStart,
      homeEnd: lastLanding,
      reassemblyEnd,
      finalHold,
      finalHoldEnd,
      finalEnd,
    },
  };
}

/** The reassembly as one step of the scroll, screens. */
export interface ReassemblyStep {
  /** The parts and the camera stand still: the pause of the exploded view begins. */
  still: number;
  /** Where the exploded view rests: the middle of its pause. */
  from: number;
  /** The end of the pause; from `still` to here every frame is the same. */
  start: number;
  /** The first part leaves for the bike; the last one is home. */
  homeStart: number;
  homeEnd: number;
  /** The whole bike, the flash over. */
  to: number;
}

/**
 * The reassembly as one step of the scroll, from the exploded view to the whole bike. The
 * layers overlap and the camera flies in one move, so no point inside it is a resting frame.
 */
export function reassemblyStep(plan: Pick<ScrollTimelinePlan, 'phases'>): ReassemblyStep {
  const { holdStart, reassemblyStart, homeStart, homeEnd, reassemblyEnd } = plan.phases;
  return {
    still: holdStart,
    from: (holdStart + reassemblyStart) / 2,
    start: reassemblyStart,
    homeStart,
    homeEnd,
    to: reassemblyEnd,
  };
}

/** A step longer than the rest of its layer, screens. */
export interface LongStep {
  from: number;
  to: number;
  extra: number;
}

/** The steps with a flight round the bike: they take longer, yet each is one notch. */
export function longSteps(plan: Pick<ScrollTimelinePlan, 'steps'>): LongStep[] {
  return plan.steps
    .filter(({ extra }) => extra > 0)
    .map(({ start, length, extra }) => ({ from: start, to: start + length, extra }));
}

/**
 * The steps the scroll settles on, screens, in order: the hero, the hold of each part's
 * label (where the parts list jumps), the middle of the exploded view's pause, the whole
 * bike after the reassembly, the middle of the final screen's hold and the end of the scroll,
 * where the ride-off starts. Nowhere does the scene come to rest between two of them.
 */
export function scrollStops(
  plan: Pick<ScrollTimelinePlan, 'duration' | 'steps' | 'phases'>,
): number[] {
  const { finalHold, finalHoldEnd } = plan.phases;
  const reassembly = reassemblyStep(plan);
  return [
    0,
    ...plan.steps.map((step) => step.hold),
    reassembly.from,
    reassembly.to,
    (finalHold + finalHoldEnd) / 2,
    plan.duration,
  ];
}

/** A time this close to a boundary is on it, screens: more than the rounding of a share. */
const ON_BOUNDARY = 1e-12;

/**
 * Phase of the scroll scene at a time, screens. The scene rests exactly on the end of the
 * reassembly, and its time comes back from a share of the scroll, rounded.
 */
export function phaseAt(phases: ScrollTimelinePlan['phases'], time: number): ScrollPhase {
  const at = time + ON_BOUNDARY;
  if (at < phases.firstStep) {
    return 'hero';
  }
  if (at < phases.explodedStart) {
    return 'disassembly';
  }
  if (at < phases.reassemblyStart) {
    return 'exploded';
  }
  if (at < phases.reassemblyEnd) {
    return 'reassembly';
  }
  return at < phases.finalEnd ? 'final' : 'assembled';
}

export type TrackState = Record<TrackId, number>;

/**
 * The master timeline: one GSAP tween per step of every track, on a plain state object.
 * Steps tween from explicit start values, so the timeline can be scrubbed or sought in any
 * order and always shows the same frame for the same time. Time is in screens of scroll
 * (in seconds for the drive-out, which shares the builder).
 */
export function buildTrackTimeline<Id extends string = TrackId>(
  tracks: Readonly<Record<Id, Readonly<{ from: number; steps: readonly TrackStep[] }>>>,
): {
  timeline: gsap.core.Timeline;
  state: Record<Id, number>;
} {
  const ids = Object.keys(tracks) as Id[];
  const state = Object.fromEntries(ids.map((id) => [id, tracks[id].from])) as Record<Id, number>;
  const timeline = gsap.timeline({ paused: true });
  for (const id of ids) {
    let start = tracks[id].from;
    for (const step of tracks[id].steps) {
      timeline.fromTo(
        state,
        { [id]: start },
        { [id]: step.to, duration: step.duration, ease: step.ease, immediateRender: false },
        step.at,
      );
      start = step.to;
    }
  }
  return { timeline, state };
}
