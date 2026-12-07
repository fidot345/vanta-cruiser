import { describe, expect, it } from 'vitest';
import { createScrollLock, frozenScroll, parseScrollAt } from './scroll.ts';

describe('?scrollAt=, a still of the scroll scene', () => {
  it('reads a share of the scroll from 0 to 1', () => {
    expect(parseScrollAt('?scrollAt=0')).toBe(0);
    expect(parseScrollAt('?scrollAt=0.42')).toBe(0.42);
    expect(parseScrollAt('?quality=high&scrollAt=1')).toBe(1);
  });

  it('is absent when missing, empty, out of range or not a number', () => {
    for (const search of [
      '',
      '?scrollAt=',
      '?scrollAt=%20',
      '?scrollAt=-0.1',
      '?scrollAt=1.01',
      '?scrollAt=half',
      '?scrollAt=Infinity',
    ]) {
      expect(parseScrollAt(search)).toBeNull();
    }
  });

  it('holds the scene at that share whatever the page asks', () => {
    const source = frozenScroll(0.3);
    source.raf(16);
    source.scrollTo(0.9, { lock: true });
    source.jump(1);
    source.start();
    expect(source.progress).toBe(0.3);
  });
});

describe('the scroll lock', () => {
  it('starts locked and drives data-scroll on the root', () => {
    const root = { dataset: {} } as HTMLElement;
    const lock = createScrollLock(root);
    expect(root.dataset.scroll).toBe('locked');
    lock.unlock();
    expect(root.dataset.scroll).toBe('free');
    lock.lock();
    expect(root.dataset.scroll).toBe('locked');
  });
});
