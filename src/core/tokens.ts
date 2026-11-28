import { Color } from 'three';

/** Colour tokens from tokens.css that the WebGL scene is allowed to use. */
export const SCENE_COLOR_TOKENS = {
  black: '--color-black',
  graphite: '--color-graphite',
  copper: '--color-copper',
  copperLight: '--color-copper-light',
  text: '--color-text',
} as const;

export type SceneColorName = keyof typeof SCENE_COLOR_TOKENS;
export type SceneColors = Readonly<Record<SceneColorName, Color>>;

/** Parses an opaque CSS colour value into a linear working-space THREE.Color. */
export function parseTokenColor(name: string, value: string): Color {
  const trimmed = value.trim();
  if (trimmed === '') {
    throw new Error(`CSS colour token ${name} is not defined`);
  }
  return new Color().setStyle(trimmed);
}

export function readSceneColors(root: Element = document.documentElement): SceneColors {
  const style = getComputedStyle(root);
  const read = (name: SceneColorName): Color => {
    const token = SCENE_COLOR_TOKENS[name];
    return parseTokenColor(token, style.getPropertyValue(token));
  };
  return {
    black: read('black'),
    graphite: read('graphite'),
    copper: read('copper'),
    copperLight: read('copperLight'),
    text: read('text'),
  };
}
