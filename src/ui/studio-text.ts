import { MathUtils } from 'three';
import type { LightStudioConfig } from '../config/studio.ts';

export type StudioTextConfig = LightStudioConfig['reveal']['text'];

/** The text over the scene at a share of the change of the studio. */
export interface TextTurn {
  /** From the light text of the dark studio, 0, to the ink of the light one, 1. */
  ink: number;
  /**
   * How far the quieter colours (muted, copper) go to the full tone of the text, 0 at either
   * end … 1 while it turns: on the grey in between they would not read by themselves.
   */
  full: number;
  /** The same for the scroll hint, which is in the full tone from the drive-in on. */
  fullHint: number;
}

export function textTurn(amount: number, { turnAt, turnWidth }: StudioTextConfig): TextTurn {
  const from = turnAt - turnWidth / 2;
  const to = turnAt + turnWidth / 2;
  const before = MathUtils.smoothstep(amount, 0, from);
  const after = 1 - MathUtils.smoothstep(amount, to, 1);
  return {
    ink: MathUtils.smoothstep(amount, from, to),
    full: Math.min(before, after),
    fullHint: after,
  };
}

/** The shares as tokens.css reads them. */
const PROPERTIES = {
  ink: '--studio-ink',
  full: '--studio-full',
  fullHint: '--studio-full-hint',
} as const satisfies Record<keyof TextTurn, string>;
const SHARES = Object.keys(PROPERTIES) as (keyof TextTurn)[];

/** The layers of text over the scene, by their classes (tokens.css); the hero is the first. */
const HERO_LAYER = '.hero';
const SCROLL_LAYERS = '.callouts, .parts, .orbit-hint, .final';

export interface StudioText {
  /** Sets the text to a share of the change: 0 the obsidian studio … 1 the light one. */
  set: (amount: number) => void;
}

/**
 * The colours of the text over the scene while the studio turns light (tokens.css):
 * `data-studio` on the root is `dark` from the drive-in to the end of the change and `light`
 * from then on; the shares of the turn go to the layers of text in `ui`.
 *
 * Only to the layers on screen: a share written to the root, or to the scroll scene's layers
 * while they are hidden, restyles some 600 elements in every frame, 4.5 ms each time. Those
 * layers get theirs once the visitor has scrolled into the scene (html[data-phase]).
 */
export function createStudioText(
  ui: ParentNode,
  config: StudioTextConfig,
  root: HTMLElement = document.documentElement,
): StudioText {
  const hero = [...ui.querySelectorAll<HTMLElement>(HERO_LAYER)];
  const scrollLayers = [...ui.querySelectorAll<HTMLElement>(SCROLL_LAYERS)];
  const percent = (share: number): string => `${(share * 100).toFixed(1)}%`;
  const show = (state: 'dark' | 'light'): void => {
    if (root.dataset.studio !== state) {
      root.dataset.studio = state;
    }
  };
  return {
    set: (amount) => {
      if (amount <= 0 || amount >= 1) {
        for (const layer of [...hero, ...scrollLayers]) {
          SHARES.forEach((each) => layer.style.removeProperty(PROPERTIES[each]));
        }
        show(amount <= 0 ? 'dark' : 'light');
        return;
      }
      show('dark');
      const turn = textTurn(amount, config);
      const scrolled = (root.dataset.phase ?? 'hero') !== 'hero';
      for (const layer of scrolled ? [...hero, ...scrollLayers] : hero) {
        SHARES.forEach((each) => {
          layer.style.setProperty(PROPERTIES[each], percent(turn[each]));
        });
      }
    },
  };
}
