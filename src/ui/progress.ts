import type { ObjectId } from '../bike/object-ids.ts';

/** idle: on the bike; active: the part being shown; done: off the bike. */
export type PartState = 'idle' | 'active' | 'done';

export interface PartsListItem {
  id: ObjectId;
  /** 1-based position in the disassembly order. */
  number: number;
  name: string;
  /** First item of its layer: a gap is set above it. */
  layerStart: boolean;
}

export interface PartsListCopy {
  /** Accessible name of the list. */
  label: string;
  heading: string;
}

export interface PartsList {
  /** Opacity of the whole list, 0 hides it. */
  setOpacity: (opacity: number) => void;
  /** States of the items; only changed ones are written. `count` is shown as "07 / 35". */
  setStates: (states: ReadonlyMap<ObjectId, PartState>, count: number) => void;
  dispose: () => void;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * Vertical progress list on the right (BRIEF section 1 item 2): every disassembled object
 * in order, the active one in copper, the ones already off the bike brighter than the ones
 * still on it. A click scrolls to that part's step.
 */
export function createPartsList(
  parent: HTMLElement,
  items: readonly PartsListItem[],
  copy: PartsListCopy,
  onSelect: (id: ObjectId) => void,
): PartsList {
  const root = document.createElement('nav');
  root.className = 'parts';
  root.setAttribute('aria-label', copy.label);
  const header = document.createElement('p');
  header.className = 'parts__header';
  const heading = document.createElement('span');
  heading.className = 'parts__heading';
  heading.textContent = copy.heading;
  const counter = document.createElement('span');
  counter.className = 'parts__counter';
  header.append(heading, counter);

  const list = document.createElement('ol');
  list.className = 'parts__list';
  const rows = new Map<ObjectId, { item: HTMLLIElement; button: HTMLButtonElement }>();
  for (const entry of items) {
    const item = document.createElement('li');
    item.className = 'parts__item';
    item.dataset.state = 'idle';
    if (entry.layerStart) {
      item.dataset.layerStart = 'true';
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'parts__button';
    const number = document.createElement('span');
    number.className = 'parts__number';
    number.textContent = pad(entry.number);
    const name = document.createElement('span');
    name.className = 'parts__name';
    name.textContent = entry.name;
    button.append(number, name);
    button.addEventListener('click', () => {
      onSelect(entry.id);
    });
    item.appendChild(button);
    list.appendChild(item);
    rows.set(entry.id, { item, button });
  }
  root.append(header, list);
  parent.appendChild(root);

  let shownOpacity = -1;
  let shownCount = -1;
  const setOpacity = (opacity: number): void => {
    const value = Math.round(opacity * 1000) / 1000;
    if (value === shownOpacity) {
      return;
    }
    shownOpacity = value;
    root.style.opacity = String(value);
    root.style.visibility = value > 0 ? 'visible' : 'hidden';
    root.inert = value < 0.5;
  };
  setOpacity(0);

  return {
    setOpacity,
    setStates: (states, count) => {
      for (const [id, state] of states) {
        const row = rows.get(id);
        if (row !== undefined && row.item.dataset.state !== state) {
          row.item.dataset.state = state;
          if (state === 'active') {
            row.button.setAttribute('aria-current', 'step');
          } else {
            row.button.removeAttribute('aria-current');
          }
        }
      }
      if (count !== shownCount) {
        shownCount = count;
        counter.textContent = `${pad(count)} / ${pad(items.length)}`;
      }
    },
    dispose: () => {
      root.remove();
    },
  };
}

export interface OrbitHint {
  setOpacity: (opacity: number) => void;
  dispose: () => void;
}

/** "Drag to orbit" under the exploded view while the mouse can turn it. */
export function createOrbitHint(parent: HTMLElement, text: string): OrbitHint {
  const hint = document.createElement('p');
  hint.className = 'orbit-hint';
  hint.textContent = text;
  parent.appendChild(hint);
  let shown = -1;
  const setOpacity = (opacity: number): void => {
    const value = Math.round(opacity * 1000) / 1000;
    if (value !== shown) {
      shown = value;
      hint.style.opacity = String(value);
      hint.style.visibility = value > 0 ? 'visible' : 'hidden';
    }
  };
  setOpacity(0);
  return {
    setOpacity,
    dispose: () => {
      hint.remove();
    },
  };
}
