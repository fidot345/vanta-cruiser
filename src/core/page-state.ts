/**
 * The page's state on the root element (`data-state`). `gated`: the desktop-only notice;
 * `intro`: the drive-in plays with the scroll locked; `outro`: the bike rides off at the end
 * of the scroll, the scroll locked (the drive-in follows); `ready`: the scroll is free;
 * `error`: the scene failed to load or to start, a notice says so.
 */
export type PageState =
  'booting' | 'gated' | 'no-webgl' | 'loading' | 'intro' | 'outro' | 'ready' | 'error';

export function setPageState(state: PageState): void {
  document.documentElement.dataset.state = state;
}
