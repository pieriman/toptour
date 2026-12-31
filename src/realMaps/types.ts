export type RealMapScenario = 'circuit' | 'track' | 'rally';

export type RealMapWidthMode = 'real_125' | 'fixed';

export type RealMapSurfacePreference = 'auto_osm' | 'asphalt' | 'dirt';

export type RealMapTopologyMode = 'loop_gp' | 'point_to_point';

export interface RealMapWaypoint {
  id: string;
  lat: number;
  lon: number;
  label: string;
}

export interface RealMapSearchResult {
  id: string;
  label: string;
  sublabel: string;
  lat: number;
  lon: number;
  source: 'photon' | 'open_meteo';
}

export interface RealMapPreset {
  id: string;
  name: string;
  subtitle: string;
  scenario: RealMapScenario;
  topology: RealMapTopologyMode;
  surfacePref: RealMapSurfacePreference;
  widthMode: RealMapWidthMode;
  fixedWidthM?: number;
  center: { lat: number; lon: number; zoom: number };
  waypoints: Array<{ lat: number; lon: number; label?: string }>;
}

export interface RealMapExtractionConfig {
  name: string;
  scenario: RealMapScenario;
  topology: RealMapTopologyMode;
  widthMode: RealMapWidthMode;
  fixedWidthM: number;
  surfacePref: RealMapSurfacePreference;
}

export interface RealWorldTrackPoint {
  lat: number;
  lon: number;
  x: number;
  y: number;
  z: number;
  rawElevationM: number;
  widthM: number;
  rawWidthM: number;
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
  osmSurface: string;
  roadClass: string;
  roadUse: string;
  laneCount: number;
  isBridge: boolean;
  isTunnel: boolean;
  streetName?: string;
}

export type RealWorldBuildingCategory =
  | 'house'
  | 'apartment'
  | 'skyscraper'
  | 'historic_tower'
  | 'historic_monument'
  | 'factory';

export type RealWorldBuildingRoofStyle =
  | 'pitched'
  | 'dome'
  | 'spire_belfry'
  | 'parapet'
  | 'penthouse'
  | 'sawtooth';

export interface RealWorldBuildingPolygon {
  id: string;
  pointsXZ: Array<{ x: number; z: number }>;
  pointsLatLon: Array<{ lat: number; lon: number }>;
  centroidX: number;
  centroidZ: number;
  heightM: number;
  minHeightM: number;
  color?: string;
  isPart: boolean;
  buildingCategory?: RealWorldBuildingCategory;
  roofStyle?: RealWorldBuildingRoofStyle;
  isChurchLike?: boolean;
  isTrueMonument?: boolean;
  chimneyCount?: number;
  osmKind?: string;
  name?: string;
}

export interface RealWorldWaterPolygon {
  id: string;
  pointsXZ: Array<{ x: number; z: number }>;
  pointsLatLon: Array<{ lat: number; lon: number }>;
  waterClass: string;
  intermittent: boolean;
}

export interface RealWorldSideStreet {
  id: string;
  pointsXZ: Array<{ x: number; z: number }>;
  junctionX: number;
  junctionZ: number;
  outDirX: number;
  outDirZ: number;
  widthM: number;
  roadClass: string;
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
}

export interface RealWorldWeatherData {
  weather: 'sunny' | 'light_rain' | 'storm' | 'snow' | 'fog';
  weatherCode: number;
  weatherLabel: string;
  temperatureC: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
  isDay: boolean;
}

export interface RealWorldTrackStats {
  totalLengthKm: number;
  totalLengthM: number;
  elevationGainM: number;
  elevationLossM: number;
  minElevationM: number;
  maxElevationM: number;
  maxSlopePct: number;
  minWidthM: number;
  maxWidthM: number;
  asphaltPct: number;
  dirtPct: number;
  buildingCount: number;
  waterCount: number;
  isClosedLoop: boolean;
  closureDistanceM: number;
}

export interface RealWorldCityWall {
  id: string;
  pointsXZ: Array<{ x: number; z: number }>;
  heightM: number;
  thicknessM: number;
  name?: string;
}

export interface RealWorldCityGate {
  id: string;
  x: number;
  z: number;
  widthM: number;
  heightM: number;
  yawRad?: number;
  name?: string;
}

export type RealWorldPoiCategory =
  | 'food'
  | 'pharmacy'
  | 'fuel'
  | 'hotel'
  | 'shop'
  | 'monument';

export interface RealWorldRoadPoi {
  id: string;
  name: string;
  category: RealWorldPoiCategory;
  x: number;
  z: number;
  distanceToRoadM: number;
}

export interface RealWorldTrackData {
  id: string;
  version: 1;
  extractedAt: number;
  originLat: number;
  originLon: number;
  config: RealMapExtractionConfig;
  waypoints: RealMapWaypoint[];
  routingProvider: 'osrm' | 'valhalla';
  warnings: string[];
  points: RealWorldTrackPoint[];
  buildings: RealWorldBuildingPolygon[];
  waterPolygons: RealWorldWaterPolygon[];
  sideStreets?: RealWorldSideStreet[];
  cityWalls?: RealWorldCityWall[];
  cityGates?: RealWorldCityGate[];
  roadPois?: RealWorldRoadPoi[];
  weather: RealWorldWeatherData | null;
  stats: RealWorldTrackStats;
  layoutHash?: string;
  readyForStep2?: boolean;
}

export interface RealMapExtractionProgress {
  step: string;
  pct: number;
}

export interface RoadImperfectionSettings {
  enabled: boolean;
  roughnessPct: number; // 0 .. 100
}

export const DEFAULT_ROAD_IMPERFECTION_SETTINGS: RoadImperfectionSettings = {
  enabled: true,
  roughnessPct: 30,
};

