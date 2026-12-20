import { getTrackTimingKey, type GhostRecording } from './timeAttackModel';

const GHOSTS_IDB_NAME = 'vdl_ghosts_db_v1';
const GHOSTS_IDB_VERSION = 1;
const GHOSTS_STORE_NAME = 'ghosts';
const LEGACY_LOCALSTORAGE_GHOSTS_KEY = 'vdl_ghost_ab_v1';

// In-memory mirror & fallback when IndexedDB is unavailable (e.g. Node unit tests or restricted contexts)
const memoryGhostFallback = new Map<string, GhostRecording>();

export function compactGhostRecording(ghost: GhostRecording): GhostRecording {
  return {
    ...ghost,
    samples: ghost.samples.map((s) => ({
      t: Number(s.t.toFixed(3)),
      d: Number(s.d.toFixed(2)),
      x: Number(s.x.toFixed(3)),
      y: Number(s.y.toFixed(3)),
      z: Number(s.z.toFixed(3)),
      qx: Number(s.qx.toFixed(4)),
      qy: Number(s.qy.toFixed(4)),
      qz: Number(s.qz.toFixed(4)),
      qw: Number(s.qw.toFixed(4)),
      steer: Number(s.steer.toFixed(3)),
    })),
  };
}

function getIndexedDbFactory(): IDBFactory | null {
  if (typeof window !== 'undefined' && window.indexedDB) {
    return window.indexedDB;
  }
  if (typeof globalThis !== 'undefined' && (globalThis as { indexedDB?: IDBFactory }).indexedDB) {
    return (globalThis as { indexedDB?: IDBFactory }).indexedDB ?? null;
  }
  return null;
}

function openGhostsDatabase(): Promise<IDBDatabase | null> {
  const factory = getIndexedDbFactory();
  if (!factory) return Promise.resolve(null);

  return new Promise((resolve) => {
    try {
      const req = factory.open(GHOSTS_IDB_NAME, GHOSTS_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(GHOSTS_STORE_NAME)) {
          const store = db.createObjectStore(GHOSTS_STORE_NAME, { keyPath: 'id' });
          store.createIndex('byTrackLayout', ['trackId', 'trackLayoutHash'], { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function isValidGhostRecording(val: unknown): val is GhostRecording {
  if (!val || typeof val !== 'object') return false;
  const g = val as GhostRecording;
  return (
    typeof g.id === 'string' &&
    g.id.length > 0 &&
    typeof g.trackId === 'string' &&
    Array.isArray(g.samples) &&
    g.samples.length >= 2 &&
    Boolean(g.vehicleDims)
  );
}

export async function putGhostInIndexedDb(ghost: GhostRecording): Promise<GhostRecording> {
  const compacted = compactGhostRecording(ghost);
  memoryGhostFallback.set(compacted.id, compacted);

  const db = await openGhostsDatabase();
  if (!db) return compacted;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(GHOSTS_STORE_NAME, 'readwrite');
      const store = tx.objectStore(GHOSTS_STORE_NAME);
      store.put(compacted);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });

  return compacted;
}

export async function getGhostFromIndexedDb(id: string): Promise<GhostRecording | null> {
  const db = await openGhostsDatabase();
  if (!db) {
    return memoryGhostFallback.get(id) ?? null;
  }

  return new Promise<GhostRecording | null>((resolve) => {
    try {
      const tx = db.transaction(GHOSTS_STORE_NAME, 'readonly');
      const store = tx.objectStore(GHOSTS_STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        const res = req.result;
        db.close();
        if (isValidGhostRecording(res)) {
          memoryGhostFallback.set(res.id, res);
          resolve(res);
        } else {
          resolve(memoryGhostFallback.get(id) ?? null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(memoryGhostFallback.get(id) ?? null);
      };
    } catch {
      db.close();
      resolve(memoryGhostFallback.get(id) ?? null);
    }
  });
}

export async function getAllGhostsFromIndexedDb(): Promise<Record<string, GhostRecording>> {
  const out: Record<string, GhostRecording> = {};
  for (const [id, g] of memoryGhostFallback.entries()) {
    out[id] = g;
  }

  const db = await openGhostsDatabase();
  if (!db) return out;

  return new Promise<Record<string, GhostRecording>>((resolve) => {
    try {
      const tx = db.transaction(GHOSTS_STORE_NAME, 'readonly');
      const store = tx.objectStore(GHOSTS_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? req.result : [];
        for (const item of list) {
          if (isValidGhostRecording(item)) {
            out[item.id] = item;
            memoryGhostFallback.set(item.id, item);
          }
        }
        db.close();
        resolve(out);
      };
      req.onerror = () => {
        db.close();
        resolve(out);
      };
    } catch {
      db.close();
      resolve(out);
    }
  });
}

export async function deleteGhostFromIndexedDb(id: string): Promise<void> {
  memoryGhostFallback.delete(id);
  const db = await openGhostsDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(GHOSTS_STORE_NAME, 'readwrite');
      tx.objectStore(GHOSTS_STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Migrates any legacy Ghost frames previously stored inside localStorage (`vdl_ghost_ab_v1`)
 * into IndexedDB and frees localStorage space under the 5MB quota.
 */
export async function migrateLegacyLocalStorageGhosts(): Promise<Record<string, GhostRecording>> {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(LEGACY_LOCALSTORAGE_GHOSTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          for (const [, val] of Object.entries(parsed)) {
            if (!val || typeof val !== 'object') continue;
            const g = val as GhostRecording;
            if (!Array.isArray(g.samples) || g.samples.length < 2 || !g.vehicleDims) continue;
            const trackHash = g.trackLayoutHash ?? 'legacy';
            const normalizedId =
              g.id && g.id.length > 0
                ? g.id
                : `legacy::${getTrackTimingKey(g.trackId, trackHash)}`;
            await putGhostInIndexedDb({
              ...g,
              id: normalizedId,
              trackLayoutHash: g.trackLayoutHash,
            });
          }
        }
        window.localStorage.removeItem(LEGACY_LOCALSTORAGE_GHOSTS_KEY);
      }
    } catch {
      // Ignore storage parse issues
    }
  }
  return getAllGhostsFromIndexedDb();
}

export function clearMemoryGhostFallbackForTests(): void {
  memoryGhostFallback.clear();
}
