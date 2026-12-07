import Lenis from 'lenis';

export interface ScrollLock {
  lock: () => void;
  unlock: () => void;
  readonly locked: boolean;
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
    get locked() {
      return root.dataset.scroll !== 'free';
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
  /** Scroll position as a share of the page's scroll range, 0 … 1. */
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
  dispose: () => void;
}

export interface SmoothScrollOptions {
  lerp: number;
  wheelMultiplier: number;
  /** Length of a scrollTo, s. */
  jumpSeconds: number;
}

/**
 * Smoothed page scroll (Lenis) driven by the render loop, so the scroll, the master timeline
 * and the frame move together. It starts stopped: the drive-in keeps the scroll locked.
 */
export function createSmoothScroll(options: SmoothScrollOptions): ScrollSource {
  const lenis = new Lenis({
    autoRaf: false,
    lerp: options.lerp,
    wheelMultiplier: options.wheelMultiplier,
    smoothWheel: true,
  });
  lenis.stop();
  const progressOf = (): number => {
    const limit = lenis.limit;
    return limit > 0 ? Math.min(Math.max(lenis.scroll / limit, 0), 1) : 0;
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
  };
  window.addEventListener('resize', onResize);
  return {
    raf: (timeMs) => {
      lenis.raf(timeMs);
      last = progressOf();
    },
    get progress() {
      return progressOf();
    },
    scrollTo: (progress, { lock = false } = {}) => {
      lenis.scrollTo(progress * lenis.limit, { duration: options.jumpSeconds, lock });
    },
    jump: (progress) => {
      lenis.scrollTo(progress * lenis.limit, { immediate: true, force: true });
    },
    start: () => {
      lenis.start();
    },
    stop: () => {
      lenis.stop();
    },
    dispose: () => {
      window.removeEventListener('resize', onResize);
      lenis.destroy();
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
    dispose: () => undefined,
  };
}

/** Reads `?scrollAt=<0…1>`: a still of the scroll scene; null when absent or invalid. */
export function parseScrollAt(search: string): number | null {
  const value = new URLSearchParams(search).get('scrollAt');
  const at = value === null || value.trim() === '' ? Number.NaN : Number(value);
  return Number.isFinite(at) && at >= 0 && at <= 1 ? at : null;
}
