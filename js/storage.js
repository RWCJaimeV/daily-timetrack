// Daily TimeTrack — storage layer.
//
// Every store exposes the same two methods:
//   load()      -> { schemaVersion, sessions: [...] }
//   save(data)  -> void   (throws StorageError if it cannot write)
//
// Phase 1 uses LocalStorageStore. Phase 2 can add a SyncedStore with the same
// two methods (local cache + Supabase), so the rest of the app does not change.

export const STORAGE_KEY = 'dtt.v1.data';
export const SETTINGS_KEY = 'dtt.v1.settings';
export const SCHEMA_VERSION = 1;

export class StorageError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'StorageError';
    this.cause = cause;
  }
}

export function emptyData() {
  return { schemaVersion: SCHEMA_VERSION, sessions: [] };
}

/** Make sure loaded data has the expected shape; upgrade older versions here. */
export function migrate(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sessions)) return emptyData();
  // Future: if (raw.schemaVersion === 1) { ...upgrade to 2... }
  return { schemaVersion: SCHEMA_VERSION, sessions: raw.sessions.filter((s) => s && s.id && s.startAt) };
}

export class LocalStorageStore {
  constructor(key = STORAGE_KEY, storage = globalThis.localStorage) {
    this.key = key;
    this.storage = storage;
  }

  load() {
    let text;
    try {
      text = this.storage.getItem(this.key);
    } catch (err) {
      throw new StorageError('Storage is not available in this browser.', err);
    }
    if (!text) return emptyData();
    try {
      return migrate(JSON.parse(text));
    } catch (err) {
      // Keep the unreadable copy so nothing is lost silently.
      try { this.storage.setItem(`${this.key}.corrupt.${Date.now()}`, text); } catch { /* ignore */ }
      return emptyData();
    }
  }

  save(data) {
    try {
      this.storage.setItem(this.key, JSON.stringify(data));
    } catch (err) {
      throw new StorageError('Could not save. Storage may be full or blocked.', err);
    }
  }
}

/** In-memory store used by the automated tests. */
export class MemoryStore {
  constructor(data = emptyData()) {
    this.data = JSON.parse(JSON.stringify(data));
  }
  load() {
    return JSON.parse(JSON.stringify(this.data));
  }
  save(data) {
    this.data = JSON.parse(JSON.stringify(data));
  }
}
