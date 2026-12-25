import {
  Box3,
  MathUtils,
  Vector3,
  type MeshStandardMaterial,
  type PerspectiveCamera,
  type SpotLight,
} from 'three';
import type { BloomEffect } from 'postprocessing';
import { explodeObject } from '../bike/assembly.ts';
import type { Bike } from '../bike/bike.ts';
import type { ObjectId } from '../bike/object-ids.ts';
import { isMesh } from '../core/dispose.ts';
import {
  DISASSEMBLY_CONFIG,
  type CalloutLayout,
  type DragOrbitConfig,
  type FinalLight,
  type PartTurn,
  type ReassemblyFlash,
  type ScrollPlan,
} from '../config/disassembly.ts';
import type { FocusBlurEffect } from '../scene/focus-blur.ts';
import type { FinalUi } from '../ui/final.ts';
import type { HeroUi } from '../ui/hero.ts';
import type { CalloutAnchor, CalloutFrame, Callouts, Point2 } from '../ui/labels.ts';
import type { OrbitHint, PartState, PartsList } from '../ui/progress.ts';
import { createDragOrbit, type DragOrbit } from './drag-orbit.ts';
import {
  amountTrack,
  buildTrackTimeline,
  labelTrack,
  phaseAt,
  type ScrollPhase,
  type ScrollTimelinePlan,
} from './timeline.ts';

/** What the scroll scene moves. Every value it sets is at rest at scroll 0. */
export interface ScrollSceneTargets {
  bike: Bike;
  camera: PerspectiveCamera;
  /** Look-at point; also the depth-of-field focus. */
  target: Vector3;
  dof: FocusBlurEffect;
  bloom: BloomEffect;
  /**
   * What the final screen dims: the studio's spot lights and the materials that reflect the
   * studio environment (the bike's and the floor's), at rest when the scene is made.
   */
  dimmed: {
    lights: readonly SpotLight[];
    reflective: readonly MeshStandardMaterial[];
  };
  /** The scene's element: its size frames the callouts, a drag on it turns the exploded view. */
  element: HTMLElement;
  ui: {
    hero: HeroUi | null;
    callouts: Callouts;
    parts: PartsList;
    hint: OrbitHint;
    final: FinalUi;
  };
}

export interface ScrollSceneOptions {
  timeline: ScrollTimelinePlan;
  plan: ScrollPlan;
  /** The headlight flash of the reassembly for the quality tier the scene is at now. */
  flash: () => ReassemblyFlash;
  orbit: DragOrbitConfig;
  /** The final screen's light at full dim. */
  finalLight: FinalLight;
}

export interface ScrollScene {
  /** Length of the scroll scene, screens. */
  readonly duration: number;
  /** Current time, screens, and phase. */
  readonly time: number;
  readonly phase: ScrollPhase;
  /** Moves the scene to a share of the scroll (0 … 1); called by the render loop. */
  update: (deltaMs: number, progress: number) => void;
  /** Share of the scroll at which a part's label holds (the parts list jumps there). */
  progressOf: (id: ObjectId) => number;
  /** Size of the scene element, CSS pixels: frames the callouts, which are measured again. */
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

const DEG = Math.PI / 180;

/** A part in its object node's frame: where its callout's dot sits and the corners of its box. */
interface PartShape {
  anchor: Vector3;
  corners: Vector3[];
}

/** Angle of a part about the vertical at a share of its travel, radians. */
export function turnAngle({ deg, power }: PartTurn, amount: number): number {
  return deg * DEG * amount ** power;
}

/**
 * The dot of a part's callout is the centre of its meshes on the right side (the side most
 * close-ups look at), or of all of them; the parts of `dotOnPoint` have it on their assembly
 * point, the node's origin. The box bounds the whole part. Both are taken at rest, in the
 * node's frame, so they move and turn with it.
 */
export function shapeOf(node: Bike['objects'][ObjectId], id: ObjectId): PartShape {
  node.updateWorldMatrix(true, true);
  const right = new Box3();
  const all = new Box3();
  const box = new Box3();
  const centre = new Vector3();
  node.traverse((object) => {
    if (isMesh(object)) {
      box.setFromObject(object);
      all.union(box);
      if (box.getCenter(centre).z >= -0.02) {
        right.union(box);
      }
    }
  });
  const chosen = right.isEmpty() ? all : right;
  const { min, max } = all;
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
    node.worldToLocal(
      new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z),
    ),
  );
  const onPoint = DISASSEMBLY_CONFIG.dotOnPoint.some((each) => each === id);
  const anchor = onPoint ? new Vector3() : node.worldToLocal(chosen.getCenter(new Vector3()));
  return { anchor, corners };
}

/**
 * Disassembly, exploded view, reassembly and final screen on the master timeline scrubbed
 * by the page scroll: each object slides along its explode vector (src/bike/assembly.ts)
 * with its callout up while the camera flies to it, the exploded view can be turned with
 * the mouse, the reassembly glides the layers home and flashes the headlight, and the final
 * screen shows the bike in profile under a dimmed light with the call to action.
 */
export function createScrollScene(
  scene: ScrollSceneTargets,
  options: ScrollSceneOptions,
): ScrollScene {
  const { bike, camera, target, dof, bloom, dimmed, element, ui } = scene;
  const { timeline: plan } = options;
  const { timeline, state } = buildTrackTimeline(plan.tracks);
  const rest = {
    led: bike.materials.led.emissiveIntensity,
    bloom: bloom.intensity,
    lights: dimmed.lights.map((light) => light.intensity),
    reflections: dimmed.reflective.map((material) => material.envMapIntensity),
  };
  /* Written only when the dim changes: at 0 the lights keep what the dev GUI sets. */
  let dim = 0;
  const applyDim = (value: number): void => {
    dim = value;
    const { lights, reflections } = options.finalLight;
    dimmed.lights.forEach((light, i) => {
      light.intensity = (rest.lights[i] ?? 0) * (1 - value * (1 - lights));
    });
    dimmed.reflective.forEach((material, i) => {
      material.envMapIntensity = (rest.reflections[i] ?? 0) * (1 - value * (1 - reflections));
    });
  };
  const turns = new Map(
    Object.entries(options.plan.partTurn).map(([id, turn]) => [id as ObjectId, turn]),
  );
  const shapes = new Map<ObjectId, PartShape>(
    plan.steps.map((step) => [step.id, shapeOf(bike.objects[step.id], step.id)]),
  );
  const drag: DragOrbit = createDragOrbit(element, options.orbit, () => state.orbit > 0.5);
  const root = document.documentElement;

  let time = -1;
  const frame: CalloutFrame = {
    width: element.clientWidth,
    height: element.clientHeight,
    centre: { x: 0, y: 0 },
  };
  let phase: ScrollPhase = 'hero';
  const states = new Map<ObjectId, PartState>();
  const world = new Vector3();
  const offset = new Vector3();
  const corner = new Vector3();
  const shiftPx = DISASSEMBLY_CONFIG.lensShift * DISASSEMBLY_CONFIG.callout.listReserve;

  const placeCamera = (): void => {
    const azimuth = (state.azimuth + state.orbit * drag.offset.azimuth) * DEG;
    const elevation =
      MathUtils.clamp(state.elevation + state.orbit * drag.offset.elevation, -89, 89) * DEG;
    target.set(state.targetX, state.targetY, state.targetZ);
    offset.set(
      Math.cos(elevation) * Math.cos(azimuth),
      Math.sin(elevation),
      Math.cos(elevation) * Math.sin(azimuth),
    );
    camera.position.copy(target).addScaledVector(offset, state.distance);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    /* Lens shift: the film moves right by the share of the frame, the picture slides left. */
    const share = frame.width > 0 ? (state.hud * shiftPx) / frame.width : 0;
    const filmOffset =
      share * camera.getFilmWidth() * camera.aspect * 2 * Math.tan((state.fov * DEG) / 2);
    if (camera.fov !== state.fov || camera.filmOffset !== filmOffset) {
      camera.fov = state.fov;
      camera.filmOffset = filmOffset;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  };

  /**
   * A point to CSS pixels of the scene, written into `out`; false behind the camera.
   * Overwrites `point`. Every frame projects a few points: nothing new is made for them.
   */
  const project = (point: Vector3, out: Point2): boolean => {
    point.project(camera);
    if (point.z > 1) {
      return false;
    }
    out.x = ((point.x + 1) / 2) * frame.width;
    out.y = ((1 - point.y) / 2) * frame.height;
    return true;
  };

  /* The one anchor the callouts read as each is set, and a scratch point for the corners. */
  const anchor: CalloutAnchor = { point: { x: 0, y: 0 }, top: 0, bottom: 0 };
  const projected: Point2 = { x: 0, y: 0 };
  const centre: Point2 = { x: 0, y: 0 };

  /** A part's callout anchor on screen, null when its dot is behind the camera. */
  const anchorOn = (id: ObjectId): CalloutAnchor | null => {
    const shape = shapes.get(id);
    if (shape === undefined) {
      return null;
    }
    const node = bike.objects[id];
    node.updateWorldMatrix(true, false);
    if (!project(node.localToWorld(world.copy(shape.anchor)), anchor.point)) {
      return null;
    }
    anchor.top = anchor.point.y;
    anchor.bottom = anchor.point.y;
    for (const local of shape.corners) {
      if (project(node.localToWorld(corner.copy(local)), projected)) {
        anchor.top = Math.min(anchor.top, projected.y);
        anchor.bottom = Math.max(anchor.bottom, projected.y);
      }
    }
    return anchor;
  };

  /* Written to the root only when they change: html[data-orbit] has rules in base.css. */
  const published: Record<'phase' | 'part' | 'orbit', string | null> = {
    phase: null,
    part: null,
    orbit: null,
  };
  const publish = (key: keyof typeof published, value: string): void => {
    if (published[key] !== value) {
      published[key] = value;
      root.dataset[key] = value;
    }
  };

  const apply = (): void => {
    for (const step of plan.steps) {
      const node = bike.objects[step.id];
      const amount = state[amountTrack(step.id)];
      explodeObject(node, step.id, amount);
      const turn = turns.get(step.id);
      if (turn !== undefined) {
        node.rotation.set(0, turnAngle(turn, amount), 0);
      }
    }
    placeCamera();
    dof.focusRange = state.focusRange;
    dof.bokehScale = state.bokehScale;
    const flash = options.flash();
    bike.materials.led.emissiveIntensity = rest.led + state.flash * (flash.ledPeak - rest.led);
    bloom.intensity = rest.bloom + state.flash * (flash.bloomPeak - rest.bloom);
    ui.hero?.reveal({ title: state.hero, byline: state.hero, hint: state.hero });
    ui.parts.setOpacity(state.hud);
    ui.hint.setOpacity(state.orbit);
    ui.final.reveal(state.cta);
    if (state.dim !== dim) {
      applyDim(state.dim);
    }

    const onScreen = project(world.copy(target), centre);
    frame.centre.x = onScreen ? centre.x : frame.width / 2;
    frame.centre.y = onScreen ? centre.y : frame.height / 2;
    /* The part whose step it is: the last one half-way off, as the counter of the list has it. */
    const current =
      phase === 'disassembly'
        ? plan.steps.findLast((step) => state[amountTrack(step.id)] >= 0.5)
        : undefined;
    let active: ObjectId | null = null;
    let count = 0;
    for (const step of plan.steps) {
      const label = state[labelTrack(step.id)];
      const amount = state[amountTrack(step.id)];
      ui.callouts.set(step.id, label, label > 0.001 ? anchorOn(step.id) : null, frame);
      const moving = amount > 0.001 && amount < 0.999;
      const isActive = phase === 'reassembly' ? moving : step === current;
      if (isActive) {
        active ??= step.id;
      }
      states.set(step.id, isActive ? 'active' : amount >= 0.999 ? 'done' : 'idle');
      count += amount >= 0.5 ? 1 : 0;
    }
    ui.parts.setStates(states, count);
    publish('phase', phase);
    publish('part', active ?? '');
    publish('orbit', state.orbit > 0.5 ? (drag.dragging ? 'drag' : 'on') : 'off');
  };

  const maxStep = DISASSEMBLY_CONFIG.maxFrameStepMs;

  return {
    duration: plan.duration,
    get time() {
      return Math.max(time, 0);
    },
    get phase() {
      return phase;
    },
    update: (deltaMs, progress) => {
      const next = MathUtils.clamp(progress, 0, 1) * plan.duration;
      const step = Math.min(Math.max(deltaMs, 0), maxStep);
      const before = drag.offset;
      drag.update(step, state.orbit > 0.5);
      const turning =
        drag.dragging ||
        Math.abs(drag.offset.azimuth - before.azimuth) > 1e-4 ||
        Math.abs(drag.offset.elevation - before.elevation) > 1e-4;
      if (next !== time) {
        time = next;
        timeline.time(time);
        phase = phaseAt(plan.phases, time);
        apply();
      } else if (turning) {
        apply();
      }
    },
    progressOf: (id) => {
      const found = plan.steps.find((step) => step.id === id);
      return found === undefined ? 0 : found.hold / plan.duration;
    },
    resize: (width, height) => {
      frame.width = width;
      frame.height = height;
      ui.callouts.remeasure();
      if (time >= 0) {
        apply();
      }
    },
    dispose: () => {
      drag.dispose();
      timeline.kill();
      applyDim(0);
      camera.filmOffset = 0;
      camera.updateProjectionMatrix();
      delete root.dataset.phase;
      delete root.dataset.part;
      delete root.dataset.orbit;
      published.phase = null;
      published.part = null;
      published.orbit = null;
    },
  };
}

export type { CalloutLayout };
