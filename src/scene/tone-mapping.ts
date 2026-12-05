import { Color } from 'three';

/**
 * The AgX tone mapping of the post-processing chain (three.js `AgXToneMapping`, which the
 * ToneMappingEffect of postprocessing runs), on the CPU: the scene renders linear HDR and
 * AgX maps it to the screen. A colour meant to show as a given tone on screen (the studio
 * backdrop) is set in the scene as its pre-image through this curve.
 */

export type Rgb = readonly [number, number, number];
type Channel = 0 | 1 | 2;
/** Three columns, as GLSL `mat3(c0, c1, c2)`. */
type Mat3 = readonly [Rgb, Rgb, Rgb];

const LINEAR_SRGB_TO_LINEAR_REC2020: Mat3 = [
  [0.6274, 0.0691, 0.0164],
  [0.3293, 0.9195, 0.088],
  [0.0433, 0.0113, 0.8956],
];
const LINEAR_REC2020_TO_LINEAR_SRGB: Mat3 = [
  [1.6605, -0.1246, -0.0182],
  [-0.5876, 1.1329, -0.1006],
  [-0.0728, -0.0083, 1.1187],
];
const AGX_INSET: Mat3 = [
  [0.856627153315983, 0.137318972929847, 0.11189821299995],
  [0.0951212405381588, 0.761241990602591, 0.0767994186031903],
  [0.0482516061458583, 0.101439036467562, 0.811302368396859],
];
const AGX_OUTSET: Mat3 = [
  [1.1271005818144368, -0.1413297634984383, -0.14132976349843826],
  [-0.11060664309660323, 1.157823702216272, -0.11060664309660294],
  [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405],
];
const AGX_MIN_EV = -12.47393;
const AGX_MAX_EV = 4.026069;

const rgb = (f: (channel: Channel) => number): Rgb => [f(0), f(1), f(2)];
const multiply = ([c0, c1, c2]: Mat3, v: Rgb): Rgb =>
  rgb((i) => c0[i] * v[0] + c1[i] * v[1] + c2[i] * v[2]);
const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1);

/** Polynomial approximation of the AgX default contrast sigmoid. */
function sigmoid(x: number): number {
  const x2 = x * x;
  const x4 = x2 * x2;
  return (
    15.5 * x4 * x2 -
    40.14 * x4 * x +
    31.96 * x4 -
    6.868 * x2 * x +
    0.4298 * x2 +
    0.1191 * x -
    0.00232
  );
}

/** AgX of a linear sRGB colour at an exposure; the result is linear sRGB on screen, 0…1. */
export function agxToneMap(color: Rgb, exposure: number): Rgb {
  const exposed = rgb((i) => color[i] * exposure);
  const inset = multiply(AGX_INSET, multiply(LINEAR_SRGB_TO_LINEAR_REC2020, exposed));
  const encoded = rgb((i) =>
    clamp01((Math.log2(Math.max(inset[i], 1e-10)) - AGX_MIN_EV) / (AGX_MAX_EV - AGX_MIN_EV)),
  );
  const outset = multiply(
    AGX_OUTSET,
    rgb((i) => sigmoid(encoded[i])),
  );
  const linear = rgb((i) => Math.max(outset[i], 0) ** 2.2);
  const srgb = multiply(LINEAR_REC2020_TO_LINEAR_SRGB, linear);
  return rgb((i) => clamp01(srgb[i]));
}

/** Solves `columns · x = rhs` for a 3×3 matrix given by its columns (Cramer's rule). */
function solve(columns: Mat3, rhs: Rgb): Rgb {
  const det = ([a, b, c]: Mat3): number =>
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    b[0] * (a[1] * c[2] - a[2] * c[1]) +
    c[0] * (a[1] * b[2] - a[2] * b[1]);
  const whole = det(columns);
  const swapped = (k: Channel): Mat3 => [
    k === 0 ? rhs : columns[0],
    k === 1 ? rhs : columns[1],
    k === 2 ? rhs : columns[2],
  ];
  return rgb((k) => det(swapped(k)) / whole);
}

const SOLVE_STEPS = 40;
const SOLVE_TOLERANCE = 1e-10;
/** Largest error on screen that still counts as solved, linear 0…1. */
const SOLVE_ACCEPT = 1e-6;
/** Step of the numeric derivative, in the natural log of a channel. */
const SOLVE_DELTA = 1e-4;

/**
 * The scene colour that AgX shows as `display` (a linear sRGB colour, as three.js reads a
 * token) at the given exposure. Newton's method on the log of each channel, so the channels
 * stay positive. Throws if the curve cannot show that tone.
 */
export function sceneColorForDisplay(display: Color, exposure: number): Color {
  const target: Rgb = [display.r, display.g, display.b];
  const residual = (logs: Rgb): Rgb => {
    const shown = agxToneMap(
      rgb((i) => Math.exp(logs[i])),
      exposure,
    );
    return rgb((i) => shown[i] - target[i]);
  };
  let logs = rgb((i) => Math.log(Math.max(target[i], 1e-6) / exposure));
  let error = residual(logs);
  for (let step = 0; step < SOLVE_STEPS; step += 1) {
    if (Math.max(...error.map(Math.abs)) < SOLVE_TOLERANCE) {
      break;
    }
    const derivative = (k: Channel): Rgb => {
      const moved = residual(rgb((i) => logs[i] + (i === k ? SOLVE_DELTA : 0)));
      return rgb((i) => (moved[i] - error[i]) / SOLVE_DELTA);
    };
    const step3 = solve([derivative(0), derivative(1), derivative(2)], error);
    const current = logs;
    logs = rgb((i) => current[i] - step3[i]);
    error = residual(logs);
  }
  if (!logs.every(Number.isFinite) || Math.max(...error.map(Math.abs)) > SOLVE_ACCEPT) {
    throw new Error(`AgX cannot show #${display.getHexString()} at exposure ${String(exposure)}`);
  }
  return new Color(Math.exp(logs[0]), Math.exp(logs[1]), Math.exp(logs[2]));
}
