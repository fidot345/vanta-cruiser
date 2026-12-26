import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICE_CONFIG } from '../config/device.ts';
import { watchContextLoss } from './context-loss.ts';

const WAIT = DEVICE_CONFIG.contextRestoreMs;

/** A canvas that only sends the context events, and what the watcher calls on them. */
function watched({ lostAlready = false } = {}) {
  const canvas = new EventTarget();
  const calls: string[] = [];
  const stop = watchContextLoss(canvas, () => lostAlready, WAIT, {
    onLost: () => calls.push('lost'),
    onRestored: () => calls.push('restored'),
    onStopped: (stopped) => calls.push(stopped ? 'stopped' : 'going again'),
  });
  return {
    calls,
    stop,
    lose: () => canvas.dispatchEvent(new Event('webglcontextlost')),
    restore: () => canvas.dispatchEvent(new Event('webglcontextrestored')),
  };
}

describe('a lost WebGL context', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits a few seconds, not a blink and not half a minute', () => {
    expect(WAIT).toBeGreaterThanOrEqual(3000);
    expect(WAIT).toBeLessThanOrEqual(10_000);
  });

  it('says nothing when the context comes back in time', () => {
    const { calls, lose, restore } = watched();
    lose();
    vi.advanceTimersByTime(WAIT - 1);
    restore();
    vi.advanceTimersByTime(WAIT * 10);
    expect(calls).toEqual(['lost', 'restored']);
  });

  it('says the scene has stopped once the wait is over, and only once', () => {
    const { calls, lose } = watched();
    lose();
    lose();
    vi.advanceTimersByTime(WAIT - 1);
    expect(calls).toEqual(['lost']);
    vi.advanceTimersByTime(1);
    expect(calls).toEqual(['lost', 'stopped']);
    vi.advanceTimersByTime(WAIT * 10);
    expect(calls).toEqual(['lost', 'stopped']);
  });

  it('takes it back when the context returns after all, and waits afresh on the next loss', () => {
    const { calls, lose, restore } = watched();
    lose();
    vi.advanceTimersByTime(WAIT);
    restore();
    expect(calls).toEqual(['lost', 'stopped', 'restored', 'going again']);
    lose();
    vi.advanceTimersByTime(WAIT - 1);
    restore();
    vi.advanceTimersByTime(WAIT);
    expect(calls.slice(4)).toEqual(['lost', 'restored']);
  });

  it('counts a context lost before the watch began', () => {
    const { calls } = watched({ lostAlready: true });
    expect(calls).toEqual(['lost']);
    vi.advanceTimersByTime(WAIT);
    expect(calls).toEqual(['lost', 'stopped']);
  });

  it('is quiet once no longer followed', () => {
    const { calls, stop, lose, restore } = watched();
    lose();
    stop();
    vi.advanceTimersByTime(WAIT);
    restore();
    lose();
    expect(calls).toEqual(['lost']);
  });
});
