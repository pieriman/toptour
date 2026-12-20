import type { EnvironmentConfig, WeatherCondition } from '../physics/environment';
import type { VehicleSetup } from '../physics/vehicleConfig';
import {
  cloneVehicleSetupSafely,
  computeSetupSignature,
  extractVehicleTechSpecSnapshot,
  type VehicleTechSpecSnapshot,
} from './setupSignature';
import {
  formatSetupGhostLabel,
  getTrackTimingKey,
  type GhostRecording,
  type GhostSelectionMode,
} from './timeAttackModel';
import { saveTimeAttackLapRecord } from './timeAttackStorage';

const LEADERBOARD_STORAGE_KEY = 'vdl_leaderboard_records_v1';
const AB_GHOST_POINTERS_KEY = 'vdl_ab_ghost_pointers_v1';
const DRIVER_PROFILE_KEY = 'vdl_driver_profile_v1';
const DEFAULT_DRIVER_NAME = 'Pilota 1';

export interface LeaderboardEntry {
  id: string;
  trackId: string;
  trackName: string;
  trackLayoutHash: string;
  driverName: string;
  bestLapSec: number;
  lastLapSec: number;
  lapsCompleted: number;
  recordedAt: number;
  setupSignature: string;
  techSpecs: VehicleTechSpecSnapshot;
  setupSnapshot: VehicleSetup;
  weather: WeatherCondition;
  temperatureC: number;
  ghostId: string | null;
  source: 'local' | 'online';
}

export interface SubmitLeaderboardLapInput {
  trackId: string;
  trackName: string;
  trackLayoutHash: string;
  driverName: string;
  lapSec: number;
  setup: VehicleSetup;
  environment: EnvironmentConfig;
  ghostId: string | null;
}

export interface TrackDualRecords {
  absoluteRecord: LeaderboardEntry | null;
  setupRecord: LeaderboardEntry | null;
  entries: LeaderboardEntry[];
}

export interface OnlineRepositoryStatus {
  configured: boolean;
  endpointUrl: string | null;
  label: string;
  detail: string;
}

export interface LeaderboardRepository {
  readonly source: 'local' | 'online';
  getStatus(): OnlineRepositoryStatus;
  getTrackLeaderboard(trackId: string, trackLayoutHash: string): Promise<LeaderboardEntry[]>;
  submitLapRecord(input: SubmitLeaderboardLapInput): Promise<{
    entries: LeaderboardEntry[];
    isNewAbsoluteRecord: boolean;
    isNewSetupRecord: boolean;
    entry: LeaderboardEntry;
  }>;
}

export function getLeaderboardEntryKey(
  trackId: string,
  trackLayoutHash: string,
  setupSignature: string
): string {
  return `${trackId}::${trackLayoutHash}::${setupSignature}`;
}

export function getSetupGhostId(
  trackId: string,
  trackLayoutHash: string,
  setupSignature: string
): string {
  return `ghost_setup::${trackId}::${trackLayoutHash}::${setupSignature}`;
}

export function getManualAbGhostId(trackId: string, trackLayoutHash: string): string {
  return `ghost_ab::${trackId}::${trackLayoutHash}::${Date.now().toString(36)}`;
}

export function loadDriverName(): string {
  if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_DRIVER_NAME;
  try {
    const raw = window.localStorage.getItem(DRIVER_PROFILE_KEY);
    if (!raw) return DEFAULT_DRIVER_NAME;
    const clean = raw.trim();
    return clean ? clean.slice(0, 28) : DEFAULT_DRIVER_NAME;
  } catch {
    return DEFAULT_DRIVER_NAME;
  }
}

export function saveDriverName(name: string): string {
  const clean = name.trim().slice(0, 28) || DEFAULT_DRIVER_NAME;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(DRIVER_PROFILE_KEY, clean);
    } catch {
      // Ignore storage quota errors
    }
  }
  return clean;
}

export function loadAbGhostPointers(): Record<string, string> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(AB_GHOST_POINTERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.length > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveAbGhostPointer(
  trackId: string,
  trackLayoutHash: string,
  ghostId: string | null
): Record<string, string> {
  const current = loadAbGhostPointers();
  const key = getTrackTimingKey(trackId, trackLayoutHash);
  const next = { ...current };
  if (ghostId) {
    next[key] = ghostId;
  } else {
    delete next[key];
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(AB_GHOST_POINTERS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function loadAllLeaderboardEntries(): Record<string, LeaderboardEntry> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(LEADERBOARD_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, LeaderboardEntry> = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const e = val as LeaderboardEntry;
      if (
        typeof e.trackId === 'string' &&
        typeof e.trackLayoutHash === 'string' &&
        typeof e.setupSignature === 'string' &&
        typeof e.bestLapSec === 'number' &&
        Number.isFinite(e.bestLapSec) &&
        e.bestLapSec > 0 &&
        e.techSpecs &&
        e.setupSnapshot
      ) {
        out[id] = {
          ...e,
          id,
          source: 'local',
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getSortedTrackLeaderboard(
  allEntries: Record<string, LeaderboardEntry>,
  trackId: string,
  trackLayoutHash: string
): LeaderboardEntry[] {
  return Object.values(allEntries)
    .filter((e) => e.trackId === trackId && e.trackLayoutHash === trackLayoutHash)
    .sort((a, b) => a.bestLapSec - b.bestLapSec);
}

export function getTrackDualRecords(
  allEntries: Record<string, LeaderboardEntry>,
  trackId: string,
  trackLayoutHash: string,
  setupSignature: string
): TrackDualRecords {
  const entries = getSortedTrackLeaderboard(allEntries, trackId, trackLayoutHash);
  const absoluteRecord = entries.length > 0 ? entries[0] : null;
  const setupRecord =
    entries.find((e) => e.setupSignature === setupSignature) ?? null;
  return {
    absoluteRecord,
    setupRecord,
    entries,
  };
}

export function submitLocalLeaderboardLapSync(
  input: SubmitLeaderboardLapInput
): {
  allEntries: Record<string, LeaderboardEntry>;
  trackEntries: LeaderboardEntry[];
  isNewAbsoluteRecord: boolean;
  isNewSetupRecord: boolean;
  entry: LeaderboardEntry;
} {
  const existing = loadAllLeaderboardEntries();
  const setupSnapshot = cloneVehicleSetupSafely(input.setup);
  const setupSignature = computeSetupSignature(setupSnapshot);
  const setupLabel = formatSetupGhostLabel(setupSnapshot);
  const entryKey = getLeaderboardEntryKey(
    input.trackId,
    input.trackLayoutHash,
    setupSignature
  );

  const trackBefore = getSortedTrackLeaderboard(
    existing,
    input.trackId,
    input.trackLayoutHash
  );
  const prevAbsoluteBest = trackBefore.length > 0 ? trackBefore[0].bestLapSec : null;
  const prevSetupEntry = existing[entryKey] ?? null;

  const isNewAbsoluteRecord =
    prevAbsoluteBest === null || input.lapSec < prevAbsoluteBest;
  const isNewSetupRecord =
    !prevSetupEntry || input.lapSec < prevSetupEntry.bestLapSec;

  const cleanDriver = input.driverName.trim().slice(0, 28) || DEFAULT_DRIVER_NAME;
  const techSpecs = extractVehicleTechSpecSnapshot(
    setupSnapshot,
    input.environment,
    setupLabel
  );

  const nextEntry: LeaderboardEntry =
    prevSetupEntry && !isNewSetupRecord
      ? {
          ...prevSetupEntry,
          trackName: input.trackName,
          lastLapSec: input.lapSec,
          lapsCompleted: prevSetupEntry.lapsCompleted + 1,
          ghostId: prevSetupEntry.ghostId ?? input.ghostId,
        }
      : {
          id: entryKey,
          trackId: input.trackId,
          trackName: input.trackName,
          trackLayoutHash: input.trackLayoutHash,
          driverName: cleanDriver,
          bestLapSec: input.lapSec,
          lastLapSec: input.lapSec,
          lapsCompleted: (prevSetupEntry?.lapsCompleted ?? 0) + 1,
          recordedAt: Date.now(),
          setupSignature,
          techSpecs,
          setupSnapshot,
          weather: input.environment.weather,
          temperatureC: Math.round(input.environment.temperatureC),
          ghostId: input.ghostId ?? prevSetupEntry?.ghostId ?? null,
          source: 'local',
        };

  const allEntries: Record<string, LeaderboardEntry> = {
    ...existing,
    [entryKey]: nextEntry,
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LEADERBOARD_STORAGE_KEY, JSON.stringify(allEntries));
    } catch {
      // Ignore quota errors
    }
  }

  // Keep lightweight summary record table synchronized too
  saveTimeAttackLapRecord(
    input.trackId,
    input.trackName,
    input.trackLayoutHash,
    input.lapSec,
    setupLabel
  );

  const trackEntries = getSortedTrackLeaderboard(
    allEntries,
    input.trackId,
    input.trackLayoutHash
  );

  return {
    allEntries,
    trackEntries,
    isNewAbsoluteRecord,
    isNewSetupRecord,
    entry: nextEntry,
  };
}

/**
 * Resolves the absolute best ghost, current-setup ghost, A/B comparison ghost,
 * and active rendered ghost for the chosen `GhostSelectionMode`.
 */
export function resolveTrackGhostsForMode(params: {
  mode: GhostSelectionMode;
  ghostsById: Record<string, GhostRecording>;
  entries: LeaderboardEntry[];
  trackId: string;
  trackLayoutHash: string;
  setupSignature: string;
  abGhostId: string | null;
}): {
  activeGhost: GhostRecording | null;
  absoluteGhost: GhostRecording | null;
  setupGhost: GhostRecording | null;
  abGhost: GhostRecording | null;
} {
  const {
    mode,
    ghostsById,
    entries,
    trackId,
    trackLayoutHash,
    setupSignature,
    abGhostId,
  } = params;

  const trackGhosts = Object.values(ghostsById).filter(
    (g) => g.trackId === trackId && g.trackLayoutHash === trackLayoutHash
  );

  const absEntry = entries.length > 0 ? entries[0] : null;
  const setupEntry = entries.find((e) => e.setupSignature === setupSignature) ?? null;

  const findFastestGhost = (list: GhostRecording[]): GhostRecording | null => {
    if (list.length === 0) return null;
    let best = list[0];
    for (let i = 1; i < list.length; i++) {
      if (list[i].durationSec < best.durationSec) best = list[i];
    }
    return best;
  };

  const absoluteGhost =
    (absEntry?.ghostId && ghostsById[absEntry.ghostId]) ||
    findFastestGhost(trackGhosts) ||
    null;

  const setupGhost =
    (setupEntry?.ghostId && ghostsById[setupEntry.ghostId]) ||
    findFastestGhost(trackGhosts.filter((g) => g.setupSignature === setupSignature)) ||
    null;

  const rawAb = abGhostId ? ghostsById[abGhostId] ?? null : null;
  const abGhost =
    rawAb && rawAb.trackId === trackId && rawAb.trackLayoutHash === trackLayoutHash
      ? rawAb
      : null;

  let activeGhost: GhostRecording | null = null;
  if (mode === 'absolute') activeGhost = absoluteGhost;
  else if (mode === 'setup') activeGhost = setupGhost;
  else if (mode === 'ab') activeGhost = abGhost;

  return {
    activeGhost,
    absoluteGhost,
    setupGhost,
    abGhost,
  };
}

export class LocalLeaderboardRepository implements LeaderboardRepository {
  readonly source = 'local' as const;

  getStatus(): OnlineRepositoryStatus {
    return {
      configured: true,
      endpointUrl: null,
      label: 'Archivio Locale Browser',
      detail: 'Record salvati in localStorage · Frame Ghost 20Hz in IndexedDB',
    };
  }

  async getTrackLeaderboard(
    trackId: string,
    trackLayoutHash: string
  ): Promise<LeaderboardEntry[]> {
    const all = loadAllLeaderboardEntries();
    return getSortedTrackLeaderboard(all, trackId, trackLayoutHash);
  }

  async submitLapRecord(input: SubmitLeaderboardLapInput) {
    const res = submitLocalLeaderboardLapSync(input);
    return {
      entries: res.trackEntries,
      isNewAbsoluteRecord: res.isNewAbsoluteRecord,
      isNewSetupRecord: res.isNewSetupRecord,
      entry: res.entry,
    };
  }
}

export class OnlineLeaderboardRepository implements LeaderboardRepository {
  readonly source = 'online' as const;
  private readonly endpointUrl: string | null;

  constructor(endpointUrl: string | null = null) {
    this.endpointUrl = endpointUrl?.trim() ? endpointUrl.trim() : null;
  }

  getStatus(): OnlineRepositoryStatus {
    if (!this.endpointUrl) {
      return {
        configured: false,
        endpointUrl: null,
        label: 'Pronto per connessione server',
        detail:
          'Nessun server classifica configurato: collega un endpoint REST/WebSocket al repository online per sincronizzare i tempi multi-giocatore.',
      };
    }
    return {
      configured: true,
      endpointUrl: this.endpointUrl,
      label: 'Server Connesso',
      detail: `Endpoint: ${this.endpointUrl}`,
    };
  }

  async getTrackLeaderboard(
    trackId: string,
    trackLayoutHash: string
  ): Promise<LeaderboardEntry[]> {
    if (!this.endpointUrl) return [];
    const url = `${this.endpointUrl.replace(/\/$/, '')}/leaderboard?trackId=${encodeURIComponent(
      trackId
    )}&trackLayoutHash=${encodeURIComponent(trackLayoutHash)}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as LeaderboardEntry[]) : [];
  }

  async submitLapRecord(input: SubmitLeaderboardLapInput) {
    if (!this.endpointUrl) {
      throw new Error('Online leaderboard endpoint not configured');
    }
    const url = `${this.endpointUrl.replace(/\/$/, '')}/leaderboard`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      throw new Error(`Online leaderboard submit failed (${res.status})`);
    }
    return (await res.json()) as {
      entries: LeaderboardEntry[];
      isNewAbsoluteRecord: boolean;
      isNewSetupRecord: boolean;
      entry: LeaderboardEntry;
    };
  }
}

export const localLeaderboardRepository = new LocalLeaderboardRepository();
export const onlineLeaderboardRepository = new OnlineLeaderboardRepository();
