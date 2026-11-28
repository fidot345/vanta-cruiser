import { describe, expect, it } from 'vitest';
import { isDesktopCapable, isTouchOnly } from './device.ts';

const laptop = { viewportWidth: 1440, maxTouchPoints: 0, hasFinePointer: true };

describe('desktop gate', () => {
  it('allows a laptop or PC', () => {
    expect(isDesktopCapable(laptop)).toBe(true);
  });

  it('allows a touch-screen laptop that also has a trackpad', () => {
    expect(isDesktopCapable({ ...laptop, maxTouchPoints: 10 })).toBe(true);
  });

  it('blocks viewports narrower than 1024px', () => {
    expect(isDesktopCapable({ ...laptop, viewportWidth: 1023 })).toBe(false);
    expect(isDesktopCapable({ ...laptop, viewportWidth: 1024 })).toBe(true);
  });

  it('blocks touch-only devices even when wide', () => {
    const tablet = { viewportWidth: 1366, maxTouchPoints: 5, hasFinePointer: false };
    expect(isTouchOnly(tablet)).toBe(true);
    expect(isDesktopCapable(tablet)).toBe(false);
  });
});
