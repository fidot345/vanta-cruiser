export interface ViewportSize {
  width: number;
  height: number;
}

export function measure(element: HTMLElement): ViewportSize {
  return {
    width: Math.max(element.clientWidth, 1),
    height: Math.max(element.clientHeight, 1),
  };
}

/** Calls `onResize` (at most once per frame) when the element changes size. Returns a disposer. */
export function observeResize(
  element: HTMLElement,
  onResize: (size: ViewportSize) => void,
): () => void {
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      onResize(measure(element));
    });
  });
  observer.observe(element);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
  };
}

/** Fires when devicePixelRatio changes (window moved to another screen, browser zoom). */
export function observeDevicePixelRatio(onChange: (dpr: number) => void): () => void {
  let query: MediaQueryList | null = null;
  const listener = (): void => {
    onChange(window.devicePixelRatio);
    subscribe();
  };
  const subscribe = (): void => {
    query?.removeEventListener('change', listener);
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    query.addEventListener('change', listener);
  };
  subscribe();
  return () => {
    query?.removeEventListener('change', listener);
  };
}
