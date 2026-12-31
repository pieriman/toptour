import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import {
  classifyRealRoadSurface,
  cleanRealRouteLatLonPoints,
  computeBearingDeg,
  computeRealWorldTrackStats,
  decodePolyline,
  detectRouteBacktracking,
  estimateRoadWidthM,
  haversineDistanceM,
  latLonToLocalXZ,
  listTilesForRouteBBox,
  mapOpenMeteoWmoCodeToWeather,
  pointToSegmentDistSqXZ,
  removeServiceRoadUTurnDetours,
  smoothElevations,
  tilePixelToLatLon,
} from './realMapMath';
import {
  classifyExtractedBuildings,
  classifyPoiHint,
  type BuildingLanduseZone,
  type BuildingPoiHint,
} from './buildingClassification';
import { selectRoadPoisForSigns, type RawPoiCandidate } from './poiSigns';
import type {
  RealMapExtractionConfig,
  RealMapExtractionProgress,
  RealMapSearchResult,
  RealMapWaypoint,
  RealWorldBuildingPolygon,
  RealWorldCityGate,
  RealWorldCityWall,
  RealWorldRoadPoi,
  RealWorldSideStreet,
  RealWorldTrackData,
  RealWorldTrackPoint,
  RealWorldWaterPolygon,
  RealWorldWeatherData,
} from './types';

export type FetchLike = typeof fetch;

const OSRM_BASE = 'https://router.project-osrm.org/route/v1/driving';
const VALHALLA_ROUTE_URL = 'https://valhalla1.openstreetmap.de/route';
const VALHALLA_TRACE_URL = 'https://valhalla1.openstreetmap.de/trace_attributes';
const PHOTON_URL = 'https://photon.komoot.io/api/';
const OPEN_METEO_GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const OPEN_METEO_ELEVATION_URL = 'https://api.open-meteo.com/v1/elevation';
const OPEN_METEO_FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const OPENFREEMAP_TILEJSON_URL = 'https://tiles.openfreemap.org/planet';

const ELEVATION_BATCH_SIZE = 80;

let cachedOpenFreeMapTemplate: string | null = null;

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number,
  fetchImpl: FetchLike
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} da ${new URL(url).hostname}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Search addresses & locations via Photon API with automatic fallback to Open-Meteo Geocoding API.
 */
export async function searchRealMapPlaces(
  query: string,
  fetchImpl: FetchLike = globalThis.fetch
): Promise<RealMapSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  // 1. Primary: Photon API (omit unsupported lang=it so Photon returns local/Italian names cleanly)
  try {
    const photonUrl = `${PHOTON_URL}?q=${encodeURIComponent(trimmed)}&limit=6`;
    const data = await fetchJsonWithTimeout<{
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: {
          osm_id?: number;
          name?: string;
          street?: string;
          city?: string;
          town?: string;
          village?: string;
          state?: string;
          country?: string;
        };
      }>;
    }>(photonUrl, undefined, 7000, fetchImpl);

    const features = data.features ?? [];
    if (features.length > 0) {
      const results: RealMapSearchResult[] = [];
      for (let i = 0; i < features.length; i++) {
        const f = features[i];
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const lon = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const p = f.properties ?? {};
        const label = p.name || p.street || p.city || p.town || trimmed;
        const parts = [p.city || p.town || p.village, p.state, p.country].filter(
          (x): x is string => Boolean(x && x !== label)
        );
        results.push({
          id: `photon_${p.osm_id ?? i}_${lat.toFixed(4)}`,
          label,
          sublabel: parts.join(' · ') || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
          lat,
          lon,
          source: 'photon',
        });
      }
      if (results.length > 0) return results;
    }
  } catch {
    // Fall through to Open-Meteo Geocoding
  }

  // 2. Fallback: Open-Meteo Geocoding API
  const omUrl = `${OPEN_METEO_GEOCODE_URL}?name=${encodeURIComponent(trimmed)}&count=6&language=it&format=json`;
  const omData = await fetchJsonWithTimeout<{
    results?: Array<{
      id?: number;
      name?: string;
      latitude?: number;
      longitude?: number;
      admin1?: string;
      country?: string;
    }>;
  }>(omUrl, undefined, 7000, fetchImpl);

  const items = omData.results ?? [];
  return items
    .filter(
      (r) =>
        typeof r.latitude === 'number' &&
        typeof r.longitude === 'number' &&
        Number.isFinite(r.latitude) &&
        Number.isFinite(r.longitude)
    )
    .map((r, i) => {
      const label = r.name ?? trimmed;
      const sub = [r.admin1, r.country].filter(Boolean).join(' · ');
      return {
        id: `om_${r.id ?? i}_${r.latitude!.toFixed(4)}`,
        label,
        sublabel: sub || `${r.latitude!.toFixed(4)}, ${r.longitude!.toFixed(4)}`,
        lat: r.latitude!,
        lon: r.longitude!,
        source: 'open_meteo' as const,
      };
    });
}

export interface RouteStepSpan {
  streetName: string;
  lat: number;
  lon: number;
  coordCount: number;
}

export interface ComputedRouteResult {
  provider: 'osrm' | 'valhalla';
  coords: Array<{ lat: number; lon: number }>;
  stepSpans: RouteStepSpan[];
  distanceM: number;
  isClosedLoop: boolean;
  closureDistanceM: number;
  warnings: string[];
}

function parseOsrmRouteResponse(data: {
  code?: string;
  routes?: Array<{
    distance?: number;
    geometry?: { coordinates?: Array<[number, number]> };
    legs?: Array<{
      steps?: Array<{
        name?: string;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    }>;
  }>;
}): {
  coords: Array<{ lat: number; lon: number }>;
  stepSpans: RouteStepSpan[];
  distanceM: number;
} | null {
  if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) return null;
  const route = data.routes[0];
  const rawCoords = route.geometry?.coordinates ?? [];
  if (rawCoords.length < 2) return null;

  const coords = rawCoords.map(([lon, lat]) => ({ lat, lon }));
  const stepSpans: RouteStepSpan[] = [];
  for (const leg of route.legs ?? []) {
    for (const st of leg.steps ?? []) {
      const name = typeof st.name === 'string' ? st.name.trim() : '';
      const sc = st.geometry?.coordinates;
      if (name && sc && sc.length > 0) {
        const mid = sc[Math.floor(sc.length / 2)];
        stepSpans.push({
          streetName: name,
          lat: mid[1],
          lon: mid[0],
          coordCount: sc.length,
        });
      }
    }
  }

  return {
    coords,
    stepSpans,
    distanceM: typeof route.distance === 'number' ? route.distance : 0,
  };
}

async function queryOsrmRoute(
  waypoints: Array<{ lat: number; lon: number }>,
  continueStraight: boolean,
  fetchImpl: FetchLike
) {
  const coordStr = waypoints.map((w) => `${w.lon.toFixed(6)},${w.lat.toFixed(6)}`).join(';');
  const url = `${OSRM_BASE}/${coordStr}?overview=full&geometries=geojson&steps=true${
    continueStraight ? '&continue_straight=true' : ''
  }`;
  const json = await fetchJsonWithTimeout<Parameters<typeof parseOsrmRouteResponse>[0]>(
    url,
    undefined,
    10000,
    fetchImpl
  );
  return parseOsrmRouteResponse(json);
}

async function queryValhallaRoute(
  waypoints: Array<{ lat: number; lon: number }>,
  options: {
    closedLoop: boolean;
    avoidLocations?: Array<{ lat: number; lon: number }>;
  },
  fetchImpl: FetchLike
): Promise<{
  coords: Array<{ lat: number; lon: number }>;
  stepSpans: RouteStepSpan[];
  distanceM: number;
} | null> {
  const initHeading =
    waypoints.length >= 2
      ? Math.round(computeBearingDeg(waypoints[0].lat, waypoints[0].lon, waypoints[1].lat, waypoints[1].lon))
      : undefined;

  const locations = waypoints.map((w, idx) => {
    const loc: Record<string, unknown> = { lat: w.lat, lon: w.lon };
    if (options.closedLoop && initHeading !== undefined) {
      if (idx === 0) {
        loc.heading = initHeading;
        loc.heading_tolerance = 55;
      } else if (idx === waypoints.length - 1) {
        loc.heading = initHeading;
        loc.heading_tolerance = 70;
      }
    }
    return loc;
  });

  const body: Record<string, unknown> = {
    locations,
    costing: 'auto',
    costing_options: {
      auto: {
        ignore_oneways: true,
        ignore_restrictions: true,
        service_penalty: 2000,
        alley_factor: 5,
      },
    },
    directions_options: { units: 'kilometers', language: 'it-IT' },
  };
  if (options.avoidLocations && options.avoidLocations.length > 0) {
    body.exclude_locations = options.avoidLocations.slice(0, 6);
  }

  const data = await fetchJsonWithTimeout<{
    trip?: {
      summary?: { length?: number };
      legs?: Array<{
        shape?: string;
        maneuvers?: Array<{ street_names?: string[]; begin_shape_index?: number }>;
      }>;
    };
  }>(
    VALHALLA_ROUTE_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    11000,
    fetchImpl
  );

  const legs = data.trip?.legs ?? [];
  if (legs.length === 0) return null;

  const coords: Array<{ lat: number; lon: number }> = [];
  const stepSpans: RouteStepSpan[] = [];
  for (const leg of legs) {
    if (!leg.shape) continue;
    const decoded = decodePolyline(leg.shape, 6);
    const offset = coords.length;
    for (let i = 0; i < decoded.length; i++) {
      if (i === 0 && coords.length > 0) continue;
      coords.push(decoded[i]);
    }
    for (const m of leg.maneuvers ?? []) {
      const name = m.street_names?.[0]?.trim();
      const idx = offset + (m.begin_shape_index ?? 0);
      const pt = coords[Math.min(coords.length - 1, Math.max(0, idx))];
      if (name && pt) {
        stepSpans.push({
          streetName: name,
          lat: pt.lat,
          lon: pt.lon,
          coordCount: 1,
        });
      }
    }
  }

  if (coords.length < 2) return null;
  const distKm = data.trip?.summary?.length ?? 0;
  return {
    coords,
    stepSpans,
    distanceM: distKm * 1000,
  };
}

/**
 * Computes road route via Valhalla /route as PRIMARY engine (ignoring one-ways & turn restrictions
 * so custom real-world tracks can link streets naturally), with OSRM fallback if Valhalla fails.
 */
export async function computeRealMapRoute(
  waypoints: RealMapWaypoint[],
  topology: 'loop_gp' | 'point_to_point',
  fetchImpl: FetchLike = globalThis.fetch
): Promise<ComputedRouteResult> {
  if (waypoints.length < 2) {
    throw new Error('Inserisci almeno 2 waypoint (A e B) sulla mappa.');
  }

  const closedLoop = topology === 'loop_gp';
  const routeWaypoints = closedLoop
    ? [...waypoints, waypoints[0]]
    : [...waypoints];
  const warnings: string[] = [];

  // 1. Primary engine: Valhalla /route (ignore_oneways: true, ignore_restrictions: true)
  let valRes: Awaited<ReturnType<typeof queryValhallaRoute>> = null;
  try {
    valRes = await queryValhallaRoute(routeWaypoints, { closedLoop }, fetchImpl);
  } catch {
    valRes = null;
  }

  if (valRes) {
    valRes.coords = removeServiceRoadUTurnDetours(valRes.coords, closedLoop);
    const valBacktrack = detectRouteBacktracking(valRes.coords);
    const valEnd = valRes.coords[valRes.coords.length - 1];
    const valClosure = closedLoop
      ? haversineDistanceM(valEnd.lat, valEnd.lon, waypoints[0].lat, waypoints[0].lon)
      : 0;

    if (closedLoop && (valClosure > 25 || valBacktrack.hasBacktrack)) {
      warnings.push(
        `Chiusura anello a ${Math.round(valClosure)}m da A${
          valBacktrack.hasBacktrack ? ' con breve ritorno sullo stesso tratto' : ''
        }.`
      );
    }

    return {
      provider: 'valhalla',
      coords: valRes.coords,
      stepSpans: valRes.stepSpans,
      distanceM: valRes.distanceM,
      isClosedLoop: closedLoop && valClosure <= 25,
      closureDistanceM: valClosure,
      warnings,
    };
  }

  // 2. Fallback engine: OSRM (only if Valhalla failed or did not respond)
  let osrmRes: ReturnType<typeof parseOsrmRouteResponse> = null;
  try {
    osrmRes = await queryOsrmRoute(routeWaypoints, closedLoop, fetchImpl);
  } catch {
    osrmRes = null;
  }

  if (!osrmRes) {
    throw new Error(
      'Impossibile calcolare il percorso stradale tra questi waypoint (Valhalla e OSRM non disponibili o strada isolata).'
    );
  }

  osrmRes.coords = removeServiceRoadUTurnDetours(osrmRes.coords, closedLoop);
  const backtrack = detectRouteBacktracking(osrmRes.coords);
  const endCoord = osrmRes.coords[osrmRes.coords.length - 1];
  const closureDistM = closedLoop
    ? haversineDistanceM(endCoord.lat, endCoord.lon, waypoints[0].lat, waypoints[0].lon)
    : 0;

  if (closedLoop && (closureDistM > 25 || backtrack.hasBacktrack)) {
    warnings.push(
      `Attenzione sensi unici (fallback OSRM): chiusura GP a ${Math.round(closureDistM)}m da A${
        backtrack.hasBacktrack ? ' con tratto di ritorno sullo stesso senso' : ''
      }.`
    );
  }

  return {
    provider: 'osrm',
    coords: osrmRes.coords,
    stepSpans: osrmRes.stepSpans,
    distanceM: osrmRes.distanceM,
    isClosedLoop: closedLoop && closureDistM <= 25,
    closureDistanceM: closureDistM,
    warnings,
  };
}

/**
 * Resamples route coordinates evenly to cap total point count while preserving corner shape.
 */
export function resampleRouteCoords(
  coords: Array<{ lat: number; lon: number }>,
  maxPoints: number = 320,
  minSpacingM: number = 8
): Array<{ lat: number; lon: number }> {
  if (coords.length <= 2) return [...coords];

  const deduped: Array<{ lat: number; lon: number }> = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    const prev = deduped[deduped.length - 1];
    const isLast = i === coords.length - 1;
    const d = haversineDistanceM(prev.lat, prev.lon, coords[i].lat, coords[i].lon);
    if (d >= minSpacingM || isLast) {
      deduped.push(coords[i]);
    }
  }

  if (deduped.length <= maxPoints) return deduped;

  const out: Array<{ lat: number; lon: number }> = [deduped[0]];
  const step = (deduped.length - 1) / (maxPoints - 1);
  for (let k = 1; k < maxPoints - 1; k++) {
    out.push(deduped[Math.round(k * step)]);
  }
  out.push(deduped[deduped.length - 1]);
  return out;
}

interface TraceEdgeMeta {
  road_class?: string;
  surface?: string;
  use?: string;
  lane_count?: number;
  bridge?: boolean;
  tunnel?: boolean;
  names?: string[];
}

async function fetchValhallaTraceAttributes(
  routeCoords: Array<{ lat: number; lon: number }>,
  fetchImpl: FetchLike
): Promise<{
  edges: TraceEdgeMeta[];
  matchedEdgeByPointIdx: number[];
} | null> {
  const traceSample = resampleRouteCoords(routeCoords, 150, 12);
  try {
    const data = await fetchJsonWithTimeout<{
      edges?: TraceEdgeMeta[];
      matched_points?: Array<{ edge_index?: number }>;
    }>(
      VALHALLA_TRACE_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shape: traceSample.map((c) => ({ lat: c.lat, lon: c.lon })),
          costing: 'auto',
          shape_match: 'map_snap',
          filters: {
            attributes: [
              'edge.road_class',
              'edge.surface',
              'edge.use',
              'edge.lane_count',
              'edge.names',
              'edge.bridge',
              'edge.tunnel',
              'matched.edge_index',
            ],
            action: 'include',
          },
        }),
      },
      11000,
      fetchImpl
    );

    const edges = data.edges ?? [];
    const matched = data.matched_points ?? [];
    if (edges.length === 0 || matched.length === 0) return null;

    // Map each full routeCoord back to nearest traceSample matched edge_index
    const matchedEdgeByPointIdx = routeCoords.map((_, idx) => {
      const ratio = routeCoords.length > 1 ? idx / (routeCoords.length - 1) : 0;
      const traceIdx = Math.min(
        matched.length - 1,
        Math.max(0, Math.round(ratio * (matched.length - 1)))
      );
      const edgeIdx = matched[traceIdx]?.edge_index;
      if (typeof edgeIdx === 'number' && edgeIdx >= 0 && edgeIdx < edges.length) {
        return edgeIdx;
      }
      return -1;
    });

    return { edges, matchedEdgeByPointIdx };
  } catch {
    return null;
  }
}

/**
 * Queries Open-Meteo Elevation in batches of max 80 points and interpolates back to all route points.
 */
async function fetchOpenMeteoElevations(
  routeCoords: Array<{ lat: number; lon: number }>,
  fetchImpl: FetchLike
): Promise<number[]> {
  if (routeCoords.length === 0) return [];

  // Cap query points to <= 240 (3 batches of 80) for crisp response time, then interpolate cleanly
  const sampleIndices: number[] = [];
  const maxQueryPoints = 240;
  if (routeCoords.length <= maxQueryPoints) {
    for (let i = 0; i < routeCoords.length; i++) sampleIndices.push(i);
  } else {
    const step = (routeCoords.length - 1) / (maxQueryPoints - 1);
    for (let k = 0; k < maxQueryPoints - 1; k++) {
      sampleIndices.push(Math.round(k * step));
    }
    sampleIndices.push(routeCoords.length - 1);
  }

  const sampledElevs: number[] = new Array(sampleIndices.length).fill(0);

  for (let start = 0; start < sampleIndices.length; start += ELEVATION_BATCH_SIZE) {
    const chunk = sampleIndices.slice(start, start + ELEVATION_BATCH_SIZE);
    const lats = chunk.map((idx) => routeCoords[idx].lat.toFixed(5)).join(',');
    const lons = chunk.map((idx) => routeCoords[idx].lon.toFixed(5)).join(',');
    const url = `${OPEN_METEO_ELEVATION_URL}?latitude=${lats}&longitude=${lons}`;
    const data = await fetchJsonWithTimeout<{ elevation?: number[] }>(
      url,
      undefined,
      9000,
      fetchImpl
    );
    const vals = data.elevation ?? [];
    for (let k = 0; k < chunk.length; k++) {
      const v = vals[k];
      sampledElevs[start + k] = typeof v === 'number' && Number.isFinite(v) ? v : 0;
    }
  }

  if (sampleIndices.length === routeCoords.length) {
    return sampledElevs;
  }

  // Linearly interpolate elevation across intermediate route points
  const fullElevs = new Array<number>(routeCoords.length).fill(0);
  for (let s = 0; s < sampleIndices.length - 1; s++) {
    const i0 = sampleIndices[s];
    const i1 = sampleIndices[s + 1];
    const e0 = sampledElevs[s];
    const e1 = sampledElevs[s + 1];
    const span = Math.max(1, i1 - i0);
    for (let idx = i0; idx <= i1; idx++) {
      const t = (idx - i0) / span;
      fullElevs[idx] = e0 + (e1 - e0) * t;
    }
  }
  return fullElevs;
}

async function fetchLocalWeather(
  lat: number,
  lon: number,
  fetchImpl: FetchLike
): Promise<RealWorldWeatherData | null> {
  try {
    const url = `${OPEN_METEO_FORECAST_URL}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(
      4
    )}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day`;
    const data = await fetchJsonWithTimeout<{
      current?: {
        temperature_2m?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
        is_day?: number;
      };
    }>(url, undefined, 7000, fetchImpl);

    const cur = data.current;
    if (!cur) return null;
    const code = typeof cur.weather_code === 'number' ? cur.weather_code : 0;
    const mapped = mapOpenMeteoWmoCodeToWeather(code);
    return {
      weather: mapped.weather,
      weatherCode: code,
      weatherLabel: mapped.weatherLabel,
      temperatureC:
        typeof cur.temperature_2m === 'number' ? Math.round(cur.temperature_2m * 10) / 10 : 18,
      windSpeedKmh:
        typeof cur.wind_speed_10m === 'number' ? Math.round(cur.wind_speed_10m) : 8,
      windDirectionDeg:
        typeof cur.wind_direction_10m === 'number' ? Math.round(cur.wind_direction_10m) : 0,
      isDay: cur.is_day !== 0,
    };
  } catch {
    return null;
  }
}

export async function fetchRealWorldWeather(
  lat: number,
  lon: number,
  fetchImpl: FetchLike = fetch
): Promise<RealWorldWeatherData | null> {
  return fetchLocalWeather(lat, lon, fetchImpl);
}

export async function resolveOpenFreeMapTileTemplate(fetchImpl: FetchLike): Promise<string> {
  if (cachedOpenFreeMapTemplate) return cachedOpenFreeMapTemplate;
  try {
    const tileJson = await fetchJsonWithTimeout<{ tiles?: string[] }>(
      OPENFREEMAP_TILEJSON_URL,
      undefined,
      6000,
      fetchImpl
    );
    const tpl = tileJson.tiles?.[0];
    if (typeof tpl === 'string' && tpl.includes('{z}') && tpl.includes('{x}') && tpl.includes('{y}')) {
      cachedOpenFreeMapTemplate = tpl;
      return tpl;
    }
  } catch {
    // Fallback to known planet versioned endpoint if TileJSON request fails
  }
  return 'https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf';
}

const DRIVABLE_SIDE_ROAD_CLASSES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'minor',
  'residential',
  'unclassified',
  'track',
  'service',
  'living_street',
]);

const SIDE_ROAD_PRIORITY: Record<string, number> = {
  motorway: 6,
  trunk: 6,
  primary: 5,
  secondary: 4,
  tertiary: 3,
  minor: 2,
  residential: 2,
  unclassified: 2,
  service: 1,
  living_street: 1,
  track: 1,
};

function estimateSideRoadWidthM(roadClass: string): number {
  if (roadClass === 'motorway' || roadClass === 'trunk' || roadClass === 'primary') return 7.6;
  if (roadClass === 'secondary') return 6.8;
  if (roadClass === 'tertiary') return 6.0;
  if (roadClass === 'minor' || roadClass === 'residential' || roadClass === 'unclassified') return 5.2;
  if (roadClass === 'track') return 4.2;
  return 4.5;
}

function classifySideRoadSurface(
  roadClass: string,
  rawSurface: unknown
): 'dry_asphalt' | 'dirt_mud' | 'gravel' {
  const s = typeof rawSurface === 'string' ? rawSurface.toLowerCase() : '';
  if (
    s === 'compacted' ||
    s === 'gravel' ||
    s === 'fine_gravel' ||
    s === 'pebblestone'
  ) {
    return 'gravel';
  }
  if (
    roadClass === 'track' ||
    s === 'unpaved' ||
    s === 'dirt' ||
    s === 'ground' ||
    s === 'sand' ||
    s === 'earth' ||
    s === 'mud'
  ) {
    return 'dirt_mud';
  }
  return 'dry_asphalt';
}

export interface RawSideRoadCandidateLine {
  id: string;
  pointsXZ: Array<{ x: number; z: number }>;
  roadClass: string;
  surface: 'dry_asphalt' | 'dirt_mud' | 'gravel';
  widthM: number;
}

/**
 * Pure helper: extracts diverging drivable side-street stubs (55–70m outward from junctions)
 * from raw projected polylines that intersect or branch within ~12m of the main route.
 */
export function extractDivergingSideStreetsFromPolylines(
  lines: ReadonlyArray<RawSideRoadCandidateLine>,
  routePointsXZ: ReadonlyArray<{ x: number; z: number; widthM: number }>,
  options: {
    junctionRadiusM?: number;
    minReachFromRouteM?: number;
    maxStubLenM?: number;
    maxCount?: number;
  } = {}
): RealWorldSideStreet[] {
  if (lines.length === 0 || routePointsXZ.length < 2) return [];
  const junctionRadiusM = options.junctionRadiusM ?? 12.0;
  const junctionRadiusSq = junctionRadiusM * junctionRadiusM;
  const minReachFromRouteM = options.minReachFromRouteM ?? 20.0;
  const maxStubLenM = options.maxStubLenM ?? 68.0;
  const maxCount = options.maxCount ?? 80;

  const findNearestRouteInfo = (px: number, pz: number): { distSq: number; dist: number; tanX: number; tanZ: number } => {
    let bestSq = Infinity;
    let bestTx = 0;
    let bestTz = -1;
    for (let r = 0; r < routePointsXZ.length - 1; r++) {
      const a = routePointsXZ[r];
      const b = routePointsXZ[r + 1];
      const dSq = pointToSegmentDistSqXZ(px, pz, a.x, a.z, b.x, b.z);
      if (dSq < bestSq) {
        bestSq = dSq;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz) || 1;
        bestTx = dx / len;
        bestTz = dz / len;
      }
    }
    return { distSq: bestSq, dist: Math.sqrt(bestSq), tanX: bestTx, tanZ: bestTz };
  };

  const candidates: Array<{ street: RealWorldSideStreet; priority: number }> = [];

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const pts = line.pointsXZ;
    if (pts.length < 2) continue;

    // Sample vertices along line to find junction touches near the main route
    const touches: number[] = [];
    let wasNear = false;
    for (let pi = 0; pi < pts.length; pi++) {
      const info = findNearestRouteInfo(pts[pi].x, pts[pi].z);
      const isNear = info.distSq <= junctionRadiusSq;
      if (isNear) {
        // Record entry & exit boundary vertices of a route touch so both sides can branch outward
        if (!wasNear || pi === pts.length - 1) {
          touches.push(pi);
        } else if (pi + 1 < pts.length) {
          const nextInfo = findNearestRouteInfo(pts[pi + 1].x, pts[pi + 1].z);
          if (nextInfo.distSq > junctionRadiusSq) {
            touches.push(pi);
          }
        }
      }
      wasNear = isNear;
    }
    if (touches.length === 0) continue;

    for (const jIdx of touches) {
      const jPt = pts[jIdx];
      const jInfo = findNearestRouteInfo(jPt.x, jPt.z);

      for (const dir of [-1, 1] as const) {
        const branchPts: Array<{ x: number; z: number }> = [{ x: jPt.x, z: jPt.z }];
        let arcM = 0;
        let maxRouteDist = jInfo.dist;
        let prev = jPt;
        let idx = jIdx + dir;

        while (idx >= 0 && idx < pts.length && arcM < maxStubLenM) {
          const cur = pts[idx];
          const segLen = Math.hypot(cur.x - prev.x, cur.z - prev.z);
          if (segLen < 0.5) {
            idx += dir;
            continue;
          }

          if (arcM + segLen > maxStubLenM) {
            const frac = (maxStubLenM - arcM) / segLen;
            const clipped = { x: prev.x + (cur.x - prev.x) * frac, z: prev.z + (cur.z - prev.z) * frac };
            branchPts.push(clipped);
            const cInfo = findNearestRouteInfo(clipped.x, clipped.z);
            if (cInfo.dist > maxRouteDist) maxRouteDist = cInfo.dist;
            arcM = maxStubLenM;
            break;
          }

          const cInfo = findNearestRouteInfo(cur.x, cur.z);
          if (arcM >= 14 && cInfo.dist < 8.5) {
            // Re-entered main route quickly (parallel lane or duplicate carriageway)
            break;
          }
          branchPts.push({ x: cur.x, z: cur.z });
          if (cInfo.dist > maxRouteDist) maxRouteDist = cInfo.dist;
          arcM += segLen;
          prev = cur;
          idx += dir;
        }

        if (branchPts.length < 2 || arcM < 22 || maxRouteDist < minReachFromRouteM) continue;

        // Compute outward unit direction near the junction
        const lookPt = branchPts.find((p) => Math.hypot(p.x - jPt.x, p.z - jPt.z) >= 12) ?? branchPts[branchPts.length - 1];
        const odx = lookPt.x - jPt.x;
        const odz = lookPt.z - jPt.z;
        const olen = Math.hypot(odx, odz);
        if (olen < 6) continue;
        const outDirX = odx / olen;
        const outDirZ = odz / olen;

        // Discard branches that run nearly parallel along the main road centerline
        const alignDot = Math.abs(outDirX * jInfo.tanX + outDirZ * jInfo.tanZ);
        if (alignDot > 0.92 && maxRouteDist < 24) continue;

        candidates.push({
          priority: SIDE_ROAD_PRIORITY[line.roadClass] ?? 1,
          street: {
            id: `${line.id}_${jIdx}_${dir > 0 ? 'f' : 'b'}`,
            pointsXZ: branchPts,
            junctionX: jPt.x,
            junctionZ: jPt.z,
            outDirX,
            outDirZ,
            widthM: line.widthM,
            roadClass: line.roadClass,
            surface: line.surface,
          },
        });
      }
    }
  }

  // Sort higher-class roads first, then deduplicate overlapping junctions pointing in similar direction
  candidates.sort((a, b) => b.priority - a.priority || b.street.widthM - a.street.widthM);
  const kept: RealWorldSideStreet[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const s = candidates[i].street;
    let duplicate = false;
    for (let k = 0; k < kept.length; k++) {
      const ex = kept[k];
      const d = Math.hypot(s.junctionX - ex.junctionX, s.junctionZ - ex.junctionZ);
      if (d < 14) {
        const dot = s.outDirX * ex.outDirX + s.outDirZ * ex.outDirZ;
        if (dot > 0.65) {
          duplicate = true;
          break;
        }
      }
    }
    if (duplicate) continue;
    kept.push(s);
    if (kept.length >= maxCount) break;
  }

  return kept;
}

const OVERPASS_API_URL = 'https://overpass-api.de/api/interpreter';
const INTERESTING_LANDUSE_CLASSES = new Set(['industrial', 'commercial', 'residential']);

export interface OverpassCityDataResult {
  hints: BuildingPoiHint[];
  cityWalls: RealWorldCityWall[];
  cityGates: RealWorldCityGate[];
}

/**
 * Optional, non-blocking Overpass query (3s timeout) fetching landmark/historic/church/industrial
 * way & node centers PLUS historic city walls (barrier=city_wall) and ancient city gates
 * (historic=city_gate) inside the route bounding box. Silently returns empty arrays on error/timeout.
 */
export async function fetchOverpassCityData(params: {
  routeCoords: Array<{ lat: number; lon: number }>;
  originLat: number;
  originLon: number;
  fetchImpl: FetchLike;
  timeoutMs?: number;
}): Promise<OverpassCityDataResult> {
  const { routeCoords, originLat, originLon, fetchImpl, timeoutMs = 3500 } = params;
  if (routeCoords.length === 0) return { hints: [], cityWalls: [], cityGates: [] };

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (let i = 0; i < routeCoords.length; i++) {
    const c = routeCoords[i];
    if (c.lat < minLat) minLat = c.lat;
    if (c.lat > maxLat) maxLat = c.lat;
    if (c.lon < minLon) minLon = c.lon;
    if (c.lon > maxLon) maxLon = c.lon;
  }
  const pad = 0.0022;
  const south = minLat - pad;
  const west = minLon - pad;
  const north = maxLat + pad;
  const east = maxLon + pad;
  // Guard against overly huge regional bboxes that would time out Overpass
  if (!Number.isFinite(south) || north - south > 0.12 || east - west > 0.12) {
    return { hints: [], cityWalls: [], cityGates: [] };
  }

  const bbox = `${south.toFixed(5)},${west.toFixed(5)},${north.toFixed(5)},${east.toFixed(5)}`;
  const query = `[out:json][timeout:4];(nwr["historic"](${bbox});nwr["tourism"~"^(attraction|museum|artwork)$"](${bbox});nwr["man_made"~"^(tower|obelisk)$"](${bbox});nwr["amenity"="place_of_worship"](${bbox});nwr["building"~"^(cathedral|basilica|temple|church|tower|castle|industrial|warehouse)$"](${bbox});)->.pois;.pois out center tags 380;way["barrier"="city_wall"](${bbox});out geom tags 80;`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(OVERPASS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!res.ok) return { hints: [], cityWalls: [], cityGates: [] };
    const data = (await res.json()) as {
      elements?: Array<{
        type?: string;
        id?: number;
        lat?: number;
        lon?: number;
        center?: { lat?: number; lon?: number };
        geometry?: Array<{ lat?: number; lon?: number }>;
        tags?: Record<string, string | undefined>;
      }>;
    };
    const elements = data?.elements;
    if (!Array.isArray(elements)) return { hints: [], cityWalls: [], cityGates: [] };

    const hints: BuildingPoiHint[] = [];
    const cityWalls: RealWorldCityWall[] = [];
    const cityGates: RealWorldCityGate[] = [];
    const seenGateKeys = new Set<string>();

    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      if (!el.tags) continue;

      // 1. Historic city wall polyline (barrier=city_wall with geometry array)
      if (el.tags.barrier === 'city_wall' && Array.isArray(el.geometry) && el.geometry.length >= 2) {
        const pts: Array<{ x: number; z: number }> = [];
        for (let g = 0; g < el.geometry.length; g++) {
          const gp = el.geometry[g];
          if (typeof gp.lat !== 'number' || typeof gp.lon !== 'number') continue;
          pts.push(latLonToLocalXZ(gp.lat, gp.lon, originLat, originLon));
        }
        if (pts.length >= 2) {
          const rawH = Number(el.tags.height ?? '');
          const heightM =
            Number.isFinite(rawH) && rawH >= 3 ? Math.min(18, rawH) : 9.5;
          const rawW = Number(el.tags.width ?? '');
          const thicknessM =
            Number.isFinite(rawW) && rawW >= 1.2 ? Math.min(5.0, rawW) : 2.6;
          cityWalls.push({
            id: `osm_wall_${el.id ?? i}`,
            pointsXZ: pts,
            heightM,
            thicknessM,
            ...(el.tags.name ? { name: el.tags.name } : {}),
          });
        }
        continue;
      }

      const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
      const lon = typeof el.lon === 'number' ? el.lon : el.center?.lon;
      if (typeof lat !== 'number' || typeof lon !== 'number') continue;
      const xz = latLonToLocalXZ(lat, lon, originLat, originLon);

      // 2. Ancient arched city gate (historic=city_gate, e.g., Porta Pispini)
      if (el.tags.historic === 'city_gate') {
        const gk = `${Math.round(xz.x * 0.2)}_${Math.round(xz.z * 0.2)}`;
        if (!seenGateKeys.has(gk)) {
          seenGateKeys.add(gk);
          const rawH = Number(el.tags.height ?? '');
          const heightM =
            Number.isFinite(rawH) && rawH >= 5 ? Math.min(20, rawH) : 11.5;
          const rawW = Number(el.tags.width ?? '');
          const widthM =
            Number.isFinite(rawW) && rawW >= 4 ? Math.min(16, rawW) : 8.5;
          cityGates.push({
            id: `osm_gate_${el.id ?? i}`,
            x: xz.x,
            z: xz.z,
            widthM,
            heightM,
            ...(el.tags.name ? { name: el.tags.name } : {}),
          });
        }
        continue;
      }

      // 3. Landmark/church/tower/industrial POI hint
      const hint = classifyPoiHint({
        x: xz.x,
        z: xz.z,
        historic: el.tags.historic,
        tourism: el.tags.tourism,
        manMade: el.tags.man_made,
        amenity: el.tags.amenity,
        buildingTag: el.tags.building,
        name: el.tags.name,
      });
      if (hint) hints.push(hint);
    }
    return { hints, cityWalls, cityGates };
  } catch {
    return { hints: [], cityWalls: [], cityGates: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOverpassLandmarkHints(params: {
  routeCoords: Array<{ lat: number; lon: number }>;
  originLat: number;
  originLon: number;
  fetchImpl: FetchLike;
  timeoutMs?: number;
}): Promise<BuildingPoiHint[]> {
  const res = await fetchOverpassCityData(params);
  return res.hints;
}

async function fetchOpenFreeMapBuildingsAndWater(params: {
  routeCoords: Array<{ lat: number; lon: number }>;
  routePointsXZ: Array<{ x: number; z: number; widthM: number }>;
  originLat: number;
  originLon: number;
  fetchImpl: FetchLike;
}): Promise<{
  buildings: RealWorldBuildingPolygon[];
  waterPolygons: RealWorldWaterPolygon[];
  sideStreets: RealWorldSideStreet[];
  cityWalls: RealWorldCityWall[];
  cityGates: RealWorldCityGate[];
  roadPois: RealWorldRoadPoi[];
  tileCount: number;
  warning?: string;
}> {
  const { routeCoords, routePointsXZ, originLat, originLon, fetchImpl } = params;
  const tiles = listTilesForRouteBBox(routeCoords, 0.0022, 14, 24);
  if (tiles.length === 0) {
    return {
      buildings: [],
      waterPolygons: [],
      sideStreets: [],
      cityWalls: [],
      cityGates: [],
      roadPois: [],
      tileCount: 0,
    };
  }

  // Launch optional non-blocking Overpass query in parallel with tile resolution & downloads
  const overpassPromise = fetchOverpassCityData({
    routeCoords,
    originLat,
    originLon,
    fetchImpl,
    timeoutMs: 3500,
  });

  const template = await resolveOpenFreeMapTileTemplate(fetchImpl);
  const buildings: RealWorldBuildingPolygon[] = [];
  const waterPolygons: RealWorldWaterPolygon[] = [];
  const sideRoadLines: RawSideRoadCandidateLine[] = [];
  const tilePoiHints: BuildingPoiHint[] = [];
  const rawRoadPoiCandidates: RawPoiCandidate[] = [];
  const landuseZones: BuildingLanduseZone[] = [];
  const seenBuildingKeys = new Set<string>();
  const seenWaterKeys = new Set<string>();
  const seenPoiKeys = new Set<string>();
  const seenRoadPoiKeys = new Set<string>();
  let failedTiles = 0;

  const CONCURRENCY = 6;
  for (let start = 0; start < tiles.length; start += CONCURRENCY) {
    const batch = tiles.slice(start, start + CONCURRENCY);
    await Promise.all(
      batch.map(async (tile) => {
        const url = template
          .replace('{z}', String(tile.z))
          .replace('{x}', String(tile.x))
          .replace('{y}', String(tile.y));
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8000);
          const res = await fetchImpl(url, { signal: controller.signal });
          clearTimeout(timer);
          if (!res.ok) {
            failedTiles++;
            return;
          }
          const buf = await res.arrayBuffer();
          const vt = new VectorTile(new PbfReader(new Uint8Array(buf)));

          // 1. Buildings (including building:part, render_height, render_min_height, hide_3d, colour)
          for (const layerName of ['building', 'building:part']) {
            const layer = vt.layers[layerName];
            if (!layer) continue;
            const extent = layer.extent || 4096;
            for (let i = 0; i < layer.length; i++) {
              const feat = layer.feature(i);
              if (feat.type !== 3) continue; // Polygon only
              const props = feat.properties ?? {};
              const hide3d = props.hide_3d === true || props.hide_3d === 1 || props.hide_3d === 'true';
              const isPart =
                layerName === 'building:part' ||
                Boolean(props['building:part']) ||
                Boolean(props.part) ||
                Number(props.render_min_height ?? props.min_height ?? 0) > 0;
              if (hide3d && !isPart) continue;

              const rings = feat.loadGeometry();
              if (!rings || rings.length === 0) continue;

              const rawHeight = Number(props.render_height ?? props.height ?? 9);
              const rawMinHeight = Number(props.render_min_height ?? props.min_height ?? 0);
              const heightM = Math.max(
                3,
                Math.min(180, Number.isFinite(rawHeight) ? rawHeight : 9)
              );
              const minHeightM = Math.max(
                0,
                Math.min(heightM - 1, Number.isFinite(rawMinHeight) ? rawMinHeight : 0)
              );
              const color =
                typeof props.colour === 'string' && props.colour.trim()
                  ? props.colour.trim()
                  : typeof props.color === 'string' && props.color.trim()
                    ? props.color.trim()
                    : undefined;

              // OpenFreeMap merges all buildings sharing height/color inside a tile into a single MultiPolygon feature:
              // iterate EVERY outer ring (MVT 2.1: outer rings have positive signed area in tile pixel coords; holes are negative).
              let hitCap = false;
              for (let rIdx = 0; rIdx < rings.length; rIdx++) {
                const outerRing = rings[rIdx];
                if (!outerRing || outerRing.length < 3) continue;
                if (rings.length > 1) {
                  let area2 = 0;
                  for (let a = 0; a < outerRing.length; a++) {
                    const p0 = outerRing[a];
                    const p1 = outerRing[(a + 1) % outerRing.length];
                    area2 += p0.x * p1.y - p1.x * p0.y;
                  }
                  if (area2 <= 0) continue; // skip inner courtyard holes
                }

                const pointsXZ: Array<{ x: number; z: number }> = [];
                const pointsLatLon: Array<{ lat: number; lon: number }> = [];
                let sumX = 0;
                let sumZ = 0;

                for (let pIdx = 0; pIdx < outerRing.length; pIdx++) {
                  const pt = outerRing[pIdx];
                  const ll = tilePixelToLatLon(tile.x, tile.y, tile.z, extent, pt.x, pt.y);
                  const xz = latLonToLocalXZ(ll.lat, ll.lon, originLat, originLon);
                  pointsLatLon.push(ll);
                  pointsXZ.push(xz);
                  sumX += xz.x;
                  sumZ += xz.z;
                }
                if (pointsXZ.length < 3) continue;

                const centroidX = sumX / pointsXZ.length;
                const centroidZ = sumZ / pointsXZ.length;

                const dedupKey = `${Math.round(centroidX * 0.5)}_${Math.round(centroidZ * 0.5)}_${Math.round(heightM)}`;
                if (seenBuildingKeys.has(dedupKey)) continue;

                // Keep ALL real buildings fixed with 0.4m <= distM <= 165m from route centerline
                // (courtyard/ring blocks wrapping narrow bends can have centroids close to the road)
                let minCenterDistSq = Infinity;
                for (let r = 0; r < routePointsXZ.length - 1; r++) {
                  const a = routePointsXZ[r];
                  const b = routePointsXZ[r + 1];
                  const dSq = pointToSegmentDistSqXZ(centroidX, centroidZ, a.x, a.z, b.x, b.z);
                  if (dSq < minCenterDistSq) {
                    minCenterDistSq = dSq;
                    if (dSq < 0.4 * 0.4) break;
                  }
                }
                const distM = Math.sqrt(minCenterDistSq);
                if (!Number.isFinite(distM) || distM < 0.4 || distM > 165) continue;

                const rawBuildingKind =
                  typeof props.building === 'string' && props.building.trim()
                    ? props.building.trim().toLowerCase()
                    : typeof props.class === 'string' && props.class.trim()
                      ? props.class.trim().toLowerCase()
                      : undefined;

                const candidate: RealWorldBuildingPolygon = {
                  id: `ofm_b_${tile.x}_${tile.y}_${i}_${rIdx}`,
                  pointsXZ,
                  pointsLatLon,
                  centroidX,
                  centroidZ,
                  heightM,
                  minHeightM,
                  color,
                  isPart,
                  ...(rawBuildingKind ? { osmKind: rawBuildingKind } : {}),
                };

                seenBuildingKeys.add(dedupKey);
                buildings.push(candidate);
                if (buildings.length >= 2500) {
                  hitCap = true;
                  break;
                }
              }
              if (hitCap) break;
            }
          }

          // 2. Water polygons
          const waterLayer = vt.layers.water;
          if (waterLayer) {
            const extent = waterLayer.extent || 4096;
            for (let i = 0; i < waterLayer.length; i++) {
              const feat = waterLayer.feature(i);
              if (feat.type !== 3) continue;
              const props = feat.properties ?? {};
              const rings = feat.loadGeometry();
              if (!rings || rings.length === 0 || rings[0].length < 3) continue;
              const outerRing = rings[0];

              const pointsXZ: Array<{ x: number; z: number }> = [];
              const pointsLatLon: Array<{ lat: number; lon: number }> = [];
              let sumX = 0;
              let sumZ = 0;
              for (let pIdx = 0; pIdx < outerRing.length; pIdx++) {
                const pt = outerRing[pIdx];
                const ll = tilePixelToLatLon(tile.x, tile.y, tile.z, extent, pt.x, pt.y);
                const xz = latLonToLocalXZ(ll.lat, ll.lon, originLat, originLon);
                pointsLatLon.push(ll);
                pointsXZ.push(xz);
                sumX += xz.x;
                sumZ += xz.z;
              }
              const dedupKey = `w_${Math.round((sumX / pointsXZ.length) * 0.25)}_${Math.round((sumZ / pointsXZ.length) * 0.25)}`;
              if (seenWaterKeys.has(dedupKey)) continue;
              seenWaterKeys.add(dedupKey);

              waterPolygons.push({
                id: `ofm_w_${tile.x}_${tile.y}_${i}`,
                pointsXZ,
                pointsLatLon,
                waterClass: typeof props.class === 'string' ? props.class : 'water',
                intermittent: props.intermittent === 1 || props.intermittent === true,
              });
            }
          }

          // 3. Drivable side roads from transportation layer (reusing already-downloaded z=14 tile)
          const transLayer = vt.layers.transportation;
          if (transLayer) {
            const extent = transLayer.extent || 4096;
            for (let i = 0; i < transLayer.length; i++) {
              const feat = transLayer.feature(i);
              if (feat.type !== 2) continue; // LineString / MultiLineString only
              const props = feat.properties ?? {};
              const roadClass = typeof props.class === 'string' ? props.class.toLowerCase() : '';
              if (!DRIVABLE_SIDE_ROAD_CLASSES.has(roadClass)) continue;
              if (props.brunnel === 'tunnel' && Number(props.layer ?? 0) < 0) continue;
              const serviceTag = typeof props.service === 'string' ? props.service.toLowerCase() : '';
              if (serviceTag === 'parking_aisle' || serviceTag === 'driveway') continue;

              const lines = feat.loadGeometry();
              const widthM = estimateSideRoadWidthM(roadClass);
              const surface = classifySideRoadSurface(roadClass, props.surface);
              for (let lIdx = 0; lIdx < lines.length; lIdx++) {
                const rawLine = lines[lIdx];
                if (!rawLine || rawLine.length < 2) continue;
                const pointsXZ: Array<{ x: number; z: number }> = [];
                for (let pIdx = 0; pIdx < rawLine.length; pIdx++) {
                  const pt = rawLine[pIdx];
                  const ll = tilePixelToLatLon(tile.x, tile.y, tile.z, extent, pt.x, pt.y);
                  pointsXZ.push(latLonToLocalXZ(ll.lat, ll.lon, originLat, originLon));
                }
                sideRoadLines.push({
                  id: `ofm_s_${tile.x}_${tile.y}_${i}_${lIdx}`,
                  pointsXZ,
                  roadClass,
                  surface,
                  widthM,
                });
              }
            }
          }

          // 4. POIs for historic/religious/monument/tower classification + real roadside signage (reusing z=14 tile)
          const poiLayer = vt.layers.poi;
          if (poiLayer) {
            const extent = poiLayer.extent || 4096;
            for (let i = 0; i < poiLayer.length; i++) {
              const feat = poiLayer.feature(i);
              if (feat.type !== 1) continue; // Point only
              const props = feat.properties ?? {};
              const pts = feat.loadGeometry();
              if (!pts || pts.length === 0 || pts[0].length === 0) continue;
              const p = pts[0][0];
              const ll = tilePixelToLatLon(tile.x, tile.y, tile.z, extent, p.x, p.y);
              const xz = latLonToLocalXZ(ll.lat, ll.lon, originLat, originLon);
              const clsName = typeof props.class === 'string' ? props.class : undefined;
              const subName = typeof props.subclass === 'string' ? props.subclass : undefined;
              const poiName = typeof props.name === 'string' ? props.name.trim() : '';

              if (poiName.length >= 2) {
                const rpKey = `${Math.round(xz.x * 0.4)}_${Math.round(xz.z * 0.4)}_${poiName.toLowerCase().slice(0, 14)}`;
                if (!seenRoadPoiKeys.has(rpKey)) {
                  seenRoadPoiKeys.add(rpKey);
                  rawRoadPoiCandidates.push({
                    id: `ofm_poi_${tile.x}_${tile.y}_${i}`,
                    name: poiName,
                    className: clsName,
                    subclass: subName,
                    x: xz.x,
                    z: xz.z,
                  });
                }
              }

              const hint = classifyPoiHint({
                x: xz.x,
                z: xz.z,
                className: clsName,
                subclass: subName,
                name: poiName || undefined,
              });
              if (!hint) continue;
              const dedupKey = `p_${Math.round(xz.x * 0.25)}_${Math.round(xz.z * 0.25)}_${hint.kind}`;
              if (seenPoiKeys.has(dedupKey)) continue;
              seenPoiKeys.add(dedupKey);
              tilePoiHints.push(hint);
            }
          }

          // 5. Landuse polygons for industrial/commercial/residential zones (reusing z=14 tile)
          const landuseLayer = vt.layers.landuse;
          if (landuseLayer) {
            const extent = landuseLayer.extent || 4096;
            for (let i = 0; i < landuseLayer.length; i++) {
              const feat = landuseLayer.feature(i);
              if (feat.type !== 3) continue; // Polygon only
              const props = feat.properties ?? {};
              const luClass = typeof props.class === 'string' ? props.class.toLowerCase() : '';
              if (!INTERESTING_LANDUSE_CLASSES.has(luClass)) continue;
              const rings = feat.loadGeometry();
              if (!rings || rings.length === 0) continue;
              for (let rIdx = 0; rIdx < rings.length; rIdx++) {
                const outerRing = rings[rIdx];
                if (!outerRing || outerRing.length < 3) continue;
                if (rings.length > 1) {
                  let area2 = 0;
                  for (let a = 0; a < outerRing.length; a++) {
                    const p0 = outerRing[a];
                    const p1 = outerRing[(a + 1) % outerRing.length];
                    area2 += p0.x * p1.y - p1.x * p0.y;
                  }
                  if (area2 <= 0) continue;
                }
                const pointsXZ: Array<{ x: number; z: number }> = [];
                let minX = Infinity;
                let maxX = -Infinity;
                let minZ = Infinity;
                let maxZ = -Infinity;
                for (let pIdx = 0; pIdx < outerRing.length; pIdx++) {
                  const pt = outerRing[pIdx];
                  const ll = tilePixelToLatLon(tile.x, tile.y, tile.z, extent, pt.x, pt.y);
                  const xz = latLonToLocalXZ(ll.lat, ll.lon, originLat, originLon);
                  pointsXZ.push(xz);
                  if (xz.x < minX) minX = xz.x;
                  if (xz.x > maxX) maxX = xz.x;
                  if (xz.z < minZ) minZ = xz.z;
                  if (xz.z > maxZ) maxZ = xz.z;
                }
                if (pointsXZ.length >= 3) {
                  landuseZones.push({
                    pointsXZ,
                    landuseClass: luClass,
                    minX,
                    maxX,
                    minZ,
                    maxZ,
                  });
                }
              }
            }
          }
        } catch {
          failedTiles++;
        }
      })
    );
  }

  const overpassData = await overpassPromise;
  const allPoiHints =
    overpassData.hints.length > 0 ? [...tilePoiHints, ...overpassData.hints] : tilePoiHints;
  classifyExtractedBuildings(buildings, allPoiHints, landuseZones);

  // Merge named Overpass historic/landmark hints into road sign candidates so famous monuments always appear
  for (let i = 0; i < overpassData.hints.length; i++) {
    const h = overpassData.hints[i];
    if (!h.name || h.isIndustrial) continue;
    rawRoadPoiCandidates.push({
      id: `osm_poi_${i}_${Math.round(h.x)}_${Math.round(h.z)}`,
      name: h.name,
      historic: h.isHistoric ? h.kind : undefined,
      manMade: h.isTower ? 'tower' : undefined,
      amenity: h.isChurchLike ? 'place_of_worship' : undefined,
      x: h.x,
      z: h.z,
    });
  }
  const roadPois = selectRoadPoisForSigns(rawRoadPoiCandidates, routePointsXZ);

  const sideStreets = extractDivergingSideStreetsFromPolylines(sideRoadLines, routePointsXZ, {
    junctionRadiusM: 12.0,
    minReachFromRouteM: 20.0,
    maxStubLenM: 68.0,
    maxCount: 80,
  });

  return {
    buildings,
    waterPolygons,
    sideStreets,
    cityWalls: overpassData.cityWalls,
    cityGates: overpassData.cityGates,
    roadPois,
    tileCount: tiles.length,
    ...(failedTiles === tiles.length
      ? { warning: 'Tile vettoriali OpenFreeMap non raggiungibili: edifici/acqua 0.' }
      : {}),
  };
}

function findNearestOsrmStreetName(
  lat: number,
  lon: number,
  spans: RouteStepSpan[]
): string | undefined {
  let bestName: string | undefined;
  let bestDist = Infinity;
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    const d = haversineDistanceM(lat, lon, s.lat, s.lon);
    if (d < bestDist) {
      bestDist = d;
      bestName = s.streetName;
    }
  }
  return bestDist <= 650 ? bestName : undefined;
}

/**
 * Full real-world track extraction pipeline isolated inside src/realMaps/.
 */
export async function extractRealWorldTrackData(params: {
  waypoints: RealMapWaypoint[];
  config: RealMapExtractionConfig;
  onProgress?: (p: RealMapExtractionProgress) => void;
  fetchImpl?: FetchLike;
}): Promise<RealWorldTrackData> {
  const { waypoints, config, onProgress, fetchImpl = globalThis.fetch } = params;
  const warnings: string[] = [];

  onProgress?.({ step: 'Calcolo percorso stradale (OSRM / Valhalla)...', pct: 12 });
  const route = await computeRealMapRoute(waypoints, config.topology, fetchImpl);
  warnings.push(...route.warnings);

  const preCleanedCoords = removeServiceRoadUTurnDetours(route.coords, route.isClosedLoop);
  const resampledCoords = resampleRouteCoords(preCleanedCoords, 400, 6);
  const denseCoords = cleanRealRouteLatLonPoints(
    resampledCoords,
    route.isClosedLoop,
    5.0,
    145
  );
  const originLat = denseCoords[0].lat;
  const originLon = denseCoords[0].lon;

  onProgress?.({ step: 'Estrazione larghezze, classi e fondi (Valhalla trace_attributes)...', pct: 32 });
  const traceMeta = await fetchValhallaTraceAttributes(denseCoords, fetchImpl);
  if (!traceMeta) {
    warnings.push(
      'Attributi dettagliati Valhalla non disponibili: usati nomi vie OSRM e larghezze/fondi stimati.'
    );
  }

  onProgress?.({ step: 'Quote altimetriche reali (Open-Meteo Elevation, batch 80pt)...', pct: 52 });
  let rawElevations: number[] = [];
  try {
    rawElevations = await fetchOpenMeteoElevations(denseCoords, fetchImpl);
  } catch {
    rawElevations = new Array(denseCoords.length).fill(0);
    warnings.push('Servizio altimetria Open-Meteo non raggiungibile: quota impostata a 0m.');
  }
  // Tunnels run underground: interpolate portal-to-portal elevation so hilltop DEM above tunnel never forms a bump
  if (traceMeta && rawElevations.length === denseCoords.length) {
    let i = 0;
    while (i < denseCoords.length) {
      const edgeIdx = traceMeta.matchedEdgeByPointIdx[i];
      const inTunnel = edgeIdx >= 0 && Boolean(traceMeta.edges[edgeIdx]?.tunnel);
      if (!inTunnel) {
        i++;
        continue;
      }
      const start = i;
      while (i < denseCoords.length) {
        const eIdx = traceMeta.matchedEdgeByPointIdx[i];
        if (!(eIdx >= 0 && Boolean(traceMeta.edges[eIdx]?.tunnel))) break;
        i++;
      }
      const end = i - 1;
      const beforeIdx = Math.max(0, start - 1);
      const afterIdx = Math.min(denseCoords.length - 1, end + 1);
      if (afterIdx > beforeIdx) {
        const eStart = rawElevations[beforeIdx];
        const eEnd = rawElevations[afterIdx];
        for (let k = start; k <= end; k++) {
          const t = (k - beforeIdx) / (afterIdx - beforeIdx);
          rawElevations[k] = eStart + (eEnd - eStart) * t;
        }
      }
    }
  }

  const smoothedElevations = smoothElevations(
    rawElevations,
    denseCoords,
    route.isClosedLoop
  );
  const baseElevationM = smoothedElevations[0] ?? 0;

  onProgress?.({ step: 'Meteo locale attuale (Open-Meteo Forecast)...', pct: 68 });
  const weather = await fetchLocalWeather(originLat, originLon, fetchImpl);

  const points: RealWorldTrackPoint[] = denseCoords.map((c, idx) => {
    const xz = latLonToLocalXZ(c.lat, c.lon, originLat, originLon);
    const edgeIdx = traceMeta ? traceMeta.matchedEdgeByPointIdx[idx] : -1;
    const edge = edgeIdx >= 0 && traceMeta ? traceMeta.edges[edgeIdx] : undefined;

    const roadClass = edge?.road_class ?? (config.scenario === 'circuit' ? 'secondary' : 'tertiary');
    const osmSurface = edge?.surface ?? (config.scenario === 'rally' ? 'gravel' : 'paved_smooth');
    const roadUse = edge?.use ?? 'road';
    const laneCount = typeof edge?.lane_count === 'number' && edge.lane_count > 0 ? edge.lane_count : 2;
    const isBridge = Boolean(edge?.bridge);
    const isTunnel = Boolean(edge?.tunnel);

    const { rawWidthM, scaledWidthM } = estimateRoadWidthM({
      roadClass,
      roadUse,
      laneCount,
      widthMode: config.widthMode,
      fixedWidthM: config.fixedWidthM,
    });

    const surface = classifyRealRoadSurface({
      osmSurface,
      roadUse,
      roadClass,
      preference: config.surfacePref,
    });

    const streetName =
      edge?.names?.[0]?.trim() ||
      findNearestOsrmStreetName(c.lat, c.lon, route.stepSpans);

    const rawEle = smoothedElevations[idx] ?? baseElevationM;
    return {
      lat: c.lat,
      lon: c.lon,
      x: Number(xz.x.toFixed(2)),
      y: Number((rawEle - baseElevationM).toFixed(2)),
      z: Number(xz.z.toFixed(2)),
      rawElevationM: Number(rawEle.toFixed(1)),
      widthM: scaledWidthM,
      rawWidthM,
      surface,
      osmSurface,
      roadClass,
      roadUse,
      laneCount,
      isBridge,
      isTunnel,
      ...(streetName ? { streetName } : {}),
    };
  });

  onProgress?.({ step: 'Edifici e specchi d\'acqua (OpenFreeMap z=14)...', pct: 84 });
  const vectorRes = await fetchOpenFreeMapBuildingsAndWater({
    routeCoords: denseCoords,
    routePointsXZ: points,
    originLat,
    originLon,
    fetchImpl,
  });
  if (vectorRes.warning) {
    warnings.push(vectorRes.warning);
  }

  onProgress?.({ step: 'Completamento scheda tecnica...', pct: 98 });
  const stats = computeRealWorldTrackStats({
    points,
    buildingCount: vectorRes.buildings.length,
    waterCount: vectorRes.waterPolygons.length,
    isClosedLoop: route.isClosedLoop,
    closureDistanceM: route.closureDistanceM,
  });

  const cleanName = config.name.trim() || 'Pista Mappa Reale';
  const id = `rw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    version: 1,
    extractedAt: Date.now(),
    originLat,
    originLon,
    config: { ...config, name: cleanName },
    waypoints: waypoints.map((w) => ({ ...w })),
    routingProvider: route.provider,
    warnings,
    points,
    buildings: vectorRes.buildings,
    waterPolygons: vectorRes.waterPolygons,
    sideStreets: vectorRes.sideStreets,
    ...(vectorRes.cityWalls.length > 0 ? { cityWalls: vectorRes.cityWalls } : {}),
    ...(vectorRes.cityGates.length > 0 ? { cityGates: vectorRes.cityGates } : {}),
    ...(vectorRes.roadPois.length > 0 ? { roadPois: vectorRes.roadPois } : {}),
    weather,
    stats,
    readyForStep2: false,
  };
}
