import type { WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { Loop } from './loop.ts';

type AnimationCallback = ((time: number) => void) | null;

/** A renderer that only keeps the animation loop it is given, for the test to drive. */
function fakeRenderer() {
  const state = { callback: null as AnimationCallback, calls: 0 };
  const renderer = {
    setAnimationLoop: (callback: AnimationCallback) => {
      state.callback = callback;
      state.calls += 1;
    },
  } as unknown as WebGLRenderer;
  const tick = (time: number): void => {
    state.callback?.(time);
  };
  return { renderer, state, tick };
}

describe('the render loop', () => {
  it('passes the time since the last frame, 0 on the first', () => {
    const { renderer, tick } = fakeRenderer();
    const frames: [number, number][] = [];
    const loop = new Loop(renderer, (delta, time) => frames.push([delta, time]));
    loop.start();
    tick(1000);
    tick(1016);
    tick(1050);
    expect(frames).toEqual([
      [0, 1000],
      [16, 1016],
      [34, 1050],
    ]);
  });

  it('starts and stops once, and counts the time afresh after a stop', () => {
    const { renderer, state, tick } = fakeRenderer();
    const deltas: number[] = [];
    const loop = new Loop(renderer, (delta) => deltas.push(delta));
    loop.start();
    loop.start();
    expect(state.calls).toBe(1);
    tick(100);
    tick(116);
    loop.stop();
    loop.stop();
    expect(state.calls).toBe(2);
    expect(state.callback).toBeNull();
    /* Back after a pause: the pause is not one long frame. */
    loop.start();
    tick(5000);
    tick(5016);
    expect(deltas).toEqual([0, 16, 0, 16]);
  });
});
