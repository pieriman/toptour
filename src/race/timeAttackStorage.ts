import {
  getTrackTimingKey,
  type GhostRecording,
  type TimeAttackRecord,
} from './timeAttackModel';

const RECORDS_STORAGE_KEY = 'vdl_time_attack_records_v1';
const GHOSTS_STORAGE_KEY = 'vdl_ghost_ab_v1';
const MAX_STORED_GHOSTS = 6;

export function loadTimeAttackRecords(): Record<string, TimeAttackRecord> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(RECORDS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, TimeAttackRecord> = {};
    for (const [storageKey, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const r = val as Record<string, unknown>;
      if (typeof r.bestLapSec === 'number' && Number.isFinite(r.bestLapSec) && r.bestLapSec > 0) {
        const trackId =
          typeof r.trackId === 'string' && r.trackId
            ? r.trackId
            : storageKey.split('::')[0] || storageKey;
        const trackLayoutHash =
          typeof r.trackLayoutHash === 'string' && r.trackLayoutHash
            ? r.trackLayoutHash
            : undefined;
        out[storageKey] = {
          storageKey,
          trackId,
          trackName: typeof r.trackName === 'string' ? r.trackName : trackId,
          ...(trackLayoutHash ? { trackLayoutHash } : {}),
          bestLapSec: r.bestLapSec,
          bestSetupLabel: typeof r.bestSetupLabel === 'string' ? r.bestSetupLabel : '',
          lapsCompleted: typeof r.lapsCompleted === 'number' ? r.lapsCompleted : 1,
          updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : Date.now(),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveTimeAttackLapRecord(
  trackId: string,
  trackName: string,
  trackLayoutHash: string,
  lapSec: number,
  setupLabel: string
): { records: Record<string, TimeAttackRecord>; isNewRecord: boolean } {
  const existing = loadTimeAttackRecords();
  const storageKey = getTrackTimingKey(trackId, trackLayoutHash);
  const prev = existing[storageKey];
  const isNewRecord = !prev || lapSec < prev.bestLapSec;
  const nextRecord: TimeAttackRecord = {
    storageKey,
    trackId,
    trackName,
    trackLayoutHash,
    bestLapSec: isNewRecord ? lapSec : prev.bestLapSec,
    bestSetupLabel: isNewRecord ? setupLabel : prev.bestSetupLabel,
    lapsCompleted: (prev?.lapsCompleted ?? 0) + 1,
    updatedAt: Date.now(),
  };
  const updated: Record<string, TimeAttackRecord> = {
    ...existing,
    [storageKey]: nextRecord,
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore quota errors
    }
  }
  return { records: updated, isNewRecord };
}

function roundGhostSamplesForStorage(ghost: GhostRecording): GhostRecording {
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

export function loadStoredGhosts(): Record<string, GhostRecording> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(GHOSTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, GhostRecording> = {};
    for (const [storageKey, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const g = val as GhostRecording;
      if (Array.isArray(g.samples) && g.samples.length >= 2 && g.vehicleDims) {
        out[storageKey] = g;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveGhostToStorage(
  ghost: GhostRecording
): Record<string, GhostRecording> {
  const existing = loadStoredGhosts();
  const compact = roundGhostSamplesForStorage(ghost);
  const storageKey = ghost.trackLayoutHash
    ? getTrackTimingKey(ghost.trackId, ghost.trackLayoutHash)
    : ghost.trackId;
  const merged: Record<string, GhostRecording> = {
    ...existing,
    [storageKey]: compact,
  };

  // Cap number of stored ghosts to prevent localStorage bloat
  const sortedEntries = Object.entries(merged)
    .sort((a, b) => (b[1].createdAt ?? 0) - (a[1].createdAt ?? 0))
    .slice(0, MAX_STORED_GHOSTS);
  const capped = Object.fromEntries(sortedEntries);

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(GHOSTS_STORAGE_KEY, JSON.stringify(capped));
    } catch {
      // Retry keeping only the latest ghost if quota is tight
      try {
        window.localStorage.setItem(
          GHOSTS_STORAGE_KEY,
          JSON.stringify({ [storageKey]: compact })
        );
      } catch {
        // Silent in-memory fallback
      }
    }
  }
  return capped;
}

