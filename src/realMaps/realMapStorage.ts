import { computeRealTrackLayoutHash } from './realTrackNavModel';
import type { RealWorldTrackData } from './types';

const REAL_WORLD_STORAGE_KEY = 'vdl_real_world_tracks_v1';
const REAL_WORLD_IDB_NAME = 'vdl_real_tracks_db_v1';
const REAL_WORLD_IDB_STORE = 'tracks';
const MAX_SAVED_TRACKS = 40;
const MAX_LOCALSTORAGE_MIRROR = 6;

let memoryCache: RealWorldTrackData[] | null = null;
let hydratePromise: Promise<RealWorldTrackData[]> | null = null;

function isValidRealWorldTrack(item: unknown): item is RealWorldTrackData {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Partial<RealWorldTrackData>;
  return (
    typeof candidate.id === 'string' &&
    Array.isArray(candidate.points) &&
    candidate.points.length >= 2 &&
    Boolean(candidate.config) &&
    Boolean(candidate.stats)
  );
}

function withLayoutHash(track: RealWorldTrackData): RealWorldTrackData {
  if (track.layoutHash && track.layoutHash.startsWith('rw_')) return track;
  return {
    ...track,
    layoutHash: computeRealTrackLayoutHash(track),
  };
}

function readLocalStorageRaw(): RealWorldTrackData[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(REAL_WORLD_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidRealWorldTrack).map(withLayoutHash);
  } catch {
    return [];
  }
}

function writeLocalStorageMirror(tracks: RealWorldTrackData[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const subset = tracks.slice(0, MAX_LOCALSTORAGE_MIRROR);
  try {
    window.localStorage.setItem(REAL_WORLD_STORAGE_KEY, JSON.stringify(subset));
  } catch {
    // Best-effort lightweight mirror; IndexedDB holds full untruncated payloads.
    try {
      const compact = subset.map((t) => ({
        ...t,
        buildings: t.buildings.slice(0, 80),
        waterPolygons: t.waterPolygons.slice(0, 30),
        sideStreets: t.sideStreets?.slice(0, 24),
      }));
      window.localStorage.setItem(REAL_WORLD_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // Ignore quota failures silently
    }
  }
}

function openTracksDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(REAL_WORLD_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(REAL_WORLD_IDB_STORE)) {
          db.createObjectStore(REAL_WORLD_IDB_STORE, { keyPath: 'id' });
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

async function idbGetAllTracks(): Promise<RealWorldTrackData[] | null> {
  const db = await openTracksDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(REAL_WORLD_IDB_STORE, 'readonly');
      const store = tx.objectStore(REAL_WORLD_IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        resolve(rows.filter(isValidRealWorldTrack).map(withLayoutHash));
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutTrack(track: RealWorldTrackData): Promise<void> {
  const db = await openTracksDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(REAL_WORLD_IDB_STORE, 'readwrite');
      tx.objectStore(REAL_WORLD_IDB_STORE).put(track);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteTrack(id: string): Promise<void> {
  const db = await openTracksDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(REAL_WORLD_IDB_STORE, 'readwrite');
      tx.objectStore(REAL_WORLD_IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function sortAndCap(tracks: RealWorldTrackData[]): RealWorldTrackData[] {
  const byId = new Map<string, RealWorldTrackData>();
  for (const t of tracks) {
    const stamped = withLayoutHash(t);
    const prev = byId.get(stamped.id);
    if (!prev || stamped.extractedAt >= prev.extractedAt) {
      byId.set(stamped.id, stamped);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.extractedAt || 0) - (a.extractedAt || 0))
    .slice(0, MAX_SAVED_TRACKS);
}

/**
 * Hydrates saved real-world tracks from IndexedDB, automatically migrating any
 * legacy localStorage entries so no buildings or water polygons are ever truncated.
 */
export async function hydrateRealWorldTracksFromIndexedDB(): Promise<RealWorldTrackData[]> {
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    const localRows = readLocalStorageRaw();
    const idbRows = await idbGetAllTracks();
    if (!idbRows) {
      const fallback = sortAndCap(localRows);
      memoryCache = fallback;
      return fallback;
    }

    const idbIds = new Set(idbRows.map((t) => t.id));
    for (const lr of localRows) {
      if (!idbIds.has(lr.id)) {
        await idbPutTrack(lr);
      }
    }

    // Prefer IndexedDB version when ID matches (full untruncated polygons)
    const merged = new Map<string, RealWorldTrackData>();
    for (const lr of localRows) merged.set(lr.id, lr);
    for (const ir of idbRows) merged.set(ir.id, ir);

    const next = sortAndCap(Array.from(merged.values()));
    memoryCache = next;
    return next;
  })();

  try {
    return await hydratePromise;
  } finally {
    hydratePromise = null;
  }
}

export function loadSavedRealWorldTracks(): RealWorldTrackData[] {
  if (memoryCache) return memoryCache;
  const local = sortAndCap(readLocalStorageRaw());
  memoryCache = local;
  return local;
}

export function saveRealWorldTrackToStorage(
  track: RealWorldTrackData
): RealWorldTrackData[] {
  const stamped = withLayoutHash(track);
  const existing = loadSavedRealWorldTracks().filter((t) => t.id !== stamped.id);
  const next = sortAndCap([stamped, ...existing]);
  memoryCache = next;
  writeLocalStorageMirror(next);
  void idbPutTrack(stamped);
  return next;
}

export async function saveRealWorldTrackAsync(
  track: RealWorldTrackData
): Promise<RealWorldTrackData[]> {
  const stamped = withLayoutHash(track);
  const existing = loadSavedRealWorldTracks().filter((t) => t.id !== stamped.id);
  const next = sortAndCap([stamped, ...existing]);
  memoryCache = next;
  await idbPutTrack(stamped);
  writeLocalStorageMirror(next);
  return next;
}

export function renameRealWorldTrackInStorage(
  id: string,
  newName: string
): { list: RealWorldTrackData[]; renamedTrack: RealWorldTrackData | null } {
  const cleanName = newName.trim().slice(0, 48);
  if (!cleanName) {
    return { list: loadSavedRealWorldTracks(), renamedTrack: null };
  }
  let renamedTrack: RealWorldTrackData | null = null;
  const next = loadSavedRealWorldTracks().map((t) => {
    if (t.id !== id) return t;
    renamedTrack = {
      ...t,
      config: {
        ...t.config,
        name: cleanName,
      },
    };
    return renamedTrack;
  });
  if (renamedTrack) {
    memoryCache = next;
    writeLocalStorageMirror(next);
    void idbPutTrack(renamedTrack);
  }
  return { list: next, renamedTrack };
}

export function deleteSavedRealWorldTrack(id: string): RealWorldTrackData[] {
  const next = loadSavedRealWorldTracks().filter((t) => t.id !== id);
  memoryCache = next;
  writeLocalStorageMirror(next);
  void idbDeleteTrack(id);
  return next;
}
