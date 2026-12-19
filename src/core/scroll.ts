import { gsap } from 'gsap';
import Lenis, { type VirtualScrollData } from 'lenis';
import type { EaseName } from '../config/intro.ts';
import type { FollowConfig, SnapConfig } from '../config/scroll.ts';
import { createFollower, notchTarget, onPoint, settleTarget } from './scroll-follow.ts';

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
  /** Steps the scroll settles on, screens of the scene, sorted; null: none (reduced motion). */
  snap: (SnapConfig & { points: readonly number[] }) | null;
}

const clampShare = (value: number): number => Math.min(Math.max(value, 0), 1);

/**
 * Page scroll (Lenis) driven by the render loop, so the scroll, the master timeline and the
 * frame move together. The scene follows where the scroll is going (Lenis's target, not its
 * eased position) with limited acceleration and speed: a notch of the wheel takes it one
 * step of the disassembly, a burst of notches plays the steps one after another, and a
 * touchpad or the keys stopping between two steps settle on the next one. The keys, the
 * scrollbar and a fling of the wheel are far moves, made up faster. A jump (the
 * parts list, the way back to the final screen) starts from where the scene stands and is
 * shown as it is. It starts stopped: the drive-in keeps the scroll locked. Like the rest of
 * the page's interface it lives as long as the page.
 */
export function createSmoothScroll(options: SmoothScrollOptions): ScrollSource {
  const { follow, snap } = options;
  const follower = follow === null ? null : createFollower(follow);
  /** A jump is under way: the scene shows its eased scroll as it is. */
  let jumping = false;
  /** The visitor's wheel, not a fling of it, has moved the scroll since the last frame. */
  let wheeled = false;

  /** Page pixels per screen of the scene; 0 before the page has its range. */
  const pxPerScreen = (): number => (options.screens > 0 ? lenis.limit / options.screens : 0);

  /*
   * A wheel notch among the steps goes at least to the next step (its delta is rewritten
   * before Lenis adds it to its target); the smaller deltas of a touchpad go as they are.
   * The visitor's wheel also takes the scroll back from a jump that does not lock it. A
   * fling, longer than catchUpAfter in one event, is a far move like the keys.
   */
  const onVirtualScroll = (data: VirtualScrollData): void => {
    const { event } = data;
    if (!event.type.includes('wheel') || event.ctrlKey || lenis.isStopped || lenis.isLocked) {
      return;
    }
    jumping = false;
    const perScreen = pxPerScreen();
    wheeled =
      follow === null || perScreen <= 0 || Math.abs(data.deltaY) / perScreen <= follow.catchUpAfter;
    if (snap === null || perScreen <= 0 || Math.abs(data.deltaY) < snap.notchPx) {
      return;
    }
    const at = lenis.targetScroll / perScreen;
    const to = notchTarget(snap.points, at, data.deltaY / perScreen, snap.tolerancePx / perScreen);
    data.deltaY = (to - at) * perScreen;
  };

  const lenis = new Lenis({
    autoRaf: false,
    lerp: options.lerp,
    wheelMultiplier: options.wheelMultiplier,
    smoothWheel: true,
    virtualScroll: (data) => {
      onVirtualScroll(data);
      return true;
    },
  });
  lenis.stop();
  const easing = gsap.parseEase(options.jumpEase);

  /** Where the page's scroll is now, and where it is going: shares of the range. */
  const pageShare = (): number => {
    const limit = lenis.limit;
    return limit > 0 ? clampShare(lenis.scroll / limit) : 0;
  };
  const targetShare = (): number => {
    const limit = lenis.limit;
    return limit > 0 ? clampShare(lenis.targetScroll / limit) : 0;
  };
  const shownShare = (): number =>
    follower === null ? pageShare() : clampShare(follower.position / options.screens);

  /* The settling of a scroll stopped between two steps: the last input, its direction. */
  let lastTime: number | null = null;
  let lastTarget = 0;
  let lastLimit = 0;
  let lastInputMs = 0;
  let direction = 0;
  /** Where the scene aimed on the last frame, screens. */
  let aimed = 0;
  const settle = (target: number, timeMs: number, perScreen: number): void => {
    if (snap === null) {
      return;
    }
    const limit = lenis.limit;
    const resized = limit !== lastLimit;
    lastLimit = limit;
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
    const to = settleTarget(snap.points, target, direction, snap.tolerancePx / perScreen);
    direction = 0;
    if (to !== null) {
      lenis.scrollTo(to * perScreen, { immediate: true });
      lastTarget = lenis.targetScroll / perScreen;
    }
  };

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
  return {
    raf: (timeMs) => {
      lenis.raf(timeMs);
      const dt = lastTime === null ? 0 : (timeMs - lastTime) / 1000;
      lastTime = timeMs;
      const perScreen = pxPerScreen();
      if (follower === null || perScreen <= 0) {
        last = pageShare();
        return;
      }
      if (jumping) {
        follower.track(pageShare() * options.screens, dt);
        last = pageShare();
        lastTarget = lenis.targetScroll / perScreen;
        lastLimit = lenis.limit;
        direction = 0;
        aimed = targetShare() * options.screens;
        return;
      }
      /* Moved by the keys, the scrollbar or a fling rather than by the wheel: a far move. */
      const moved = Math.abs(targetShare() * options.screens - aimed) * perScreen;
      const far = !wheeled && moved > (snap === null ? 0 : snap.tolerancePx);
      wheeled = false;
      settle(lenis.targetScroll / perScreen, timeMs, perScreen);
      last = targetShare();
      const target = last * options.screens;
      aimed = target;
      follower.update(
        snap === null ? target : onPoint(snap.points, target, snap.tolerancePx / perScreen),
        dt,
        far,
      );
    },
    get progress() {
      return shownShare();
    },
    scrollTo: (progress, { lock = false } = {}) => {
      /* From where the scene stands, so the jump does not leap ahead of it. */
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
      aimed = clampShare(progress) * options.screens;
      follower?.reset(aimed);
    },
    start: () => {
      lenis.start();
    },
    stop: () => {
      lenis.stop();
      jumping = false;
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
