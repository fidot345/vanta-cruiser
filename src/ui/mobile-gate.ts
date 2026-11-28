export interface GateCopy {
  title: string;
  text: string;
}

export interface Gate {
  show: () => void;
  hide: () => void;
  readonly visible: boolean;
}

/**
 * Full-screen notice shown instead of the WebGL scene on small or touch-only screens
 * (and when WebGL is unavailable). The static bike preview frame is added in stage 6,
 * once the model exists.
 */
export function createGate(parent: HTMLElement, copy: GateCopy): Gate {
  const root = document.createElement('section');
  root.className = 'gate';
  root.hidden = true;
  root.setAttribute('aria-live', 'polite');

  const inner = document.createElement('div');
  inner.className = 'gate__inner';

  const title = document.createElement('h1');
  title.className = 'gate__title';
  title.textContent = copy.title;

  const rule = document.createElement('hr');
  rule.className = 'gate__rule';

  const text = document.createElement('p');
  text.className = 'gate__text';
  text.textContent = copy.text;

  inner.append(title, rule, text);
  root.appendChild(inner);
  parent.appendChild(root);

  return {
    show: () => {
      root.hidden = false;
    },
    hide: () => {
      root.hidden = true;
    },
    get visible() {
      return !root.hidden;
    },
  };
}
