export interface HeroCopy {
  /** The title; each word is set on its own line. */
  title: string;
  byline: string;
  hint: string;
}

/** How far each part of the hero text is revealed, 0 hidden … 1 shown. */
export interface HeroReveal {
  title: number;
  byline: number;
  hint: number;
}

export interface HeroOptions {
  /** The title slides in from the left by this much, rem (0: fade only). */
  slideRem: number;
  /** Pulse of the scroll hint once it is shown; null keeps it still. */
  pulse: { periodMs: number; minOpacity: number } | null;
}

export interface HeroUi {
  reveal: (state: HeroReveal) => void;
  dispose: () => void;
}

/**
 * Text over the hero scene after the drive-in: the large title with the author's name on
 * the left and the pulsing scroll hint at the bottom. The drive-in timeline reveals the
 * parts; the hint pulse is a CSS animation timed from the intro config.
 */
export function createHeroUi(parent: HTMLElement, copy: HeroCopy, options: HeroOptions): HeroUi {
  const root = document.createElement('section');
  root.className = 'hero';
  root.dataset.pulse = options.pulse === null ? 'off' : 'on';
  root.style.setProperty('--hero-slide', `${options.slideRem}rem`);
  if (options.pulse !== null) {
    root.style.setProperty('--hint-pulse-period', `${options.pulse.periodMs}ms`);
    root.style.setProperty('--hint-pulse-min', String(options.pulse.minOpacity));
  }

  const title = document.createElement('h1');
  title.className = 'hero__title';
  /* Block spans, one per word; the spaces between them keep the text "Vanta Cruiser". */
  for (const [index, word] of copy.title.split(/\s+/).entries()) {
    if (index > 0) {
      title.append(' ');
    }
    const line = document.createElement('span');
    line.className = 'hero__line';
    line.textContent = word;
    title.appendChild(line);
  }

  const byline = document.createElement('div');
  byline.className = 'hero__byline';
  const rule = document.createElement('hr');
  rule.className = 'hero__rule';
  const author = document.createElement('p');
  author.className = 'hero__author';
  author.textContent = copy.byline;
  byline.append(rule, author);

  const intro = document.createElement('div');
  intro.className = 'hero__intro';
  intro.append(title, byline);

  const hint = document.createElement('p');
  hint.className = 'hero__hint';
  const pulse = document.createElement('span');
  pulse.className = 'hero__hint-pulse';
  const hintText = document.createElement('span');
  hintText.className = 'hero__hint-text';
  hintText.textContent = copy.hint;
  const hintLine = document.createElement('span');
  hintLine.className = 'hero__hint-line';
  hintLine.setAttribute('aria-hidden', 'true');
  pulse.append(hintText, hintLine);
  hint.appendChild(pulse);

  root.append(intro, hint);
  parent.appendChild(root);

  const parts = { title, byline, hint } as const;
  const shown: Record<keyof HeroReveal, number> = { title: -1, byline: -1, hint: -1 };

  const set = (part: keyof HeroReveal, value: number): void => {
    if (shown[part] === value) {
      return;
    }
    shown[part] = value;
    const element = parts[part];
    element.style.setProperty('--reveal', String(value));
    element.style.visibility = value > 0 ? 'visible' : 'hidden';
  };
  set('title', 0);
  set('byline', 0);
  set('hint', 0);

  return {
    reveal: (state) => {
      set('title', state.title);
      set('byline', state.byline);
      set('hint', state.hint);
    },
    dispose: () => {
      root.remove();
    },
  };
}
