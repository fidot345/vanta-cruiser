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

/** What the browser draws WebGL 2 with: a graphics card, the processor, or nothing at all. */
export type WebGL2Support = 'hardware' | 'software' | 'none';

/** Whether a renderer of this name works without a graphics card. */
export function isSoftwareRenderer(name: string): boolean {
  const lower = name.toLowerCase();
  return DEVICE_CONFIG.softwareRenderers.some((renderer) => lower.includes(renderer));
}

/**
 * The renderer's name. Firefox gives it straight away; Chromium and Safari answer with a name
 * of their own there and keep the real one in an extension, which Firefox warns about.
 */
function rendererName(gl: WebGL2RenderingContext): string {
  const name = String(gl.getParameter(gl.RENDERER));
  if (name !== 'WebKit WebGL') {
    return name;
  }
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info === null ? name : String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
}

/**
 * Whether the browser gives a WebGL 2 context, and one drawn by a graphics card. With hardware
 * acceleration off, a browser may still give one and draw it on the processor, far too slowly
 * for this scene. Told by the renderer's name: the context's own flag for it
 * (failIfMajorPerformanceCaveat) lets Chromium's software renderer through. A browser that hides
 * the name counts as hardware. The probe's context is released at once: it would otherwise hold
 * memory and a place among the page's contexts until garbage collection.
 */
export function readWebGL2Support(doc: Document = document): WebGL2Support {
  try {
    const gl = doc.createElement('canvas').getContext('webgl2');
    if (gl === null) {
      return 'none';
    }
    const software = isSoftwareRenderer(rendererName(gl));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return software ? 'software' : 'hardware';
  } catch {
    return 'none';
  }
}
