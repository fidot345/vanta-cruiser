export interface GateCopy {
  title: string;
  text: string;
  /** The still frame of the bike above the title; its alt text. */
  image?: { alt: string };
}

/** The file of the still frame and its size in pixels, which reserves its place. */
export interface GateImage {
  src: string;
  width: number;
  height: number;
}

export interface Gate {
  show: () => void;
  hide: () => void;
  readonly visible: boolean;
}

/**
 * Full-screen notice shown instead of the WebGL scene on small or touch-only screens (with
 * a still frame of the bike, BRIEF section 1), when WebGL is unavailable or the scene fails
 * to load. The frame is fetched the first time the notice shows: a hidden notice, which a
 * wide desktop window keeps ready, downloads nothing.
 */
export function createGate(parent: HTMLElement, copy: GateCopy, frame?: GateImage): Gate {
  const root = document.createElement('section');
  root.className = 'gate';
  root.hidden = true;
  root.setAttribute('aria-live', 'polite');

  const inner = document.createElement('div');
  inner.className = 'gate__inner';

  /* The frame waits for its first showing to get its source. */
  let pending: (() => void) | null = null;
  if (copy.image !== undefined && frame !== undefined) {
    const image = document.createElement('img');
    image.className = 'gate__frame';
    image.alt = copy.image.alt;
    image.width = frame.width;
    image.height = frame.height;
    image.decoding = 'async';
    inner.appendChild(image);
    pending = () => {
      image.src = frame.src;
    };
  }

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
      pending?.();
      pending = null;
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
