import type { ObjectId } from '../bike/object-ids.ts';
import type { CalloutLayout } from '../config/disassembly.ts';

export interface Point2 {
  x: number;
  y: number;
}

/** A part on screen, CSS pixels: the callout's dot and the part's top and bottom. */
export interface CalloutAnchor {
  point: Point2;
  top: number;
  bottom: number;
}

/** The scene on screen, CSS pixels: its size and the bike's centre. */
export interface CalloutFrame {
  width: number;
  height: number;
  centre: Point2;
}

/** Where a callout sits: dot, elbow and end of the leader line, and the text block. */
export interface CalloutPlacement {
  anchor: Point2;
  elbow: Point2;
  end: Point2;
  /** 1: the label is right of the anchor, -1: left. */
  side: 1 | -1;
  /** The text block above the horizontal leg (true) or under it. */
  up: boolean;
  /** Top left of the text block, CSS pixels. */
  box: Point2;
}

/**
 * Lays a callout out round its part (CSS pixels): a diagonal leg away from the bike's
 * centre, up for a part in the upper half and down for one in the lower half, long enough
 * to clear the part when it can; then a horizontal leg as wide as the label, the text on
 * it. It flips to the other side or the other way when the frame edge or the parts list is
 * in the way, and slides along the edge when neither fits.
 */
export function placeCallout(
  anchor: CalloutAnchor,
  frame: CalloutFrame,
  blockHeight: number,
  layout: CalloutLayout,
): CalloutPlacement {
  const { point } = anchor;
  const left = layout.margin;
  const right = frame.width - layout.listReserve - layout.margin;
  const fits = (side: 1 | -1): boolean => {
    const elbowX = point.x + side * layout.run;
    const far = elbowX + side * layout.width;
    return Math.min(elbowX, far) >= left && Math.max(elbowX, far) <= right;
  };
  const preferred: 1 | -1 = point.x >= frame.centre.x ? 1 : -1;
  const other: 1 | -1 = preferred === 1 ? -1 : 1;
  const side = fits(preferred) || !fits(other) ? preferred : other;
  let elbowX = point.x + side * layout.run;
  const spanLeft = side === 1 ? elbowX : elbowX - layout.width;
  const shift = Math.min(Math.max(spanLeft, left), Math.max(right - layout.width, left)) - spanLeft;
  elbowX += shift;

  const top = layout.margin;
  const bottom = frame.height - layout.margin;
  const clampRise = (rise: number): number => Math.min(Math.max(rise, layout.rise), layout.maxRise);
  const upY = point.y - clampRise(point.y - anchor.top + layout.gap);
  const downY = point.y + clampRise(anchor.bottom - point.y + layout.gap);
  const fitsUp = upY - layout.gap - blockHeight >= top;
  const fitsDown = downY + layout.gap + blockHeight <= bottom;
  const up = point.y <= frame.centre.y ? fitsUp || !fitsDown : fitsUp && !fitsDown;
  const elbowY = up
    ? Math.max(upY, top + layout.gap + blockHeight)
    : Math.min(downY, bottom - layout.gap - blockHeight);
  const elbow = { x: elbowX, y: elbowY };
  const end = { x: elbowX + side * layout.width, y: elbowY };
  return {
    anchor: point,
    elbow,
    end,
    side,
    up,
    box: {
      x: side === 1 ? elbowX : elbowX - layout.width,
      y: up ? elbowY - layout.gap - blockHeight : elbowY + layout.gap,
    },
  };
}

/**
 * A position on whole device pixels. Text moved by a fraction of a pixel is resampled when
 * the layer is composited and reads soft; on whole pixels it stays as the font rendered it.
 */
export function snapToDevice(value: number, dpr: number): number {
  return Math.round(value * dpr) / dpr;
}

/**
 * Centre of a horizontal line `width` CSS pixels thick that covers whole device pixel rows,
 * near `value`: a 1 px line on a pixel boundary is drawn half-bright over two rows.
 */
export function snapLine(value: number, width: number, dpr: number): number {
  const half = (width * dpr) / 2;
  return (Math.round(value * dpr - half) + half) / dpr;
}

export interface CalloutContent {
  id: ObjectId;
  /** "07 / 35". */
  index: string;
  /** Name of the disassembly layer. */
  layer: string;
  title: string;
  facts: readonly string[];
}

export interface Callouts {
  /**
   * Shows a callout at `opacity` on its part; opacity 0 or a null anchor (behind the
   * camera) hides it.
   */
  set: (id: ObjectId, opacity: number, anchor: CalloutAnchor | null, frame: CalloutFrame) => void;
  /**
   * Measures the callouts again as they next show: the page was resized or zoomed, and the
   * height of a block of text with it.
   */
  remeasure: () => void;
  dispose: () => void;
}

const SVG = 'http://www.w3.org/2000/svg';

interface Entry {
  group: SVGGElement;
  line: SVGPolylineElement;
  dot: SVGCircleElement;
  block: HTMLElement;
  height: number;
  shown: boolean;
  /** What it was last drawn with (see `drawn` in createCallouts); NaN: to be drawn. */
  last: Float64Array;
}

/** Numbers a callout is drawn with: opacity, dot (x, y), elbow (x, y), end x, box (x, y). */
const DRAWN = 8;

/**
 * Callouts of the disassembly (BRIEF section 1 item 2): for each object a copper leader
 * line from a dot on the part to its name and 2–3 facts (src/data/specs.ts). One layer over
 * the scene, no pointer events; only the visible callouts are touched each frame. The text
 * block and the horizontal leg sit on whole device pixels, so they stay crisp as they move.
 */
export function createCallouts(
  parent: HTMLElement,
  contents: readonly CalloutContent[],
  layout: CalloutLayout,
): Callouts {
  const root = document.createElement('div');
  root.className = 'callouts';
  const svg = document.createElementNS(SVG, 'svg');
  svg.classList.add('callouts__lines');
  svg.setAttribute('aria-hidden', 'true');
  root.appendChild(svg);

  const entries = new Map<ObjectId, Entry>();
  for (const content of contents) {
    const group = document.createElementNS(SVG, 'g');
    group.classList.add('callouts__leader');
    const line = document.createElementNS(SVG, 'polyline');
    const dot = document.createElementNS(SVG, 'circle');
    dot.setAttribute('r', String(layout.dot));
    group.append(line, dot);
    svg.appendChild(group);

    const block = document.createElement('div');
    block.className = 'callout';
    block.style.width = `${layout.width}px`;
    const meta = document.createElement('p');
    meta.className = 'callout__meta';
    meta.textContent = `${content.index} · ${content.layer}`;
    const title = document.createElement('h2');
    title.className = 'callout__title';
    title.textContent = content.title;
    const facts = document.createElement('ul');
    facts.className = 'callout__facts';
    for (const fact of content.facts) {
      const item = document.createElement('li');
      item.textContent = fact;
      facts.appendChild(item);
    }
    block.append(meta, title, facts);
    root.appendChild(block);
    entries.set(content.id, {
      group,
      line,
      dot,
      block,
      height: 0,
      shown: true,
      last: new Float64Array(DRAWN).fill(Number.NaN),
    });
  }
  parent.appendChild(root);

  /* Thickness of the leader line (--line-thin), read once the first callout shows. */
  let lineWidth = 0;
  const hide = (entry: Entry): void => {
    if (entry.shown) {
      entry.shown = false;
      entry.group.style.visibility = 'hidden';
      entry.block.style.visibility = 'hidden';
      entry.last.fill(Number.NaN);
    }
  };

  /*
   * The numbers of a callout in this frame, rounded as they are written: a callout that
   * would draw the same is left alone, and the comparison makes nothing new every frame.
   */
  const drawn = new Float64Array(DRAWN);
  const round = (value: number, steps: number): number => Math.round(value * steps) / steps;
  const unchanged = (last: Float64Array): boolean => {
    for (let i = 0; i < DRAWN; i += 1) {
      if (last[i] !== drawn[i]) {
        return false;
      }
    }
    return true;
  };
  for (const entry of entries.values()) {
    hide(entry);
  }

  return {
    set: (id, opacity, anchor, frame) => {
      const entry = entries.get(id);
      if (entry === undefined) {
        return;
      }
      if (opacity <= 0.001 || anchor === null) {
        hide(entry);
        return;
      }
      if (!entry.shown) {
        entry.shown = true;
        entry.group.style.visibility = 'visible';
        entry.block.style.visibility = 'visible';
      }
      if (entry.height === 0) {
        entry.height = entry.block.offsetHeight;
      }
      if (lineWidth === 0) {
        lineWidth = Number.parseFloat(getComputedStyle(entry.line).strokeWidth) || 1;
      }
      const dpr = window.devicePixelRatio || 1;
      const place = placeCallout(anchor, frame, entry.height, layout);
      const legY = snapLine(place.elbow.y, lineWidth, dpr);
      const elbowX = snapToDevice(place.elbow.x, dpr);
      const endX = snapToDevice(place.end.x, dpr);
      const boxX = snapToDevice(place.box.x, dpr);
      const boxY = snapToDevice(place.box.y, dpr);
      /* The dot and the diagonal leg are antialiased anyway: a tenth of a pixel will do. */
      drawn[0] = round(opacity, 1000);
      drawn[1] = round(place.anchor.x, 10);
      drawn[2] = round(place.anchor.y, 10);
      drawn[3] = round(elbowX, 1000);
      drawn[4] = round(legY, 1000);
      drawn[5] = round(endX, 1000);
      drawn[6] = round(boxX, 1000);
      drawn[7] = round(boxY, 1000);
      if (unchanged(entry.last)) {
        return;
      }
      entry.last.set(drawn);
      const at = (index: number): string => String(drawn[index]);
      entry.group.style.opacity = at(0);
      entry.block.style.opacity = at(0);
      entry.line.setAttribute('points', `${at(1)},${at(2)} ${at(3)},${at(4)} ${at(5)},${at(4)}`);
      entry.dot.setAttribute('cx', at(1));
      entry.dot.setAttribute('cy', at(2));
      entry.block.dataset.side = place.side === 1 ? 'right' : 'left';
      entry.block.style.transform = `translate(${at(6)}px, ${at(7)}px)`;
    },
    remeasure: () => {
      lineWidth = 0;
      for (const entry of entries.values()) {
        entry.height = 0;
        entry.last.fill(Number.NaN);
      }
    },
    dispose: () => {
      root.remove();
    },
  };
}
