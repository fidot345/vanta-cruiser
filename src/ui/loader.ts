import { LOADER_CONFIG } from '../config/loader.ts';
import { approach } from '../core/progress.ts';
import { COPY } from '../data/copy.ts';

export interface Loader {
  /** Real progress in 0..1; the displayed value eases towards it. */
  setProgress: (fraction: number) => void;
  /** Resolves after the counter reaches 100%, holds, fades out and is removed. */
  finish: () => Promise<void>;
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });

/** Black screen, thin copper line driven by real boot progress, 0–100% counter, IGNITION. */
export function createLoader(parent: HTMLElement): Loader {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const root = document.createElement('div');
  root.className = 'loader';
  root.dataset.state = 'loading';
  root.style.setProperty('--loader-fade', `${reducedMotion ? 0 : LOADER_CONFIG.fadeOutMs}ms`);

  const inner = document.createElement('div');
  inner.className = 'loader__inner';

  const track = document.createElement('div');
  track.className = 'loader__track';
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', COPY.loader.progressLabel);
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  track.setAttribute('aria-valuenow', '0');

  const bar = document.createElement('div');
  bar.className = 'loader__bar';
  track.appendChild(bar);

  const count = document.createElement('span');
  count.className = 'loader__count';
  count.setAttribute('aria-hidden', 'true');
  count.textContent = '0%';

  const label = document.createElement('p');
  label.className = 'loader__label';
  label.textContent = COPY.loader.label;

  inner.append(track, count, label);
  root.appendChild(inner);
  parent.appendChild(root);

  let target = 0;
  let shown = 0;
  let lastTime = performance.now();
  let frame = 0;
  let onReachedFull: (() => void) | null = null;

  const paint = (): void => {
    const percent = Math.round(shown * 100);
    bar.style.transform = `scaleX(${shown})`;
    count.textContent = `${percent}%`;
    track.setAttribute('aria-valuenow', String(percent));
  };

  const tick = (now: number): void => {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    shown = reducedMotion ? target : approach(shown, target, LOADER_CONFIG.displayCatchUp, dt);
    paint();
    if (shown >= 1 && onReachedFull !== null) {
      onReachedFull();
      onReachedFull = null;
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return {
    setProgress: (fraction) => {
      target = Math.min(Math.max(fraction, target), 1);
    },
    finish: async () => {
      target = 1;
      if (shown < 1) {
        await new Promise<void>((resolve) => {
          onReachedFull = resolve;
        });
      }
      cancelAnimationFrame(frame);
      await wait(LOADER_CONFIG.holdAtCompleteMs);
      root.dataset.state = 'done';
      await wait(reducedMotion ? 0 : LOADER_CONFIG.fadeOutMs);
      root.remove();
    },
  };
}
