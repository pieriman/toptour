import type { RealWorldTrackData } from './types';

const REAL_WORLD_STORAGE_KEY = 'vdl_real_world_tracks_v1';
const MAX_SAVED_DRAFTS = 12;

export function loadSavedRealWorldTracks(): RealWorldTrackData[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(REAL_WORLD_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RealWorldTrackData =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        Array.isArray(item.points) &&
        item.points.length >= 2
    );
  } catch {
    return [];
  }
}

export function saveRealWorldTrackToStorage(
  track: RealWorldTrackData
): RealWorldTrackData[] {
  const existing = loadSavedRealWorldTracks().filter((t) => t.id !== track.id);
  const next = [track, ...existing].slice(0, MAX_SAVED_DRAFTS);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(REAL_WORLD_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Handle localStorage quota cleanly by trimming large polygon payloads if needed
      try {
        const trimmed = next.map((t, idx) =>
          idx === 0 ? t : { ...t, buildings: t.buildings.slice(0, 120), waterPolygons: t.waterPolygons.slice(0, 40) }
        );
        window.localStorage.setItem(REAL_WORLD_STORAGE_KEY, JSON.stringify(trimmed));
        return trimmed;
      } catch {
        // Ignore unrecoverable quota failures
      }
    }
  }
  return next;
}

export function deleteSavedRealWorldTrack(id: string): RealWorldTrackData[] {
  const next = loadSavedRealWorldTracks().filter((t) => t.id !== id);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(REAL_WORLD_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures
    }
  }
  return next;
}
