/**
 * Settings persistence (spec §10). localStorage when available; the app must
 * work when storage is blocked, so every access is guarded and the storage
 * object is injectable for tests.
 */

import { sanitizeSettings, type Settings } from '../settings';

const KEY = 'chillwave-road.settings.v1';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'> | null;

function resolveStorage(injected?: StorageLike): StorageLike {
  if (injected !== undefined) return injected;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // storage blocked (e.g. strict privacy mode)
  }
}

export function loadSettings(storage?: StorageLike): Settings {
  const store = resolveStorage(storage);
  if (!store) return sanitizeSettings(null);
  try {
    const raw = store.getItem(KEY);
    if (!raw) return sanitizeSettings(null);
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return sanitizeSettings(null);
  }
}

export function saveSettings(settings: Settings, storage?: StorageLike): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Quota / blocked storage: settings stay in memory for this session.
  }
}

// ---------------------------------------------------------------- records

/**
 * Arcade records (v3 Phase 10): best lap in seconds, persisted separately
 * from settings so "Restore defaults" never wipes a personal best. Same
 * guarded-storage discipline as settings.
 */

const RECORDS_KEY = 'chillwave-road.records.v1';

export interface Records {
  bestLapSeconds: number | null;
}

export function loadRecords(storage?: StorageLike): Records {
  const store = resolveStorage(storage);
  if (!store) return { bestLapSeconds: null };
  try {
    const raw = store.getItem(RECORDS_KEY);
    if (!raw) return { bestLapSeconds: null };
    const parsed = JSON.parse(raw) as { bestLapSeconds?: unknown };
    const v = parsed?.bestLapSeconds;
    return typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 3600
      ? { bestLapSeconds: v }
      : { bestLapSeconds: null };
  } catch {
    return { bestLapSeconds: null };
  }
}

export function saveRecords(records: Records, storage?: StorageLike): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // Blocked storage: the record stays in memory for this session.
  }
}