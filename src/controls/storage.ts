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