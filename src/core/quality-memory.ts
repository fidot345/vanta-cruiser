import { QUALITY_MEMORY_CONFIG, type QualityTier } from '../config/quality.ts';
import { isQualityTier } from './quality.ts';

export type QualityStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface QualityMemoryConfig {
  key: string;
  maxAgeDays: number;
}

/** The tier this device stepped down to, remembered between visits for a while. */
export interface QualityMemory {
  /** The remembered tier while its record is fresh; an old or broken record is removed. */
  read: (nowMs: number) => QualityTier | null;
  /** Remembers a tier stepped down to, with the date. */
  write: (tier: QualityTier, nowMs: number) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The page's localStorage; null where the browser keeps it from the page. */
export function browserStorage(): QualityStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * One record: `{ "tier": "medium", "savedAt": "2026-12-07T10:00:00.000Z" }`. Nothing else is
 * stored. A storage that throws (private browsing, full, blocked) is treated as empty.
 */
export function createQualityMemory(
  storage: QualityStorage | null,
  config: QualityMemoryConfig = QUALITY_MEMORY_CONFIG,
): QualityMemory {
  const forget = (): void => {
    try {
      storage?.removeItem(config.key);
    } catch {
      /* Nothing to forget in a storage the page cannot reach. */
    }
  };
  return {
    read: (nowMs) => {
      let raw: string | null = null;
      try {
        raw = storage?.getItem(config.key) ?? null;
      } catch {
        return null;
      }
      if (raw === null) {
        return null;
      }
      let record: unknown = null;
      try {
        record = JSON.parse(raw);
      } catch {
        record = null;
      }
      const tier =
        typeof record === 'object' && record !== null && 'tier' in record ? record.tier : null;
      const savedAt =
        typeof record === 'object' && record !== null && 'savedAt' in record
          ? Date.parse(String(record.savedAt))
          : Number.NaN;
      const age = nowMs - savedAt;
      if (
        typeof tier !== 'string' ||
        !isQualityTier(tier) ||
        !Number.isFinite(age) ||
        age < 0 ||
        age >= config.maxAgeDays * DAY_MS
      ) {
        forget();
        return null;
      }
      return tier;
    },
    write: (tier, nowMs) => {
      try {
        storage?.setItem(
          config.key,
          JSON.stringify({ tier, savedAt: new Date(nowMs).toISOString() }),
        );
      } catch {
        /* Not remembered: the next visit measures again. */
      }
    },
  };
}
