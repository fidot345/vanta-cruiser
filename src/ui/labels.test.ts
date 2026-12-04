import { describe, expect, it } from 'vitest';
import { DISASSEMBLY_CONFIG } from '../config/disassembly.ts';
import {
  placeCallout,
  snapLine,
  snapToDevice,
  type CalloutAnchor,
  type CalloutFrame,
} from './labels.ts';

const LAYOUT = DISASSEMBLY_CONFIG.callout;
const BLOCK = 92;
const FRAME: CalloutFrame = { width: 1920, height: 1080, centre: { x: 800, y: 560 } };

const at = (x: number, y: number, half = 20): CalloutAnchor => ({
  point: { x, y },
  top: y - half,
  bottom: y + half,
});

describe('callout layout', () => {
  it('keeps the label inside the frame and clear of the parts list', () => {
    for (const frame of [FRAME, { width: 1280, height: 720, centre: { x: 520, y: 380 } }]) {
      for (let x = 0; x <= frame.width; x += 40) {
        for (let y = 0; y <= frame.height; y += 40) {
          const place = placeCallout(at(x, y, 60), frame, BLOCK, LAYOUT);
          const where = `${String(x)}, ${String(y)}`;
          expect(place.box.x, where).toBeGreaterThanOrEqual(LAYOUT.margin - 1e-9);
          expect(place.box.x + LAYOUT.width, where).toBeLessThanOrEqual(
            frame.width - LAYOUT.listReserve - LAYOUT.margin + 1e-9,
          );
          expect(place.box.y, where).toBeGreaterThanOrEqual(LAYOUT.margin - 1e-9);
          expect(place.box.y + BLOCK, where).toBeLessThanOrEqual(
            frame.height - LAYOUT.margin + 1e-9,
          );
        }
      }
    }
  });

  it('leads away from the bike: sideways from its centre, up or down from its middle', () => {
    const upperRight = placeCallout(at(1000, 400), FRAME, BLOCK, LAYOUT);
    expect(upperRight.side).toBe(1);
    expect(upperRight.up).toBe(true);
    const lowerLeft = placeCallout(at(600, 700), FRAME, BLOCK, LAYOUT);
    expect(lowerLeft.side).toBe(-1);
    expect(lowerLeft.up).toBe(false);
  });

  it('clears the part it names when the leader allows', () => {
    const tall = { point: { x: 1000, y: 420 }, top: 300, bottom: 600 };
    const up = placeCallout(tall, FRAME, BLOCK, LAYOUT);
    expect(up.elbow.y).toBeLessThanOrEqual(tall.top - LAYOUT.gap);
    const low = { point: { x: 600, y: 700 }, top: 520, bottom: 820 };
    const down = placeCallout(low, FRAME, BLOCK, LAYOUT);
    expect(down.elbow.y).toBeGreaterThanOrEqual(low.bottom + LAYOUT.gap);
    const huge = { point: { x: 1000, y: 500 }, top: 0, bottom: 1080 };
    const capped = placeCallout(huge, FRAME, BLOCK, LAYOUT);
    expect(Math.abs(capped.elbow.y - huge.point.y)).toBeLessThanOrEqual(LAYOUT.maxRise);
  });

  it('flips to the other side at the parts list', () => {
    const nearList = placeCallout(at(1500, 400), FRAME, BLOCK, LAYOUT);
    expect(nearList.side).toBe(-1);
  });
});

describe('crisp callouts (stage 5b)', () => {
  const onGrid = (value: number, dpr: number): boolean =>
    Math.abs(value * dpr - Math.round(value * dpr)) < 1e-9;

  it('puts the label box on whole device pixels at DPR 1, 1.25, 1.5 and 2', () => {
    for (const dpr of [1, 1.25, 1.5, 2]) {
      for (const value of [0, 12.3, 99.5, 431.74, 1077.01]) {
        const snapped = snapToDevice(value, dpr);
        expect(onGrid(snapped, dpr), `${String(value)} @ ${String(dpr)}`).toBe(true);
        expect(Math.abs(snapped - value)).toBeLessThanOrEqual(0.5 / dpr + 1e-9);
      }
    }
  });

  it('lays a thin line over whole device pixel rows', () => {
    for (const dpr of [1, 1.25, 1.5, 2]) {
      for (const width of [1, 1.5, 2]) {
        for (const value of [0, 12.3, 99.5, 431.74]) {
          const centre = snapLine(value, width, dpr);
          const where = `${String(value)} w${String(width)} @ ${String(dpr)}`;
          expect(Math.abs(centre - value), where).toBeLessThanOrEqual(0.5 / dpr + 1e-9);
          /* Its edges: a whole number of rows when the width is, else its top on a row. */
          const top = centre - width / 2;
          expect(onGrid(top, dpr), where).toBe(true);
        }
      }
    }
  });
});
