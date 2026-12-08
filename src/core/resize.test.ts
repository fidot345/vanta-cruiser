import { afterEach, describe, expect, it, vi } from 'vitest';
import { measure, observeDevicePixelRatio, observeResize } from './resize.ts';

const element = (width: number, height: number): HTMLElement =>
  ({ clientWidth: width, clientHeight: height }) as HTMLElement;

/** Frames the test runs by hand, and the observers made, with their state. */
function stubFrames() {
  const frames = new Map<number, FrameRequestCallback>();
  let next = 1;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(next, callback);
    next += 1;
    return next - 1;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id);
  });
  const runFrames = (): void => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => {
      callback(0);
    });
  };
  return { frames, runFrames };
}

function stubResizeObserver() {
  const observers: { notify: () => void; observed: number; disconnected: boolean }[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly record;
      constructor(callback: () => void) {
        this.record = { notify: callback, observed: 0, disconnected: false };
        observers.push(this.record);
      }
      observe(): void {
        this.record.observed += 1;
      }
      disconnect(): void {
        this.record.disconnected = true;
      }
    },
  );
  return observers;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the size of the scene', () => {
  it('is never zero, so the camera aspect and the buffers stay valid', () => {
    expect(measure(element(1440, 900))).toEqual({ width: 1440, height: 900 });
    expect(measure(element(0, 0))).toEqual({ width: 1, height: 1 });
  });

  it('is reported once per frame however many changes come in it', () => {
    const { frames, runFrames } = stubFrames();
    const observers = stubResizeObserver();
    const target = { clientWidth: 1440, clientHeight: 900 };
    const sizes: { width: number; height: number }[] = [];
    observeResize(target as HTMLElement, (size) => sizes.push(size));
    const [observer] = observers;
    expect(observer?.observed).toBe(1);
    observer?.notify();
    target.clientWidth = 1300;
    observer?.notify();
    target.clientWidth = 1200;
    observer?.notify();
    expect(frames.size).toBe(1);
    runFrames();
    expect(sizes).toEqual([{ width: 1200, height: 900 }]);
  });

  it('stops on dispose: the waiting frame is dropped and the observer let go', () => {
    const { frames } = stubFrames();
    const observers = stubResizeObserver();
    const dispose = observeResize(element(800, 600), () => undefined);
    observers[0]?.notify();
    expect(frames.size).toBe(1);
    dispose();
    expect(frames.size).toBe(0);
    expect(observers[0]?.disconnected).toBe(true);
  });
});

describe('the pixel ratio of the screen', () => {
  it('reports a new ratio and listens for the next one, until disposed', () => {
    const queries: { media: string; listeners: Set<() => void> }[] = [];
    const screen = { devicePixelRatio: 1 };
    vi.stubGlobal('window', {
      get devicePixelRatio() {
        return screen.devicePixelRatio;
      },
      matchMedia: (media: string) => {
        const query = { media, listeners: new Set<() => void>() };
        queries.push(query);
        return {
          addEventListener: (_type: string, listener: () => void) => query.listeners.add(listener),
          removeEventListener: (_type: string, listener: () => void) =>
            query.listeners.delete(listener),
        };
      },
    });
    const ratios: number[] = [];
    const dispose = observeDevicePixelRatio((dpr) => ratios.push(dpr));
    expect(queries.map((query) => query.media)).toEqual(['(resolution: 1dppx)']);

    /* The window moves to a screen of ratio 2: told once, then a query for 2. */
    screen.devicePixelRatio = 2;
    [...(queries[0]?.listeners ?? [])].forEach((listener) => {
      listener();
    });
    expect(ratios).toEqual([2]);
    expect(queries[0]?.listeners.size).toBe(0);
    expect(queries.map((query) => query.media)).toEqual([
      '(resolution: 1dppx)',
      '(resolution: 2dppx)',
    ]);
    expect(queries[1]?.listeners.size).toBe(1);

    dispose();
    expect(queries[1]?.listeners.size).toBe(0);
  });
});
