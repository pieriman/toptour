import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CloudSun,
  Compass,
  FolderOpen,
  Layers,
  Loader2,
  MapPin,
  Mountain,
  Play,
  RotateCcw,
  Route,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_ENVIRONMENT_CONFIG,
  type EnvironmentConfig,
  type LightingMode,
} from '../physics/environment';
import {
  computeSunriseSunsetMinutes,
  formatMinutesHHMM,
} from '../physics/solarLighting';
import {
  extractRealWorldTrackData,
  searchRealMapPlaces,
} from './realMapExtractor';
import { REAL_MAP_PRESETS } from './realMapPresets';
import {
  deleteSavedRealWorldTrack,
  hydrateRealWorldTracksFromIndexedDB,
  loadSavedRealWorldTracks,
  saveRealWorldTrackAsync,
} from './realMapStorage';
import { computeRealTrackLayoutHash } from './realTrackNavModel';
import {
  DEFAULT_ROAD_IMPERFECTION_SETTINGS,
  type RealMapExtractionProgress,
  type RealMapScenario,
  type RealMapSearchResult,
  type RealMapSurfacePreference,
  type RealMapTopologyMode,
  type RealMapWaypoint,
  type RealMapWidthMode,
  type RealWorldTrackData,
  type RoadImperfectionSettings,
} from './types';

interface RealMapPickerProps {
  initialDraft?: RealWorldTrackData | null;
  roadImperfections?: RoadImperfectionSettings;
  onChangeRoadImperfections?: (next: RoadImperfectionSettings) => void;
  environmentConfig?: EnvironmentConfig;
  onChangeEnvironmentConfig?: (next: EnvironmentConfig) => void;
  onClose: () => void;
  onSavedDraft?: (track: RealWorldTrackData) => void;
  onDriveTrack?: (track: RealWorldTrackData) => void;
}

const SCENARIO_OPTIONS: Array<{
  id: RealMapScenario;
  label: string;
  desc: string;
}> = [
  { id: 'circuit', label: 'Circuito', desc: 'Città & pista aperta' },
  { id: 'track', label: 'Pista', desc: 'Autodromo e runoff' },
  { id: 'rally', label: 'Rally', desc: 'Strada naturale' },
];

const WAYPOINT_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function formatWaypointLetter(index: number): string {
  if (index < WAYPOINT_LETTERS.length) return WAYPOINT_LETTERS[index];
  return `W${index + 1}`;
}

function makeWaypointIcon(index: number, isFirst: boolean): L.DivIcon {
  const label = formatWaypointLetter(index);
  const bg = isFirst ? '#0ea5e9' : '#f59e0b';
  const fg = '#0b0f17';
  return L.divIcon({
    className: 'real-map-wp-icon',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:${bg};color:${fg};border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;font-family:JetBrains Mono,monospace;box-shadow:0 2px 8px rgba(0,0,0,0.55);">${label}</div>`,
  });
}

function buildElevationPathSvg(track: RealWorldTrackData): {
  linePath: string;
  areaPath: string;
} | null {
  const pts = track.points;
  if (pts.length < 2) return null;
  const minE = track.stats.minElevationM;
  const maxE = Math.max(minE + 2, track.stats.maxElevationM);
  const spanE = maxE - minE;
  const W = 360;
  const H = 68;
  const padY = 6;
  const innerH = H - padY * 2;

  const cumDistM: number[] = new Array(pts.length).fill(0);
  for (let i = 1; i < pts.length; i++) {
    cumDistM[i] =
      cumDistM[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  }
  const totalDistM = Math.max(1, cumDistM[pts.length - 1]);

  const step = Math.max(1, Math.floor(pts.length / 90));
  const coords: Array<[number, number]> = [];
  for (let i = 0; i < pts.length; i += step) {
    const x = (cumDistM[i] / totalDistM) * W;
    const norm = (pts[i].rawElevationM - minE) / spanE;
    const y = padY + (1 - Math.max(0, Math.min(1, norm))) * innerH;
    coords.push([Number(x.toFixed(1)), Number(y.toFixed(1))]);
  }
  const last = pts[pts.length - 1];
  const lastNorm = (last.rawElevationM - minE) / spanE;
  const lastY = Number((padY + (1 - Math.max(0, Math.min(1, lastNorm))) * innerH).toFixed(1));
  if (coords[coords.length - 1][0] < W) {
    coords.push([W, lastY]);
  }

  const linePath = coords
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x},${y}`)
    .join(' ');
  const areaPath = `${linePath} L${W},${H} L0,${H} Z`;
  return { linePath, areaPath };
}

export function RealMapPicker({
  initialDraft = null,
  roadImperfections = DEFAULT_ROAD_IMPERFECTION_SETTINGS,
  onChangeRoadImperfections,
  environmentConfig,
  onChangeEnvironmentConfig,
  onClose,
  onSavedDraft,
  onDriveTrack,
}: RealMapPickerProps) {
  const [localImperfections, setLocalImperfections] = useState<RoadImperfectionSettings>(
    roadImperfections
  );
  const effectiveImperfections = onChangeRoadImperfections
    ? roadImperfections
    : localImperfections;
  const updateImperfections = useCallback(
    (next: RoadImperfectionSettings) => {
      if (onChangeRoadImperfections) onChangeRoadImperfections(next);
      else setLocalImperfections(next);
    },
    [onChangeRoadImperfections]
  );

  const [localEnvConfig, setLocalEnvConfig] = useState<EnvironmentConfig>(
    environmentConfig ?? DEFAULT_ENVIRONMENT_CONFIG
  );
  const effectiveEnvConfig = onChangeEnvironmentConfig
    ? environmentConfig ?? DEFAULT_ENVIRONMENT_CONFIG
    : localEnvConfig;
  const updateEnvConfig = useCallback(
    (partial: Partial<EnvironmentConfig>) => {
      const next = { ...effectiveEnvConfig, ...partial };
      if (onChangeEnvironmentConfig) onChangeEnvironmentConfig(next);
      else setLocalEnvConfig(next);
    },
    [effectiveEnvConfig, onChangeEnvironmentConfig]
  );
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const waypointsLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const polygonsLayerRef = useRef<L.LayerGroup | null>(null);

  const [savedDrafts, setSavedDrafts] = useState<RealWorldTrackData[]>(() =>
    loadSavedRealWorldTracks()
  );

  useEffect(() => {
    let active = true;
    void hydrateRealWorldTracksFromIndexedDB().then((rows) => {
      if (active) setSavedDrafts(rows);
    });
    return () => {
      active = false;
    };
  }, []);
  const [draftsDrawerOpen, setDraftsDrawerOpen] = useState<boolean>(false);

  const [trackName, setTrackName] = useState<string>(
    initialDraft?.config.name ?? ''
  );
  const [scenario, setScenario] = useState<RealMapScenario>(
    initialDraft?.config.scenario ?? 'circuit'
  );
  const [topology, setTopology] = useState<RealMapTopologyMode>(
    initialDraft?.config.topology ?? 'loop_gp'
  );
  const [widthMode, setWidthMode] = useState<RealMapWidthMode>(
    initialDraft?.config.widthMode ?? 'real_125'
  );
  const [fixedWidthM, setFixedWidthM] = useState<number>(
    initialDraft?.config.fixedWidthM ?? 11
  );
  const [surfacePref, setSurfacePref] = useState<RealMapSurfacePreference>(
    initialDraft?.config.surfacePref ?? 'auto_osm'
  );

  const [waypoints, setWaypoints] = useState<RealMapWaypoint[]>(() => {
    if (initialDraft?.waypoints && initialDraft.waypoints.length > 0) {
      return initialDraft.waypoints;
    }
    return [];
  });

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<RealMapSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [extracting, setExtracting] = useState<boolean>(false);
  const [progress, setProgress] = useState<RealMapExtractionProgress | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractedTrack, setExtractedTrack] = useState<RealWorldTrackData | null>(
    initialDraft
  );
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const initialCenterRef = useRef(
    initialDraft
      ? { lat: initialDraft.originLat, lon: initialDraft.originLon, zoom: 15 }
      : { lat: 43.3188, lon: 11.3308, zoom: 14 }
  );

  // Initialize Leaflet 2D Map once on mount
  useEffect(() => {
    const host = mapHostRef.current;
    if (!host || mapRef.current) return;

    const initCenter = initialCenterRef.current;

    const map = L.map(host, {
      center: [initCenter.lat, initCenter.lon],
      zoom: initCenter.zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const polygonsLayer = L.layerGroup().addTo(map);
    const routeLayer = L.layerGroup().addTo(map);
    const waypointsLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    polygonsLayerRef.current = polygonsLayer;
    routeLayerRef.current = routeLayer;
    waypointsLayerRef.current = waypointsLayer;

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const { lat, lng } = ev.latlng;
      setWaypoints((prev) => [
        ...prev,
        {
          id: `wp_${Date.now().toString(36)}_${prev.length}`,
          lat: Number(lat.toFixed(6)),
          lon: Number(lng.toFixed(6)),
          label: `Punto ${formatWaypointLetter(prev.length)}`,
        },
      ]);
      setSaveFeedback(null);
    });

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 80);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      polygonsLayerRef.current = null;
      routeLayerRef.current = null;
      waypointsLayerRef.current = null;
    };
  }, []);

  // Sync waypoints markers + preview dashed polyline
  useEffect(() => {
    const wpLayer = waypointsLayerRef.current;
    if (!wpLayer) return;
    wpLayer.clearLayers();

    if (waypoints.length >= 2) {
      const latlngs = waypoints.map((w) => [w.lat, w.lon] as [number, number]);
      if (topology === 'loop_gp') {
        latlngs.push([waypoints[0].lat, waypoints[0].lon]);
      }
      L.polyline(latlngs, {
        color: '#38bdf8',
        weight: 2,
        opacity: 0.55,
        dashArray: '6 6',
      }).addTo(wpLayer);
    }

    waypoints.forEach((wp, idx) => {
      L.marker([wp.lat, wp.lon], {
        icon: makeWaypointIcon(idx, idx === 0),
        title: wp.label,
        zIndexOffset: 600,
      })
        .bindTooltip(`${formatWaypointLetter(idx)} · ${wp.label}`, {
          direction: 'top',
          offset: [0, -12],
        })
        .addTo(wpLayer);
    });
  }, [waypoints, topology]);

  // Sync extracted route segments, buildings, and water polygons onto Leaflet map
  useEffect(() => {
    const routeLayer = routeLayerRef.current;
    const polyLayer = polygonsLayerRef.current;
    const map = mapRef.current;
    if (!routeLayer || !polyLayer) return;

    routeLayer.clearLayers();
    polyLayer.clearLayers();

    if (!extractedTrack || extractedTrack.points.length < 2) return;

    // Render water polygons
    for (let i = 0; i < Math.min(200, extractedTrack.waterPolygons.length); i++) {
      const w = extractedTrack.waterPolygons[i];
      if (w.pointsLatLon.length < 3) continue;
      L.polygon(
        w.pointsLatLon.map((p) => [p.lat, p.lon] as [number, number]),
        {
          color: '#0284c7',
          weight: 0.8,
          fillColor: '#0ea5e9',
          fillOpacity: 0.14,
          interactive: false,
        }
      ).addTo(polyLayer);
    }

    // Render building footprints (capped at 1000 for smooth 60fps 2D map pan/zoom)
    for (let i = 0; i < Math.min(1000, extractedTrack.buildings.length); i++) {
      const b = extractedTrack.buildings[i];
      if (b.pointsLatLon.length < 3) continue;
      L.polygon(
        b.pointsLatLon.map((p) => [p.lat, p.lon] as [number, number]),
        {
          color: '#475569',
          weight: 1,
          fillColor: b.color || '#94a3b8',
          fillOpacity: 0.42,
          interactive: false,
        }
      ).addTo(polyLayer);
    }

    // Render road centerline colored by surface & bridge state
    const pts = extractedTrack.points;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const color = a.isBridge
        ? '#22d3ee'
        : a.surface === 'gravel'
          ? '#d6c7a9'
          : a.surface === 'dirt_mud'
            ? '#a16207'
            : '#38bdf8';
      L.polyline(
        [
          [a.lat, a.lon],
          [b.lat, b.lon],
        ],
        {
          color,
          weight: Math.max(4, Math.min(9, a.widthM * 0.45)),
          opacity: 0.92,
        }
      ).addTo(routeLayer);
    }

    if (map) {
      const bounds = L.latLngBounds(pts.map((p) => [p.lat, p.lon] as [number, number]));
      if (bounds.isValid()) {
        map.invalidateSize();
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 16, animate: false });
      }
    }
  }, [extractedTrack]);

  const handleSelectPreset = useCallback((presetId: string) => {
    const preset = REAL_MAP_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;

    setTrackName(preset.name);
    setScenario(preset.scenario);
    setTopology(preset.topology);
    setSurfacePref(preset.surfacePref);
    setWidthMode(preset.widthMode);
    if (preset.fixedWidthM) setFixedWidthM(preset.fixedWidthM);

    const nextWps: RealMapWaypoint[] = preset.waypoints.map((w, idx) => ({
      id: `wp_${preset.id}_${idx}`,
      lat: w.lat,
      lon: w.lon,
      label: w.label ?? `Punto ${formatWaypointLetter(idx)}`,
    }));
    setWaypoints(nextWps);
    setExtractedTrack(null);
    setExtractError(null);
    setSaveFeedback(null);
    setSearchResults([]);
    setSearchError(null);

    if (mapRef.current) {
      mapRef.current.setView([preset.center.lat, preset.center.lon], preset.center.zoom, {
        animate: false,
      });
    }
  }, []);

  const handleSearchSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const q = searchQuery.trim();
      if (q.length < 2) return;
      setSearchLoading(true);
      setSearchError(null);
      try {
        const res = await searchRealMapPlaces(q);
        setSearchResults(res);
        if (res.length === 0) {
          setSearchError('Nessun luogo trovato per questa ricerca.');
        }
      } catch {
        setSearchError('Ricerca località temporaneamente non disponibile.');
      } finally {
        setSearchLoading(false);
      }
    },
    [searchQuery]
  );

  const handlePickSearchResult = useCallback((res: RealMapSearchResult) => {
    setSearchResults([]);
    setSearchError(null);
    if (mapRef.current) {
      mapRef.current.flyTo([res.lat, res.lon], 15, { duration: 0.7 });
    }
  }, []);

  const handleUndoWaypoint = useCallback(() => {
    setWaypoints((prev) => prev.slice(0, -1));
    setSaveFeedback(null);
  }, []);

  const handleClearWaypoints = useCallback(() => {
    setWaypoints([]);
    setExtractedTrack(null);
    setExtractError(null);
    setSaveFeedback(null);
  }, []);

  const handleExtractTrack = useCallback(async () => {
    if (waypoints.length < 2) {
      setExtractError('Aggiungi almeno 2 waypoint (A e B) sulla mappa.');
      return;
    }
    setExtracting(true);
    setExtractError(null);
    setSaveFeedback(null);
    setProgress({ step: 'Avvio estrazione reale...', pct: 5 });

    try {
      const data = await extractRealWorldTrackData({
        waypoints,
        config: {
          name: trackName,
          scenario,
          topology,
          widthMode,
          fixedWidthM,
          surfacePref,
        },
        onProgress: (p) => setProgress(p),
      });
      const stamped: RealWorldTrackData = {
        ...data,
        layoutHash: data.layoutHash ?? computeRealTrackLayoutHash(data),
      };
      setExtractedTrack(stamped);
      const updated = await saveRealWorldTrackAsync(stamped);
      setSavedDrafts(updated);
      onSavedDraft?.(stamped);
      setSaveFeedback(
        `Dati reali estratti e salvati (IndexedDB completo) · Hash ${stamped.layoutHash}`
      );
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? err.message
          : 'Errore durante l’estrazione del tracciato reale.'
      );
    } finally {
      setExtracting(false);
      setProgress(null);
    }
  }, [waypoints, trackName, scenario, topology, widthMode, fixedWidthM, surfacePref, onSavedDraft]);

  const handleSaveDraft = useCallback(
    (markStep2Ready: boolean): RealWorldTrackData | null => {
      if (!extractedTrack) return null;
      const base: RealWorldTrackData = {
        ...extractedTrack,
        config: {
          ...extractedTrack.config,
          scenario,
          name: trackName.trim() || extractedTrack.config.name,
        },
        readyForStep2: markStep2Ready || Boolean(extractedTrack.readyForStep2),
      };
      const toSave: RealWorldTrackData = {
        ...base,
        layoutHash: computeRealTrackLayoutHash(base),
      };
      setExtractedTrack(toSave);
      void saveRealWorldTrackAsync(toSave).then((next) => {
        setSavedDrafts(next);
      });
      onSavedDraft?.(toSave);
      setSaveFeedback(
        markStep2Ready
          ? `Pista "${toSave.config.name}" pronta per la guida 3D!`
          : `Pista "${toSave.config.name}" salvata (IndexedDB completo) · Hash ${toSave.layoutHash}`
      );
      return toSave;
    },
    [extractedTrack, trackName, scenario, onSavedDraft]
  );

  const handleDriveTrack = useCallback(() => {
    const saved = handleSaveDraft(true);
    if (saved) {
      onDriveTrack?.(saved);
    }
  }, [handleSaveDraft, onDriveTrack]);

  const handleLoadDraft = useCallback((draft: RealWorldTrackData) => {
    setTrackName(draft.config.name);
    setScenario(draft.config.scenario);
    setTopology(draft.config.topology);
    setWidthMode(draft.config.widthMode);
    setFixedWidthM(draft.config.fixedWidthM);
    setSurfacePref(draft.config.surfacePref);
    setWaypoints(draft.waypoints);
    setExtractedTrack(draft);
    setDraftsDrawerOpen(false);
    setExtractError(null);
    setSaveFeedback(`Bozza "${draft.config.name}" caricata.`);
  }, []);

  const handleDeleteDraft = useCallback(
    (id: string) => {
      const next = deleteSavedRealWorldTrack(id);
      setSavedDrafts(next);
      if (extractedTrack?.id === id) {
        setExtractedTrack(null);
      }
    },
    [extractedTrack]
  );

  const elevationSvg = useMemo(
    () => (extractedTrack ? buildElevationPathSvg(extractedTrack) : null),
    [extractedTrack]
  );

  const uniqueStreets = useMemo(() => {
    if (!extractedTrack) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const p of extractedTrack.points) {
      if (p.streetName && !seen.has(p.streetName)) {
        seen.add(p.streetName);
        list.push(p.streetName);
        if (list.length >= 6) break;
      }
    }
    return list;
  }, [extractedTrack]);

  return (
    <div
      data-testid="real-map-picker-screen"
      className="fixed inset-0 z-50 bg-[#0b0f17] text-slate-100 flex flex-col overflow-hidden"
    >
      {/* Top Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#0f172a] border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-testid="real-map-back-btn"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-slate-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Indietro</span>
          </button>

          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-sky-400 shrink-0" />
            <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap">
              Crea Pista da Mappa Reale
            </h1>
          </div>
        </div>

        {/* Presets Bar + Saved Drafts */}
        <div className="flex flex-wrap items-center gap-1.5">
          {REAL_MAP_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`real-map-preset-${preset.id}`}
              onClick={() => handleSelectPreset(preset.id)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-sky-400/60 text-[11px] font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {preset.name}
            </button>
          ))}

          <div className="relative">
            <button
              type="button"
              data-testid="real-map-drafts-toggle"
              onClick={() => setDraftsDrawerOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[11px] font-semibold text-sky-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
              <span>Bozze ({savedDrafts.length})</span>
            </button>

            {draftsDrawerOpen && (
              <div className="absolute right-0 mt-1.5 w-72 rounded-xl bg-[#0f172a] border border-slate-700 shadow-2xl p-2 z-[600] space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-400 px-1.5 py-0.5">
                  Piste Reali Estratte
                </div>
                {savedDrafts.length === 0 ? (
                  <div className="text-xs text-slate-400 px-1.5 py-2">
                    Nessuna bozza salvata. Estrai un tracciato per archiviarlo.
                  </div>
                ) : (
                  savedDrafts.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadDraft(d)}
                        className="text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-white truncate">
                          {d.config.name}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-num">
                          {d.stats.totalLengthKm} km · {d.stats.buildingCount} edifici
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Elimina ${d.config.name}`}
                        onClick={() => handleDeleteDraft(d.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* Left: Interactive 2D Leaflet Map + Address Search */}
        <div className="relative h-[340px] shrink-0 lg:h-auto lg:flex-1 bg-slate-950">
          {/* Photon / Open-Meteo Address Search Overlay */}
          <div className="absolute top-3 left-14 right-3 sm:right-auto sm:w-[400px] z-[450]">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center gap-1.5 rounded-xl bg-[#0b0f17]/95 border border-slate-700 p-1.5 shadow-xl"
            >
              <Search className="w-4 h-4 text-slate-400 ml-1.5 shrink-0" />
              <input
                type="text"
                data-testid="real-map-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca luogo o indirizzo (es. Imola, Stelvio, Monaco)..."
                className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-400 focus:outline-none min-w-0"
              />
              {(searchQuery.length > 0 || searchResults.length > 0) && (
                <button
                  type="button"
                  data-testid="real-map-search-clear"
                  aria-label="Chiudi ricerca"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                    setSearchError(null);
                  }}
                  className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                data-testid="real-map-search-btn"
                disabled={searchLoading}
                className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                {searchLoading ? 'Cerco...' : 'Cerca'}
              </button>
            </form>

            {searchError && (
              <div className="mt-1.5 rounded-lg bg-[#0b0f17]/95 border border-rose-500/50 px-3 py-1.5 text-xs text-rose-200">
                {searchError}
              </div>
            )}

            {searchResults.length > 0 && (
              <div
                data-testid="real-map-search-results"
                className="mt-1.5 rounded-xl bg-[#0b0f17]/95 border border-slate-700 shadow-2xl divide-y divide-slate-800 max-h-44 overflow-y-auto"
              >
                {searchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => handlePickSearchResult(res)}
                    className="w-full text-left px-3 py-2 hover:bg-slate-800/80 transition-colors cursor-pointer flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {res.label}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {res.sublabel}
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-500 shrink-0">
                      {res.source === 'photon' ? 'Photon' : 'Open-Meteo'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Leaflet Map Mount */}
          <div
            ref={mapHostRef}
            data-testid="real-map-leaflet-container"
            className="w-full h-full"
          />

          {/* Quiet Bottom Legend */}
          <div className="absolute bottom-3 left-3 z-[420] rounded-lg bg-[#0b0f17]/90 border border-slate-700/80 px-3 py-1.5 text-[11px] text-slate-300 pointer-events-none flex flex-wrap items-center gap-3">
            <span>Clicca sulla mappa per aggiungere waypoint A, B, C...</span>
            {extractedTrack && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-300">Asfalto</span>
                <span className="text-amber-300">Sterrato</span>
                <span className="text-cyan-300">Ponte</span>
                <span className="text-slate-300">Edifici</span>
              </>
            )}
          </div>
        </div>

        {/* Right: Guided 4-Step Workflow Panel */}
        <aside className="w-full lg:w-[420px] xl:w-[450px] bg-[#0b101a] border-t lg:border-t-0 lg:border-l border-slate-800 overflow-y-auto p-3 sm:p-3.5 flex flex-col gap-3 shrink-0">
          {/* Compact 4-Step Progress Indicator */}
          <div
            data-testid="real-map-stepper"
            className="grid grid-cols-4 gap-1 rounded-xl bg-slate-900/90 border border-slate-800 p-1 text-[10px] font-bold"
          >
            {[
              { n: 1, label: 'Punti', active: waypoints.length < 2, done: waypoints.length >= 2 },
              { n: 2, label: 'Modalità', active: waypoints.length >= 2 && !extractedTrack, done: Boolean(extractedTrack) },
              { n: 3, label: 'Estrai', active: waypoints.length >= 2 && !extractedTrack, done: Boolean(extractedTrack) },
              { n: 4, label: 'Guida', active: Boolean(extractedTrack), done: Boolean(extractedTrack) },
            ].map((s) => (
              <div
                key={s.n}
                className={`flex items-center justify-center gap-1 rounded-lg py-1 px-1 whitespace-nowrap ${
                  s.done
                    ? 'bg-emerald-500/18 text-emerald-200 border border-emerald-400/35'
                    : s.active
                      ? 'bg-sky-500/18 text-sky-200 border border-sky-400/35'
                      : 'text-slate-400 border border-transparent'
                }`}
              >
                <span
                  className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full font-mono-num text-[9px] ${
                    s.done
                      ? 'bg-emerald-400 text-slate-950'
                      : s.active
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {s.n}
                </span>
                <span>{s.label}</span>
              </div>
            ))}
          </div>

          {/* STEP 1: Cerca o segna punti A→B sulla mappa */}
          <section
            data-testid="real-map-step-1"
            className="rounded-xl bg-[#0f172a] border border-slate-800 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-sky-500 text-slate-950 font-mono-num text-[11px] font-bold shrink-0">
                  1
                </span>
                <h2 className="text-xs font-bold text-white truncate">
                  Cerca o segna punti A→B sulla mappa
                </h2>
              </div>
              <span className="font-mono-num text-[11px] font-semibold text-sky-300 shrink-0">
                {waypoints.length} pt
              </span>
            </div>

            <input
              id="real-map-name"
              data-testid="real-map-track-name"
              type="text"
              maxLength={48}
              value={trackName}
              placeholder="Nome circuito o tappa (es. Passo Stelvio)"
              aria-label="Nome Circuito / Tappa"
              onChange={(e) => setTrackName(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
            />

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="real-map-undo-waypoint"
                onClick={handleUndoWaypoint}
                disabled={waypoints.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-[11px] font-semibold text-slate-100 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Annulla ultimo</span>
              </button>
              <button
                type="button"
                data-testid="real-map-clear-waypoints"
                onClick={handleClearWaypoints}
                disabled={waypoints.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-[11px] font-semibold text-rose-200 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                <span>Cancella tutto</span>
              </button>
            </div>

            {waypoints.length > 0 ? (
              <div className="max-h-20 overflow-y-auto rounded-lg bg-slate-950/90 border border-slate-800 divide-y divide-slate-800/80 text-[10.5px]">
                {waypoints.map((wp, idx) => (
                  <div
                    key={wp.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1"
                  >
                    <span className="font-semibold text-slate-200 truncate">
                      <span className="font-mono-num text-sky-400 mr-1.5">
                        {formatWaypointLetter(idx)}
                      </span>
                      {wp.label}
                    </span>
                    <span className="font-mono-num text-slate-500 shrink-0">
                      {wp.lat.toFixed(3)}, {wp.lon.toFixed(3)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Clicca almeno 2 punti sulla mappa o usa un preset in alto.</span>
              </p>
            )}
          </section>

          {/* STEP 2: Modalità Circuito/Pista/Rally e opzioni strada */}
          <section
            data-testid="real-map-step-2"
            className="rounded-xl bg-[#0f172a] border border-slate-800 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-400 text-slate-950 font-mono-num text-[11px] font-bold shrink-0">
                  2
                </span>
                <h2 className="text-xs font-bold text-white truncate">
                  Modalità e opzioni strada
                </h2>
              </div>
              <span className="text-[10.5px] font-mono-num text-slate-400 shrink-0">
                {topology === 'loop_gp' ? 'Anello' : 'A→B'}
              </span>
            </div>

            {/* Scenario */}
            <div className="grid grid-cols-3 gap-1.5">
              {SCENARIO_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`real-map-scenario-${opt.id}`}
                  onClick={() => {
                    setScenario(opt.id);
                    setExtractedTrack((prev) =>
                      prev
                        ? { ...prev, config: { ...prev.config, scenario: opt.id } }
                        : prev
                    );
                  }}
                  className={`px-2 py-1.5 rounded-lg border text-center cursor-pointer transition-colors ${
                    scenario === opt.id
                      ? 'bg-sky-500/20 border-sky-400 text-white'
                      : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300'
                  }`}
                >
                  <div className="text-[11.5px] font-bold whitespace-nowrap">{opt.label}</div>
                  <div className="text-[9.5px] text-slate-400 truncate">{opt.desc}</div>
                </button>
              ))}
            </div>

            {/* Topology */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="real-map-mode-loop"
                onClick={() => setTopology('loop_gp')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  topology === 'loop_gp'
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-slate-950 hover:bg-slate-800 text-slate-200 border-slate-700'
                }`}
              >
                <Route className="w-3.5 h-3.5" />
                <span>Chiudi Anello GP</span>
              </button>
              <button
                type="button"
                data-testid="real-map-mode-p2p"
                onClick={() => setTopology('point_to_point')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  topology === 'point_to_point'
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-slate-950 hover:bg-slate-800 text-slate-200 border-slate-700'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Tappa A→B</span>
              </button>
            </div>

            {/* Width & Surface */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <div className="text-[10.5px] font-semibold text-slate-400 mb-1">
                  Larghezza Carreggiata
                </div>
                <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    data-testid="real-map-width-real"
                    onClick={() => setWidthMode('real_125')}
                    className={`px-1.5 py-1 rounded text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                      widthMode === 'real_125'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Reale +25%
                  </button>
                  <button
                    type="button"
                    data-testid="real-map-width-fixed"
                    onClick={() => setWidthMode('fixed')}
                    className={`px-1.5 py-1 rounded text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                      widthMode === 'fixed'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Fissa
                  </button>
                </div>
                {widthMode === 'fixed' && (
                  <div className="mt-1 flex items-center gap-1">
                    {[8, 10, 12, 15].map((wVal) => (
                      <button
                        key={wVal}
                        type="button"
                        onClick={() => setFixedWidthM(wVal)}
                        className={`flex-1 py-0.5 rounded text-[10.5px] font-mono-num font-semibold border cursor-pointer ${
                          fixedWidthM === wVal
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                            : 'bg-slate-950 border-slate-700 text-slate-400'
                        }`}
                      >
                        {wVal}m
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="text-[10.5px] font-semibold text-slate-400 mb-1">
                  Fondo Stradale
                </div>
                <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                  {(
                    [
                      { id: 'auto_osm', label: 'Auto' },
                      { id: 'asphalt', label: 'Asfalto' },
                      { id: 'dirt', label: 'Terra' },
                    ] as Array<{ id: RealMapSurfacePreference; label: string }>
                  ).map((sOpt) => (
                    <button
                      key={sOpt.id}
                      type="button"
                      data-testid={`real-map-surface-${sOpt.id}`}
                      onClick={() => setSurfacePref(sOpt.id)}
                      className={`px-1 py-1 rounded text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                        surfacePref === sOpt.id
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {sOpt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Imperfezioni Stradali (compact inline control) */}
            <div
              data-testid="real-map-preview-imperfections"
              className="rounded-lg bg-slate-950/90 border border-slate-800 px-2.5 py-2 space-y-1.5 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-200">
                  Dissesto Stradale
                  {scenario === 'track' && (
                    <span className="ml-1 text-[10px] font-normal text-amber-300">
                      (OFF in Pista)
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  data-testid="real-map-preview-imperfections-toggle"
                  disabled={scenario === 'track'}
                  aria-pressed={effectiveImperfections.enabled && scenario !== 'track'}
                  onClick={() =>
                    updateImperfections({
                      ...effectiveImperfections,
                      enabled: !effectiveImperfections.enabled,
                    })
                  }
                  className={`px-2 py-0.5 rounded text-[10.5px] font-bold transition-colors whitespace-nowrap ${
                    scenario === 'track'
                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      : effectiveImperfections.enabled
                        ? 'bg-amber-400 text-slate-950 cursor-pointer'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer'
                  }`}
                >
                  {effectiveImperfections.enabled && scenario !== 'track' ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="real-map-preview-roughness-slider"
                  data-testid="real-map-preview-roughness-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={scenario === 'track' || !effectiveImperfections.enabled}
                  value={effectiveImperfections.roughnessPct}
                  aria-label="Dissesto Stradale"
                  onChange={(e) =>
                    updateImperfections({
                      ...effectiveImperfections,
                      roughnessPct: Number(e.target.value),
                    })
                  }
                  className="flex-1 accent-amber-400 cursor-pointer disabled:opacity-40 h-1.5"
                />
                <span className="font-mono-num text-[11px] font-bold text-white w-8 text-right">
                  {scenario === 'track' || !effectiveImperfections.enabled
                    ? '0%'
                    : `${effectiveImperfections.roughnessPct}%`}
                </span>
              </div>
            </div>
          </section>

          {/* STEP 3: Estrai & Anteprima Dati */}
          <section
            data-testid="real-map-step-3"
            className="rounded-xl bg-[#0f172a] border border-slate-800 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-cyan-400 text-slate-950 font-mono-num text-[11px] font-bold shrink-0">
                  3
                </span>
                <h2 className="text-xs font-bold text-white truncate">
                  Estrai &amp; Anteprima Dati
                </h2>
              </div>
              {extractedTrack && (
                <span className="text-[10px] font-mono-num text-emerald-300 shrink-0">
                  {extractedTrack.stats.totalLengthKm} km · {extractedTrack.routingProvider.toUpperCase()}
                </span>
              )}
            </div>

            <button
              type="button"
              data-testid="real-map-extract-btn"
              disabled={extracting || waypoints.length < 2}
              onClick={handleExtractTrack}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-display font-bold text-xs sm:text-sm tracking-wide transition-colors cursor-pointer shadow-lg"
            >
              {extracting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Layers className="w-4 h-4" />
              )}
              <span>
                {extracting
                  ? 'Estrazione in corso...'
                  : extractedTrack
                    ? 'Rigenera / Estrai Tracciato Reale'
                    : 'Estrai Tracciato Reale'}
              </span>
            </button>

            {progress && (
              <div className="rounded-lg bg-slate-950 border border-slate-700 p-2 space-y-1">
                <div className="flex items-center justify-between text-[10.5px] text-slate-200">
                  <span className="truncate">{progress.step}</span>
                  <span className="font-mono-num text-sky-400">{progress.pct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all duration-200"
                    style={{ width: `${progress.pct}%` }}
                  />
                </div>
              </div>
            )}

            {extractError && (
              <div
                data-testid="real-map-extract-error"
                className="rounded-lg bg-rose-950/70 border border-rose-500/60 px-2.5 py-2 text-[11px] text-rose-200 flex items-start gap-2"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                <span>{extractError}</span>
              </div>
            )}

            {extractedTrack && (
              <div data-testid="real-map-tech-preview" className="space-y-2.5 pt-1">
                {extractedTrack.warnings.length > 0 && (
                  <div
                    data-testid="real-map-warnings"
                    className="rounded-lg bg-amber-950/60 border border-amber-500/50 px-2.5 py-1.5 text-[10.5px] text-amber-200 space-y-1"
                  >
                    {extractedTrack.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Compact Scenario Preview Switcher */}
                <div
                  data-testid="real-map-preview-scenario-switcher"
                  role="group"
                  aria-label="Scenario anteprima 3D"
                  className="grid grid-cols-3 gap-1 rounded-lg bg-slate-950 border border-slate-800 p-1"
                >
                  {SCENARIO_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`real-map-preview-scenario-${opt.id}`}
                      aria-pressed={scenario === opt.id}
                      onClick={() => {
                        setScenario(opt.id);
                        setExtractedTrack((prev) =>
                          prev
                            ? { ...prev, config: { ...prev.config, scenario: opt.id } }
                            : prev
                        );
                      }}
                      className={`px-2 py-1 rounded text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        scenario === opt.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Compact Metrics Grid */}
                <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
                  <div className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5">
                    <div className="text-[9.5px] text-slate-400">Lunghezza</div>
                    <div className="font-mono-num font-bold text-white">
                      {extractedTrack.stats.totalLengthKm} km
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5">
                    <div className="text-[9.5px] text-slate-400">Dislivello</div>
                    <div className="font-mono-num font-bold text-emerald-300">
                      +{extractedTrack.stats.elevationGainM}/-{extractedTrack.stats.elevationLossM}m
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5">
                    <div className="text-[9.5px] text-slate-400">Pend. Max</div>
                    <div className="font-mono-num font-bold text-amber-300">
                      {extractedTrack.stats.maxSlopePct}%
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5">
                    <div className="text-[9.5px] text-slate-400">Larghezza</div>
                    <div className="font-mono-num font-bold text-white">
                      {extractedTrack.stats.minWidthM}–{extractedTrack.stats.maxWidthM}m
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5">
                    <div className="text-[9.5px] text-slate-400">Asf. / Terra</div>
                    <div className="font-mono-num font-bold text-sky-300">
                      {extractedTrack.stats.asphaltPct}/{extractedTrack.stats.dirtPct}%
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5">
                    <div className="text-[9.5px] text-slate-400">Edifici</div>
                    <div className="font-mono-num font-bold text-white">
                      {extractedTrack.stats.buildingCount}
                    </div>
                  </div>
                </div>

                {/* Elevation Profile SVG */}
                {elevationSvg && (
                  <div className="rounded-lg bg-slate-950 border border-slate-800 p-2">
                    <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5 font-mono-num">
                      <span className="inline-flex items-center gap-1">
                        <Mountain className="w-3 h-3 text-sky-400" />
                        Altimetria
                      </span>
                      <span>
                        {extractedTrack.stats.minElevationM}→{extractedTrack.stats.maxElevationM}m slm
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 360 68"
                      className="w-full h-12 overflow-visible"
                      aria-label="Profilo altimetrico"
                    >
                      <path d={elevationSvg.areaPath} fill="rgba(56, 189, 248, 0.16)" />
                      <path
                        d={elevationSvg.linePath}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="2"
                      />
                    </svg>
                  </div>
                )}

                {/* Weather & Lighting compact box */}
                <div
                  data-testid="real-map-lighting-box"
                  className="rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-2 space-y-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="inline-flex items-center gap-1.5 text-slate-300 truncate">
                      <CloudSun className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      {extractedTrack.weather
                        ? `${extractedTrack.weather.temperatureC}°C · ${extractedTrack.weather.weatherLabel}`
                        : 'Meteo non disp.'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono-num text-amber-200 shrink-0">
                      <Clock className="w-3 h-3 text-amber-400" />
                      {effectiveEnvConfig.lightingMode === 'live'
                        ? 'Live'
                        : effectiveEnvConfig.lightingMode === 'manual'
                          ? formatMinutesHHMM(effectiveEnvConfig.manualTimeMinutes ?? 720)
                          : 'Giorno'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'standard', label: 'Standard' },
                        { id: 'live', label: 'Orario Reale' },
                        { id: 'manual', label: 'Manuale' },
                      ] as Array<{ id: LightingMode; label: string }>
                    ).map((m) => {
                      const active = (effectiveEnvConfig.lightingMode ?? 'standard') === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          data-testid={`real-map-lighting-${m.id}`}
                          onClick={() => updateEnvConfig({ lightingMode: m.id })}
                          className={`px-1.5 py-1 rounded text-[10.5px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                              : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                  {effectiveEnvConfig.lightingMode === 'manual' && (() => {
                    const { sunriseMin, sunsetMin, noonMin } = computeSunriseSunsetMinutes(
                      new Date(),
                      extractedTrack.originLat,
                      extractedTrack.originLon
                    );
                    return (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={0}
                            max={1439}
                            step={5}
                            data-testid="real-map-lighting-slider"
                            aria-label="Orario manuale"
                            value={effectiveEnvConfig.manualTimeMinutes ?? 720}
                            onChange={(e) =>
                              updateEnvConfig({
                                lightingMode: 'manual',
                                manualTimeMinutes: Number(e.target.value),
                              })
                            }
                            className="flex-1 accent-amber-400 cursor-pointer h-1.5"
                          />
                          <span className="font-mono-num text-[10.5px] font-bold text-amber-200 w-10 text-right">
                            {formatMinutesHHMM(effectiveEnvConfig.manualTimeMinutes ?? 720)}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {[
                            { label: 'Alba', min: (sunriseMin + 20) % 1440 },
                            { label: '12:00', min: noonMin },
                            { label: 'Tramonto', min: (sunsetMin - 20 + 1440) % 1440 },
                            { label: 'Notte', min: 22 * 60 + 30 },
                          ].map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() =>
                                updateEnvConfig({ lightingMode: 'manual', manualTimeMinutes: p.min })
                              }
                              className="py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-semibold text-slate-200 cursor-pointer"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {uniqueStreets.length > 0 && (
                  <p className="text-[10px] text-slate-400 leading-snug truncate" title={uniqueStreets.join(' · ')}>
                    <span className="text-slate-300 font-semibold">Vie: </span>
                    {uniqueStreets.join(' · ')}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* STEP 4: Guida o Salva */}
          <section
            data-testid="real-map-step-4"
            className="rounded-xl bg-[#0f172a] border border-emerald-500/30 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500 text-slate-950 font-mono-num text-[11px] font-bold shrink-0">
                  4
                </span>
                <h2 className="text-xs font-bold text-white truncate">
                  Guida o Salva
                </h2>
              </div>
              {!extractedTrack && (
                <span className="text-[10px] text-slate-400 shrink-0">
                  Estrai prima il tracciato
                </span>
              )}
            </div>

            {saveFeedback && (
              <div
                data-testid="real-map-save-feedback"
                className="rounded-lg bg-emerald-950/60 border border-emerald-500/50 px-2.5 py-1.5 text-[11px] text-emerald-200 flex items-start gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span>{saveFeedback}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="real-map-save-draft-btn"
                disabled={!extractedTrack}
                onClick={() => handleSaveDraft(false)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-600 text-xs font-bold text-slate-100 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5 text-sky-400" />
                <span>Salva Pista Reale</span>
              </button>
              <button
                type="button"
                data-testid="real-map-drive-btn"
                disabled={!extractedTrack}
                onClick={handleDriveTrack}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-display font-bold cursor-pointer whitespace-nowrap shadow-lg"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Scendi in Pista</span>
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
