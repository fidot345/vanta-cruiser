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
