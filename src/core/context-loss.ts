export interface ContextLossHooks {
  /** The WebGL context is gone: nothing can be drawn. */
  onLost: () => void;
  /** It is back; what was drawn once has to be drawn again. */
  onRestored: () => void;
  /** True once the context has stayed away for `restoreMs`; false if it comes back after that. */
  onStopped: (stopped: boolean) => void;
}

/**
 * Follows the WebGL context of a canvas. A browser usually brings a lost context back within a
 * second or two (a driver reset, a GPU switch), but it may refuse to, and says nothing then:
 * the wait is what tells the visitor from a frozen picture. `isLost` is asked once at the
 * start: a context lost while the scene was loading has sent its event already.
 * Returns the function that stops following.
 */
export function watchContextLoss(
  canvas: EventTarget,
  isLost: () => boolean,
  restoreMs: number,
  { onLost, onRestored, onStopped }: ContextLossHooks,
): () => void {
  let lost = false;
  let stopped = false;
  let wait: ReturnType<typeof setTimeout> | undefined;

  const handleLost = (): void => {
    if (lost) {
      return;
    }
    lost = true;
    onLost();
    wait = setTimeout(() => {
      stopped = true;
      onStopped(true);
    }, restoreMs);
  };
  const handleRestored = (): void => {
    if (!lost) {
      return;
    }
    lost = false;
    clearTimeout(wait);
    onRestored();
    if (stopped) {
      stopped = false;
      onStopped(false);
    }
  };

  canvas.addEventListener('webglcontextlost', handleLost);
  canvas.addEventListener('webglcontextrestored', handleRestored);
  if (isLost()) {
    handleLost();
  }

  return () => {
    clearTimeout(wait);
    canvas.removeEventListener('webglcontextlost', handleLost);
    canvas.removeEventListener('webglcontextrestored', handleRestored);
  };
}
