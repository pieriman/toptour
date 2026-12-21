import type { WeatherCondition } from '../physics/environment';
import {
  getSurfaceSpec,
  SURFACE_CATALOG,
  type SurfaceLevel,
  type SurfaceSpec,
  type SurfaceType,
  type TerrainSample,
} from '../physics/surfaces';

export const CELL_SIZE_M = 20;
export const ELEVATION_STEP_M = 2;
export type RoadWidthOption = 8 | 13 | 18;
export const ROAD_WIDTH_M: RoadWidthOption = 13;
export const ROAD_HALF_WIDTH_M = ROAD_WIDTH_M * 0.5;
export const ROAD_WIDTH_OPTIONS: Array<{
  value: RoadWidthOption;
  label: string;
  shortLabel: string;
}> = [
  { value: 8, label: 'Stretta 8m', shortLabel: '8m' },
  { value: 13, label: 'Media 13m', shortLabel: '13m' },
  { value: 18, label: 'Larga 18m', shortLabel: '18m' },
];

export const TRACK_WORLD_LIMIT_M = 460;
export const MIN_TRACK_ELEVATION_M = -32;
export const MAX_TRACK_ELEVATION_M = 84;
export const MIN_ELEVATION = MIN_TRACK_ELEVATION_M;

export type BlockType =
  | 'start'
  | 'straight_short'
  | 'straight'
  | 'straight_long'
  | 'curve_30'
  | 'curve_45'
  | 'curve_tight'
  | 'curve_wide'
  | 'curve_mega'
  | 'curve_banked'
  | 'hairpin'
  | 'chicane_s'
  | 'ramp_gentle'
  | 'ramp_steep'
  | 'ramp_long'
  | 'ramp_down_gentle'
  | 'ramp_down_steep'
  | 'ramp_down_long'
  | 'bump'
  | 'connector';

export type RotationSteps = 0 | 1 | 2 | 3;

export type EditorTool = 'place' | 'paint' | 'erase';
export type EditorTab = 'blocks' | 'freedraw' | 'scenery';
export type TrackBarrierMode = 'circuit' | 'road';
export type BlockBarrierOverride = 'auto' | 'circuit' | 'road' | 'on' | 'off';

export interface BarrierModeCatalogEntry {
  id: TrackBarrierMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const BARRIER_MODE_ORDER: TrackBarrierMode[] = ['circuit', 'road'];

export const BARRIER_MODE_CATALOG: Record<TrackBarrierMode, BarrierModeCatalogEntry> = {
  circuit: {
    id: 'circuit',
    label: 'Pista (Circuito)',
    shortLabel: 'Pista',
    description:
      'Cordoli bassi bianchi/rossi (6-7 cm) sul bordo + barriera continua racing da 1,05 m su tutto il tracciato.',
  },
  road: {
    id: 'road',
    label: 'Strada Normale',
    shortLabel: 'Strada',
    description:
      'Niente cordoli e rettilinei liberi; guardrail metallico a doppia onda su curve (0,80 m) e ponti/rampe (1,00 m).',
  },
};

export type TrackBiome =
  | 'green_plains'
  | 'alpine_valley'
  | 'lake_river'
  | 'coastal_island';

export type TrackTerrainProfile =
  | 'flat'
  | 'rolling_hills'
  | 'valleys_bumps'
  | 'mountainous';

export interface TerrainProfileCatalogEntry {
  id: TrackTerrainProfile;
  label: string;
  shortLabel: string;
  maxAmplitudeM: number;
  description: string;
}

export const TRACK_TERRAIN_PROFILE_ORDER: TrackTerrainProfile[] = [
  'flat',
  'rolling_hills',
  'valleys_bumps',
  'mountainous',
];

export const TRACK_TERRAIN_PROFILE_CATALOG: Record<
  TrackTerrainProfile,
  TerrainProfileCatalogEntry
> = {
  flat: {
    id: 'flat',
    label: 'Piatto (0m)',
    shortLabel: 'Piatto',
    maxAmplitudeM: 0,
    description: 'Terreno pianeggiante standard a quota 0m',
  },
  rolling_hills: {
    id: 'rolling_hills',
    label: 'Collinare Dolce (±8m)',
    shortLabel: 'Collinare',
    maxAmplitudeM: 8,
    description: 'Dolci onde collinari fino a ±8m guidabili',
  },
  valleys_bumps: {
    id: 'valleys_bumps',
    label: 'Vallate & Dossi (±14m)',
    shortLabel: 'Vallate & Dossi',
    maxAmplitudeM: 14,
    description: 'Avvallamenti e creste più marcati fino a ±14m',
  },
  mountainous: {
    id: 'mountainous',
    label: 'Montuoso (±24m)',
    shortLabel: 'Montuoso',
    maxAmplitudeM: 24,
    description: 'Rilievi alti e valli profonde fino a ±24m',
  },
};

export type SceneryItemType =
  | 'tree_single'
  | 'pine_grove'
  | 'rock_boulder'
  | 'cottage'
  | 'pit_garage'
  | 'grandstand'
  | 'streetlamp'
  | 'hill_gentle'
  | 'mountain_rock'
  | 'lake_pond'
  | 'river_segment'
  | 'city_building';

export interface TrackSceneryItem {
  id: string;
  type: SceneryItemType;
  x: number;
  z: number;
  yawRad: number;
  scale: number;
  /** Optional explicit footprint dimensions in meters (used by imported real-world buildings) */
  widthM?: number;
  depthM?: number;
  heightM?: number;
}

export interface BiomeCatalogEntry {
  id: TrackBiome;
  label: string;
  shortLabel: string;
  description: string;
  accentHex: string;
}

export const BIOME_ORDER: TrackBiome[] = [
  'green_plains',
  'alpine_valley',
  'lake_river',
  'coastal_island',
];

export const BIOME_CATALOG: Record<TrackBiome, BiomeCatalogEntry> = {
  green_plains: {
    id: 'green_plains',
    label: 'Pianura Verde',
    shortLabel: 'Pianura',
    description: 'Campagna aperta con colline dolci all’orizzonte',
    accentHex: '#4ade80',
  },
  alpine_valley: {
    id: 'alpine_valley',
    label: 'Valle Alpina',
    shortLabel: 'Valle Alpina',
    description: 'Circondata da alte montagne rocciose e cime innevate',
    accentHex: '#94a3b8',
  },
  lake_river: {
    id: 'lake_river',
    label: 'Lago & Fiume',
    shortLabel: 'Lago & Fiume',
    description: 'Corso d’acqua attraversabile con ponti e bacino naturale',
    accentHex: '#38bdf8',
  },
  coastal_island: {
    id: 'coastal_island',
    label: 'Costa / Isola sul Mare',
    shortLabel: 'Costa / Isola',
    description: 'Isola circondata dal mare animato con sponde costiere',
    accentHex: '#06b6d4',
  },
};

export interface SceneryCatalogEntry {
  type: SceneryItemType;
  category: 'nature' | 'buildings' | 'terrain';
  label: string;
  shortLabel: string;
  baseRadiusM: number;
  defaultScale: number;
  minScale: number;
  maxScale: number;
  hasSolidCollider: boolean;
  isWater: boolean;
  description: string;
}

export const SCENERY_ORDER: SceneryItemType[] = [
  'tree_single',
  'pine_grove',
  'rock_boulder',
  'cottage',
  'pit_garage',
  'grandstand',
  'streetlamp',
  'hill_gentle',
  'mountain_rock',
  'lake_pond',
  'river_segment',
];

export const SCENERY_CATALOG: Record<SceneryItemType, SceneryCatalogEntry> = {
  tree_single: {
    type: 'tree_single',
    category: 'nature',
    label: 'Albero Singolo',
    shortLabel: 'Albero',
    baseRadiusM: 2.2,
    defaultScale: 1.0,
    minScale: 0.7,
    maxScale: 1.8,
    hasSolidCollider: true,
    isWater: false,
    description: 'Pino singolo con tronco solido',
  },
  pine_grove: {
    type: 'pine_grove',
    category: 'nature',
    label: 'Boschetto di Pini',
    shortLabel: 'Boschetto Pini',
    baseRadiusM: 6.5,
    defaultScale: 1.0,
    minScale: 0.7,
    maxScale: 1.7,
    hasSolidCollider: true,
    isWater: false,
    description: 'Gruppo di 6 pini con tronchi fisici',
  },
  rock_boulder: {
    type: 'rock_boulder',
    category: 'nature',
    label: 'Roccia / Masso',
    shortLabel: 'Roccia / Masso',
    baseRadiusM: 2.4,
    defaultScale: 1.0,
    minScale: 0.6,
    maxScale: 2.2,
    hasSolidCollider: true,
    isWater: false,
    description: 'Masso roccioso low-poly con collisione solida',
  },
  cottage: {
    type: 'cottage',
    category: 'buildings',
    label: 'Casetta / Baita',
    shortLabel: 'Casetta / Baita',
    baseRadiusM: 4.4,
    defaultScale: 1.0,
    minScale: 0.8,
    maxScale: 1.6,
    hasSolidCollider: true,
    isWater: false,
    description: 'Baita alpina con tetto a spiovente e muri solidi',
  },
  pit_garage: {
    type: 'pit_garage',
    category: 'buildings',
    label: 'Capannone / Box Pista',
    shortLabel: 'Box Pista',
    baseRadiusM: 6.5,
    defaultScale: 1.0,
    minScale: 0.8,
    maxScale: 1.6,
    hasSolidCollider: true,
    isWater: false,
    description: 'Box meccanici paddock con saracinesche',
  },
  grandstand: {
    type: 'grandstand',
    category: 'buildings',
    label: 'Tribuna Spettatori',
    shortLabel: 'Tribuna',
    baseRadiusM: 7.2,
    defaultScale: 1.0,
    minScale: 0.8,
    maxScale: 1.6,
    hasSolidCollider: true,
    isWater: false,
    description: 'Tribuna coperta con gradinate',
  },
  streetlamp: {
    type: 'streetlamp',
    category: 'buildings',
    label: 'Lampione Stradale',
    shortLabel: 'Lampione',
    baseRadiusM: 1.4,
    defaultScale: 1.0,
    minScale: 0.8,
    maxScale: 1.5,
    hasSolidCollider: true,
    isWater: false,
    description: 'Palo illuminazione (si accende con Nebbia/Pioggia)',
  },
  hill_gentle: {
    type: 'hill_gentle',
    category: 'terrain',
    label: 'Collina Dolce (Scalabile)',
    shortLabel: 'Collina Dolce',
    baseRadiusM: 18.0,
    defaultScale: 1.0,
    minScale: 1.0,
    maxScale: 5.0,
    hasSolidCollider: false,
    isWater: false,
    description: 'Ampio rialzo erboso guidabile (fino a Ø 180m e 25m di quota a 5×, compatibile con strade)',
  },
  mountain_rock: {
    type: 'mountain_rock',
    category: 'terrain',
    label: 'Montagna Rocciosa',
    shortLabel: 'Montagna',
    baseRadiusM: 22.0,
    defaultScale: 1.0,
    minScale: 1.0,
    maxScale: 5.0,
    hasSolidCollider: false,
    isWater: false,
    description: 'Grande rilievo roccioso solido (fino a Ø 220m e 75m di quota a 5× con vetta innevata)',
  },
  lake_pond: {
    type: 'lake_pond',
    category: 'terrain',
    label: 'Lago / Specchio d’Acqua',
    shortLabel: 'Lago / Stagno',
    baseRadiusM: 16.0,
    defaultScale: 1.0,
    minScale: 0.6,
    maxScale: 2.4,
    hasSolidCollider: false,
    isWater: true,
    description: 'Bacino d’acqua con resistenza idrodinamica e schizzi',
  },
  river_segment: {
    type: 'river_segment',
    category: 'terrain',
    label: 'Tratto di Fiume',
    shortLabel: 'Tratto Fiume',
    baseRadiusM: 14.0,
    defaultScale: 1.0,
    minScale: 0.7,
    maxScale: 2.2,
    hasSolidCollider: false,
    isWater: true,
    description: 'Canale fluviale ruotabile (ottimo sotto i ponti)',
  },
  city_building: {
    type: 'city_building',
    category: 'buildings',
    label: 'Edificio Urbano Reale',
    shortLabel: 'Edificio',
    baseRadiusM: 9.0,
    defaultScale: 1.0,
    minScale: 0.5,
    maxScale: 4.0,
    hasSolidCollider: true,
    isWater: false,
    description: 'Volume architettonico low-poly con collisione solida esterna',
  },
};

export interface ConnectorSpec {
  endLocalX: number;
  endLocalY: number;
  endLocalZ: number;
  endYawDeltaRad: number;
  handleInM: number;
  handleOutM: number;
  /** Optional C1 vertical entry slope (dy / ds) for chained spline hills/bridges */
  entrySlopeRatio?: number;
  /** Optional C1 vertical exit slope (dy / ds) for chained spline hills/bridges */
  exitSlopeRatio?: number;
}

export interface TrackBlock {
  id: string;
  type: BlockType;
  /** World X of block Entry connector center (m) */
  entryX: number;
  /** World Y of block Entry connector center (m, >= 0) */
  entryY: number;
  /** World Z of block Entry connector center (m) */
  entryZ: number;
  /** World heading yaw at Entry in radians (0 = North -Z, +CCW) */
  entryYawRad: number;
  /** Mirror left/right for asymmetric blocks (curves, chicanes, hairpins) */
  mirror: boolean;
  /** Road width of this block (and its Exit connector) */
  roadWidthM: RoadWidthOption;
  /** Incoming road width at Entry (used for smooth trapezoidal width taper) */
  entryWidthM?: RoadWidthOption;
  /** Incoming longitudinal slope ratio (rise / length) from connected predecessor */
  entrySlopeRatio?: number;
  /** Outgoing longitudinal slope ratio (rise / length) to connected successor */
  exitSlopeRatio?: number;
  /** Marks a non-'start' block (e.g., first segment of a freehand track) as Start/Finish line */
  isStart?: boolean;
  surfaceType: SurfaceType;
  surfaceLevel: SurfaceLevel;
  hasCurbs: boolean;
  /** Optional per-block override for barriers ('auto' follows track barrierMode, 'on'/'off' forces both sides) */
  barrierOverride?: BlockBarrierOverride;
  /** Optional street / corner name shown discreetly in HUD (e.g. from real circuit import) */
  streetName?: string;
  /** Optional smooth spline spec for auto-generated 'connector' blocks */
  connector?: ConnectorSpec;
}

export interface RealCircuitWeatherSuggestion {
  weather: WeatherCondition;
  temperatureC: number;
  windSpeedKmh?: number;
  windDirectionDeg?: number;
  summaryLabel: string;
}

export interface CustomTrack {
  id: string;
  name: string;
  updatedAt: number;
  roadWidthM?: RoadWidthOption;
  barrierMode?: TrackBarrierMode;
  biome?: TrackBiome;
  terrainProfile?: TrackTerrainProfile;
  terrainSeed?: number;
  scenery?: TrackSceneryItem[];
  weatherSuggestion?: RealCircuitWeatherSuggestion;
  blocks: TrackBlock[];
}

export interface TrackPort {
  blockId: string;
  kind: 'entry' | 'exit';
  x: number;
  y: number;
  z: number;
  /** Heading direction moving forward along the road (for both entry and exit) */
  yawRad: number;
  widthM: RoadWidthOption;
}

export interface OpenTrackPorts {
  openExits: TrackPort[];
  openEntries: TrackPort[];
  allExits: TrackPort[];
  allEntries: TrackPort[];
}

export interface BlockCatalogEntry {
  type: BlockType;
  category: 'base' | 'curves' | 'slopes';
  label: string;
  shortLabel: string;
  lengthM: number;
  elevationGainM: number;
  curveAngleDeg: number;
  radiusM: number;
  bankDeg: number;
  mirrorable: boolean;
  defaultCurbs: boolean;
  description: string;
}

export const BLOCK_CATALOG: Record<BlockType, BlockCatalogEntry> = {
  start: {
    type: 'start',
    category: 'base',
    label: 'Partenza / Traguardo (20m)',
    shortLabel: 'Partenza 20m',
    lengthM: 20,
    elevationGainM: 0,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: false,
    description: 'Rettilineo di partenza 20m con linea a scacchi e spawn.',
  },
  straight_short: {
    type: 'straight_short',
    category: 'base',
    label: 'Rettilineo Corto (10m)',
    shortLabel: 'Retto 10m',
    lengthM: 10,
    elevationGainM: 0,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: false,
    description: 'Modulo dritto compatto da 10m per raccordi tecnici.',
  },
  straight: {
    type: 'straight',
    category: 'base',
    label: 'Rettilineo Medio (20m)',
    shortLabel: 'Retto 20m',
    lengthM: 20,
    elevationGainM: 0,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: false,
    description: 'Tratto dritto standard da 20m.',
  },
  straight_long: {
    type: 'straight_long',
    category: 'base',
    label: 'Rettilineo Lungo (40m)',
    shortLabel: 'Retto 40m',
    lengthM: 40,
    elevationGainM: 0,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: false,
    description: 'Lungo rettilineo veloce da 40m.',
  },
  curve_30: {
    type: 'curve_30',
    category: 'curves',
    label: 'Curva Dolce 30°',
    shortLabel: 'Curva 30°',
    lengthM: (Math.PI / 6) * 36,
    elevationGainM: 0,
    curveAngleDeg: 30,
    radiusM: 36,
    bankDeg: 0,
    mirrorable: true,
    defaultCurbs: true,
    description: 'Curva veloce da 30° (raggio 36m), invertibile Sx/Dx.',
  },
  curve_45: {
    type: 'curve_45',
    category: 'curves',
    label: 'Curva 45°',
    shortLabel: 'Curva 45°',
    lengthM: (Math.PI / 4) * 28,
    elevationGainM: 0,
    curveAngleDeg: 45,
    radiusM: 28,
    bankDeg: 0,
    mirrorable: true,
    defaultCurbs: true,
    description: 'Piega media da 45° (raggio 28m), invertibile Sx/Dx.',
  },
  curve_tight: {
    type: 'curve_tight',
    category: 'curves',
    label: 'Curva 90° Stretta (R16m)',
    shortLabel: '90° Stretta',
    lengthM: (Math.PI / 2) * 16,
    elevationGainM: 0,
    curveAngleDeg: 90,
    radiusM: 16,
    bankDeg: 0,
    mirrorable: true,
    defaultCurbs: true,
    description: 'Curva secca a 90° raggio 16m, invertibile Sx/Dx.',
  },
  curve_wide: {
    type: 'curve_wide',
    category: 'curves',
    label: 'Curva 90° Ampia (R32m)',
    shortLabel: '90° Ampia',
    lengthM: (Math.PI / 2) * 32,
    elevationGainM: 0,
    curveAngleDeg: 90,
    radiusM: 32,
    bankDeg: 0,
    mirrorable: true,
    defaultCurbs: true,
    description: 'Curva veloce a 90° raggio 32m, invertibile Sx/Dx.',
  },
  curve_mega: {
    type: 'curve_mega',
    category: 'curves',
    label: 'Curvone 90° Extra-Largo (R55m)',
    shortLabel: '90° R55m',
    lengthM: (Math.PI / 2) * 55,
    elevationGainM: 0,
    curveAngleDeg: 90,
    radiusM: 55,
    bankDeg: 0,
    mirrorable: true,
    defaultCurbs: true,
    description: 'Curvone da GP ad alta velocità raggio 55m, invertibile Sx/Dx.',
  },
  curve_banked: {
    type: 'curve_banked',
    category: 'curves',
    label: 'Curva 90° Sopraelevata (12° Banking)',
    shortLabel: '90° Banking 12°',
    lengthM: (Math.PI / 2) * 32,
    elevationGainM: 0,
    curveAngleDeg: 90,
    radiusM: 32,
    bankDeg: 12,
    mirrorable: true,
    defaultCurbs: true,
    description: 'Curva parabolica inclinata lateralmente di 12° per alte velocità.',
  },
  hairpin: {
    type: 'hairpin',
    category: 'curves',
    label: 'Tornante 180° (R14m)',
    shortLabel: 'Tornante 180°',
    lengthM: Math.PI * 14,
    elevationGainM: 0,
    curveAngleDeg: 180,
    radiusM: 14,
    bankDeg: 0,
    mirrorable: true,
    defaultCurbs: true,
    description: 'Inversione stretta a U da 180°, invertibile Sx/Dx.',
  },
  chicane_s: {
    type: 'chicane_s',
    category: 'curves',
    label: 'Chicane S (36m)',
    shortLabel: 'Chicane S',
    lengthM: 37.5,
    elevationGainM: 0,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: true,
    defaultCurbs: true,
    description: 'Doppia esse fluida da 36m, invertibile Sx/Dx.',
  },
  ramp_gentle: {
    type: 'ramp_gentle',
    category: 'slopes',
    label: 'Salita Dolce (+2m / 20m)',
    shortLabel: 'Salita +2m',
    lengthM: 20,
    elevationGainM: 2,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: true,
    description: 'Salita al 10% (+2m) con raccordo dolce in ingresso/uscita.',
  },
  ramp_steep: {
    type: 'ramp_steep',
    category: 'slopes',
    label: 'Salita Ripida (+4m / 20m)',
    shortLabel: 'Salita +4m',
    lengthM: 20,
    elevationGainM: 4,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: true,
    description: 'Salita al 20% (+4m) concatenabile senza limiti di quota.',
  },
  ramp_long: {
    type: 'ramp_long',
    category: 'slopes',
    label: 'Salita Lunga (+6m / 40m)',
    shortLabel: 'Salita +6m (40m)',
    lengthM: 40,
    elevationGainM: 6,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: true,
    description: 'Lunga salita autostradale (+6m su 40m) con raccordi dolci.',
  },
  ramp_down_gentle: {
    type: 'ramp_down_gentle',
    category: 'slopes',
    label: 'Discesa Dolce (-2m / 20m)',
    shortLabel: 'Discesa -2m',
    lengthM: 20,
    elevationGainM: -2,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: true,
    description: 'Discesa dolce del 10% (-2m su 20m).',
  },
  ramp_down_steep: {
    type: 'ramp_down_steep',
    category: 'slopes',
    label: 'Discesa Ripida (-4m / 20m)',
    shortLabel: 'Discesa -4m',
    lengthM: 20,
    elevationGainM: -4,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: true,
    description: 'Discesa veloce del 20% (-4m su 20m).',
  },
  ramp_down_long: {
    type: 'ramp_down_long',
    category: 'slopes',
    label: 'Discesa Lunga (-6m / 40m)',
    shortLabel: 'Discesa -6m (40m)',
    lengthM: 40,
    elevationGainM: -6,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: true,
    description: 'Lunga discesa ad alta velocità (-6m su 40m).',
  },
  bump: {
    type: 'bump',
    category: 'slopes',
    label: 'Dosso / Avvallamento (20m)',
    shortLabel: 'Dosso / Avvall.',
    lengthM: 20,
    elevationGainM: 0,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: false,
    description: 'Onda dosso + compressione che ritorna alla quota iniziale.',
  },
  connector: {
    type: 'connector',
    category: 'base',
    label: 'Raccordo Automatico',
    shortLabel: 'Raccordo',
    lengthM: 25,
    elevationGainM: 0,
    curveAngleDeg: 0,
    radiusM: 0,
    bankDeg: 0,
    mirrorable: false,
    defaultCurbs: true,
    description: 'Raccordo fluido generato automaticamente da Chiudi Circuito.',
  },
};

export const MANUAL_BLOCK_ORDER: BlockType[] = [
  'start',
  'straight_short',
  'straight',
  'straight_long',
  'curve_30',
  'curve_45',
  'curve_tight',
  'curve_wide',
  'curve_mega',
  'curve_banked',
  'hairpin',
  'chicane_s',
  'ramp_gentle',
  'ramp_steep',
  'ramp_long',
  'ramp_down_gentle',
  'ramp_down_steep',
  'ramp_down_long',
  'bump',
];

export const BLOCK_ORDER = MANUAL_BLOCK_ORDER;

export function getTrackRoadWidth(
  track?: Pick<CustomTrack, 'roadWidthM'> | null
): RoadWidthOption {
  const w = track?.roadWidthM;
  if (w === 8 || w === 13 || w === 18) return w;
  return ROAD_WIDTH_M;
}

export function sanitizeTerrainProfile(raw: unknown): TrackTerrainProfile {
  if (
    raw === 'flat' ||
    raw === 'rolling_hills' ||
    raw === 'valleys_bumps' ||
    raw === 'mountainous'
  ) {
    return raw;
  }
  return 'flat';
}

export function sanitizeTerrainSeed(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(1, Math.min(100, Math.round(raw)));
  }
  return 1;
}

export function clampTrackElevationM(y: number): number {
  if (!Number.isFinite(y)) return 0;
  return Math.max(MIN_TRACK_ELEVATION_M, Math.min(MAX_TRACK_ELEVATION_M, y));
}

export function normalizeYawRad(yaw: number): number {
  let a = yaw;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

export function forwardVectorXZ(yawRad: number): { fx: number; fz: number } {
  return { fx: -Math.sin(yawRad), fz: -Math.cos(yawRad) };
}

export function rightVectorXZ(yawRad: number): { rx: number; rz: number } {
  return { rx: Math.cos(yawRad), rz: -Math.sin(yawRad) };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function getBlockNominalSlopeRatio(
  block: Pick<TrackBlock, 'type' | 'connector'>
): number {
  if (block.type === 'connector' || block.type === 'bump') return 0;
  const entry = BLOCK_CATALOG[block.type];
  if (entry.elevationGainM === 0 || entry.lengthM <= 0) return 0;
  return entry.elevationGainM / entry.lengthM;
}

/**
 * C1-smooth ramp profile with constant linear slope along its body and gentle
 * vertical easing ONLY where longitudinal slope changes relative to adjacent blocks.
 * When chained between matching ramps (entrySlopeRatio === exitSlopeRatio === rise/len),
 * dy/du is strictly constant everywhere with zero flat plateau at the joint.
 */
export function evalJoinedRampProfile(
  u: number,
  lengthM: number,
  riseM: number,
  entrySlopeRatio: number = 0,
  exitSlopeRatio: number = 0
): { y: number; dydu: number } {
  const uc = Math.max(0, Math.min(1, u));
  if (Math.abs(riseM) < 1e-6) return { y: 0, dydu: 0 };

  const b = 0.14;
  const m0 = entrySlopeRatio * lengthM;
  const m1 = exitSlopeRatio * lengthM;
  const sMid = (riseM - 0.5 * b * (m0 + m1)) / (1 - b);

  if (uc < b) {
    const t = uc / b;
    return {
      y: m0 * uc + ((sMid - m0) * uc * uc) / (2 * b),
      dydu: m0 + (sMid - m0) * t,
    };
  }
  const yAtB = 0.5 * (m0 + sMid) * b;
  if (uc <= 1 - b) {
    return {
      y: yAtB + sMid * (uc - b),
      dydu: sMid,
    };
  }
  const v = 1 - uc;
  const t = v / b;
  return {
    y: riseM - (m1 * v + ((sMid - m1) * v * v) / (2 * b)),
    dydu: m1 + (sMid - m1) * t,
  };
}

/**
 * C1-smooth standalone ramp height & slope with gentle vertical transition curves
 * (dh/du = 0 at u = 0 and u = 1) so low splitters never scrape at ramp entry/exit.
 */
export function evalSmoothRampProfile(
  u: number,
  riseM: number
): { y: number; dydu: number } {
  return evalJoinedRampProfile(u, 20, riseM, 0, 0);
}

/**
 * Smooth trapezoidal road half-width transition across the first meters of a block
 * when the preceding connected block has a different roadWidthM.
 */
export function getBlockHalfWidthAtU(
  u: number,
  totalLengthM: number,
  entryWidthM: RoadWidthOption,
  exitWidthM: RoadWidthOption
): { halfW: number; dHalfWdu: number } {
  const entryHalf = entryWidthM * 0.5;
  const exitHalf = exitWidthM * 0.5;
  if (entryWidthM === exitWidthM) {
    return { halfW: exitHalf, dHalfWdu: 0 };
  }
  const taperLenM = Math.min(10, Math.max(4, totalLengthM * 0.45));
  const taperU = Math.min(1, taperLenM / Math.max(1, totalLengthM));
  if (u >= taperU) {
    return { halfW: exitHalf, dHalfWdu: 0 };
  }
  const s = Math.max(0, u / taperU);
  // Smooth trapezoidal C1 ramp
  const smooth = s * s * (3 - 2 * s);
  const dsdu = 1 / taperU;
  const dSmoothds = 6 * s * (1 - s);
  return {
    halfW: entryHalf + (exitHalf - entryHalf) * smooth,
    dHalfWdu: (exitHalf - entryHalf) * dSmoothds * dsdu,
  };
}

export interface LocalCenterlineSample {
  x: number;
  y: number;
  z: number;
  /** Unit horizontal forward vector */
  tx: number;
  tz: number;
  /** Unit horizontal right-hand vector (-tz, tx) */
  rx: number;
  rz: number;
  /** Total local yaw delta from entry at u */
  yawDeltaRad: number;
  /** Lateral banking tilt in radians (positive tilts normal left / raises right edge) */
  bankRad: number;
  /** Local road half-width at u */
  halfW: number;
  dHalfWdu: number;
  dydu: number;
  totalLenM: number;
}

export function getBlockTotalLengthM(
  block: Pick<TrackBlock, 'type' | 'connector'>
): number {
  if (block.type === 'connector' && block.connector) {
    const d = Math.hypot(block.connector.endLocalX, block.connector.endLocalZ);
    return Math.max(8, d * 1.12);
  }
  return BLOCK_CATALOG[block.type].lengthM;
}

function evalHermiteXZ(
  u: number,
  c: ConnectorSpec
): { x: number; z: number; dxdt: number; dzdt: number } {
  const t = Math.max(0, Math.min(1, u));
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const dh00 = 6 * t2 - 6 * t;
  const dh10 = 3 * t2 - 4 * t + 1;
  const dh01 = -6 * t2 + 6 * t;
  const dh11 = 3 * t2 - 2 * t;

  const m0x = 0;
  const m0z = -c.handleInM;
  const endFwd = forwardVectorXZ(c.endYawDeltaRad);
  const m1x = endFwd.fx * c.handleOutM;
  const m1z = endFwd.fz * c.handleOutM;

  return {
    x: h00 * 0 + h10 * m0x + h01 * c.endLocalX + h11 * m1x,
    z: h00 * 0 + h10 * m0z + h01 * c.endLocalZ + h11 * m1z,
    dxdt: dh00 * 0 + dh10 * m0x + dh01 * c.endLocalX + dh11 * m1x,
    dzdt: dh00 * 0 + dh10 * m0z + dh01 * c.endLocalZ + dh11 * m1z,
  };
}

/**
 * Evaluates exact block-local centerline point, tangent, right normal, banking, and width
 * where Entry Port sits at (0, 0, 0) heading -Z (yaw = 0).
 */
export function evalLocalCenterline(
  block: Pick<
    TrackBlock,
    'type' | 'mirror' | 'roadWidthM' | 'entryWidthM' | 'entrySlopeRatio' | 'exitSlopeRatio' | 'connector'
  >,
  u: number
): LocalCenterlineSample {
  const uc = Math.max(0, Math.min(1, u));
  const entry = BLOCK_CATALOG[block.type];
  const exitWidthM = block.roadWidthM;
  const entryWidthM = block.entryWidthM ?? exitWidthM;
  const totalLenM = getBlockTotalLengthM(block);
  const { halfW, dHalfWdu } = getBlockHalfWidthAtU(
    uc,
    totalLenM,
    entryWidthM,
    exitWidthM
  );

  // 1. Connector spline (supports optional C1 vertical slope tangents for chained free-drawn hills/bridges)
  if (block.type === 'connector' && block.connector) {
    const c = block.connector;
    const h = evalHermiteXZ(uc, c);
    const len = Math.max(1e-5, Math.hypot(h.dxdt, h.dzdt));
    const tx = h.dxdt / len;
    const tz = h.dzdt / len;
    const s2 = uc * uc;
    const s3 = s2 * uc;
    const m0y = (c.entrySlopeRatio ?? 0) * c.handleInM;
    const m1y = (c.exitSlopeRatio ?? 0) * c.handleOutM;
    const y =
      m0y === 0 && m1y === 0
        ? c.endLocalY * (3 * s2 - 2 * s3)
        : (s3 - 2 * s2 + uc) * m0y +
          (-2 * s3 + 3 * s2) * c.endLocalY +
          (s3 - s2) * m1y;
    const dydu =
      m0y === 0 && m1y === 0
        ? c.endLocalY * (6 * uc * (1 - uc))
        : (3 * s2 - 4 * uc + 1) * m0y +
          (-6 * s2 + 6 * uc) * c.endLocalY +
          (3 * s2 - 2 * uc) * m1y;
    const yawDeltaRad = Math.atan2(-tx, -tz);
    return {
      x: h.x,
      y,
      z: h.z,
      tx,
      tz,
      rx: -tz,
      rz: tx,
      yawDeltaRad,
      bankRad: 0,
      halfW,
      dHalfWdu,
      dydu,
      totalLenM,
    };
  }

  // 2. Constant-radius Circular Arc Curves
  if (entry.curveAngleDeg > 0 && entry.radiusM > 0) {
    const alpha = (entry.curveAngleDeg * Math.PI) / 180;
    const R = entry.radiusM;
    const turnSign = block.mirror ? -1 : 1; // +1 Right (+X), -1 Left (-X)

    let x = 0;
    let z = 0;
    let tx = 0;
    let tz = -1;
    let yawDeltaRad = 0;

    if (turnSign > 0) {
      const th = Math.PI + uc * alpha;
      x = R + R * Math.cos(th);
      z = R * Math.sin(th);
      tx = -Math.sin(th);
      tz = Math.cos(th);
      yawDeltaRad = -uc * alpha;
    } else {
      const th = -uc * alpha;
      x = -R + R * Math.cos(th);
      z = R * Math.sin(th);
      tx = Math.sin(th);
      tz = -Math.cos(th);
      yawDeltaRad = uc * alpha;
    }

    let bankRad = 0;
    let y = 0;
    let dydu = 0;
    if (entry.bankDeg > 0) {
      const maxBankRad = (entry.bankDeg * Math.PI) / 180;
      const sIn = smoothstep(0, 0.22, uc);
      const sOut = 1 - smoothstep(0.78, 1.0, uc);
      const shape = sIn * sOut;
      const bankAbs = maxBankRad * shape;
      // Right turn (+1): outer edge is LEFT (w < 0), so bankSign = -1 raises left edge.
      // Left turn (-1): outer edge is RIGHT (w > 0), so bankSign = +1 raises right edge.
      const bankSign = turnSign > 0 ? -1 : 1;
      bankRad = bankSign * bankAbs;

      // Lift centerline smoothly by halfW_max * sin(|bank|) so inner edge never clips under y=0!
      const maxHalf = Math.max(entryWidthM, exitWidthM) * 0.5;
      y = Math.sin(bankAbs) * maxHalf;

      // Numerical derivative for clean dydu across smoothstep ramps
      const eps = 1e-4;
      const u2 = Math.min(1, uc + eps);
      const u1 = Math.max(0, uc - eps);
      const b2 =
        maxBankRad * smoothstep(0, 0.22, u2) * (1 - smoothstep(0.78, 1.0, u2));
      const b1 =
        maxBankRad * smoothstep(0, 0.22, u1) * (1 - smoothstep(0.78, 1.0, u1));
      dydu = ((Math.sin(b2) - Math.sin(b1)) * maxHalf) / Math.max(1e-5, u2 - u1);
    }

    return {
      x,
      y,
      z,
      tx,
      tz,
      rx: -tz,
      rz: tx,
      yawDeltaRad,
      bankRad,
      halfW,
      dHalfWdu,
      dydu,
      totalLenM,
    };
  }

  // 3. Chicane S (mirrorable S-bend)
  if (block.type === 'chicane_s') {
    const forwardLen = 36;
    const shift = (block.mirror ? -1 : 1) * 11;
    const x = shift * 0.5 * (1 - Math.cos(Math.PI * uc));
    const z = -forwardLen * uc;
    const dxdu = shift * 0.5 * Math.PI * Math.sin(Math.PI * uc);
    const dzdu = -forwardLen;
    const len = Math.hypot(dxdu, dzdu);
    const tx = dxdu / len;
    const tz = dzdu / len;
    return {
      x,
      y: 0,
      z,
      tx,
      tz,
      rx: -tz,
      rz: tx,
      yawDeltaRad: Math.atan2(-tx, -tz),
      bankRad: 0,
      halfW,
      dHalfWdu,
      dydu: 0,
      totalLenM,
    };
  }

  // 4. Straight / Ramps / Bump
  const z = -entry.lengthM * uc;
  let y = 0;
  let dydu = 0;
  if (block.type === 'bump') {
    const s1 = Math.sin(Math.PI * uc);
    const s2 = Math.sin(2 * Math.PI * uc);
    y = 0.52 * s2 * s2 + 0.12 * s1 * s1;
    dydu =
      1.04 * Math.PI * Math.sin(4 * Math.PI * uc) +
      0.12 * Math.PI * Math.sin(2 * Math.PI * uc);
  } else if (entry.elevationGainM !== 0) {
    const prof = evalJoinedRampProfile(
      uc,
      entry.lengthM,
      entry.elevationGainM,
      block.entrySlopeRatio ?? 0,
      block.exitSlopeRatio ?? 0
    );
    y = prof.y;
    dydu = prof.dydu;
  }

  return {
    x: 0,
    y,
    z,
    tx: 0,
    tz: -1,
    rx: 1,
    rz: 0,
    yawDeltaRad: 0,
    bankRad: 0,
    halfW,
    dHalfWdu,
    dydu,
    totalLenM,
  };
}

export function localPointToWorld(
  block: Pick<TrackBlock, 'entryX' | 'entryY' | 'entryZ' | 'entryYawRad'>,
  lx: number,
  ly: number,
  lz: number
): { wx: number; wy: number; wz: number } {
  const cos = Math.cos(block.entryYawRad);
  const sin = Math.sin(block.entryYawRad);
  return {
    wx: block.entryX + lx * cos + lz * sin,
    wy: block.entryY + ly,
    wz: block.entryZ - lx * sin + lz * cos,
  };
}

export function worldPointToLocalXZ(
  block: Pick<TrackBlock, 'entryX' | 'entryZ' | 'entryYawRad'>,
  wx: number,
  wz: number
): { lx: number; lz: number } {
  const dx = wx - block.entryX;
  const dz = wz - block.entryZ;
  const cos = Math.cos(block.entryYawRad);
  const sin = Math.sin(block.entryYawRad);
  return {
    lx: dx * cos - dz * sin,
    lz: dx * sin + dz * cos,
  };
}

export function getBlockPorts(block: TrackBlock): {
  entry: TrackPort;
  exit: TrackPort;
} {
  const exitLocal = evalLocalCenterline(block, 1);
  const exitWorld = localPointToWorld(block, exitLocal.x, exitLocal.y, exitLocal.z);
  const entryWidthM = block.entryWidthM ?? block.roadWidthM;
  return {
    entry: {
      blockId: block.id,
      kind: 'entry',
      x: block.entryX,
      y: block.entryY,
      z: block.entryZ,
      yawRad: normalizeYawRad(block.entryYawRad),
      widthM: entryWidthM,
    },
    exit: {
      blockId: block.id,
      kind: 'exit',
      x: exitWorld.wx,
      y: clampTrackElevationM(exitWorld.wy),
      z: exitWorld.wz,
      yawRad: normalizeYawRad(block.entryYawRad + exitLocal.yawDeltaRad),
      widthM: block.roadWidthM,
    },
  };
}

/**
 * Computes exact Entry transform needed so a candidate block attaches cleanly
 * either by its Entry to a target Exit port, or by its Exit to a target Entry port.
 */
export function computeSnappedPlacement(
  targetPort: TrackPort,
  candidateSpec: Pick<TrackBlock, 'type' | 'mirror' | 'roadWidthM' | 'connector'>
): {
  entryX: number;
  entryY: number;
  entryZ: number;
  entryYawRad: number;
  entryWidthM: RoadWidthOption;
} {
  if (targetPort.kind === 'exit') {
    return {
      entryX: targetPort.x,
      entryY: clampTrackElevationM(targetPort.y),
      entryZ: targetPort.z,
      entryYawRad: normalizeYawRad(targetPort.yawRad),
      entryWidthM: targetPort.widthM,
    };
  }

  // Reverse snap: attach candidate's Exit onto targetPort (which is an open Entry)
  const exitLocal = evalLocalCenterline(
    {
      ...candidateSpec,
      entryWidthM: candidateSpec.roadWidthM,
    },
    1
  );
  const entryYawRad = normalizeYawRad(targetPort.yawRad - exitLocal.yawDeltaRad);
  const cos = Math.cos(entryYawRad);
  const sin = Math.sin(entryYawRad);
  const offX = exitLocal.x * cos + exitLocal.z * sin;
  const offZ = -exitLocal.x * sin + exitLocal.z * cos;

  return {
    entryX: targetPort.x - offX,
    entryY: clampTrackElevationM(targetPort.y - exitLocal.y),
    entryZ: targetPort.z - offZ,
    entryYawRad,
    entryWidthM: candidateSpec.roadWidthM,
  };
}

function anglesClose(a: number, b: number, tol = 0.16): boolean {
  return Math.abs(normalizeYawRad(a - b)) <= tol;
}

function portsConnected(exit: TrackPort, entry: TrackPort): boolean {
  const distXZ = Math.hypot(exit.x - entry.x, exit.z - entry.z);
  const distY = Math.abs(exit.y - entry.y);
  return distXZ <= 0.55 && distY <= 0.35 && anglesClose(exit.yawRad, entry.yawRad);
}

export function getOpenTrackPorts(blocks: TrackBlock[]): OpenTrackPorts {
  const allEntries: TrackPort[] = [];
  const allExits: TrackPort[] = [];
  for (const b of blocks) {
    const p = getBlockPorts(b);
    allEntries.push(p.entry);
    allExits.push(p.exit);
  }

  const openExits = allExits.filter(
    (ex) => !allEntries.some((en) => en.blockId !== ex.blockId && portsConnected(ex, en))
  );
  const openEntries = allEntries.filter(
    (en) => !allExits.some((ex) => ex.blockId !== en.blockId && portsConnected(ex, en))
  );

  return { openExits, openEntries, allExits, allEntries };
}

/**
 * Reconciles every block's incoming entryWidthM and longitudinal entry/exit slope ratios
 * from its snapped neighbor blocks so width tapers and chained ramps stay C1 continuous.
 */
export function reconcileTrackPortConnections(blocks: TrackBlock[]): TrackBlock[] {
  const ports = blocks.map((b) => getBlockPorts(b));
  const nomSlopes = blocks.map((b) => getBlockNominalSlopeRatio(b));
  return blocks.map((b, i) => {
    const myEntry = ports[i].entry;
    const myExit = ports[i].exit;
    const mySlope = nomSlopes[i];
    let incomingWidth: RoadWidthOption = b.roadWidthM;
    let entrySlopeRatio = 0;
    let exitSlopeRatio = 0;

    for (let j = 0; j < blocks.length; j++) {
      if (i === j) continue;
      if (portsConnected(ports[j].exit, myEntry)) {
        incomingWidth = ports[j].exit.widthM;
        const prevSlope = nomSlopes[j];
        entrySlopeRatio =
          mySlope !== 0 && prevSlope !== 0 ? 0.5 * (prevSlope + mySlope) : 0;
        break;
      }
    }

    for (let k = 0; k < blocks.length; k++) {
      if (i === k) continue;
      if (portsConnected(myExit, ports[k].entry)) {
        const nextSlope = nomSlopes[k];
        exitSlopeRatio =
          mySlope !== 0 && nextSlope !== 0 ? 0.5 * (mySlope + nextSlope) : 0;
        break;
      }
    }

    if (
      b.entryWidthM === incomingWidth &&
      (b.entrySlopeRatio ?? 0) === entrySlopeRatio &&
      (b.exitSlopeRatio ?? 0) === exitSlopeRatio
    ) {
      return b;
    }
    return {
      ...b,
      entryWidthM: incomingWidth,
      entrySlopeRatio,
      exitSlopeRatio,
    };
  });
}

// ---------- Cached Polyline & World Bounding Box for Fast 240Hz Evaluation ----------

interface CachedSplineNode {
  u: number;
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  bankRad: number;
  halfW: number;
}

interface BlockEvalCache {
  type: BlockType;
  entryX: number;
  entryY: number;
  entryZ: number;
  entryYawRad: number;
  mirror: boolean;
  roadWidthM: number;
  entryWidthM: number;
  entrySlopeRatio: number;
  exitSlopeRatio: number;
  cEndLocalX: number;
  cEndLocalY: number;
  cEndLocalZ: number;
  cEndYawDeltaRad: number;
  cHandleInM: number;
  cHandleOutM: number;
  cEntrySlopeRatio: number;
  cExitSlopeRatio: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  nodes: CachedSplineNode[] | null;
}

const evalCacheMap = new WeakMap<TrackBlock, BlockEvalCache>();

function getOrBuildBlockCache(block: TrackBlock): BlockEvalCache {
  const c = block.connector;
  const entryWidthM = block.entryWidthM ?? block.roadWidthM;
  const entrySlopeRatio = block.entrySlopeRatio ?? 0;
  const exitSlopeRatio = block.exitSlopeRatio ?? 0;
  const cEndLocalX = c ? c.endLocalX : 0;
  const cEndLocalY = c ? c.endLocalY : 0;
  const cEndLocalZ = c ? c.endLocalZ : 0;
  const cEndYawDeltaRad = c ? c.endYawDeltaRad : 0;
  const cHandleInM = c ? c.handleInM : 0;
  const cHandleOutM = c ? c.handleOutM : 0;
  const cEntrySlopeRatio = c ? (c.entrySlopeRatio ?? 0) : 0;
  const cExitSlopeRatio = c ? (c.exitSlopeRatio ?? 0) : 0;

  const existing = evalCacheMap.get(block);
  if (
    existing &&
    existing.type === block.type &&
    existing.entryX === block.entryX &&
    existing.entryY === block.entryY &&
    existing.entryZ === block.entryZ &&
    existing.entryYawRad === block.entryYawRad &&
    existing.mirror === block.mirror &&
    existing.roadWidthM === block.roadWidthM &&
    existing.entryWidthM === entryWidthM &&
    existing.entrySlopeRatio === entrySlopeRatio &&
    existing.exitSlopeRatio === exitSlopeRatio &&
    existing.cEndLocalX === cEndLocalX &&
    existing.cEndLocalY === cEndLocalY &&
    existing.cEndLocalZ === cEndLocalZ &&
    existing.cEndYawDeltaRad === cEndYawDeltaRad &&
    existing.cHandleInM === cHandleInM &&
    existing.cHandleOutM === cHandleOutM &&
    existing.cEntrySlopeRatio === cEntrySlopeRatio &&
    existing.cExitSlopeRatio === cExitSlopeRatio
  ) {
    return existing;
  }

  const samplesCount =
    block.type === 'connector' ? 36 : block.type === 'chicane_s' ? 28 : 16;
  const needsNodes = block.type === 'connector' || block.type === 'chicane_s';
  const nodes: CachedSplineNode[] | null = needsNodes ? [] : null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i <= samplesCount; i++) {
    const u = i / samplesCount;
    const s = evalLocalCenterline(block, u);
    const padW = s.halfW + 5.6;
    const wCenter = localPointToWorld(block, s.x, s.y, s.z);

    if (nodes) {
      nodes.push({
        u,
        x: s.x,
        y: s.y,
        z: s.z,
        tx: s.tx,
        tz: s.tz,
        rx: s.rx,
        rz: s.rz,
        bankRad: s.bankRad,
        halfW: s.halfW,
      });
    }

    minX = Math.min(minX, wCenter.wx - padW);
    maxX = Math.max(maxX, wCenter.wx + padW);
    minZ = Math.min(minZ, wCenter.wz - padW);
    maxZ = Math.max(maxZ, wCenter.wz + padW);
    const bankLift = Math.abs(Math.sin(s.bankRad)) * s.halfW;
    minY = Math.min(minY, wCenter.wy - bankLift - 1.0);
    maxY = Math.max(maxY, wCenter.wy + bankLift + 2.0);
  }

  const cache: BlockEvalCache = {
    type: block.type,
    entryX: block.entryX,
    entryY: block.entryY,
    entryZ: block.entryZ,
    entryYawRad: block.entryYawRad,
    mirror: block.mirror,
    roadWidthM: block.roadWidthM,
    entryWidthM,
    entrySlopeRatio,
    exitSlopeRatio,
    cEndLocalX,
    cEndLocalY,
    cEndLocalZ,
    cEndYawDeltaRad,
    cHandleInM,
    cHandleOutM,
    cEntrySlopeRatio,
    cExitSlopeRatio,
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    nodes,
  };
  evalCacheMap.set(block, cache);
  return cache;
}

const BLOCK_GRID_CELL_M = 32;
const BLOCK_GRID_PAD_M = 14; // covers ROAD_ANTI_CLIP_MARGIN_M (13.5m)

interface TrackBlockSpatialGrid {
  length: number;
  firstRef: TrackBlock | undefined;
  lastRef: TrackBlock | undefined;
  cells: Map<number, number[]>;
}

const trackBlockGridCache = new WeakMap<TrackBlock[], TrackBlockSpatialGrid>();

function blockGridCellKey(cx: number, cz: number): number {
  return (cx + 2048) * 4096 + (cz + 2048);
}

function getTrackBlockSpatialGrid(blocks: TrackBlock[]): TrackBlockSpatialGrid {
  const cached = trackBlockGridCache.get(blocks);
  if (
    cached &&
    cached.length === blocks.length &&
    cached.firstRef === blocks[0] &&
    cached.lastRef === blocks[blocks.length - 1]
  ) {
    return cached;
  }

  const cells = new Map<number, number[]>();
  for (let i = 0; i < blocks.length; i++) {
    const bc = getOrBuildBlockCache(blocks[i]);
    const minCx = Math.floor((bc.minX - BLOCK_GRID_PAD_M) / BLOCK_GRID_CELL_M);
    const maxCx = Math.floor((bc.maxX + BLOCK_GRID_PAD_M) / BLOCK_GRID_CELL_M);
    const minCz = Math.floor((bc.minZ - BLOCK_GRID_PAD_M) / BLOCK_GRID_CELL_M);
    const maxCz = Math.floor((bc.maxZ + BLOCK_GRID_PAD_M) / BLOCK_GRID_CELL_M);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = blockGridCellKey(cx, cz);
        let list = cells.get(key);
        if (!list) {
          list = [];
          cells.set(key, list);
        }
        list.push(i);
      }
    }
  }

  const grid: TrackBlockSpatialGrid = {
    length: blocks.length,
    firstRef: blocks[0],
    lastRef: blocks[blocks.length - 1],
    cells,
  };
  trackBlockGridCache.set(blocks, grid);
  return grid;
}

interface SceneryReliefIndex {
  length: number;
  allReliefs: TrackSceneryItem[];
  mountainRocks: TrackSceneryItem[];
}

const sceneryReliefCache = new WeakMap<TrackSceneryItem[], SceneryReliefIndex>();

function getSceneryReliefIndex(scenery: TrackSceneryItem[] | undefined): SceneryReliefIndex | null {
  if (!scenery || scenery.length === 0) return null;
  const cached = sceneryReliefCache.get(scenery);
  if (cached && cached.length === scenery.length) return cached;
  const allReliefs: TrackSceneryItem[] = [];
  const mountainRocks: TrackSceneryItem[] = [];
  for (let i = 0; i < scenery.length; i++) {
    const item = scenery[i];
    if (item.type === 'hill_gentle') {
      allReliefs.push(item);
    } else if (item.type === 'mountain_rock') {
      allReliefs.push(item);
      mountainRocks.push(item);
    }
  }
  const idx: SceneryReliefIndex = {
    length: scenery.length,
    allReliefs,
    mountainRocks,
  };
  sceneryReliefCache.set(scenery, idx);
  return idx;
}

export interface LocalBlockSample {
  insideCell: boolean;
  onRoad: boolean;
  /** World-space Y height of road/surface deck at (lx, lz) */
  height: number;
  /** Local gradient dh/dlx, dh/dlz */
  slopeLocalX: number;
  slopeLocalZ: number;
  /** Signed distance inside road edge (> 0 means inside road, 0 = edge, < 0 = outside road) */
  signedRoadMargin: number;
  /** Outward local unit vector away from road centerline */
  outwardLocalX: number;
  outwardLocalZ: number;
  isUndulating: boolean;
  /** Exact world normal for slopes & banking */
  worldNormalX: number;
  worldNormalY: number;
  worldNormalZ: number;
}

function projectPointOntoBlockLocal(
  block: TrackBlock,
  cache: BlockEvalCache,
  lx: number,
  lz: number
): { u: number; w: number; insideSpan: boolean; endOverrunM: number } {
  const entry = BLOCK_CATALOG[block.type];

  // 1. Curve circular arc (O(1) analytic)
  if (entry.curveAngleDeg > 0 && entry.radiusM > 0) {
    const alpha = (entry.curveAngleDeg * Math.PI) / 180;
    const R = entry.radiusM;
    const turnSign = block.mirror ? -1 : 1;

    if (turnSign > 0) {
      const dx = lx - R;
      const dz = lz;
      const r = Math.hypot(dx, dz);
      const ang = Math.atan2(dz, dx);
      const midTh = Math.PI + alpha * 0.5;
      const deltaFromMid = normalizeYawRad(ang - midTh);
      const rel = deltaFromMid + alpha * 0.5;
      const u = rel / alpha;
      const w = R - r;
      const uPad = 0.04 / Math.max(0.2, alpha);
      const uClamped = Math.max(0, Math.min(1, u));
      const endOverrunM = u < 0 ? -u * alpha * R : u > 1 ? (u - 1) * alpha * R : 0;
      return {
        u: uClamped,
        w,
        insideSpan: u >= -uPad && u <= 1 + uPad,
        endOverrunM,
      };
    } else {
      const dx = lx + R;
      const dz = lz;
      const r = Math.hypot(dx, dz);
      const ang = Math.atan2(dz, dx);
      const midTh = -alpha * 0.5;
      const deltaFromMid = normalizeYawRad(ang - midTh);
      const rel = -deltaFromMid + alpha * 0.5;
      const u = rel / alpha;
      const w = r - R;
      const uPad = 0.04 / Math.max(0.2, alpha);
      const uClamped = Math.max(0, Math.min(1, u));
      const endOverrunM = u < 0 ? -u * alpha * R : u > 1 ? (u - 1) * alpha * R : 0;
      return {
        u: uClamped,
        w,
        insideSpan: u >= -uPad && u <= 1 + uPad,
        endOverrunM,
      };
    }
  }

  // 2. Polyline projection for chicane_s & connector splines
  if (cache.nodes && cache.nodes.length >= 2) {
    const nodes = cache.nodes;
    let bestU = 0;
    let bestDistSq = Infinity;
    let bestW = 0;

    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + abz * abz;
      const t =
        abLenSq > 1e-8
          ? Math.max(0, Math.min(1, ((lx - a.x) * abx + (lz - a.z) * abz) / abLenSq))
          : 0;
      const px = a.x + abx * t;
      const pz = a.z + abz * t;
      const dSq = (lx - px) * (lx - px) + (lz - pz) * (lz - pz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestU = a.u + (b.u - a.u) * t;
        const rx = a.rx + (b.rx - a.rx) * t;
        const rz = a.rz + (b.rz - a.rz) * t;
        const rLen = Math.hypot(rx, rz) || 1;
        bestW = ((lx - px) * rx + (lz - pz) * rz) / rLen;
      }
    }

    // Reject beyond open ends unless inside longitudinal cap margin
    const endMargin = 0.25;
    let insideSpan = true;
    let endOverrunM = 0;
    if (bestU <= 1e-4) {
      const n0 = nodes[0];
      const along = (lx - n0.x) * n0.tx + (lz - n0.z) * n0.tz;
      if (along < 0) endOverrunM = -along;
      if (along < -endMargin) insideSpan = false;
    } else if (bestU >= 1 - 1e-4) {
      const n1 = nodes[nodes.length - 1];
      const along = (lx - n1.x) * n1.tx + (lz - n1.z) * n1.tz;
      if (along > 0) endOverrunM = along;
      if (along > endMargin) insideSpan = false;
    }
    return { u: bestU, w: bestW, insideSpan, endOverrunM };
  }

  // 3. Straight / Ramps / Bump (O(1))
  const L = entry.lengthM;
  const u = -lz / L;
  const uPad = 0.05 / L;
  const endOverrunM = u < 0 ? -u * L : u > 1 ? (u - 1) * L : 0;
  return {
    u: Math.max(0, Math.min(1, u)),
    w: lx,
    insideSpan: u >= -uPad && u <= 1 + uPad,
    endOverrunM,
  };
}

export function evaluateTrackBlockAtWorld(
  block: TrackBlock,
  wx: number,
  wz: number
): LocalBlockSample {
  const cache = getOrBuildBlockCache(block);
  if (wx < cache.minX || wx > cache.maxX || wz < cache.minZ || wz > cache.maxZ) {
    return {
      insideCell: false,
      onRoad: false,
      height: block.entryY,
      slopeLocalX: 0,
      slopeLocalZ: 0,
      signedRoadMargin: -999,
      outwardLocalX: 0,
      outwardLocalZ: 0,
      isUndulating: false,
      worldNormalX: 0,
      worldNormalY: 1,
      worldNormalZ: 0,
    };
  }

  const { lx, lz } = worldPointToLocalXZ(block, wx, wz);
  const proj = projectPointOntoBlockLocal(block, cache, lx, lz);
  const maxHalf = Math.max(block.roadWidthM, block.entryWidthM ?? block.roadWidthM) * 0.5;
  if (!proj.insideSpan || Math.abs(proj.w) > maxHalf + 3.4) {
    return {
      insideCell: false,
      onRoad: false,
      height: block.entryY,
      slopeLocalX: 0,
      slopeLocalZ: 0,
      signedRoadMargin: -999,
      outwardLocalX: 0,
      outwardLocalZ: 0,
      isUndulating: false,
      worldNormalX: 0,
      worldNormalY: 1,
      worldNormalZ: 0,
    };
  }

  const c = evalLocalCenterline(block, proj.u);
  const signedMargin = c.halfW - Math.abs(proj.w);
  const onRoad = signedMargin >= 0;

  const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
  const localY = c.y + proj.w * tanBank;
  const worldHeight = block.entryY + localY;

  // Compute exact 3D surface normal via cross(dS/dw, dS/du)
  // dS/dw = (c.rx, tanBank, c.rz)
  // dS/du = (c.tx * c.totalLenM, c.dydu, c.tz * c.totalLenM)
  const dSwX = c.rx;
  const dSwY = tanBank;
  const dSwZ = c.rz;
  const dSuX = c.tx * c.totalLenM;
  const dSuY = c.dydu;
  const dSuZ = c.tz * c.totalLenM;

  let lnx = dSwY * dSuZ - dSwZ * dSuY;
  let lny = dSwZ * dSuX - dSwX * dSuZ;
  let lnz = dSwX * dSuY - dSwY * dSuX;
  const nLen = Math.hypot(lnx, lny, lnz) || 1;
  lnx /= nLen;
  lny /= nLen;
  lnz /= nLen;
  if (lny < 0) {
    lnx = -lnx;
    lny = -lny;
    lnz = -lnz;
  }

  const cos = Math.cos(block.entryYawRad);
  const sin = Math.sin(block.entryYawRad);
  const wnx = lnx * cos + lnz * sin;
  const wnz = -lnx * sin + lnz * cos;

  const sideSign = proj.w >= 0 ? 1 : -1;
  // Outward vector includes trapezoidal edge taper slope
  const taperRatio = -(c.dHalfWdu / Math.max(1, c.totalLenM));
  let outLX = sideSign * c.rx + taperRatio * c.tx;
  let outLZ = sideSign * c.rz + taperRatio * c.tz;
  const outLen = Math.hypot(outLX, outLZ) || 1;
  outLX /= outLen;
  outLZ /= outLen;

  const entry = BLOCK_CATALOG[block.type];
  const isUndulating =
    entry.elevationGainM !== 0 ||
    block.type === 'bump' ||
    Math.abs(c.bankRad) > 0.01 ||
    (block.type === 'connector' && Math.abs(block.connector?.endLocalY ?? 0) > 0.05);

  return {
    insideCell: true,
    onRoad,
    height: worldHeight,
    slopeLocalX: -lnx / Math.max(0.1, lny),
    slopeLocalZ: -lnz / Math.max(0.1, lny),
    signedRoadMargin: signedMargin,
    outwardLocalX: outLX,
    outwardLocalZ: outLZ,
    isUndulating,
    worldNormalX: wnx,
    worldNormalY: lny,
    worldNormalZ: wnz,
  };
}

export function getTrackSpawnPoint(track: CustomTrack): {
  x: number;
  y: number;
  z: number;
  yawRad: number;
} {
  const startBlock =
    track.blocks.find((b) => b.type === 'start' || b.isStart) ?? track.blocks[0];
  if (!startBlock) {
    return { x: 0, y: 0, z: 0, yawRad: 0 };
  }
  const mid = evalLocalCenterline(startBlock, 0.5);
  const w = localPointToWorld(startBlock, mid.x, mid.y, mid.z);
  return {
    x: w.wx,
    y: w.wy,
    z: w.wz,
    yawRad: normalizeYawRad(startBlock.entryYawRad + mid.yawDeltaRad),
  };
}

export function getBlockSurfaceSpec(block: TrackBlock): SurfaceSpec {
  return getSurfaceSpec(block.surfaceType, block.surfaceLevel);
}

// ---------- Scenery, Bridge Pier Colliders, Terrain Hills & Water Zones ----------

export const PINE_GROVE_OFFSETS: ReadonlyArray<{ lx: number; lz: number; scale: number }> = [
  { lx: 0, lz: 0, scale: 1.05 },
  { lx: -3.2, lz: -2.4, scale: 0.88 },
  { lx: 3.1, lz: -2.1, scale: 0.94 },
  { lx: -2.8, lz: 2.9, scale: 0.82 },
  { lx: 2.7, lz: 2.6, scale: 1.0 },
  { lx: 0.4, lz: -4.4, scale: 0.78 },
];

export interface SolidCircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  tag: 'pier' | 'tree' | 'rock' | 'lamp';
}

export interface SolidBoxCollider {
  kind: 'box';
  x: number;
  z: number;
  cosYaw: number;
  sinYaw: number;
  halfW: number;
  halfD: number;
  minY?: number;
  maxY: number;
  tag: 'building';
}

export type SolidCollider = SolidCircleCollider | SolidBoxCollider;

export interface TerrainReliefZone {
  item: TrackSceneryItem;
  radiusM: number;
  heightM: number;
  isMountain: boolean;
}

export interface WaterZone {
  kind: 'pond' | 'river' | 'biome_river' | 'coastal_sea';
  x: number;
  z: number;
  cosYaw: number;
  sinYaw: number;
  radiusX: number;
  radiusZ: number;
  depthM: number;
}

interface TrackWorldCache {
  sig: string;
  colliders: SolidCollider[];
  reliefs: TerrainReliefZone[];
  waterZones: WaterZone[];
}

const trackWorldCacheMap = new WeakMap<CustomTrack, TrackWorldCache>();

export const BIOME_RIVER_CENTER_X = -152;
export const COASTAL_ISLAND_SHORE_M = 445;

export function getBiomeRiverCenterXAtZ(wz: number): number {
  return BIOME_RIVER_CENTER_X + Math.sin(wz * 0.018) * 24 + Math.cos(wz * 0.008) * 12;
}

/**
 * Deterministic C-infinity smooth undulating terrain heightfield in world meters.
 * Flat ('flat') always returns 0m for 100% compatibility with legacy tracks.
 */
export function evalProceduralTerrainAt(
  profile: TrackTerrainProfile | undefined,
  seedRaw: number | undefined,
  biome: TrackBiome | undefined,
  wx: number,
  wz: number
): number {
  if (!profile || profile === 'flat') return 0;
  const seed = sanitizeTerrainSeed(seedRaw);
  const s = seed * 0.7319;

  const k1 =
    profile === 'rolling_hills'
      ? 0.0155
      : profile === 'valleys_bumps'
        ? 0.019
        : 0.022;
  const p1 = Math.sin(wx * k1 * 0.86 + wz * k1 * 0.51 + s * 1.13);
  const p2 = Math.cos(wx * k1 * -0.58 + wz * k1 * 0.81 + s * 2.07);
  const p3 = Math.sin(wx * (k1 * 1.72) * 0.42 - wz * (k1 * 1.72) * 0.91 + s * 3.41);
  const p4 = Math.cos(wx * (k1 * 2.35) * 0.94 + wz * (k1 * 2.35) * 0.34 + s * 4.89);

  let raw = 0;
  if (profile === 'rolling_hills') {
    raw = 8.0 * (0.46 * p1 + 0.32 * p2 + 0.14 * p3 + 0.08 * p4);
  } else if (profile === 'valleys_bumps') {
    raw = 14.0 * (0.40 * p1 + 0.30 * p2 + 0.19 * p3 + 0.11 * p4);
  } else {
    const base = 0.38 * p1 + 0.28 * p2 + 0.21 * p3 + 0.13 * p4;
    const ridge = base * (0.84 + 0.16 * base * base);
    raw = 24.0 * ridge;
  }

  if (biome === 'coastal_island') {
    const radial = Math.max(Math.abs(wx), Math.abs(wz));
    if (radial > COASTAL_ISLAND_SHORE_M - 45) {
      const shoreBlend =
        1 - smoothstep(COASTAL_ISLAND_SHORE_M - 45, COASTAL_ISLAND_SHORE_M - 4, radial);
      raw *= shoreBlend;
    }
  }
  if (biome === 'lake_river') {
    const distRiver = Math.abs(wx - getBiomeRiverCenterXAtZ(wz));
    if (distRiver < 34) {
      const riverBlend = smoothstep(13, 34, distRiver);
      raw *= riverBlend;
    }
  }

  return raw;
}

export function getReliefDimensions(
  type: 'hill_gentle' | 'mountain_rock',
  scale: number
): { rx: number; rz: number; maxH: number; maxRadiusM: number } {
  const s = Math.max(0.5, scale);
  const isMountain = type === 'mountain_rock';
  const rx = (isMountain ? 22 : 18) * s;
  const rz = (isMountain ? 19 : 16) * s;
  const maxH = (isMountain ? 15.0 : 5.0) * s;
  return { rx, rz, maxH, maxRadiusM: Math.max(rx, rz) };
}

/**
 * Exact shared height & normal evaluation for placed Hills & Mountains
 * with smooth C1 bell curves (no sharp cusp at peak, steep impassable flanks on mountain_rock).
 */
export function evalPlacedReliefAt(
  item: Pick<TrackSceneryItem, 'type' | 'x' | 'z' | 'yawRad' | 'scale'>,
  wx: number,
  wz: number
): { inside: boolean; height: number; normalX: number; normalY: number; normalZ: number } {
  const dx = wx - item.x;
  const dz = wz - item.z;
  const cos = Math.cos(item.yawRad);
  const sin = Math.sin(item.yawRad);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const isMountain = item.type === 'mountain_rock';
  const { rx, rz, maxH } = getReliefDimensions(
    isMountain ? 'mountain_rock' : 'hill_gentle',
    item.scale
  );

  const nxNorm = lx / rx;
  const nzNorm = lz / rz;
  const r2 = nxNorm * nxNorm + nzNorm * nzNorm;
  if (r2 >= 1) {
    return { inside: false, height: 0, normalX: 0, normalY: 1, normalZ: 0 };
  }

  const r = Math.sqrt(r2);
  let h = 0;
  let dHdr = 0;
  if (isMountain) {
    // Steep alpine rock bell: smooth C1 peak & skirt transition, ~48° mid-flank naturally blocking climb
    const c = Math.max(0, 0.5 * (1 + Math.cos(Math.PI * r)));
    const dcDr = -0.5 * Math.PI * Math.sin(Math.PI * r);
    h = maxH * Math.pow(c, 1.35);
    dHdr = r > 1e-4 ? maxH * 1.35 * Math.pow(Math.max(1e-7, c), 0.35) * dcDr : 0;
  } else {
    // Smooth cosine bell (easy to drive & climb)
    h = maxH * 0.5 * (1 + Math.cos(Math.PI * r));
    dHdr = r > 1e-4 ? -maxH * 0.5 * Math.PI * Math.sin(Math.PI * r) : 0;
  }

  let dhdlx = 0;
  let dhdlz = 0;
  if (r > 1e-4) {
    const drdlx = lx / (rx * rx * r);
    const drdlz = lz / (rz * rz * r);
    dhdlx = dHdr * drdlx;
    dhdlz = dHdr * drdlz;
  }

  // Rotate gradient back to world XZ
  const dhdwx = dhdlx * cos + dhdlz * sin;
  const dhdwz = -dhdlx * sin + dhdlz * cos;
  const nLen = Math.hypot(dhdwx, 1, dhdwz) || 1;

  return {
    inside: true,
    height: h,
    normalX: -dhdwx / nLen,
    normalY: 1 / nLen,
    normalZ: -dhdwz / nLen,
  };
}

/**
 * Evaluates raw natural landscape elevation (procedural profile + placed solid hills/mountains)
 * before road carving/anti-clipping.
 */
export function getNaturalTrackTerrainHeightAt(
  track: Pick<CustomTrack, 'terrainProfile' | 'terrainSeed' | 'biome' | 'scenery'>,
  wx: number,
  wz: number
): number {
  let h = evalProceduralTerrainAt(
    track.terrainProfile,
    track.terrainSeed,
    track.biome,
    wx,
    wz
  );

  const reliefIdx = getSceneryReliefIndex(track.scenery);
  if (reliefIdx && reliefIdx.allReliefs.length > 0) {
    let reliefAdditive = 0;
    const reliefs = reliefIdx.allReliefs;
    for (let i = 0; i < reliefs.length; i++) {
      const item = reliefs[i];
      const rMax = (item.type === 'mountain_rock' ? 22 : 18) * Math.max(0.5, item.scale);
      const dx = wx - item.x;
      const dz = wz - item.z;
      if (dx * dx + dz * dz > rMax * rMax * 1.05) continue;
      const res = evalPlacedReliefAt(item, wx, wz);
      if (res.inside) {
        reliefAdditive += res.height;
      }
    }
    h += reliefAdditive;
  }

  return h;
}

const ROAD_ANTI_CLIP_MARGIN_M = 13.5;

export function computeRoadCarvedTerrainHeightAt(
  track: CustomTrack,
  wx: number,
  wz: number
): { height: number; isMountainRock: boolean; mountainRelFrac: number; hasSlopedTerrain: boolean } {
  const natY = getNaturalTrackTerrainHeightAt(track, wx, wz);
  const profile = sanitizeTerrainProfile(track.terrainProfile);

  let isMountainRock = false;
  let mountainRelFrac = 0;
  const reliefIdx = getSceneryReliefIndex(track.scenery);
  const hasSceneryReliefs = Boolean(reliefIdx && reliefIdx.allReliefs.length > 0);
  if (reliefIdx && reliefIdx.mountainRocks.length > 0) {
    const mRocks = reliefIdx.mountainRocks;
    for (let i = 0; i < mRocks.length; i++) {
      const item = mRocks[i];
      const { maxRadiusM, maxH } = getReliefDimensions('mountain_rock', item.scale);
      const dx = wx - item.x;
      const dz = wz - item.z;
      if (dx * dx + dz * dz > maxRadiusM * maxRadiusM) continue;
      const res = evalPlacedReliefAt(item, wx, wz);
      if (res.inside && res.height > 0.35) {
        isMountainRock = true;
        mountainRelFrac = Math.max(mountainRelFrac, res.height / Math.max(1, maxH));
      }
    }
  }

  const hasReliefs = profile !== 'flat' || hasSceneryReliefs;

  if (!track.blocks || track.blocks.length === 0) {
    return { height: natY, isMountainRock, mountainRelFrac, hasSlopedTerrain: hasReliefs };
  }

  // Query 2D spatial grid so terrain builds and 240Hz wheel checks only inspect nearby blocks
  const grid = getTrackBlockSpatialGrid(track.blocks);
  const candidates = grid.cells.get(
    blockGridCellKey(
      Math.floor(wx / BLOCK_GRID_CELL_M),
      Math.floor(wz / BLOCK_GRID_CELL_M)
    )
  );
  if (!candidates || candidates.length === 0) {
    return { height: natY, isMountainRock, mountainRelFrac, hasSlopedTerrain: hasReliefs };
  }

  // Smoothly carve/conform terrain around every road block:
  // - Keeps a wide flat plateau (alpha = 1 up to 6.2m outside road edge) and 0.36m deck recess
  //   so coarse 3D terrain triangles NEVER poke through curved or concave asphalt decks.
  // - Leaves valleys open underneath elevated bridges (apronY - natY > 2.2m).
  let minCarveDelta = 0;
  let fillWeightedSum = 0;
  let fillWeightTotal = 0;
  let maxFillAlpha = 0;
  const boxPad = ROAD_ANTI_CLIP_MARGIN_M;

  for (let ci = 0; ci < candidates.length; ci++) {
    const block = track.blocks[candidates[ci]];
    const cache = getOrBuildBlockCache(block);
    if (
      wx < cache.minX - boxPad ||
      wx > cache.maxX + boxPad ||
      wz < cache.minZ - boxPad ||
      wz > cache.maxZ + boxPad
    ) {
      continue;
    }

    const { lx, lz } = worldPointToLocalXZ(block, wx, wz);
    const proj = projectPointOntoBlockLocal(block, cache, lx, lz);
    const maxHalf = Math.max(block.roadWidthM, block.entryWidthM ?? block.roadWidthM) * 0.5;
    if (proj.endOverrunM > ROAD_ANTI_CLIP_MARGIN_M || Math.abs(proj.w) > maxHalf + ROAD_ANTI_CLIP_MARGIN_M) {
      continue;
    }

    const c = evalLocalCenterline(block, proj.u);
    const distLat = Math.max(0, Math.abs(proj.w) - c.halfW);
    const distOut = Math.hypot(distLat, proj.endOverrunM);
    if (distOut >= ROAD_ANTI_CLIP_MARGIN_M) continue;

    const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
    const wClamped = Math.max(-c.halfW, Math.min(c.halfW, proj.w));
    const roadY = block.entryY + c.y + wClamped * tanBank;
    const deckRecessM = 0.36 - 0.22 * smoothstep(0.45, 1.8, distLat);
    const apronY = roadY - deckRecessM;

    const alpha = 1 - smoothstep(6.2, ROAD_ANTI_CLIP_MARGIN_M, distOut);
    if (alpha <= 1e-4) continue;

    if (natY > apronY) {
      // Hill would pierce road or slope up steeply into shoulder -> carve down smoothly
      const delta = (apronY - natY) * alpha;
      if (delta < minCarveDelta) {
        minCarveDelta = delta;
      }
    } else if (hasReliefs) {
      // Road slightly above ground: conform earth gently unless bridge clears valley by > 2.2m
      const clearance = apronY - natY;
      const fillFactor = 1 - smoothstep(0.6, 2.2, clearance);
      if (fillFactor > 1e-4) {
        const effAlpha = alpha * fillFactor;
        const targetFill = natY + (apronY - natY) * effAlpha;
        fillWeightedSum += targetFill * effAlpha;
        fillWeightTotal += effAlpha;
        if (effAlpha > maxFillAlpha) {
          maxFillAlpha = effAlpha;
        }
      }
    }
  }

  let h = natY;
  if (fillWeightTotal > 1e-5 && minCarveDelta === 0) {
    const avgFill = fillWeightedSum / fillWeightTotal;
    h = natY + (avgFill - natY) * maxFillAlpha;
  } else if (minCarveDelta < 0) {
    h = natY + minCarveDelta;
  }

  return { height: h, isMountainRock, mountainRelFrac, hasSlopedTerrain: hasReliefs };
}

export interface ConformedTerrainSample {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  isSloped: boolean;
  isMountainRock: boolean;
}

/**
 * Unified world terrain evaluator shared identically by 3D mesh generation,
 * scenery anchoring, editor picking, and 240Hz physics ground contact.
 */
export function evaluateConformedTrackTerrainAt(
  track: CustomTrack,
  wx: number,
  wz: number
): ConformedTerrainSample {
  const center = computeRoadCarvedTerrainHeightAt(track, wx, wz);
  if (!center.hasSlopedTerrain) {
    return {
      height: center.height,
      normalX: 0,
      normalY: 1,
      normalZ: 0,
      isSloped: false,
      isMountainRock: false,
    };
  }

  const eps = 0.75;
  const hxPos = computeRoadCarvedTerrainHeightAt(track, wx + eps, wz).height;
  const hxNeg = computeRoadCarvedTerrainHeightAt(track, wx - eps, wz).height;
  const hzPos = computeRoadCarvedTerrainHeightAt(track, wx, wz + eps).height;
  const hzNeg = computeRoadCarvedTerrainHeightAt(track, wx, wz - eps).height;

  const dhdx = (hxPos - hxNeg) / (2 * eps);
  const dhdz = (hzPos - hzNeg) / (2 * eps);
  const nLen = Math.hypot(dhdx, 1, dhdz) || 1;
  const nx = -dhdx / nLen;
  const ny = 1 / nLen;
  const nz = -dhdz / nLen;

  return {
    height: center.height,
    normalX: nx,
    normalY: ny,
    normalZ: nz,
    isSloped: ny < 0.9995 || Math.abs(center.height) > 0.03,
    isMountainRock: center.isMountainRock || (ny < 0.85 && Math.abs(center.height) > 2.5),
  };
}

function getOrBuildTrackWorldCache(track: CustomTrack): TrackWorldCache {
  const scenery = track.scenery ?? [];
  const biome = track.biome ?? 'green_plains';
  const profile = sanitizeTerrainProfile(track.terrainProfile);
  const seed = sanitizeTerrainSeed(track.terrainSeed);
  const sig = `${biome}|${profile}|${seed}|${track.blocks.length}|${scenery.length}|${track.updatedAt}`;
  const cached = trackWorldCacheMap.get(track);
  if (cached && cached.sig === sig) return cached;

  const colliders: SolidCollider[] = [];
  const reliefs: TerrainReliefZone[] = [];
  const waterZones: WaterZone[] = [];

  // 1. Viaduct / Bridge Piers (exact coordinates matching trackRenderer.ts, anchored to real ground underneath)
  for (let bi = 0; bi < track.blocks.length; bi++) {
    const block = track.blocks[bi];
    const entry = BLOCK_CATALOG[block.type];
    const segs =
      block.type === 'connector' || block.type === 'curve_mega' ? 24 : 14;
    let maxClearanceY = -Infinity;
    for (let i = 0; i <= segs; i++) {
      const c = evalLocalCenterline(block, i / segs);
      const wPt = localPointToWorld(block, c.x, c.y, c.z);
      const edgeLift = Math.abs(Math.sin(c.bankRad)) * c.halfW;
      const groundY = getNaturalTrackTerrainHeightAt(track, wPt.wx, wPt.wz);
      maxClearanceY = Math.max(maxClearanceY, wPt.wy + edgeLift - groundY);
    }
    if (maxClearanceY <= 0.55) continue;

    const isGroundBanking =
      block.type === 'curve_banked' &&
      Math.abs(block.entryY - getNaturalTrackTerrainHeightAt(track, block.entryX, block.entryZ)) <= 0.35;
    const isGroundUpRamp =
      Math.abs(block.entryY - getNaturalTrackTerrainHeightAt(track, block.entryX, block.entryZ)) <= 0.35 &&
      entry.elevationGainM > 0;
    if (isGroundBanking || isGroundUpRamp) continue;

    const totalLenM = getBlockTotalLengthM(block);
    const pierCount = Math.max(1, Math.round(totalLenM / 18));
    for (let k = 0; k < pierCount; k++) {
      const u = (k + 0.5) / pierCount;
      const c = evalLocalCenterline(block, u);
      const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
      const roadW = c.halfW * 2;
      if (roadW >= 13) {
        const halfSpan = Math.min(c.halfW - 1.5, 4.2);
        for (const side of [-1, 1]) {
          const w = side * halfSpan;
          const pt = localPointToWorld(block, c.x + c.rx * w, c.y + w * tanBank, c.z + c.rz * w);
          const groundY = getNaturalTrackTerrainHeightAt(track, pt.wx, pt.wz);
          if (pt.wy - groundY <= 0.75) continue;
          colliders.push({
            kind: 'circle',
            x: pt.wx,
            z: pt.wz,
            radius: 0.78,
            minY: groundY - 0.5,
            maxY: Math.max(groundY + 0.5, pt.wy - 0.35),
            tag: 'pier',
          });
        }
      } else {
        const pt = localPointToWorld(block, c.x, c.y, c.z);
        const groundY = getNaturalTrackTerrainHeightAt(track, pt.wx, pt.wz);
        if (pt.wy - groundY <= 0.75) continue;
        colliders.push({
          kind: 'circle',
          x: pt.wx,
          z: pt.wz,
          radius: 0.78,
          minY: groundY - 0.5,
          maxY: Math.max(groundY + 0.5, pt.wy - 0.35),
          tag: 'pier',
        });
      }
    }
  }

  // 2. Placed Scenery Items (solid colliders anchored onto real terrain height, reliefs, water zones)
  for (let si = 0; si < scenery.length; si++) {
    const item = scenery[si];
    const s = Math.max(0.5, item.scale);
    const cos = Math.cos(item.yawRad);
    const sin = Math.sin(item.yawRad);
    const baseGroundY =
      item.type === 'hill_gentle' ||
      item.type === 'mountain_rock' ||
      item.type === 'lake_pond' ||
      item.type === 'river_segment'
        ? 0
        : computeRoadCarvedTerrainHeightAt(track, item.x, item.z).height;

    switch (item.type) {
      case 'tree_single':
        colliders.push({
          kind: 'circle',
          x: item.x,
          z: item.z,
          radius: 0.55 * s,
          minY: baseGroundY - 0.6,
          maxY: baseGroundY + 7.5 * s,
          tag: 'tree',
        });
        break;
      case 'pine_grove':
        for (const off of PINE_GROVE_OFFSETS) {
          const wx = item.x + (off.lx * cos + off.lz * sin) * s;
          const wz = item.z + (-off.lx * sin + off.lz * cos) * s;
          const treeGroundY = computeRoadCarvedTerrainHeightAt(track, wx, wz).height;
          colliders.push({
            kind: 'circle',
            x: wx,
            z: wz,
            radius: 0.50 * off.scale * s,
            minY: treeGroundY - 0.6,
            maxY: treeGroundY + 7.2 * off.scale * s,
            tag: 'tree',
          });
        }
        break;
      case 'rock_boulder':
        colliders.push({
          kind: 'circle',
          x: item.x,
          z: item.z,
          radius: 1.85 * s,
          minY: baseGroundY - 0.6,
          maxY: baseGroundY + 2.6 * s,
          tag: 'rock',
        });
        break;
      case 'cottage':
        colliders.push({
          kind: 'box',
          x: item.x,
          z: item.z,
          cosYaw: cos,
          sinYaw: sin,
          halfW: 3.3 * s,
          halfD: 2.7 * s,
          minY: baseGroundY - 0.8,
          maxY: baseGroundY + 4.8 * s,
          tag: 'building',
        });
        break;
      case 'pit_garage':
        colliders.push({
          kind: 'box',
          x: item.x,
          z: item.z,
          cosYaw: cos,
          sinYaw: sin,
          halfW: 5.4 * s,
          halfD: 3.4 * s,
          minY: baseGroundY - 0.8,
          maxY: baseGroundY + 4.4 * s,
          tag: 'building',
        });
        break;
      case 'grandstand':
        colliders.push({
          kind: 'box',
          x: item.x,
          z: item.z,
          cosYaw: cos,
          sinYaw: sin,
          halfW: 6.1 * s,
          halfD: 3.2 * s,
          minY: baseGroundY - 0.8,
          maxY: baseGroundY + 5.2 * s,
          tag: 'building',
        });
        break;
      case 'city_building': {
        const bw = Math.max(2, item.widthM ?? 14 * s);
        const bd = Math.max(2, item.depthM ?? 14 * s);
        const bh = Math.max(2.5, item.heightM ?? 12 * s);
        colliders.push({
          kind: 'box',
          x: item.x,
          z: item.z,
          cosYaw: cos,
          sinYaw: sin,
          halfW: bw * 0.5,
          halfD: bd * 0.5,
          minY: baseGroundY - 0.8,
          maxY: baseGroundY + bh + 0.5,
          tag: 'building',
        });
        break;
      }
      case 'streetlamp':
        colliders.push({
          kind: 'circle',
          x: item.x,
          z: item.z,
          radius: 0.28 * s,
          minY: baseGroundY - 0.6,
          maxY: baseGroundY + 6.4 * s,
          tag: 'lamp',
        });
        break;
      case 'hill_gentle':
      case 'mountain_rock': {
        const dims = getReliefDimensions(item.type, s);
        reliefs.push({
          item,
          radiusM: dims.maxRadiusM,
          heightM: dims.maxH,
          isMountain: item.type === 'mountain_rock',
        });
        break;
      }
      case 'lake_pond':
        waterZones.push({
          kind: 'pond',
          x: item.x,
          z: item.z,
          cosYaw: cos,
          sinYaw: sin,
          radiusX: 15.0 * s,
          radiusZ: 12.2 * s,
          depthM: 0.55,
        });
        break;
      case 'river_segment':
        waterZones.push({
          kind: 'river',
          x: item.x,
          z: item.z,
          cosYaw: cos,
          sinYaw: sin,
          radiusX: 6.8 * s,
          radiusZ: 16.0 * s,
          depthM: 0.48,
        });
        break;
    }
  }

  // 3. Biome-level water features (Lake & River / Coastal Island)
  if (biome === 'lake_river') {
    waterZones.push({
      kind: 'biome_river',
      x: BIOME_RIVER_CENTER_X,
      z: 0,
      cosYaw: 1,
      sinYaw: 0,
      radiusX: 11.5,
      radiusZ: 480,
      depthM: 0.52,
    });
  } else if (biome === 'coastal_island') {
    waterZones.push({
      kind: 'coastal_sea',
      x: 0,
      z: 0,
      cosYaw: 1,
      sinYaw: 0,
      radiusX: COASTAL_ISLAND_SHORE_M,
      radiusZ: COASTAL_ISLAND_SHORE_M,
      depthM: 0.72,
    });
  }

  const nextCache: TrackWorldCache = { sig, colliders, reliefs, waterZones };
  trackWorldCacheMap.set(track, nextCache);
  return nextCache;
}

/**
 * Evaluates water immersion depth at (wx, carY, wz).
 * Vehicles driving across elevated bridges above rivers/lakes stay completely dry.
 */
export function getTrackWaterDepthAt(
  track: CustomTrack,
  wx: number,
  wz: number,
  carY: number
): number {
  const cache = getOrBuildTrackWorldCache(track);
  if (cache.waterZones.length === 0) return 0;

  // Check if car is supported on a dry road deck / bridge above water level
  for (let i = 0; i < track.blocks.length; i++) {
    const sample = evaluateTrackBlockAtWorld(track.blocks[i], wx, wz);
    if (sample.insideCell && sample.onRoad && sample.height > 0.12 && carY >= sample.height - 0.35) {
      return 0;
    }
  }

  if (carY > 1.25) return 0;

  let maxDepth = 0;
  for (let i = 0; i < cache.waterZones.length; i++) {
    const wzZone = cache.waterZones[i];
    if (wzZone.kind === 'coastal_sea') {
      const radial = Math.max(Math.abs(wx), Math.abs(wz));
      if (radial > wzZone.radiusX) {
        const shoreFade = Math.min(1, (radial - wzZone.radiusX) / 5.5);
        maxDepth = Math.max(maxDepth, wzZone.depthM * shoreFade);
      }
      continue;
    }

    if (wzZone.kind === 'biome_river') {
      if (Math.abs(wz) <= wzZone.radiusZ) {
        const cx = getBiomeRiverCenterXAtZ(wz);
        const dist = Math.abs(wx - cx);
        if (dist < wzZone.radiusX) {
          const edgeFade = Math.min(1, (wzZone.radiusX - dist) / 2.2);
          maxDepth = Math.max(maxDepth, wzZone.depthM * edgeFade);
        }
      }
      continue;
    }

    const dx = wx - wzZone.x;
    const dz = wz - wzZone.z;
    const lx = dx * wzZone.cosYaw - dz * wzZone.sinYaw;
    const lz = dx * wzZone.sinYaw + dz * wzZone.cosYaw;

    if (wzZone.kind === 'pond') {
      const rNorm = Math.hypot(lx / wzZone.radiusX, lz / wzZone.radiusZ);
      if (rNorm < 1) {
        const edgeFade = Math.min(1, (1 - rNorm) * 4.0);
        maxDepth = Math.max(maxDepth, wzZone.depthM * edgeFade);
      }
    } else {
      // river_segment: rounded rectangular ribbon
      if (Math.abs(lx) < wzZone.radiusX && Math.abs(lz) < wzZone.radiusZ) {
        const fadeX = Math.min(1, (wzZone.radiusX - Math.abs(lx)) / 1.8);
        const fadeZ = Math.min(1, (wzZone.radiusZ - Math.abs(lz)) / 2.2);
        maxDepth = Math.max(maxDepth, wzZone.depthM * Math.min(fadeX, fadeZ));
      }
    }
  }

  return maxDepth;
}

export interface ObstacleCollisionResult {
  pushX: number;
  pushZ: number;
  normalX: number;
  normalZ: number;
  penetrationM: number;
  tag: SolidCollider['tag'];
  contactX: number;
  contactZ: number;
}

/**
 * Evaluates solid rigid-body collision between the vehicle footprint (OBB circle-swept / hull)
 * and placed trees, boulders, buildings, streetlamps, and bridge viaduct piers.
 */
export function evaluateTrackObstacleCollisions(
  track: CustomTrack,
  carX: number,
  carY: number,
  carZ: number,
  carHalfW: number,
  carHalfL: number,
  carFwdX: number,
  carFwdZ: number
): ObstacleCollisionResult | null {
  const cache = getOrBuildTrackWorldCache(track);
  if (cache.colliders.length === 0) return null;

  const carRightX = -carFwdZ;
  const carRightZ = carFwdX;
  const carCheckRadius = Math.hypot(carHalfW, carHalfL);

  let best: ObstacleCollisionResult | null = null;

  for (let i = 0; i < cache.colliders.length; i++) {
    const col = cache.colliders[i];
    if (carY > col.maxY + 0.35) continue;

    if (col.kind === 'circle') {
      if (carY < col.minY - 0.6) continue;
      const dx = col.x - carX;
      const dz = col.z - carZ;
      if (dx * dx + dz * dz > (carCheckRadius + col.radius + 0.5) ** 2) continue;

      // Project circle center into vehicle local space (OBB vs Circle!)
      const localRight = dx * carRightX + dz * carRightZ;
      const localFwd = dx * carFwdX + dz * carFwdZ;
      const clampedR = Math.max(-carHalfW, Math.min(carHalfW, localRight));
      const clampedF = Math.max(-carHalfL, Math.min(carHalfL, localFwd));

      const diffR = localRight - clampedR;
      const diffF = localFwd - clampedF;
      const distSq = diffR * diffR + diffF * diffF;
      if (distSq >= col.radius * col.radius) continue;

      let nxLocal = 0;
      let nzLocal = 0;
      let pen = 0;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        // Normal pointing from obstacle back onto car
        nxLocal = -diffR / dist;
        nzLocal = -diffF / dist;
        pen = col.radius - dist;
      } else {
        nxLocal = localRight >= 0 ? -1 : 1;
        nzLocal = 0;
        pen = col.radius + 0.15;
      }

      if (!best || pen > best.penetrationM) {
        const nwx = nxLocal * carRightX + nzLocal * carFwdX;
        const nwz = nxLocal * carRightZ + nzLocal * carFwdZ;
        best = {
          pushX: nwx * pen,
          pushZ: nwz * pen,
          normalX: nwx,
          normalZ: nwz,
          penetrationM: pen,
          tag: col.tag,
          contactX: carX + clampedR * carRightX + clampedF * carFwdX,
          contactZ: carZ + clampedR * carRightZ + clampedF * carFwdZ,
        };
      }
    } else {
      // Oriented box collider (building) vs vehicle hull bounding radius + 4 corners
      if (col.minY !== undefined && carY < col.minY - 0.6) continue;
      const dx = carX - col.x;
      const dz = carZ - col.z;
      const maxBoxR = Math.hypot(col.halfW, col.halfD);
      if (dx * dx + dz * dz > (carCheckRadius + maxBoxR + 0.5) ** 2) continue;

      // Test vehicle 4 corners + center against building OBB
      const sampleOffsets = [
        [0, 0, Math.min(carHalfW, carHalfL) * 0.72],
        [-carHalfW * 0.88, carHalfL * 0.88, 0.25],
        [carHalfW * 0.88, carHalfL * 0.88, 0.25],
        [-carHalfW * 0.88, -carHalfL * 0.88, 0.25],
        [carHalfW * 0.88, -carHalfL * 0.88, 0.25],
      ];

      for (const [rOff, fOff, pad] of sampleOffsets) {
        const px = carX + carRightX * rOff + carFwdX * fOff;
        const pz = carZ + carRightZ * rOff + carFwdZ * fOff;
        const bdx = px - col.x;
        const bdz = pz - col.z;
        const lx = bdx * col.cosYaw - bdz * col.sinYaw;
        const lz = bdx * col.sinYaw + bdz * col.cosYaw;

        const ex = col.halfW + pad;
        const ez = col.halfD + pad;
        if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) continue;

        const overlapX = ex - Math.abs(lx);
        const overlapZ = ez - Math.abs(lz);
        let nlx = 0;
        let nlz = 0;
        let pen = 0;
        if (overlapX < overlapZ) {
          nlx = lx >= 0 ? 1 : -1;
          pen = overlapX;
        } else {
          nlz = lz >= 0 ? 1 : -1;
          pen = overlapZ;
        }

        if (!best || pen > best.penetrationM) {
          const nwx = nlx * col.cosYaw + nlz * col.sinYaw;
          const nwz = -nlx * col.sinYaw + nlz * col.cosYaw;
          best = {
            pushX: nwx * pen,
            pushZ: nwz * pen,
            normalX: nwx,
            normalZ: nwz,
            penetrationM: pen,
            tag: col.tag,
            contactX: px,
            contactZ: pz,
          };
        }
      }
    }
  }

  return best;
}

export interface ResolvedBlockBarrierSpec {
  mode: TrackBarrierMode;
  hasCurbs: boolean;
  leftBarrier: boolean;
  rightBarrier: boolean;
  isElevated: boolean;
  barrierStyle: 'circuit_wall' | 'road_guardrail' | 'road_bridge';
  barrierHeightM: number;
  barrierOffsetM: number;
}

/**
 * Single source of truth for per-block curbs & side barrier placement/height across 3D rendering and physics.
 */
export function getBlockBarrierSpec(
  track:
    | Pick<CustomTrack, 'barrierMode' | 'terrainProfile' | 'terrainSeed' | 'biome' | 'scenery'>
    | null
    | undefined,
  block: TrackBlock
): ResolvedBlockBarrierSpec {
  const mode: TrackBarrierMode = track?.barrierMode ?? 'circuit';
  const entry = BLOCK_CATALOG[block.type];

  let maxBlockY = block.entryY;
  if (entry.elevationGainM !== 0) {
    maxBlockY = Math.max(maxBlockY, block.entryY + entry.elevationGainM);
  }
  if (block.type === 'connector' && block.connector) {
    maxBlockY = Math.max(maxBlockY, block.entryY + block.connector.endLocalY);
  }

  const hasTrackTerrain =
    (track?.terrainProfile && track.terrainProfile !== 'flat') ||
    Boolean(
      track?.scenery?.some(
        (s) => s.type === 'hill_gentle' || s.type === 'mountain_rock'
      )
    );

  let isElevated = false;
  if (!hasTrackTerrain) {
    isElevated =
      block.entryY > 0.25 ||
      maxBlockY > 0.25 ||
      entry.elevationGainM !== 0 ||
      (block.type === 'connector' &&
        Math.abs(block.connector?.endLocalY ?? 0) > 0.25);
  } else if (track) {
    const midLocal = evalLocalCenterline(block, 0.5);
    const midWorld = localPointToWorld(block, midLocal.x, midLocal.y, midLocal.z);
    const exitLocal = evalLocalCenterline(block, 1);
    const exitWorld = localPointToWorld(block, exitLocal.x, exitLocal.y, exitLocal.z);
    const gEntry = getNaturalTrackTerrainHeightAt(track, block.entryX, block.entryZ);
    const gMid = getNaturalTrackTerrainHeightAt(track, midWorld.wx, midWorld.wz);
    const gExit = getNaturalTrackTerrainHeightAt(track, exitWorld.wx, exitWorld.wz);
    isElevated =
      block.entryY - gEntry > 0.55 ||
      midWorld.wy - gMid > 0.55 ||
      exitWorld.wy - gExit > 0.55;
  }

  const override: BlockBarrierOverride =
    block.barrierOverride ??
    (mode === 'circuit' && block.hasCurbs === false ? 'off' : 'auto');

  if (override === 'off') {
    return {
      mode,
      hasCurbs: false,
      leftBarrier: false,
      rightBarrier: false,
      isElevated,
      barrierStyle:
        mode === 'circuit' ? 'circuit_wall' : isElevated ? 'road_bridge' : 'road_guardrail',
      barrierHeightM: mode === 'circuit' ? 1.05 : isElevated ? 1.0 : 0.8,
      barrierOffsetM: mode === 'circuit' ? 0.72 : 0.65,
    };
  }

  const effectiveMode: TrackBarrierMode =
    override === 'circuit' ? 'circuit' : override === 'road' ? 'road' : mode;

  if (effectiveMode === 'circuit') {
    return {
      mode: effectiveMode,
      hasCurbs: true,
      leftBarrier: true,
      rightBarrier: true,
      isElevated,
      barrierStyle: 'circuit_wall',
      barrierHeightM: 1.05,
      barrierOffsetM: 0.72,
    };
  }

  // Modalità 'road' (Strada Normale): MAI cordoli da pista
  if (override === 'on' || isElevated) {
    return {
      mode: effectiveMode,
      hasCurbs: false,
      leftBarrier: true,
      rightBarrier: true,
      isElevated,
      barrierStyle: isElevated ? 'road_bridge' : 'road_guardrail',
      barrierHeightM: isElevated ? 1.0 : 0.8,
      barrierOffsetM: 0.65,
    };
  }

  // Ground-level 'road' mode: guardrails ONLY on curves / hairpins / chicanes (mainly exposed outer edge)
  if (block.type === 'chicane_s') {
    return {
      mode: effectiveMode,
      hasCurbs: false,
      leftBarrier: true,
      rightBarrier: true,
      isElevated: false,
      barrierStyle: 'road_guardrail',
      barrierHeightM: 0.8,
      barrierOffsetM: 0.65,
    };
  }

  if (entry.curveAngleDeg > 0) {
    const turnSign = block.mirror ? -1 : 1; // +1 right turn => outer edge is LEFT (-1)
    const outerSide = turnSign > 0 ? -1 : 1;
    return {
      mode: effectiveMode,
      hasCurbs: false,
      leftBarrier: outerSide === -1,
      rightBarrier: outerSide === 1,
      isElevated: false,
      barrierStyle: 'road_guardrail',
      barrierHeightM: 0.8,
      barrierOffsetM: 0.65,
    };
  }

  if (block.type === 'connector' && block.connector) {
    const yawDelta = block.connector.endYawDeltaRad;
    if (Math.abs(yawDelta) > 0.14) {
      // YawDelta < 0 means right turn (outer = left -1); > 0 means left turn (outer = right +1)
      const outerSide = yawDelta < 0 ? -1 : 1;
      return {
        mode: effectiveMode,
        hasCurbs: false,
        leftBarrier: outerSide === -1,
        rightBarrier: outerSide === 1,
        isElevated: false,
        barrierStyle: 'road_guardrail',
        barrierHeightM: 0.8,
        barrierOffsetM: 0.65,
      };
    }
    if (Math.abs(block.connector.endLocalX) > 4.0) {
      return {
        mode: effectiveMode,
        hasCurbs: false,
        leftBarrier: true,
        rightBarrier: true,
        isElevated: false,
        barrierStyle: 'road_guardrail',
        barrierHeightM: 0.8,
        barrierOffsetM: 0.65,
      };
    }
  }

  // Ground-level straight / start / bump in 'Strada Normale' mode: open shoulder, no barriers
  return {
    mode: effectiveMode,
    hasCurbs: false,
    leftBarrier: false,
    rightBarrier: false,
    isElevated: false,
    barrierStyle: 'road_guardrail',
    barrierHeightM: 0.8,
    barrierOffsetM: 0.65,
  };
}

/**
 * Evaluates low beveled curb height lift (max 0.065m) or bridge concrete shoulder support
 * strictly for suspension raycasts — NEVER includes vertical barrier/guardrail walls.
 */
function evaluateCurbOrShoulderAtBlock(
  track: CustomTrack,
  block: TrackBlock,
  wx: number,
  wz: number
): {
  onDrivableMargin: boolean;
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  isUndulating: boolean;
  block: TrackBlock;
} | null {
  const cache = getOrBuildBlockCache(block);
  if (wx < cache.minX || wx > cache.maxX || wz < cache.minZ || wz > cache.maxZ) {
    return null;
  }
  const { lx, lz } = worldPointToLocalXZ(block, wx, wz);
  const proj = projectPointOntoBlockLocal(block, cache, lx, lz);
  const maxHalf = Math.max(block.roadWidthM, block.entryWidthM ?? block.roadWidthM) * 0.5;
  if (!proj.insideSpan || Math.abs(proj.w) > maxHalf + 1.2) {
    return null;
  }

  const c = evalLocalCenterline(block, proj.u);
  const distOutside = Math.abs(proj.w) - c.halfW;
  if (distOutside <= 0) return null;

  const spec = getBlockBarrierSpec(track, block);
  const sideHasBarrier = proj.w < 0 ? spec.leftBarrier : spec.rightBarrier;
  const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
  const deckHeight = block.entryY + c.y + proj.w * tanBank;
  const groundAtPoint = getNaturalTrackTerrainHeightAt(track, wx, wz);
  const isBridgeDeck = deckHeight - groundAtPoint > 0.45;

  // On ground: ONLY low 6.5cm beveled curb (0..0.42m outside road) in 'circuit' mode
  // On bridges: extend drivable concrete shoulder to barrier face so tires never drop off bridge inside parapet
  const curbWidthM = 0.42;
  const shoulderLimit =
    isBridgeDeck && sideHasBarrier
      ? spec.barrierOffsetM + 0.08
      : spec.hasCurbs
        ? curbWidthM
        : isBridgeDeck
          ? 0.14
          : 0;

  if (distOutside > shoulderLimit) return null;

  let curbLiftM = 0;
  if (spec.hasCurbs && distOutside <= curbWidthM) {
    const t = distOutside / curbWidthM; // 0..1
    // Low beveled racing curb: smoothly rises to 6.5cm at t=0.45 then eases down to 2cm
    curbLiftM =
      t < 0.45
        ? 0.065 * (t / 0.45)
        : 0.065 - 0.045 * ((t - 0.45) / 0.55);
  } else if (isBridgeDeck && sideHasBarrier) {
    curbLiftM = 0.02;
  }

  const baseSample = evaluateTrackBlockAtWorld(block, wx, wz);
  return {
    onDrivableMargin: true,
    height: deckHeight + curbLiftM,
    normalX: baseSample.worldNormalX,
    normalY: baseSample.worldNormalY,
    normalZ: baseSample.worldNormalZ,
    isUndulating: baseSample.isUndulating,
    block,
  };
}

/**
 * Finds the best supporting track surface under a wheel at (wx, wy, wz).
 * Suspension raycasts strictly detect ONLY road deck, low 6.5cm curbs, bridge shoulders,
 * undulating terrain / placed climbable hills/mountains, biome riverbeds, and grass — NEVER vertical guardrails.
 */
export function getTrackTerrainSampleAt(
  track: CustomTrack,
  wx: number,
  wz: number,
  wheelCenterY: number = 0.5,
  speedMs: number = 0
): TerrainSample {
  let bestBlock: TrackBlock | null = null;
  let bestSample: LocalBlockSample | null = null;
  let bestHeight = -Infinity;
  let bestCurbMargin: ReturnType<typeof evaluateCurbOrShoulderAtBlock> = null;

  const refMaxY = wheelCenterY + 1.35;
  const grid = getTrackBlockSpatialGrid(track.blocks);
  const candidates = grid.cells.get(
    blockGridCellKey(
      Math.floor(wx / BLOCK_GRID_CELL_M),
      Math.floor(wz / BLOCK_GRID_CELL_M)
    )
  );

  if (candidates) {
    for (let ci = 0; ci < candidates.length; ci++) {
      const block = track.blocks[candidates[ci]];
      const sample = evaluateTrackBlockAtWorld(block, wx, wz);
      if (!sample.insideCell) continue;
      if (sample.onRoad) {
        if (sample.height <= refMaxY && sample.height > bestHeight) {
          bestHeight = sample.height;
          bestBlock = block;
          bestSample = sample;
          bestCurbMargin = null;
        }
      } else if (sample.signedRoadMargin >= -0.95 && sample.height <= refMaxY) {
        const margin = evaluateCurbOrShoulderAtBlock(track, block, wx, wz);
        if (margin && margin.height <= refMaxY && margin.height > bestHeight) {
          bestHeight = margin.height;
          bestBlock = block;
          bestSample = null;
          bestCurbMargin = margin;
        }
      }
    }
  }

  const conformed = evaluateConformedTrackTerrainAt(track, wx, wz);

  if (bestBlock && bestSample && bestSample.height >= conformed.height - 0.15) {
    const spec = getBlockSurfaceSpec(bestBlock);
    const absSpeed = Math.abs(speedMs);
    const speedBlend = absSpeed <= 0.8 ? 0 : Math.min(1, (absSpeed - 0.8) / 3.7);
    const microBump =
      speedBlend *
      spec.roughnessAmplitude *
      (Math.sin(wx * spec.roughnessFrequency) * Math.cos(wz * spec.roughnessFrequency * 1.13) +
        0.5 * Math.sin((wx + wz) * spec.roughnessFrequency * 1.7));

    return {
      height: bestSample.height + microBump,
      normalX: bestSample.worldNormalX,
      normalY: bestSample.worldNormalY,
      normalZ: bestSample.worldNormalZ,
      surface: spec,
      onRamp: bestSample.isUndulating,
    };
  }

  if (bestBlock && bestCurbMargin && bestCurbMargin.height >= conformed.height - 0.15) {
    const spec = getBlockSurfaceSpec(bestBlock);
    return {
      height: bestCurbMargin.height,
      normalX: bestCurbMargin.normalX,
      normalY: bestCurbMargin.normalY,
      normalZ: bestCurbMargin.normalZ,
      surface: spec,
      onRamp: bestCurbMargin.isUndulating,
    };
  }

  const waterDepth = getTrackWaterDepthAt(track, wx, wz, wheelCenterY);
  if (waterDepth > 0.05) {
    return {
      height: Math.min(conformed.height, -waterDepth * 0.45),
      normalX: 0,
      normalY: 1,
      normalZ: 0,
      surface: SURFACE_CATALOG.dirt_mud.levels[3],
      onRamp: false,
    };
  }

  const offroadSpec = conformed.isMountainRock
    ? SURFACE_CATALOG.dirt_mud.levels[1]
    : SURFACE_CATALOG.grass.levels[1];
  const absSpeed = Math.abs(speedMs);
  const speedBlend = absSpeed <= 0.8 ? 0 : Math.min(1, (absSpeed - 0.8) / 3.7);
  const microBump = conformed.isSloped
    ? 0
    : speedBlend *
      offroadSpec.roughnessAmplitude *
      (Math.sin(wx * offroadSpec.roughnessFrequency) *
        Math.cos(wz * offroadSpec.roughnessFrequency * 1.13) +
        0.5 * Math.sin((wx + wz) * offroadSpec.roughnessFrequency * 1.7));
  return {
    height: conformed.height + microBump,
    normalX: conformed.normalX,
    normalY: conformed.normalY,
    normalZ: conformed.normalZ,
    surface: offroadSpec,
    onRamp: conformed.isSloped,
  };
}

export interface GuardrailContact {
  fx: number;
  fz: number;
  penetrationM: number;
  inwardWorldX: number;
  inwardWorldZ: number;
}

function queryBarrierPointAtBlock(
  track: CustomTrack,
  block: TrackBlock,
  wx: number,
  wy: number,
  wz: number
): { pen: number; inWX: number; inWZ: number; barrierHeightM: number } | null {
  const spec = getBlockBarrierSpec(track, block);
  if (!spec.leftBarrier && !spec.rightBarrier) return null;

  const cache = getOrBuildBlockCache(block);
  if (wx < cache.minX || wx > cache.maxX || wz < cache.minZ || wz > cache.maxZ) {
    return null;
  }

  const { lx, lz } = worldPointToLocalXZ(block, wx, wz);
  const proj = projectPointOntoBlockLocal(block, cache, lx, lz);
  const maxHalf = Math.max(block.roadWidthM, block.entryWidthM ?? block.roadWidthM) * 0.5;
  if (!proj.insideSpan || Math.abs(proj.w) > maxHalf + 3.4) {
    return null;
  }

  const isLeftSide = proj.w < 0;
  if (isLeftSide && !spec.leftBarrier) return null;
  if (!isLeftSide && !spec.rightBarrier) return null;

  const c = evalLocalCenterline(block, proj.u);
  const distOutsideRoad = Math.abs(proj.w) - c.halfW;
  const maxCheckDepth = 2.6;
  if (distOutsideRoad <= spec.barrierOffsetM || distOutsideRoad >= spec.barrierOffsetM + maxCheckDepth) {
    return null;
  }

  const tanBank = Math.abs(c.bankRad) > 1e-5 ? Math.tan(c.bankRad) : 0;
  const deckY = block.entryY + c.y + proj.w * tanBank;
  if (wy < deckY - 0.55 || wy > deckY + spec.barrierHeightM + 0.75) {
    return null;
  }

  const sideSign = isLeftSide ? -1 : 1;
  const taperRatio = -(c.dHalfWdu / Math.max(1, c.totalLenM));
  let outLX = sideSign * c.rx + taperRatio * c.tx;
  let outLZ = sideSign * c.rz + taperRatio * c.tz;
  const outLen = Math.hypot(outLX, outLZ) || 1;
  outLX /= outLen;
  outLZ /= outLen;

  const cos = Math.cos(block.entryYawRad);
  const sin = Math.sin(block.entryYawRad);
  const inWX = -(outLX * cos + outLZ * sin);
  const inWZ = -(-outLX * sin + outLZ * cos);

  return {
    pen: distOutsideRoad - spec.barrierOffsetM,
    inWX,
    inWZ,
    barrierHeightM: spec.barrierHeightM,
  };
}

export function evaluateTrackGuardrailContact(
  track: CustomTrack,
  cornerWorldX: number,
  cornerWorldY: number,
  cornerWorldZ: number,
  velX: number,
  velZ: number
): GuardrailContact | null {
  let bestHit: { pen: number; inWX: number; inWZ: number } | null = null;

  for (let i = 0; i < track.blocks.length; i++) {
    const hit = queryBarrierPointAtBlock(
      track,
      track.blocks[i],
      cornerWorldX,
      cornerWorldY,
      cornerWorldZ
    );
    if (hit && (!bestHit || hit.pen > bestHit.pen)) {
      bestHit = hit;
    }
  }

  if (!bestHit) return null;

  const outWX = -bestHit.inWX;
  const outWZ = -bestHit.inWZ;
  const relOutVel = velX * outWX + velZ * outWZ;
  const kSpring = 46000;
  const cDamp = relOutVel > 0 ? 5200 : 800;
  const normalF = Math.max(0, kSpring * bestHit.pen + cDamp * relOutVel);

  return {
    fx: bestHit.inWX * normalF,
    fz: bestHit.inWZ * normalF,
    penetrationM: bestHit.pen,
    inwardWorldX: bestHit.inWX,
    inwardWorldZ: bestHit.inWZ,
  };
}

export interface BarrierHullCollisionResult {
  pushX: number;
  pushZ: number;
  normalX: number;
  normalZ: number;
  penetrationM: number;
  contactWorldX: number;
  contactWorldZ: number;
  sideSign: number;
  sameSideMultiPoint: boolean;
}

/**
 * Evaluates horizontal-only chassis hull contact against active track barriers/guardrails.
 * Uses 6 perimeter points (4 corners + 2 side midpoints) so the body glides cleanly along walls
 * without wheels climbing the barrier or generating overturning roll torque.
 */
export function evaluateTrackBarrierHullCollision(
  track: CustomTrack,
  carX: number,
  carY: number,
  carZ: number,
  hullHalfW: number,
  hullFrontDist: number,
  hullRearDist: number,
  fwdX: number,
  fwdZ: number
): BarrierHullCollisionResult | null {
  if (track.blocks.length === 0) return null;

  const rightX = -fwdZ;
  const rightZ = fwdX;
  // Local test points: (sideRight, forwardOffset)
  const pts: Array<[number, number]> = [
    [-hullHalfW, hullFrontDist],
    [hullHalfW, hullFrontDist],
    [-hullHalfW, 0],
    [hullHalfW, 0],
    [-hullHalfW, -hullRearDist],
    [hullHalfW, -hullRearDist],
  ];

  let best: BarrierHullCollisionResult | null = null;
  let leftHits = 0;
  let rightHits = 0;

  for (let p = 0; p < pts.length; p++) {
    const [rOff, fOff] = pts[p];
    const px = carX + rightX * rOff + fwdX * fOff;
    const pz = carZ + rightZ * rOff + fwdZ * fOff;

    let ptBest: { pen: number; inWX: number; inWZ: number } | null = null;
    for (let bi = 0; bi < track.blocks.length; bi++) {
      const hit = queryBarrierPointAtBlock(track, track.blocks[bi], px, carY, pz);
      if (hit && (!ptBest || hit.pen > ptBest.pen)) {
        ptBest = hit;
      }
    }
    if (!ptBest) continue;

    if (rOff < 0) leftHits++;
    else rightHits++;

    if (!best || ptBest.pen > best.penetrationM) {
      best = {
        pushX: ptBest.inWX * ptBest.pen,
        pushZ: ptBest.inWZ * ptBest.pen,
        normalX: ptBest.inWX,
        normalZ: ptBest.inWZ,
        penetrationM: ptBest.pen,
        contactWorldX: px,
        contactWorldZ: pz,
        sideSign: rOff < 0 ? -1 : 1,
        sameSideMultiPoint: false,
      };
    }
  }

  if (best) {
    best.sameSideMultiPoint = best.sideSign < 0 ? leftHits >= 2 : rightHits >= 2;
  }
  return best;
}

// ---------- Loop Closure ("Chiudi Circuito") ----------

function makeConnectorBlock(
  id: string,
  fromExit: TrackPort,
  toEntry: TrackPort,
  handleInM: number,
  handleOutM: number,
  surfaceType: SurfaceType,
  surfaceLevel: SurfaceLevel,
  hasCurbs: boolean
): TrackBlock {
  const dx = toEntry.x - fromExit.x;
  const dz = toEntry.z - fromExit.z;
  const cos = Math.cos(fromExit.yawRad);
  const sin = Math.sin(fromExit.yawRad);
  const endLocalX = dx * cos - dz * sin;
  const endLocalZ = dx * sin + dz * cos;
  const endLocalY = toEntry.y - fromExit.y;
  const endYawDeltaRad = normalizeYawRad(toEntry.yawRad - fromExit.yawRad);

  return {
    id,
    type: 'connector',
    entryX: fromExit.x,
    entryY: fromExit.y,
    entryZ: fromExit.z,
    entryYawRad: fromExit.yawRad,
    mirror: false,
    roadWidthM: toEntry.widthM,
    entryWidthM: fromExit.widthM,
    surfaceType,
    surfaceLevel,
    hasCurbs,
    connector: {
      endLocalX,
      endLocalY,
      endLocalZ,
      endYawDeltaRad,
      handleInM,
      handleOutM,
    },
  };
}

function measureConnectorQuality(
  block: TrackBlock,
  minRadiusLimit = 10,
  maxArcRatio = 3.2
): {
  valid: boolean;
  minRadiusM: number;
  arcLengthM: number;
} {
  const N = 36;
  const pts: Array<{ x: number; z: number; tx: number; tz: number }> = [];
  let arcLengthM = 0;
  for (let i = 0; i <= N; i++) {
    const s = evalLocalCenterline(block, i / N);
    pts.push({ x: s.x, z: s.z, tx: s.tx, tz: s.tz });
    if (i > 0) {
      arcLengthM += Math.hypot(s.x - pts[i - 1].x, s.z - pts[i - 1].z);
    }
  }

  let minRadiusM = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const segLen = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    if (segLen < 1e-4) return { valid: false, minRadiusM: 0, arcLengthM };
    const dot = Math.max(-1, Math.min(1, pts[i].tx * pts[i - 1].tx + pts[i].tz * pts[i - 1].tz));
    const dAng = Math.acos(dot);
    if (dAng > 1e-4) {
      minRadiusM = Math.min(minRadiusM, segLen / dAng);
    }
  }

  const endDist = Math.hypot(
    block.connector?.endLocalX ?? 0,
    block.connector?.endLocalZ ?? 0
  );
  const valid =
    minRadiusM >= minRadiusLimit &&
    arcLengthM <= Math.max(45, endDist * maxArcRatio) &&
    arcLengthM >= 2.4;
  return { valid, minRadiusM, arcLengthM };
}

/**
 * Generates 1, 2, or 3 smooth C1 road connector blocks closing an open Exit port
 * back into the Start block's Entry port.
 */
export function autoCloseTrackLoop(blocks: TrackBlock[]): {
  ok: boolean;
  newBlocks: TrackBlock[];
  message: string;
} {
  if (blocks.length < 2) {
    return {
      ok: false,
      newBlocks: [],
      message: 'Aggiungi almeno 2 blocchi prima di chiudere il circuito.',
    };
  }

  const startBlock = blocks.find((b) => b.type === 'start' || b.isStart) ?? blocks[0];
  const open = getOpenTrackPorts(blocks);
  if (open.openExits.length === 0) {
    return {
      ok: false,
      newBlocks: [],
      message: 'Il circuito non ha uscite aperte (già chiuso).',
    };
  }

  const targetEntry =
    open.openEntries.find((e) => e.blockId === startBlock.id) ?? open.openEntries[0];
  if (!targetEntry) {
    return {
      ok: false,
      newBlocks: [],
      message: 'Tutti gli ingressi risultano già collegati.',
    };
  }

  // Prefer the last block's exit if open, otherwise the first open exit
  const lastBlockId = blocks[blocks.length - 1].id;
  const fromExit =
    open.openExits.find((e) => e.blockId === lastBlockId) ?? open.openExits[0];
  const sourceBlock = blocks.find((b) => b.id === fromExit.blockId) ?? blocks[blocks.length - 1];

  const dist = Math.hypot(targetEntry.x - fromExit.x, targetEntry.z - fromExit.z);
  const dy = Math.abs(targetEntry.y - fromExit.y);
  if (dist < 1.2 && dy < 0.45 && anglesClose(fromExit.yawRad, targetEntry.yawRad, 0.35)) {
    return {
      ok: false,
      newBlocks: [],
      message: 'Le estremità coincidono già: il circuito è chiuso!',
    };
  }

  const baseId = `conn_${Date.now().toString(36)}`;
  const surfType = sourceBlock.surfaceType;
  const surfLevel = sourceBlock.surfaceLevel;
  const hasCurbs = true;

  // 1. Try clean 1-segment Hermite curve across well-scaled tangent handle lengths
  if (dist >= 2.5) {
    let bestSingle: TrackBlock | null = null;
    let bestRadius = 0;
    for (const fIn of [0.55, 0.78, 1.02, 1.28]) {
      for (const fOut of [0.55, 0.78, 1.02, 1.28]) {
        if (Math.abs(fIn - fOut) > 0.55) continue;
        const hIn = Math.max(2, Math.min(180, dist * fIn));
        const hOut = Math.max(2, Math.min(180, dist * fOut));
        const candidate = makeConnectorBlock(
          `${baseId}_1`,
          fromExit,
          targetEntry,
          hIn,
          hOut,
          surfType,
          surfLevel,
          hasCurbs
        );
        const q = measureConnectorQuality(candidate, 10, 3.0);
        if (q.valid && q.minRadiusM > bestRadius) {
          bestRadius = q.minRadiusM;
          bestSingle = candidate;
        }
      }
    }
    if (bestSingle) {
      return {
        ok: true,
        newBlocks: [bestSingle],
        message: 'Circuito chiuso con raccordo fluido continuo.',
      };
    }
  }

  // Track centroid so multi-segment closures prefer sweeping outward rather than crossing the track
  let cx = 0;
  let cz = 0;
  for (const b of blocks) {
    cx += b.entryX;
    cz += b.entryZ;
  }
  cx /= blocks.length;
  cz /= blocks.length;

  // 2. Two-segment smooth sweeping loop
  const midX = (fromExit.x + targetEntry.x) * 0.5;
  const midZ = (fromExit.z + targetEntry.z) * 0.5;
  const chordX = targetEntry.x - fromExit.x;
  const chordZ = targetEntry.z - fromExit.z;
  const chordLen = Math.hypot(chordX, chordZ);
  const chordYaw = chordLen > 1e-3 ? Math.atan2(-chordX, -chordZ) : targetEntry.yawRad;
  const right = rightVectorXZ(chordYaw);
  const toTrackDot = (cx - midX) * right.rx + (cz - midZ) * right.rz;
  const preferredSide = toTrackDot >= 0 ? -1 : 1;

  let bestTwo: TrackBlock[] | null = null;
  let bestTwoRadius = 0;
  for (const side of [preferredSide, -preferredSide]) {
    for (const offsetM of [28, 48, 72, 96]) {
      for (const yawBias of [0, side * 0.65, Math.PI * 0.5 * side, Math.PI * 0.78 * side, Math.PI]) {
        const px = midX + right.rx * side * offsetM;
        const pz = midZ + right.rz * side * offsetM;
        if (Math.abs(px) > TRACK_WORLD_LIMIT_M || Math.abs(pz) > TRACK_WORLD_LIMIT_M) continue;
        const midPort: TrackPort = {
          blockId: `${baseId}_mid`,
          kind: 'exit',
          x: px,
          y: clampTrackElevationM((fromExit.y + targetEntry.y) * 0.5),
          z: pz,
          yawRad: normalizeYawRad(chordYaw + yawBias),
          widthM: fromExit.widthM,
        };
        const d1 = Math.hypot(midPort.x - fromExit.x, midPort.z - fromExit.z);
        const d2 = Math.hypot(targetEntry.x - midPort.x, targetEntry.z - midPort.z);
        for (const hScale of [0.72, 1.02]) {
          const seg1 = makeConnectorBlock(
            `${baseId}_a`,
            fromExit,
            { ...midPort, kind: 'entry' },
            Math.max(8, d1 * hScale),
            Math.max(8, d1 * hScale),
            surfType,
            surfLevel,
            hasCurbs
          );
          const seg2 = makeConnectorBlock(
            `${baseId}_b`,
            midPort,
            targetEntry,
            Math.max(8, d2 * hScale),
            Math.max(8, d2 * hScale),
            surfType,
            surfLevel,
            hasCurbs
          );
          const q1 = measureConnectorQuality(seg1, 9.5, 4.0);
          const q2 = measureConnectorQuality(seg2, 9.5, 4.0);
          if (q1.valid && q2.valid) {
            const minR = Math.min(q1.minRadiusM, q2.minRadiusM);
            if (minR > bestTwoRadius) {
              bestTwoRadius = minR;
              bestTwo = [seg1, seg2];
            }
          }
        }
      }
    }
  }
  if (bestTwo) {
    return {
      ok: true,
      newBlocks: bestTwo,
      message: 'Circuito chiuso con curva di rientro fluida.',
    };
  }

  // 3. Three-segment sweeping turnaround loop (handles parallel same-heading & arbitrary open arms)
  const fwdFrom = forwardVectorXZ(fromExit.yawRad);
  const rightFrom = rightVectorXZ(fromExit.yawRad);
  const fwdTo = forwardVectorXZ(targetEntry.yawRad);
  const rightTo = rightVectorXZ(targetEntry.yawRad);
  const midY = clampTrackElevationM((fromExit.y + targetEntry.y) * 0.5);

  let bestThree: TrackBlock[] | null = null;
  let bestThreeScore = -Infinity;

  for (const R of [30, 42]) {
    for (const side1 of [-1, 1] as const) {
      const exitCandidates: Array<{ port: TrackPort; h1: number }> = [
        // 180° sweeping U-turn out of fromExit
        {
          port: {
            blockId: `${baseId}_p1`,
            kind: 'exit',
            x: fromExit.x + rightFrom.rx * side1 * 2 * R,
            y: midY,
            z: fromExit.z + rightFrom.rz * side1 * 2 * R,
            yawRad: normalizeYawRad(fromExit.yawRad + Math.PI),
            widthM: fromExit.widthM,
          },
          h1: R * 2.55,
        },
        // 90° smooth turn out of fromExit
        {
          port: {
            blockId: `${baseId}_p1`,
            kind: 'exit',
            x: fromExit.x + fwdFrom.fx * R + rightFrom.rx * side1 * R,
            y: midY,
            z: fromExit.z + fwdFrom.fz * R + rightFrom.rz * side1 * R,
            yawRad: normalizeYawRad(fromExit.yawRad - side1 * Math.PI * 0.5),
            widthM: fromExit.widthM,
          },
          h1: R * 1.65,
        },
      ];

      for (const exitCand of exitCandidates) {
        const p1 = exitCand.port;
        if (Math.abs(p1.x) > TRACK_WORLD_LIMIT_M || Math.abs(p1.z) > TRACK_WORLD_LIMIT_M) continue;

        const entryCandidates: Array<{ port: TrackPort; h3: number }> = [
          // Straight approach behind targetEntry
          {
            port: {
              blockId: `${baseId}_p2`,
              kind: 'exit',
              x: targetEntry.x - fwdTo.fx * R * 1.35,
              y: midY,
              z: targetEntry.z - fwdTo.fz * R * 1.35,
              yawRad: targetEntry.yawRad,
              widthM: targetEntry.widthM,
            },
            h3: R * 0.65,
          },
        ];
        for (const side2 of [-1, 1] as const) {
          // 90° entry arc into targetEntry
          entryCandidates.push({
            port: {
              blockId: `${baseId}_p2`,
              kind: 'exit',
              x: targetEntry.x - fwdTo.fx * R + rightTo.rx * side2 * R,
              y: midY,
              z: targetEntry.z - fwdTo.fz * R + rightTo.rz * side2 * R,
              yawRad: normalizeYawRad(targetEntry.yawRad - side2 * Math.PI * 0.5),
              widthM: targetEntry.widthM,
            },
            h3: R * 1.65,
          });
        }

        for (const entryCand of entryCandidates) {
          const p2 = entryCand.port;
          if (Math.abs(p2.x) > TRACK_WORLD_LIMIT_M || Math.abs(p2.z) > TRACK_WORLD_LIMIT_M) continue;

          const seg1 = makeConnectorBlock(
            `${baseId}_t1`,
            fromExit,
            { ...p1, kind: 'entry' },
            exitCand.h1,
            exitCand.h1,
            surfType,
            surfLevel,
            hasCurbs
          );
          const seg3 = makeConnectorBlock(
            `${baseId}_t3`,
            p2,
            targetEntry,
            entryCand.h3,
            entryCand.h3,
            surfType,
            surfLevel,
            hasCurbs
          );
          const q1 = measureConnectorQuality(seg1, 10, 4.0);
          const q3 = measureConnectorQuality(seg3, 10, 4.0);
          if (!q1.valid || !q3.valid) continue;

          const d2 = Math.hypot(p2.x - p1.x, p2.z - p1.z);
          if (d2 < 8) continue;

          for (const h2Scale of [0.6, 0.9, 1.2]) {
            const seg2 = makeConnectorBlock(
              `${baseId}_t2`,
              p1,
              { ...p2, kind: 'entry' },
              Math.max(8, d2 * h2Scale),
              Math.max(8, d2 * h2Scale),
              surfType,
              surfLevel,
              hasCurbs
            );
            const q2 = measureConnectorQuality(seg2, 10, 3.6);
            if (!q2.valid) continue;

            const minR = Math.min(q1.minRadiusM, q2.minRadiusM, q3.minRadiusM);
            const totalArc = q1.arcLengthM + q2.arcLengthM + q3.arcLengthM;
            // Slightly prefer shorter total return & higher radius
            const score = minR - totalArc * 0.04;
            if (score > bestThreeScore) {
              bestThreeScore = score;
              bestThree = [seg1, seg2, seg3];
            }
          }
        }
      }
    }
  }

  if (bestThree) {
    return {
      ok: true,
      newBlocks: bestThree,
      message: 'Circuito chiuso con anello di rientro fluido.',
    };
  }

  return {
    ok: false,
    newBlocks: [],
    message: 'Posizione non allineabile automaticamente: avvicina l’uscita verso la Partenza.',
  };
}

// ---------- Legacy v1 Grid Track Migration ----------

const LEGACY_TYPE_MAP: Record<string, BlockType> = {
  start: 'start',
  straight: 'straight',
  curve_tight: 'curve_tight',
  curve_wide: 'curve_wide',
  curve_mega: 'curve_mega',
  chicane_s: 'chicane_s',
  hairpin: 'hairpin',
  ramp_gentle: 'ramp_gentle',
  ramp_steep: 'ramp_steep',
  ramp_long: 'ramp_long',
  ramp_mega: 'ramp_long',
  bump: 'bump',
};

/**
 * Upgrades a legacy vdl-track-v1 grid block { gx, gz, elevation, rotation }
 * into the continuous port-based v2 TrackBlock format cleanly.
 */
export function convertLegacyGridBlock(
  raw: Record<string, unknown>,
  idx: number,
  defaultWidth: RoadWidthOption
): TrackBlock | null {
  const rawType = typeof raw.type === 'string' ? raw.type : '';
  const mappedType = LEGACY_TYPE_MAP[rawType];
  if (!mappedType) return null;

  const gx = typeof raw.gx === 'number' ? raw.gx : 0;
  const gz = typeof raw.gz === 'number' ? raw.gz : 0;
  const elevation = typeof raw.elevation === 'number' ? Math.max(0, raw.elevation) : 0;
  const rotRaw = typeof raw.rotation === 'number' ? Math.round(raw.rotation) : 0;
  const rot = (((rotRaw % 4) + 4) % 4) as RotationSteps;
  const entryYawRad = normalizeYawRad(rot * (Math.PI / 2));

  // Legacy cells: compute old grid footprint & center
  let cellsW = 1;
  let cellsD = 1;
  if (rawType === 'curve_wide') {
    cellsW = 2;
    cellsD = 2;
  } else if (rawType === 'curve_mega') {
    cellsW = 3;
    cellsD = 3;
  } else if (rawType === 'chicane_s' || rawType === 'hairpin') {
    cellsW = 2;
    cellsD = 1;
  } else if (rawType === 'ramp_long') {
    cellsD = 2;
  } else if (rawType === 'ramp_mega') {
    cellsD = 3;
  }

  const swap = rot % 2 === 1;
  const spanX = swap ? cellsD : cellsW;
  const spanZ = swap ? cellsW : cellsD;
  const centerX = (gx + (spanX - 1) * 0.5) * CELL_SIZE_M;
  const centerZ = (gz + (spanZ - 1) * 0.5) * CELL_SIZE_M;

  // Legacy entry local coords relative to old block center
  let localEntryX = 0;
  let localEntryZ = (cellsD * CELL_SIZE_M) * 0.5;
  if (rawType === 'curve_tight') {
    localEntryX = 0;
    localEntryZ = 10;
  } else if (rawType === 'curve_wide') {
    localEntryX = -10;
    localEntryZ = 20;
  } else if (rawType === 'curve_mega') {
    localEntryX = -20;
    localEntryZ = 30;
  } else if (rawType === 'chicane_s') {
    localEntryX = -10;
    localEntryZ = 10;
  } else if (rawType === 'hairpin') {
    localEntryX = -10;
    localEntryZ = 10;
  }

  const cos = Math.cos(entryYawRad);
  const sin = Math.sin(entryYawRad);
  const entryX = centerX + localEntryX * cos + localEntryZ * sin;
  const entryZ = centerZ - localEntryX * sin + localEntryZ * cos;

  const surfaceType: SurfaceType =
    typeof raw.surfaceType === 'string' && raw.surfaceType in SURFACE_CATALOG
      ? (raw.surfaceType as SurfaceType)
      : 'dry_asphalt';
  const surfaceLevel: SurfaceLevel =
    raw.surfaceLevel === 1 || raw.surfaceLevel === 2 || raw.surfaceLevel === 3
      ? raw.surfaceLevel
      : 2;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `legacy_${idx}`,
    type: mappedType,
    entryX,
    entryY: elevation * ELEVATION_STEP_M,
    entryZ,
    entryYawRad,
    mirror: false,
    roadWidthM: defaultWidth,
    entryWidthM: defaultWidth,
    surfaceType,
    surfaceLevel,
    hasCurbs: Boolean(raw.hasCurbs),
  };
}

// ---------- Phase 5C-1: Track Ordering, Technical Spec Sheet & Layout Hashing ----------

export function orderTrackBlocks(blocks: TrackBlock[]): TrackBlock[] {
  if (blocks.length <= 1) return [...blocks];
  const startIdx = Math.max(
    0,
    blocks.findIndex((b) => b.type === 'start' || b.isStart)
  );
  const used = new Set<number>([startIdx]);
  const ordered: TrackBlock[] = [blocks[startIdx]];
  const ports = blocks.map((b) => getBlockPorts(b));

  while (ordered.length < blocks.length) {
    const lastBlock = ordered[ordered.length - 1];
    const lastIdx = blocks.indexOf(lastBlock);
    const lastExit = ports[lastIdx].exit;

    let bestNext = -1;
    let bestDist = Infinity;
    for (let i = 0; i < blocks.length; i++) {
      if (used.has(i)) continue;
      const en = ports[i].entry;
      const distXZ = Math.hypot(lastExit.x - en.x, lastExit.z - en.z);
      const distY = Math.abs(lastExit.y - en.y);
      const dYaw = Math.abs(normalizeYawRad(lastExit.yawRad - en.yawRad));
      if (distXZ <= 0.8 && distY <= 0.5 && dYaw <= 0.25 && distXZ < bestDist) {
        bestDist = distXZ;
        bestNext = i;
      }
    }

    if (bestNext === -1) {
      for (let i = 0; i < blocks.length; i++) {
        if (!used.has(i)) {
          bestNext = i;
          break;
        }
      }
    }
    if (bestNext === -1) break;
    used.add(bestNext);
    ordered.push(blocks[bestNext]);
  }

  return ordered;
}

export function isTrackClosedLoop(blocks: TrackBlock[]): boolean {
  if (blocks.length < 3) return false;
  const ordered = orderTrackBlocks(blocks);
  const firstPorts = getBlockPorts(ordered[0]);
  const lastPorts = getBlockPorts(ordered[ordered.length - 1]);
  const closureDistXZ = Math.hypot(
    lastPorts.exit.x - firstPorts.entry.x,
    lastPorts.exit.z - firstPorts.entry.z
  );
  const closureDistY = Math.abs(lastPorts.exit.y - firstPorts.entry.y);
  const closureYawDiff = Math.abs(
    normalizeYawRad(lastPorts.exit.yawRad - firstPorts.entry.yawRad)
  );
  return closureDistXZ <= 2.2 && closureDistY <= 0.65 && closureYawDiff <= 0.5;
}

export interface TrackSurfaceStat {
  surfaceType: SurfaceType;
  surfaceLevel: SurfaceLevel;
  label: string;
  accentHex: string;
  lengthM: number;
  percentage: number;
}

export interface TrackStats {
  blockCount: number;
  totalLengthM: number;
  totalLengthKm: number;
  minElevationM: number;
  maxElevationM: number;
  elevationGainM: number;
  maxSlopePct: number;
  minWidthM: number;
  maxWidthM: number;
  barrierMode: TrackBarrierMode;
  barrierLabel: string;
  isClosedCircuit: boolean;
  topologyLabel: 'Circuito Chiuso' | 'Tappa Aperta' | 'Pista Vuota';
  surfaces: TrackSurfaceStat[];
}

export function computeTrackStats(track: CustomTrack): TrackStats {
  const barrierMode: TrackBarrierMode = track.barrierMode === 'road' ? 'road' : 'circuit';
  const barrierLabel = BARRIER_MODE_CATALOG[barrierMode].shortLabel;
  const defaultWidth = getTrackRoadWidth(track);

  if (!track.blocks || track.blocks.length === 0) {
    return {
      blockCount: 0,
      totalLengthM: 0,
      totalLengthKm: 0,
      minElevationM: 0,
      maxElevationM: 0,
      elevationGainM: 0,
      maxSlopePct: 0,
      minWidthM: defaultWidth,
      maxWidthM: defaultWidth,
      barrierMode,
      barrierLabel,
      isClosedCircuit: false,
      topologyLabel: 'Pista Vuota',
      surfaces: [],
    };
  }

  const ordered = orderTrackBlocks(track.blocks);
  const isClosedCircuit = isTrackClosedLoop(ordered);
  const topologyLabel: TrackStats['topologyLabel'] = isClosedCircuit
    ? 'Circuito Chiuso'
    : 'Tappa Aperta';

  let totalLengthM = 0;
  let minElevationM = Infinity;
  let maxElevationM = -Infinity;
  let elevationGainM = 0;
  let maxSlopePct = 0;
  let minWidthM = Infinity;
  let maxWidthM = -Infinity;

  const surfaceBuckets = new Map<
    string,
    { surfaceType: SurfaceType; surfaceLevel: SurfaceLevel; lengthM: number }
  >();

  const SAMPLES_PER_BLOCK = 24;

  for (const block of ordered) {
    const exitW = block.roadWidthM;
    const entryW = block.entryWidthM ?? exitW;
    minWidthM = Math.min(minWidthM, exitW, entryW);
    maxWidthM = Math.max(maxWidthM, exitW, entryW);

    let blockLenM = 0;
    const s0 = evalLocalCenterline(block, 0);
    let prevW = localPointToWorld(block, s0.x, s0.y, s0.z);
    minElevationM = Math.min(minElevationM, prevW.wy);
    maxElevationM = Math.max(maxElevationM, prevW.wy);

    for (let st = 1; st <= SAMPLES_PER_BLOCK; st++) {
      const u = st / SAMPLES_PER_BLOCK;
      const s = evalLocalCenterline(block, u);
      const currW = localPointToWorld(block, s.x, s.y, s.z);
      const horizLen = Math.hypot(currW.wx - prevW.wx, currW.wz - prevW.wz);
      const dy = currW.wy - prevW.wy;

      blockLenM += horizLen;
      minElevationM = Math.min(minElevationM, currW.wy);
      maxElevationM = Math.max(maxElevationM, currW.wy);
      if (dy > 0) {
        elevationGainM += dy;
      }
      if (horizLen > 1e-4) {
        const slopePct = (Math.abs(dy) / horizLen) * 100;
        if (slopePct > maxSlopePct) {
          maxSlopePct = slopePct;
        }
      }
      prevW = currW;
    }

    totalLengthM += blockLenM;
    const key = `${block.surfaceType}:${block.surfaceLevel}`;
    const existing = surfaceBuckets.get(key);
    if (existing) {
      existing.lengthM += blockLenM;
    } else {
      surfaceBuckets.set(key, {
        surfaceType: block.surfaceType,
        surfaceLevel: block.surfaceLevel,
        lengthM: blockLenM,
      });
    }
  }

  const surfaces: TrackSurfaceStat[] = Array.from(surfaceBuckets.values())
    .sort((a, b) => b.lengthM - a.lengthM)
    .map((bucket) => {
      const cat = SURFACE_CATALOG[bucket.surfaceType];
      return {
        surfaceType: bucket.surfaceType,
        surfaceLevel: bucket.surfaceLevel,
        label: `${cat?.label ?? bucket.surfaceType} Lv.${bucket.surfaceLevel}`,
        accentHex: cat?.accentHex ?? '#94a3b8',
        lengthM: bucket.lengthM,
        percentage: totalLengthM > 0 ? (bucket.lengthM / totalLengthM) * 100 : 0,
      };
    });

  return {
    blockCount: ordered.length,
    totalLengthM,
    totalLengthKm: totalLengthM / 1000,
    minElevationM: Number.isFinite(minElevationM) ? minElevationM : 0,
    maxElevationM: Number.isFinite(maxElevationM) ? maxElevationM : 0,
    elevationGainM,
    maxSlopePct,
    minWidthM: Number.isFinite(minWidthM) ? minWidthM : defaultWidth,
    maxWidthM: Number.isFinite(maxWidthM) ? maxWidthM : defaultWidth,
    barrierMode,
    barrierLabel,
    isClosedCircuit,
    topologyLabel,
    surfaces,
  };
}

function fnv1aDualHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (ch + (i & 0xff)) >>> 0;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(36).padStart(7, '0')}${h2.toString(36).padStart(7, '0')}`;
}

function serializeBlocksGeometryForHash(blocks: TrackBlock[]): string {
  const ordered = orderTrackBlocks(blocks);
  return ordered
    .map((b) => {
      const cSlope =
        b.connector && (b.connector.entrySlopeRatio || b.connector.exitSlopeRatio)
          ? `,${(b.connector.entrySlopeRatio ?? 0).toFixed(4)},${(b.connector.exitSlopeRatio ?? 0).toFixed(4)}`
          : '';
      const c = b.connector
        ? `${b.connector.endLocalX.toFixed(2)},${b.connector.endLocalY.toFixed(2)},${b.connector.endLocalZ.toFixed(2)},${normalizeYawRad(b.connector.endYawDeltaRad).toFixed(3)},${b.connector.handleInM.toFixed(1)},${b.connector.handleOutM.toFixed(1)}${cSlope}`
        : '';
      return [
        b.type,
        b.entryX.toFixed(2),
        b.entryY.toFixed(2),
        b.entryZ.toFixed(2),
        normalizeYawRad(b.entryYawRad).toFixed(3),
        b.mirror ? '1' : '0',
        b.roadWidthM,
        b.entryWidthM ?? b.roadWidthM,
        (b.entrySlopeRatio ?? 0).toFixed(4),
        (b.exitSlopeRatio ?? 0).toFixed(4),
        b.surfaceType,
        b.surfaceLevel,
        b.hasCurbs ? '1' : '0',
        b.barrierOverride ?? 'auto',
        ...(b.isStart ? ['S'] : []),
        c,
      ].join('|');
    })
    .join(';');
}

/**
 * Deterministic layout hash based exclusively on block geometry, order, widths,
 * slopes, surfaces and barrier settings (ignores track name, id, updatedAt, biome, scenery).
 */
export function computeTrackLayoutHash(track: CustomTrack): string {
  const barrierMode: TrackBarrierMode = track.barrierMode === 'road' ? 'road' : 'circuit';
  const defaultW = getTrackRoadWidth(track);
  const terrainProfile = sanitizeTerrainProfile(track.terrainProfile);
  const terrainSeed = sanitizeTerrainSeed(track.terrainSeed);
  const terrainSuffix =
    terrainProfile === 'flat' ? '' : `|tp:${terrainProfile}:${terrainSeed}`;
  const canonical = `v1|${barrierMode}|${defaultW}|${serializeBlocksGeometryForHash(track.blocks ?? [])}${terrainSuffix}`;
  return `lh_${fnv1aDualHash(canonical)}`;
}

/**
 * Canonical content signature used by the Track Editor to detect unsaved edits
 * (includes name, biome, terrainProfile, terrainSeed, barrierMode, roadWidthM, blocks geometry/surfaces, and scenery;
 * excludes updatedAt and track id).
 */
export function computeTrackContentSignature(track: CustomTrack): string {
  const barrierMode: TrackBarrierMode = track.barrierMode === 'road' ? 'road' : 'circuit';
  const biome: TrackBiome = track.biome ?? 'green_plains';
  const terrainProfile = sanitizeTerrainProfile(track.terrainProfile);
  const terrainSeed = sanitizeTerrainSeed(track.terrainSeed);
  const defaultW = getTrackRoadWidth(track);
  const sceneryStr = (track.scenery ?? [])
    .map(
      (s) =>
        `${s.type}:${s.x.toFixed(2)},${s.z.toFixed(2)},${normalizeYawRad(s.yawRad).toFixed(3)},${s.scale.toFixed(2)}${s.widthM || s.depthM || s.heightM ? `,${(s.widthM ?? 0).toFixed(1)}x${(s.depthM ?? 0).toFixed(1)}x${(s.heightM ?? 0).toFixed(1)}` : ''}`
    )
    .join(';');
  const canonical = [
    track.name.trim(),
    biome,
    `${terrainProfile}:${terrainSeed}`,
    barrierMode,
    defaultW,
    serializeBlocksGeometryForHash(track.blocks ?? []),
    sceneryStr,
  ].join('##');
  return `sig_${fnv1aDualHash(canonical)}`;
}

/**
 * Returns the symmetric world half-extent (at least TRACK_WORLD_LIMIT_M = 460m)
 * needed to contain all blocks and scenery of the track cleanly.
 */
export function getTrackExtentM(
  track: Pick<CustomTrack, 'blocks' | 'scenery'> | null | undefined
): number {
  let maxAbs = TRACK_WORLD_LIMIT_M - 60;
  if (track?.blocks) {
    for (let i = 0; i < track.blocks.length; i++) {
      const b = track.blocks[i];
      maxAbs = Math.max(maxAbs, Math.abs(b.entryX), Math.abs(b.entryZ));
      const ports = getBlockPorts(b);
      maxAbs = Math.max(maxAbs, Math.abs(ports.exit.x), Math.abs(ports.exit.z));
      if (b.connector) {
        maxAbs = Math.max(
          maxAbs,
          Math.abs(b.entryX) + Math.abs(b.connector.endLocalX) + 20,
          Math.abs(b.entryZ) + Math.abs(b.connector.endLocalZ) + 20
        );
      }
    }
  }
  if (track?.scenery) {
    for (let i = 0; i < track.scenery.length; i++) {
      const s = track.scenery[i];
      const pad = Math.max(s.widthM ?? 0, s.depthM ?? 0, 12) * 0.5;
      maxAbs = Math.max(maxAbs, Math.abs(s.x) + pad, Math.abs(s.z) + pad);
    }
  }
  return Math.max(TRACK_WORLD_LIMIT_M, Math.min(2200, Math.ceil(maxAbs + 60)));
}

/**
 * Finds the active street/corner name at world position (wx, wz), preferring
 * blocks where the vehicle is strictly on the road surface, falling back to
 * nearby shoulders within 6m.
 */
export function findTrackStreetNameAt(
  track: Pick<CustomTrack, 'blocks'> | null | undefined,
  wx: number,
  wz: number
): string | null {
  if (!track?.blocks || track.blocks.length === 0) return null;
  let bestOnRoadName: string | null = null;
  let bestOnRoadMargin = -Infinity;
  let bestNearName: string | null = null;
  let bestNearMargin = -6.0;

  for (let i = 0; i < track.blocks.length; i++) {
    const b = track.blocks[i];
    if (!b.streetName) continue;
    const sample = evaluateTrackBlockAtWorld(b, wx, wz);
    if (!sample.insideCell) continue;
    if (sample.onRoad) {
      if (sample.signedRoadMargin > bestOnRoadMargin) {
        bestOnRoadMargin = sample.signedRoadMargin;
        bestOnRoadName = b.streetName;
      }
    } else if (sample.signedRoadMargin > bestNearMargin) {
      bestNearMargin = sample.signedRoadMargin;
      bestNearName = b.streetName;
    }
  }
  return bestOnRoadName ?? bestNearName;
}


