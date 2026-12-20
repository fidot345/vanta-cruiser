import type { DragOrbitConfig } from '../config/disassembly.ts';

/** Orbit offsets from the exploded camera, degrees. */
export interface OrbitOffset {
  azimuth: number;
  elevation: number;
}

const clamp = (value: number, limit: number): number => Math.min(Math.max(value, -limit), limit);

/** The exploded camera itself: the orbit at rest. */
const AT_REST: OrbitOffset = Object.freeze({ azimuth: 0, elevation: 0 });

/**
 * One frame of the drag orbit: while dragging the offset follows the drag goal, after the
 * release it springs back to the exploded camera. Exponential smoothing, so the result
 * does not depend on the frame rate.
 */
export function stepOrbit(
  current: OrbitOffset,
  goal: OrbitOffset | null,
  deltaMs: number,
  config: DragOrbitConfig,
): OrbitOffset {
  const target = goal ?? { azimuth: 0, elevation: 0 };
  const tau = goal === null ? config.returnMs : config.followMs;
  const k = 1 - Math.exp(-Math.max(deltaMs, 0) / tau);
  return {
    azimuth: current.azimuth + (target.azimuth - current.azimuth) * k,
    elevation: current.elevation + (target.elevation - current.elevation) * k,
  };
}

/** Drag goal from the pointer travel since the press, within the limits. */
export function dragGoal(
  start: OrbitOffset,
  dx: number,
  dy: number,
  config: DragOrbitConfig,
): OrbitOffset {
  return {
    azimuth: clamp(start.azimuth + dx * config.degreesPerPixel, config.maxAzimuth),
    elevation: clamp(start.elevation + dy * config.degreesPerPixel, config.maxElevation),
  };
}

/**
 * A press that turns the exploded view: the left button, or the middle one (the wheel
 * pressed, as in 3D editors), with a mouse or a pen. Unhandled, the middle button starts the
 * browser's autoscroll, which would scroll the page and run the reassembly by itself.
 */
export function turnsOrbit(button: number, pointerType: string): boolean {
  return (button === 0 || button === 1) && pointerType !== 'touch';
}

export interface DragOrbit {
  /** Current offset, degrees. */
  readonly offset: OrbitOffset;
  readonly dragging: boolean;
  /** Advances the follow or the return; `enabled` false drops a drag in progress. */
  update: (deltaMs: number, enabled: boolean) => void;
  dispose: () => void;
}

/**
 * Limited mouse orbit of the exploded view (BRIEF section 1, item 3): dragging on the scene
 * turns the camera round the diagram within the limits, and it returns on release. Only
 * mouse and pen drags (turnsOrbit); `isEnabled` says whether the exploded view is up. The
 * drag never moves the page scroll.
 */
export function createDragOrbit(
  element: HTMLElement,
  config: DragOrbitConfig,
  isEnabled: () => boolean,
): DragOrbit {
  let offset: OrbitOffset = AT_REST;
  let goal: OrbitOffset | null = null;
  let press: { id: number; x: number; y: number; start: OrbitOffset } | null = null;

  const release = (): void => {
    if (press !== null && element.hasPointerCapture(press.id)) {
      element.releasePointerCapture(press.id);
    }
    press = null;
    goal = null;
  };

  const onDown = (event: PointerEvent): void => {
    if (!turnsOrbit(event.button, event.pointerType) || !isEnabled()) {
      return;
    }
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, start: { ...offset } };
    goal = { ...offset };
    element.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const onMove = (event: PointerEvent): void => {
    if (press?.id !== event.pointerId) {
      return;
    }
    goal = dragGoal(press.start, event.clientX - press.x, event.clientY - press.y, config);
  };
  const onUp = (event: PointerEvent): void => {
    if (press !== null && event.pointerId === press.id) {
      release();
    }
  };

  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onUp);
  element.addEventListener('lostpointercapture', onUp);

  return {
    get offset() {
      return offset;
    },
    get dragging() {
      return press !== null;
    },
    update: (deltaMs, enabled) => {
      if (!enabled && press !== null) {
        release();
      }
      /* At rest with nothing to follow: no step, no new offset every frame. */
      if (goal === null && offset === AT_REST) {
        return;
      }
      const next = stepOrbit(offset, goal, deltaMs, config);
      const settled =
        goal === null &&
        Math.abs(next.azimuth) < config.restDeg &&
        Math.abs(next.elevation) < config.restDeg;
      offset = settled ? AT_REST : next;
    },
    dispose: () => {
      release();
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('lostpointercapture', onUp);
    },
  };
}
