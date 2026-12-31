import type { SurfaceLevel, SurfaceType } from '../physics/surfaces';
import { parseJsonObjectFromText } from '../utils/jsonTextExtractor';
import {
  BIOME_CATALOG,
  BLOCK_CATALOG,
  ROAD_WIDTH_M,
  SCENERY_CATALOG,
  TRACK_WORLD_LIMIT_M,
  clampTrackElevationM,
  convertLegacyGridBlock,
  getTrackExtentM,
  normalizeYawRad,
  reconcileTrackPortConnections,
  sanitizeTerrainProfile,
  sanitizeTerrainSeed,
  type BlockBarrierOverride,
  type BlockType,
  type ConnectorSpec,
  type CustomTrack,
  type RealCircuitWeatherSuggestion,
  type RoadWidthOption,
  type SceneryItemType,
  type TrackBarrierMode,
  type TrackBiome,
  type TrackBlock,
  type TrackSceneryItem,
} from './trackModel';
import {
  isRealCircuitV1Payload,
  parseRealCircuitV1ToTrack,
  parseRealWeatherSuggestion,
} from './realCircuitImporter';

const STORAGE_KEY = 'vdl_custom_tracks_v2';
const LEGACY_STORAGE_KEY = 'vdl_custom_tracks_v1';

const VALID_BLOCKS = new Set<BlockType>(Object.keys(BLOCK_CATALOG) as BlockType[]);
const VALID_BIOMES = new Set<TrackBiome>(Object.keys(BIOME_CATALOG) as TrackBiome[]);
const VALID_SCENERY = new Set<SceneryItemType>(
  Object.keys(SCENERY_CATALOG) as SceneryItemType[]
);
const VALID_SURFACES = new Set<SurfaceType>([
  'dry_asphalt',
  'wet_asphalt',
  'dirt_mud',
  'gravel',
  'snow_ice',
  'grass',
]);

function sanitizeBiome(raw: unknown): TrackBiome {
  if (typeof raw === 'string' && VALID_BIOMES.has(raw as TrackBiome)) {
    return raw as TrackBiome;
  }
  return 'green_plains';
}

function sanitizeBarrierMode(raw: unknown): TrackBarrierMode {
  return raw === 'road' ? 'road' : 'circuit';
}

function sanitizeBarrierOverride(raw: unknown): BlockBarrierOverride | undefined {
  if (
    raw === 'auto' ||
    raw === 'circuit' ||
    raw === 'road' ||
    raw === 'on' ||
    raw === 'off'
  ) {
    return raw;
  }
  return undefined;
}

function sanitizeSceneryItem(
  raw: unknown,
  idx: number,
  worldLimitM: number = TRACK_WORLD_LIMIT_M
): TrackSceneryItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.type !== 'string' || !VALID_SCENERY.has(r.type as SceneryItemType)) {
    return null;
  }
  if (
    typeof r.x !== 'number' ||
    typeof r.z !== 'number' ||
    !Number.isFinite(r.x) ||
    !Number.isFinite(r.z)
  ) {
    return null;
  }
  const spec = SCENERY_CATALOG[r.type as SceneryItemType];
  const bound = Math.max(TRACK_WORLD_LIMIT_M, worldLimitM);
  const x = Math.max(-bound, Math.min(bound, r.x));
  const z = Math.max(-bound, Math.min(bound, r.z));
  const yawRad =
    typeof r.yawRad === 'number' && Number.isFinite(r.yawRad)
      ? normalizeYawRad(r.yawRad)
      : 0;
  const scaleRaw =
    typeof r.scale === 'number' && Number.isFinite(r.scale)
      ? r.scale
      : spec.defaultScale;
  const scale = Math.max(spec.minScale, Math.min(spec.maxScale, scaleRaw));
  const id =
    typeof r.id === 'string' && r.id.trim().length > 0
      ? r.id
      : `sc_${idx}_${Math.round(x)}_${Math.round(z)}`;
  const widthM =
    typeof r.widthM === 'number' && Number.isFinite(r.widthM)
      ? Math.max(2, Math.min(180, r.widthM))
      : undefined;
  const depthM =
    typeof r.depthM === 'number' && Number.isFinite(r.depthM)
      ? Math.max(2, Math.min(180, r.depthM))
      : undefined;
  const heightM =
    typeof r.heightM === 'number' && Number.isFinite(r.heightM)
      ? Math.max(2, Math.min(120, r.heightM))
      : undefined;
  return {
    id,
    type: r.type as SceneryItemType,
    x,
    z,
    yawRad,
    scale,
    ...(widthM !== undefined ? { widthM } : {}),
    ...(depthM !== undefined ? { depthM } : {}),
    ...(heightM !== undefined ? { heightM } : {}),
  };
}

function toRoadWidthOption(val: unknown, fallback: RoadWidthOption = ROAD_WIDTH_M): RoadWidthOption {
  if (val === 8 || val === 13 || val === 18) return val;
  return fallback;
}

function sanitizeConnector(raw: unknown): ConnectorSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.endLocalX !== 'number' ||
    typeof r.endLocalY !== 'number' ||
    typeof r.endLocalZ !== 'number' ||
    typeof r.endYawDeltaRad !== 'number' ||
    typeof r.handleInM !== 'number' ||
    typeof r.handleOutM !== 'number'
  ) {
    return undefined;
  }
  const entrySlopeRatio =
    typeof r.entrySlopeRatio === 'number' && Number.isFinite(r.entrySlopeRatio)
      ? Math.max(-0.5, Math.min(0.5, r.entrySlopeRatio))
      : undefined;
  const exitSlopeRatio =
    typeof r.exitSlopeRatio === 'number' && Number.isFinite(r.exitSlopeRatio)
      ? Math.max(-0.5, Math.min(0.5, r.exitSlopeRatio))
      : undefined;
  return {
    endLocalX: r.endLocalX,
    endLocalY: r.endLocalY,
    endLocalZ: r.endLocalZ,
    endYawDeltaRad: normalizeYawRad(r.endYawDeltaRad),
    handleInM: Math.max(2, Math.min(180, r.handleInM)),
    handleOutM: Math.max(2, Math.min(180, r.handleOutM)),
    ...(entrySlopeRatio !== undefined ? { entrySlopeRatio } : {}),
    ...(exitSlopeRatio !== undefined ? { exitSlopeRatio } : {}),
  };
}

function sanitizeBlock(
  raw: unknown,
  idx: number,
  defaultWidth: RoadWidthOption
): TrackBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  // Legacy v1 grid block upgrade
  if (typeof r.gx === 'number' && typeof r.gz === 'number' && typeof r.entryX !== 'number') {
    return convertLegacyGridBlock(r, idx, defaultWidth);
  }

  if (typeof r.type !== 'string' || !VALID_BLOCKS.has(r.type as BlockType)) return null;
  if (
    typeof r.entryX !== 'number' ||
    typeof r.entryZ !== 'number' ||
    !Number.isFinite(r.entryX) ||
    !Number.isFinite(r.entryZ)
  ) {
    return null;
  }

  const entryY =
    typeof r.entryY === 'number' && Number.isFinite(r.entryY)
      ? clampTrackElevationM(r.entryY)
      : 0;
  const entryYawRad =
    typeof r.entryYawRad === 'number' && Number.isFinite(r.entryYawRad)
      ? normalizeYawRad(r.entryYawRad)
      : 0;
  const roadWidthM = toRoadWidthOption(r.roadWidthM, defaultWidth);
  const entryWidthM = toRoadWidthOption(r.entryWidthM, roadWidthM);

  const surfaceType: SurfaceType =
    typeof r.surfaceType === 'string' && VALID_SURFACES.has(r.surfaceType as SurfaceType)
      ? (r.surfaceType as SurfaceType)
      : 'dry_asphalt';
  const surfaceLevel: SurfaceLevel =
    r.surfaceLevel === 1 || r.surfaceLevel === 2 || r.surfaceLevel === 3
      ? r.surfaceLevel
      : 2;
  const hasCurbs = Boolean(r.hasCurbs);
  const barrierOverride = sanitizeBarrierOverride(r.barrierOverride);
  const id =
    typeof r.id === 'string' && r.id.trim().length > 0
      ? r.id
      : `blk_${idx}_${Math.round(r.entryX)}_${Math.round(r.entryZ)}`;

  const connector = r.type === 'connector' ? sanitizeConnector(r.connector) : undefined;
  if (r.type === 'connector' && !connector) return null;

  const streetName =
    typeof r.streetName === 'string' && r.streetName.trim().length > 0
      ? r.streetName.trim().slice(0, 64)
      : undefined;

  return {
    id,
    type: r.type as BlockType,
    entryX: r.entryX,
    entryY,
    entryZ: r.entryZ,
    entryYawRad,
    mirror: Boolean(r.mirror),
    roadWidthM,
    entryWidthM,
    surfaceType,
    surfaceLevel,
    hasCurbs,
    ...(r.isStart === true ? { isStart: true } : {}),
    ...(barrierOverride !== undefined ? { barrierOverride } : {}),
    ...(streetName !== undefined ? { streetName } : {}),
    connector,
  };
}

export function loadSavedTracks(): CustomTrack[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  const tracks: CustomTrack[] = [];
  const seenIds = new Set<string>();

  for (const key of [STORAGE_KEY, LEGACY_STORAGE_KEY]) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        const res = validateTrackPayload(item);
        if (res.ok && res.track && !seenIds.has(res.track.id)) {
          seenIds.add(res.track.id);
          tracks.push(res.track);
        }
      }
    } catch {
      // Ignore corrupt storage cleanly
    }
  }
  return tracks;
}

export function saveTrackToStorage(track: CustomTrack): CustomTrack[] {
  const existing = loadSavedTracks();
  const roadWidthM = toRoadWidthOption(track.roadWidthM, ROAD_WIDTH_M);
  const nextTrack: CustomTrack = {
    ...track,
    name: track.name.trim() || 'Pista Personalizzata',
    updatedAt: Date.now(),
    roadWidthM,
    biome: sanitizeBiome(track.biome),
    terrainProfile: sanitizeTerrainProfile(track.terrainProfile),
    terrainSeed: sanitizeTerrainSeed(track.terrainSeed),
    barrierMode: sanitizeBarrierMode(track.barrierMode),
    blocks: reconcileTrackPortConnections(
      track.blocks.map((b) => ({
        ...b,
        connector: b.connector ? { ...b.connector } : undefined,
      }))
    ),
    scenery: (track.scenery ?? []).map((s) => ({ ...s })),
  };
  const filtered = existing.filter((t) => t.id !== nextTrack.id);
  const nextList = [nextTrack, ...filtered];
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // Ignore quota errors
    }
  }
  return nextList;
}

export function deleteTrackFromStorage(trackId: string): CustomTrack[] {
  const existing = loadSavedTracks();
  const nextList = existing.filter((t) => t.id !== trackId);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // Ignore storage errors
    }
  }
  return nextList;
}

export function generateCustomTrackId(): string {
  return `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Pure save-target resolver enforcing the anti-overwrite rule:
 * - Presets always save as a new custom track ID.
 * - "Salva con Nome" (forceNewCopy=true) always creates a new custom track ID.
 * - If a saved track is currently open (baselineTrackId != null) and the user
 *   changed its name relative to baselineName, allocate a NEW custom track ID so
 *   the original saved track stays completely intact under its previous name.
 */
export function resolveTrackSaveTarget(params: {
  currentTrack: CustomTrack;
  baselineTrackId: string | null;
  baselineName: string;
  forceNewCopy?: boolean;
  overrideName?: string;
  newId?: string;
}): {
  trackToSave: CustomTrack;
  isNewFile: boolean;
  reason: 'updated_existing' | 'new_from_preset' | 'new_from_name_change' | 'save_as_copy' | 'new_track';
} {
  const {
    currentTrack,
    baselineTrackId,
    baselineName,
    forceNewCopy = false,
    overrideName,
    newId,
  } = params;

  const cleanName = (overrideName ?? currentTrack.name).trim() || 'Pista Personalizzata';
  const isPreset =
    currentTrack.id.startsWith('preset_') || currentTrack.id.startsWith('preset-');
  const nameChanged =
    baselineTrackId !== null && cleanName !== baselineName.trim();

  let nextId = currentTrack.id;
  let isNewFile = false;
  let reason:
    | 'updated_existing'
    | 'new_from_preset'
    | 'new_from_name_change'
    | 'save_as_copy'
    | 'new_track' = 'updated_existing';

  if (forceNewCopy) {
    nextId = newId ?? generateCustomTrackId();
    isNewFile = true;
    reason = 'save_as_copy';
  } else if (isPreset) {
    nextId = newId ?? generateCustomTrackId();
    isNewFile = true;
    reason = 'new_from_preset';
  } else if (nameChanged) {
    nextId = newId ?? generateCustomTrackId();
    isNewFile = true;
    reason = 'new_from_name_change';
  } else if (baselineTrackId === null) {
    nextId =
      currentTrack.id && !isPreset ? currentTrack.id : (newId ?? generateCustomTrackId());
    isNewFile = true;
    reason = 'new_track';
  }

  return {
    trackToSave: {
      ...currentTrack,
      id: nextId,
      name: cleanName,
      updatedAt: Date.now(),
    },
    isNewFile,
    reason,
  };
}

export function renameTrackInStorage(
  trackId: string,
  newName: string
): { list: CustomTrack[]; renamedTrack: CustomTrack | null } {
  const cleanName = newName.trim() || 'Pista Personalizzata';
  const existing = loadSavedTracks();
  let renamedTrack: CustomTrack | null = null;
  const nextList = existing.map((t) => {
    if (t.id !== trackId) return t;
    renamedTrack = {
      ...t,
      name: cleanName,
      updatedAt: Date.now(),
    };
    return renamedTrack;
  });
  if (renamedTrack && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // Ignore storage errors
    }
  }
  return { list: nextList, renamedTrack };
}

export function exportTrackToJson(track: CustomTrack): string {
  const roadWidthM = toRoadWidthOption(track.roadWidthM, ROAD_WIDTH_M);
  return JSON.stringify(
    {
      schema: 'vdl-track-v2',
      id: track.id,
      name: track.name,
      updatedAt: track.updatedAt,
      roadWidthM,
      biome: sanitizeBiome(track.biome),
      terrainProfile: sanitizeTerrainProfile(track.terrainProfile),
      terrainSeed: sanitizeTerrainSeed(track.terrainSeed),
      barrierMode: sanitizeBarrierMode(track.barrierMode),
      ...(track.weatherSuggestion ? { weatherSuggestion: track.weatherSuggestion } : {}),
      blocks: track.blocks,
      scenery: track.scenery ?? [],
    },
    null,
    2
  );
}

export function validateTrackPayload(raw: unknown): {
  ok: boolean;
  track?: CustomTrack;
  weatherSuggestion?: RealCircuitWeatherSuggestion;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Formato JSON non valido.' };
  }
  if (isRealCircuitV1Payload(raw)) {
    return parseRealCircuitV1ToTrack(raw);
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.blocks)) {
    return {
      ok: false,
      error:
        'Campi pista mancanti: manca la lista "blocks" con i segmenti del tracciato (oppure un tracciato reale v1 valido).',
    };
  }

  const roadWidthM = toRoadWidthOption(obj.roadWidthM, ROAD_WIDTH_M);
  const rawBlocks: TrackBlock[] = [];
  obj.blocks.forEach((b, idx) => {
    const clean = sanitizeBlock(b, idx, roadWidthM);
    if (clean) rawBlocks.push(clean);
  });

  if (rawBlocks.length === 0) {
    return {
      ok: false,
      error:
        'Nessun blocco pista valido trovato nel JSON: controlla che "blocks" non sia vuoto e che ogni blocco abbia "type", "entryX", "entryZ" e "entryYawRad".',
    };
  }

  const blocks = reconcileTrackPortConnections(rawBlocks);
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 48)
      : 'Pista Importata';
  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id
      : `track_${Date.now()}`;

  const blockExtentM = getTrackExtentM({ blocks, scenery: [] });
  const sceneryBoundM = Math.max(TRACK_WORLD_LIMIT_M, blockExtentM + 200);
  const scenery: TrackSceneryItem[] = [];
  if (Array.isArray(obj.scenery)) {
    obj.scenery.forEach((s, idx) => {
      const clean = sanitizeSceneryItem(s, idx, sceneryBoundM);
      if (clean) scenery.push(clean);
    });
  }

  const weatherSuggestion = parseRealWeatherSuggestion(obj.weatherSuggestion);

  return {
    ok: true,
    track: {
      id,
      name,
      updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
      roadWidthM,
      biome: sanitizeBiome(obj.biome),
      terrainProfile: sanitizeTerrainProfile(obj.terrainProfile),
      terrainSeed: sanitizeTerrainSeed(obj.terrainSeed),
      barrierMode: sanitizeBarrierMode(obj.barrierMode),
      ...(weatherSuggestion ? { weatherSuggestion } : {}),
      blocks,
      scenery,
    },
    ...(weatherSuggestion ? { weatherSuggestion } : {}),
  };
}

export function parseTrackFromJson(jsonText: string): {
  ok: boolean;
  track?: CustomTrack;
  weatherSuggestion?: RealCircuitWeatherSuggestion;
  error?: string;
} {
  const extracted = parseJsonObjectFromText(jsonText);
  if (!extracted.ok) {
    return { ok: false, error: extracted.error };
  }
  return validateTrackPayload(extracted.value);
}
