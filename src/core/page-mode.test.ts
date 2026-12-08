import { describe, expect, it } from 'vitest';
import { parsePageMode } from './page-mode.ts';

describe('the page address: the live page or a still', () => {
  it('is the live page without parameters: the drive-in plays, the film noise moves', () => {
    expect(parsePageMode('')).toEqual({
      cameraView: null,
      driveOutAt: null,
      scrollAt: null,
      introMode: { kind: 'play' },
      still: false,
    });
    expect(parsePageMode('?quality=low').still).toBe(false);
  });

  it('reads each still and marks it as one', () => {
    expect(parsePageMode('?view=profile')).toMatchObject({
      cameraView: 'profile',
      introMode: { kind: 'skip' },
      still: true,
    });
    expect(parsePageMode('?scrollAt=0.5')).toMatchObject({
      scrollAt: 0.5,
      introMode: { kind: 'skip' },
      still: true,
    });
    expect(parsePageMode('?introAt=2')).toMatchObject({
      scrollAt: null,
      introMode: { kind: 'freeze', at: 2 },
      still: true,
    });
    /* A ride-off still is the scroll scene at its end. */
    expect(parsePageMode('?driveOutAt=1')).toMatchObject({
      driveOutAt: 1,
      scrollAt: 1,
      introMode: { kind: 'skip' },
      still: true,
    });
  });

  it('lets a view win over the other stills, and a ride-off over a share of the scroll', () => {
    expect(parsePageMode('?view=front&scrollAt=0.5&driveOutAt=1&introAt=2')).toEqual({
      cameraView: 'front',
      driveOutAt: null,
      scrollAt: null,
      introMode: { kind: 'skip' },
      still: true,
    });
    expect(parsePageMode('?scrollAt=0.5&driveOutAt=2')).toMatchObject({
      driveOutAt: 2,
      scrollAt: 1,
    });
    expect(parsePageMode('?scrollAt=0.5&introAt=2').introMode).toEqual({ kind: 'skip' });
  });

  it('treats a value it cannot read as no parameter', () => {
    for (const search of ['?view=nowhere', '?scrollAt=2', '?introAt=-1', '?driveOutAt=soon']) {
      expect(parsePageMode(search), search).toMatchObject({
        introMode: { kind: 'play' },
        still: false,
      });
    }
  });
});
