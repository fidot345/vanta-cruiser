import { gsap } from 'gsap';
import Lenis, { type VirtualScrollData } from 'lenis';
import type { LongStep, ReassemblyStep } from '../animation/timeline.ts';
import type { EaseName } from '../config/intro.ts';
import type { FollowConfig, ReassemblyConfig, SnapConfig } from '../config/scroll.ts';
import {
  backlogOver,
  createFollower,
  createInputSeries,
  heldAim,
  heldPoint,
  homewardLimit,
  nextPoint,
  notchTarget,
  onPoint,
  reassemblyEnd,
  settleTarget,
  turnsBack,
} from './scroll-follow.ts';

export interface ScrollLock {
  lock: () => void;
  unlock: () => void;
}

/**
 * Page scroll lock. `data-scroll` on the root drives `overflow` in base.css: while locked
 * neither the wheel, the keys nor the touchpad scroll the page. The page starts locked.
 */
export function createScrollLock(root: HTMLElement = document.documentElement): ScrollLock {
  const set = (state: 'locked' | 'free'): void => {
    root.dataset.scroll = state;
  };
  set('locked');
  return {
    lock: () => {
      set('locked');
    },
    unlock: () => {
      set('free');
    },
  };
}

/** Starts every visit at the top: the scene's scroll timeline begins there. */
export function resetScroll(win: Window = window): void {
  win.history.scrollRestoration = 'manual';
  win.scrollTo(0, 0);
}

/** Empty block under the fixed scene that gives the page its scroll length. */
export function createScrollTrack(parent: HTMLElement, screens: number): HTMLElement {
  const track = document.createElement('div');
  track.className = 'scroll-track';
  track.setAttribute('aria-hidden', 'true');
  track.style.height = `${screens * 100}vh`;
  parent.appendChild(track);
  return track;
}

/** Where the scroll scene reads the page scroll from. */
export interface ScrollSource {
  /** Advances the smoothed scroll; called by the render loop before each frame. */
  raf: (timeMs: number) => void;
  /** Where the scene stands, as a share of the page's scroll range, 0 … 1. */
  readonly progress: number;
  /**
   * Scrolls to a share of the range; with `lock` the wheel and the keys cannot take the
   * scroll elsewhere until it gets there.
   */
  scrollTo: (progress: number, options?: { lock?: boolean }) => void;
  /** Puts the page at a share of the range at once, also while stopped. */
  jump: (progress: number) => void;
  start: () => void;
  /** Stops following the wheel and the keys (the scroll lock does the rest). */
  stop: () => void;
}

export interface SmoothScrollOptions {
  lerp: number;
  wheelMultiplier: number;
  /** Length of a scrollTo, s, and its ease. */
  jumpSeconds: number;
  jumpEase: EaseName;
  /** Length of the scroll scene, screens: the page's range is this many screens. */
  screens: number;
  /** How the scene follows the scroll; null: it shows the scroll as it is (reduced motion). */
  follow: FollowConfig | null;
  /**
   * Steps the scroll settles on, screens of the scene, sorted, those longer than the rest, and
   * the step that goes in its own time (the reassembly); null: none (reduced motion).
   */
  snap:
    | (SnapConfig & {
        points: readonly number[];
        long: readonly LongStep[];
        reassembly: ReassemblyConfig & { step: ReassemblyStep };
      })
    | null;
}

/**
 * What moved the scroll: the wheel (the touchpad among it), a fling of the wheel (longer than
 * catchUpAfter in one event), a finger with its momentum, or the keys and the scrollbar.
 */
type ScrollInput = 'wheel' | 'fling' | 'touch' | 'keys';

const clampShare = (value: number): number => Math.min(Math.max(value, 0), 1);

/** Takes a wheel event from Lenis and from the page: it moves nothing. */
const swallow = (event: Event): false => {
  if (event.cancelable) {
    event.preventDefault();
  }
  return false;
};

/** The end of the page a key asks for at once, as a share of the range; null: another key. */
function pageEndOf(event: KeyboardEvent): 0 | 1 | null {
  if (event.key === 'End' || (event.metaKey && event.key === 'ArrowDown')) {
    return 1;
  }
  return event.key === 'Home' || (event.metaKey && event.key === 'ArrowUp') ? 0 : null;
}

const STEP_KEYS: readonly string[] = ['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' '];

/**
 * Page scroll (Lenis) driven by the render loop, so the scroll, the master timeline and the
 * frame move together. The scene follows where the scroll is going (Lenis's target, not its
 * eased position) with limited acceleration and speed: a notch of the wheel takes it one
 * step of the disassembly, a burst of notches plays the steps one after another, and a
 * touchpad or the keys stopping between two steps settle on the next one. The keys, a finger
 * and a fling of the wheel are far moves, made up faster.
 *
 * Parts going home are never hurried. The exploded view is a pause: input on the way there
 * ends on it, and so does input on the way back to the whole bike. The reassembly between the
 * two goes by itself in its own time (SCROLL_CONFIG.reassembly): a notch starts it as soon as
 * the parts stand still (a burst or a swipe begun before that ends on the exploded view), more
 * input the same way adds nothing, and a notch the other way turns it back. On the way up
 * through the steps of the disassembly the wheel, the touchpad and a finger queue the steps at
 * the scene's own pace, and a notch down there takes the parts off again from where the scene
 * stands. Only the End and Home keys, which ask for an end of the page, run through all of it.
 * From the exploded view on, a brush of the wheel shorter than a notch leaves the scene on its
 * step.
 *
 * A jump (the parts list, the way back to the final screen) starts from where the scene stands
 * and is shown as it is. The scroll starts stopped: the drive-in keeps it locked. Like the rest
 * of the page's interface it lives as long as the page.
 */
export function createSmoothScroll(options: SmoothScrollOptions): ScrollSource {
  const { follow, snap } = options;
  const follower =
    follow === null || snap === null ? null : createFollower(follow, 0, backlogOver(snap.long));
  const limit =
    follow === null || snap === null
      ? undefined
      : homewardLimit(snap.reassembly.step, snap.reassembly, follow.maxSpeed);
  /** A jump is under way: the scene shows its eased scroll as it is. */
  let jumping = false;
  /** The end of the reassembly the scene is on its way to, screens. */
  let gliding: number | null = null;
  /** The end of the page the visitor asked for with a key, screens: nothing holds the scene. */
  let passing: number | null = null;
  /** The wheel has moved the scroll since the last frame. */
  let wheeled: 'wheel' | 'fling' | null = null;
  /** What moved the scroll last: it drives the scene until something else does. */
  let source: ScrollInput = 'wheel';
  /** Time of the last frame and of the last touch, its momentum included, ms. */
  let lastTime: number | null = null;
  let touchedMs = Number.NEGATIVE_INFINITY;

  /** Page pixels per screen of the scene; 0 before the page has its range. */
  const pxPerScreen = (): number => (options.screens > 0 ? lenis.limit / options.screens : 0);

  /* The settling of a scroll stopped between two steps: the last input and its direction. */
  let lastTarget = 0;
  let lastLimit = 0;
  let lastInputMs = 0;
  let direction = 0;
  /** Where the scroll was going on the last frame, screens. */
  let aimed = 0;

  /*
   * A short input (a touchpad, a finger) counts once it makes a notch in one go: what it has
   * gathered so far, px, and when the last of it came.
   */
  let gathered = 0;
  let gatheredMs = 0;
  const makesNotch = (deltaPx: number, { notchPx, tolerancePx, idleMs }: SnapConfig): boolean => {
    const now = lastTime ?? 0;
    if (gathered * deltaPx < 0 || now - gatheredMs > idleMs) {
      gathered = 0;
    }
    gathered += deltaPx;
    gatheredMs = now;
    if (Math.abs(gathered) < notchPx - tolerancePx) {
      return false;
    }
    gathered = 0;
    return true;
  };

  const series = snap === null ? null : createInputSeries(snap.idleMs, snap.idleFrameMs);

  /** Puts the page at a point at once: under the fixed scene it shows nothing. */
  const park = (screens: number): void => {
    lenis.scrollTo(screens * pxPerScreen(), { immediate: true, force: true });
    aimed = targetShare() * options.screens;
  };

  /*
   * Sends the scene through the reassembly to an end of it. The frames of the exploded view's
   * pause are all alike, so the scene goes over them at once and answers the notch.
   */
  const startGlide = (end: number): void => {
    if (snap === null || follower === null) {
      return;
    }
    const { step } = snap.reassembly;
    if (end === step.to && follower.position < step.start) {
      follower.reset(step.start);
    }
    gliding = end;
    jumping = false;
    passing = null;
    park(end);
  };

  /*
   * Input among the parts going home. In the reassembly it starts the glide or turns it back;
   * on the way up through the steps of the disassembly it turns the scene back. True: taken
   * here, the page's own scroll has no part in it.
   */
  const steer = (deltaPx: number): boolean => {
    if (snap === null || follower === null) {
      return false;
    }
    const { step } = snap.reassembly;
    const scene = follower.position;
    const tolerance = snap.tolerancePx / pxPerScreen();
    /* At a standstill on the way to the exploded view, not on the way back up from it. */
    const still = scene >= step.still - tolerance && aimed >= scene - tolerance;
    const fresh = series?.input(still) ?? false;
    const end = reassemblyEnd(step, scene, deltaPx, tolerance, fresh);
    if (gliding !== null && (end === null || end === gliding)) {
      gathered = 0;
      return true;
    }
    if (end !== null) {
      if (makesNotch(deltaPx, snap)) {
        startGlide(end);
      }
      return true;
    }
    const target = lenis.targetScroll / pxPerScreen();
    if (!turnsBack(step, scene, target, deltaPx, tolerance)) {
      return false;
    }
    if (makesNotch(deltaPx, snap)) {
      passing = null;
      park(nextPoint(snap.points, scene, 1, tolerance) ?? scene);
    }
    return true;
  };

  /*
   * A wheel notch among the steps goes at least to the next step (its delta is rewritten
   * before Lenis adds it to its target); the smaller deltas of a touchpad go as they are. The
   * reassembly takes its input itself (steer), and on the way to it the wheel stops at the
   * end the scene has not reached yet. The visitor's wheel also takes the scroll back from a
   * jump that does not lock it, and so does a finger.
   */
  const onVirtualScroll = (data: VirtualScrollData): boolean => {
    const { event } = data;
    if (event.ctrlKey || lenis.isStopped || lenis.isLocked) {
      return true;
    }
    if (!event.type.includes('wheel')) {
      touchedMs = lastTime ?? 0;
      if (jumping && data.deltaY !== 0) {
        jumping = false;
        direction = Math.sign(data.deltaY);
        lastInputMs = touchedMs;
      }
      return true;
    }
    const perScreen = pxPerScreen();
    if (follow === null || snap === null || follower === null || perScreen <= 0) {
      jumping = false;
      return true;
    }
    /* Sideways only: no scroll of this page. */
    if (data.deltaY === 0) {
      return true;
    }
    if (steer(data.deltaY)) {
      return swallow(event);
    }
    jumping = false;
    passing = null;
    const delta = data.deltaY / perScreen;
    wheeled = Math.abs(delta) <= follow.catchUpAfter ? 'wheel' : 'fling';
    const tolerance = snap.tolerancePx / perScreen;
    const at = lenis.targetScroll / perScreen;
    const notch = Math.abs(data.deltaY) >= snap.notchPx;
    const to = notch ? notchTarget(snap.points, at, delta, tolerance) : at + delta;
    const aim = heldAim(snap.reassembly.step, follower.position, to, tolerance);
    /* Held at an end of the reassembly: a zero delta would let the page scroll by itself. */
    if (aim !== to && Math.abs(aim - at) <= tolerance) {
      return swallow(event);
    }
    if (aim !== at + delta) {
      data.deltaY = (aim - at) * perScreen;
    }
    return true;
  };

  const lenis = new Lenis({
    autoRaf: false,
    lerp: options.lerp,
    wheelMultiplier: options.wheelMultiplier,
    smoothWheel: true,
    virtualScroll: onVirtualScroll,
  });
  lenis.stop();
  const easing = gsap.parseEase(options.jumpEase);

  /** Where the page's scroll is now, and where it is going: shares of the range. */
  const pageShare = (): number => (lenis.limit > 0 ? clampShare(lenis.scroll / lenis.limit) : 0);
  const targetShare = (): number =>
    lenis.limit > 0 ? clampShare(lenis.targetScroll / lenis.limit) : 0;
  const shownShare = (): number =>
    follower === null ? pageShare() : clampShare(follower.position / options.screens);

  const settle = (target: number, timeMs: number, perScreen: number): void => {
    if (snap === null || follower === null) {
      return;
    }
    const resized = lenis.limit !== lastLimit;
    lastLimit = lenis.limit;
    if (target !== lastTarget) {
      /* A new range (a resize) moves the target in screens: no input of the visitor. */
      if (!resized) {
        direction = Math.sign(target - lastTarget);
        lastInputMs = timeMs;
      }
      lastTarget = target;
      return;
    }
    if (direction === 0 || timeMs - lastInputMs < snap.idleMs) {
      return;
    }
    const way = direction;
    direction = 0;
    if (passing !== null) {
      return;
    }
    const { step } = snap.reassembly;
    const scene = follower.position;
    const tolerance = snap.tolerancePx / perScreen;
    /* Left inside the reassembly (a jump cut short): on to its end. */
    if (scene > step.from + tolerance && scene < step.to - tolerance) {
      startGlide(way > 0 ? step.to : step.from);
      return;
    }
    const held =
      source === 'keys'
        ? null
        : heldPoint(snap.points, target, step.from, snap.notchPx / perScreen, tolerance);
    const to = held ?? settleTarget(snap.points, target, way, tolerance) ?? target;
    const aim = heldAim(step, scene, to, tolerance);
    if (Math.abs(aim - target) > tolerance) {
      lenis.scrollTo(aim * perScreen, { immediate: true });
      lastTarget = lenis.targetScroll / perScreen;
    }
  };

  /*
   * End and Home ask for an end of the page: the scene runs there past the exploded view, out
   * of a reassembly under way too. The other scrolling keys take the scroll back from them.
   */
  const onKeyDown = (event: KeyboardEvent): void => {
    if (follower === null || lenis.isStopped || lenis.isLocked || jumping) {
      return;
    }
    const end = pageEndOf(event);
    if (end !== null) {
      passing = end * options.screens;
      gliding = null;
    } else if (STEP_KEYS.includes(event.key)) {
      passing = null;
    }
  };
  window.addEventListener('keydown', onKeyDown);

  /*
   * The scroll track is measured in screens, so a new window height changes the page's
   * range while the scroll stays put in pixels: the scene would land on another step. The
   * share of the range from the last frame is kept instead.
   */
  let last = 0;
  const onResize = (): void => {
    lenis.resize();
    lenis.scrollTo(last * lenis.limit, { immediate: true, force: true });
    jumping = false;
  };
  window.addEventListener('resize', onResize);

  /** The page's scroll taken as it is, with no input to settle. */
  const keepPage = (perScreen: number): void => {
    last = pageShare();
    lastTarget = lenis.targetScroll / perScreen;
    lastLimit = lenis.limit;
    direction = 0;
    wheeled = null;
    aimed = targetShare() * options.screens;
  };

  return {
    raf: (timeMs) => {
      lenis.raf(timeMs);
      const dt = lastTime === null ? 0 : (timeMs - lastTime) / 1000;
      lastTime = timeMs;
      series?.frame(dt * 1000);
      const perScreen = pxPerScreen();
      if (follower === null || snap === null || perScreen <= 0) {
        last = pageShare();
        return;
      }
      if (jumping) {
        follower.track(pageShare() * options.screens, dt);
        keepPage(perScreen);
        return;
      }
      /* Moved, px, by the browser itself unless the wheel did: a finger or the keys. */
      const moved = (targetShare() * options.screens - aimed) * perScreen;
      const shifted = Math.abs(moved) > snap.tolerancePx;
      if (wheeled !== null) {
        source = wheeled;
      } else if (shifted) {
        const touch = timeMs - touchedMs < snap.idleMs;
        source = touch ? 'touch' : 'keys';
        touchedMs = touch ? timeMs : touchedMs;
      }
      if (wheeled === null && moved !== 0 && passing === null) {
        steer(moved);
      }
      if (gliding !== null) {
        const { step } = snap.reassembly;
        /* Back at the start of the pause the exploded view is up: the rest of it is still. */
        const rest = gliding === step.from ? step.start : gliding;
        follower.update(rest, dt, { limit });
        if (follower.position === rest) {
          follower.reset(gliding);
          park(gliding);
          gliding = null;
        }
        keepPage(perScreen);
        return;
      }
      /* Moved by the keys, a finger or a fling rather than notch by notch: a far move. */
      const far = shifted && wheeled !== 'wheel';
      wheeled = null;
      settle(lenis.targetScroll / perScreen, timeMs, perScreen);
      last = targetShare();
      aimed = last * options.screens;
      const tolerance = snap.tolerancePx / perScreen;
      const { step } = snap.reassembly;
      const scene = follower.position;
      const point = onPoint(snap.points, aimed, tolerance);
      const aim = passing === null ? heldAim(step, scene, point, tolerance) : point;
      /* The parts are going home by hand: at the pace, however long the queue. */
      const homeward = source !== 'keys' && aim < scene && scene <= step.from + tolerance;
      follower.update(aim, dt, homeward ? { limit } : { far });
      if (follower.position === passing) {
        passing = null;
      }
    },
    get progress() {
      return shownShare();
    },
    scrollTo: (progress, { lock = false } = {}) => {
      /* From where the scene stands, so the jump does not leap ahead of it. */
      gliding = null;
      passing = null;
      const perScreen = pxPerScreen();
      if (follower !== null && perScreen > 0) {
        lenis.scrollTo(follower.position * perScreen, { immediate: true, force: true });
      }
      lenis.scrollTo(progress * lenis.limit, {
        duration: options.jumpSeconds,
        easing,
        lock,
        onStart: () => {
          jumping = true;
        },
        /* The eased scroll has come to rest: so does the scene, with no speed left over. */
        onComplete: () => {
          jumping = false;
          follower?.reset(pageShare() * options.screens);
        },
      });
    },
    jump: (progress) => {
      lenis.scrollTo(progress * lenis.limit, { immediate: true, force: true });
      jumping = false;
      gliding = null;
      passing = null;
      aimed = clampShare(progress) * options.screens;
      follower?.reset(aimed);
    },
    start: () => {
      lenis.start();
    },
    stop: () => {
      lenis.stop();
      jumping = false;
      gliding = null;
      passing = null;
    },
  };
}

/** A still of the scroll scene at a fixed share of its length (?scrollAt=, previews). */
export function frozenScroll(progress: number): ScrollSource {
  return {
    raf: () => undefined,
    progress,
    scrollTo: () => undefined,
    jump: () => undefined,
    start: () => undefined,
    stop: () => undefined,
  };
}

/** Reads `?scrollAt=<0…1>`: a still of the scroll scene; null when absent or invalid. */
export function parseScrollAt(search: string): number | null {
  const value = new URLSearchParams(search).get('scrollAt');
  const at = value === null || value.trim() === '' ? Number.NaN : Number(value);
  return Number.isFinite(at) && at >= 0 && at <= 1 ? at : null;
}
