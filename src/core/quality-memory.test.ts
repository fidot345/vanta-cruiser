import { describe, expect, it } from 'vitest';
import { QUALITY_MEMORY_CONFIG } from '../config/quality.ts';
import { createQualityMemory, type QualityStorage } from './quality-memory.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-07T12:00:00.000Z');
const { key, maxAgeDays } = QUALITY_MEMORY_CONFIG;

function memoryStorage(initial: Record<string, string> = {}): QualityStorage & {
  items: Map<string, string>;
} {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (name) => items.get(name) ?? null,
    setItem: (name, value) => {
      items.set(name, value);
    },
    removeItem: (name) => {
      items.delete(name);
    },
  };
}

describe('quality memory', () => {
  it('remembers a tier with the date and gives it back while it is fresh', () => {
    const storage = memoryStorage();
    const memory = createQualityMemory(storage);
    expect(memory.read(NOW)).toBeNull();
    memory.write('medium', NOW);
    expect(JSON.parse(storage.items.get(key) ?? '')).toEqual({
      tier: 'medium',
      savedAt: '2026-12-07T12:00:00.000Z',
    });
    expect(memory.read(NOW + (maxAgeDays - 1) * DAY)).toBe('medium');
  });

  it(`forgets the tier after ${String(maxAgeDays)} days, so the device is measured again`, () => {
    const storage = memoryStorage();
    const memory = createQualityMemory(storage);
    memory.write('low', NOW);
    expect(memory.read(NOW + maxAgeDays * DAY)).toBeNull();
    expect(storage.items.has(key)).toBe(false);
  });

  it('drops a broken record or one from the future', () => {
    for (const raw of [
      'not json',
      '{"tier":"ultra","savedAt":"2026-12-07T12:00:00.000Z"}',
      '{"tier":"low"}',
      '{"tier":"low","savedAt":"2026-12-09T12:00:00.000Z"}',
      '[]',
    ]) {
      const storage = memoryStorage({ [key]: raw });
      expect(createQualityMemory(storage).read(NOW), raw).toBeNull();
      expect(storage.items.has(key), raw).toBe(false);
    }
  });

  it('works without a storage and with one that throws', () => {
    expect(createQualityMemory(null).read(NOW)).toBeNull();
    const throwing: QualityStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    const memory = createQualityMemory(throwing);
    expect(() => {
      memory.write('low', NOW);
    }).not.toThrow();
    expect(memory.read(NOW)).toBeNull();
  });
});
