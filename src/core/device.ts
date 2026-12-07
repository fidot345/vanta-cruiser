import { DEVICE_CONFIG } from '../config/device.ts';

/** The media query of the system's "reduce motion" setting. */
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

export interface DeviceSignals {
  viewportWidth: number;
  maxTouchPoints: number;
  /** True when at least one connected pointer is precise (mouse, trackpad, pen). */
  hasFinePointer: boolean;
}

export function readDeviceSignals(win: Window = window): DeviceSignals {
  return {
    viewportWidth: win.innerWidth,
    maxTouchPoints: win.navigator.maxTouchPoints,
    hasFinePointer: win.matchMedia('(any-pointer: fine)').matches,
  };
}

/** Touch-only means touch input exists and no precise pointer is available. */
export function isTouchOnly(signals: DeviceSignals): boolean {
  return signals.maxTouchPoints > 0 && !signals.hasFinePointer;
}

export function isDesktopCapable(signals: DeviceSignals): boolean {
  return signals.viewportWidth >= DEVICE_CONFIG.minViewportWidth && !isTouchOnly(signals);
}

/**
 * Whether the browser gives a WebGL 2 context. The probe's context is released at once: it
 * would otherwise hold memory and a place among the page's contexts until garbage collection.
 */
export function isWebGL2Available(doc: Document = document): boolean {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2');
    if (gl === null) {
      return false;
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
