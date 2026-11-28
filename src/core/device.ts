import { DEVICE_CONFIG } from '../config/device.ts';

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

export function isWebGL2Available(doc: Document = document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    return canvas.getContext('webgl2') !== null;
  } catch {
    return false;
  }
}
