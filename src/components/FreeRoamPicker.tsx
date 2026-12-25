import { useState } from 'react';
import {
  ArrowLeft,
  CloudSun,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  Play,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { FREE_ROAM_PRESETS, type FreeRoamPreset } from '../realMaps/freeRoamEngine';
import { searchRealMapPlaces } from '../realMaps/realMapExtractor';
import type { RealMapSearchResult } from '../realMaps/types';

export interface FreeRoamLaunchRequest {
  label: string;
  lat: number;
  lon: number;
  nonce: number;
}

interface FreeRoamPickerProps {
  realWeatherSyncEnabled: boolean;
  solarRealTimeActive: boolean;
  onToggleRealWeather: () => void;
  onToggleSolarRealTime: () => void;
  onLaunch: (target: Omit<FreeRoamLaunchRequest, 'nonce'>) => void;
  onClose: () => void;
}

export function FreeRoamPicker({
  realWeatherSyncEnabled,
  solarRealTimeActive,
  onToggleRealWeather,
  onToggleSolarRealTime,
  onLaunch,
  onClose,
}: FreeRoamPickerProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<RealMapSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ label: string; lat: number; lon: number }>({
    label: FREE_ROAM_PRESETS[0].name,
    lat: FREE_ROAM_PRESETS[0].lat,
    lon: FREE_ROAM_PRESETS[0].lon,
  });

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const found = await searchRealMapPlaces(trimmed);
      setResults(found);
      if (found.length === 0) {
        setSearchError('Nessun luogo trovato. Prova un altro indirizzo o città.');
      }
    } catch {
      setSearchError('Ricerca momentaneamente non disponibile.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectPreset = (preset: FreeRoamPreset) => {
    setSelected({ label: preset.name, lat: preset.lat, lon: preset.lon });
    setSearchError(null);
  };

  return (
    <div
      data-testid="free-roam-picker-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070b12]/86 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[calc(100vh-32px)] overflow-y-auto rounded-2xl bg-[#0b1019]/96 border border-emerald-400/40 shadow-2xl p-5 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-700/60">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              <Globe className="w-3.5 h-3.5" />
              3ª Modalità · Mondo Reale Continuo
            </span>
            <h2 className="font-display text-2xl font-bold text-white">
              Guida Libera Mondo Reale
            </h2>
            <p className="text-xs text-slate-300">
              Cerca un indirizzo o scegli una meta rapida: l&apos;auto parte sulla strada carrabile più vicina con tile streaming OpenFreeMap e quote reali.
            </p>
          </div>
          <button
            type="button"
            data-testid="free-roam-btn-close"
            onClick={onClose}
            aria-label="Chiudi Guida Libera"
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search form reusing Photon + Open-Meteo Geocoding */}
        <form onSubmit={handleSearch} className="space-y-2.5">
          <label
            htmlFor="free-roam-search-input"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-300"
          >
            Cerca città, strada o indirizzo
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="free-roam-search-input"
                data-testid="free-roam-search-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Es. Piazza del Campo Siena, Roma Colosseo, Zurigo..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-900 border border-slate-600/70 focus:border-emerald-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
              />
            </div>
            <button
              type="submit"
              data-testid="free-roam-search-btn"
              disabled={searching || query.trim().length < 2}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>Cerca</span>
            </button>
          </div>
          {searchError && (
            <p className="text-xs text-amber-300">{searchError}</p>
          )}
          {results.length > 0 && (
            <div className="rounded-xl bg-slate-900/90 border border-slate-700/70 divide-y divide-slate-800 max-h-44 overflow-y-auto">
              {results.map((r) => {
                const isActive =
                  Math.abs(selected.lat - r.lat) < 0.0001 &&
                  Math.abs(selected.lon - r.lon) < 0.0001;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelected({ label: r.label, lat: r.lat, lon: r.lon });
                    }}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-emerald-500/20 text-emerald-100'
                        : 'hover:bg-slate-800/80 text-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{r.label}</p>
                      {r.sublabel && (
                        <p className="text-[10px] text-slate-400 truncate">{r.sublabel}</p>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {r.source === 'photon' ? 'Photon' : 'Open-Meteo'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </form>

        {/* 4 Quick Presets */}
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Mete rapide
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {FREE_ROAM_PRESETS.map((preset) => {
              const isSelected =
                Math.abs(selected.lat - preset.lat) < 0.0002 &&
                Math.abs(selected.lon - preset.lon) < 0.0002;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`free-roam-preset-${preset.id}`}
                  onClick={() => handleSelectPreset(preset)}
                  className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500/18 border-emerald-400 shadow-md shadow-emerald-950/50'
                      : 'bg-slate-900/75 border-slate-700/70 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm text-white flex items-center gap-1.5">
                      <MapPin className={`w-3.5 h-3.5 ${isSelected ? 'text-emerald-300' : 'text-sky-400'}`} />
                      {preset.name}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {preset.lat.toFixed(2)}, {preset.lon.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1">{preset.subtitle}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Weather & Solar Real Time toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="free-roam-toggle-weather"
            aria-pressed={realWeatherSyncEnabled}
            onClick={onToggleRealWeather}
            className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 border text-xs font-semibold cursor-pointer ${
              realWeatherSyncEnabled
                ? 'bg-sky-500/20 border-sky-400/70 text-sky-100'
                : 'bg-slate-900/70 border-slate-700 text-slate-400'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <CloudSun className="w-4 h-4 text-sky-300" />
              Meteo Reale (Open-Meteo)
            </span>
            <span className="font-mono text-[11px]">
              {realWeatherSyncEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            data-testid="free-roam-toggle-solar"
            aria-pressed={solarRealTimeActive}
            onClick={onToggleSolarRealTime}
            className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 border text-xs font-semibold cursor-pointer ${
              solarRealTimeActive
                ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                : 'bg-slate-900/70 border-slate-700 text-slate-400'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Sun className="w-4 h-4 text-amber-300" />
              Orario Solare Reale
            </span>
            <span className="font-mono text-[11px]">
              {solarRealTimeActive ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-700/60">
          <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
            <Navigation className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">
              Destinazione: <strong className="text-white">{selected.label}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Indietro</span>
            </button>
            <button
              type="button"
              data-testid="free-roam-launch-btn"
              onClick={() => onLaunch(selected)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display font-bold text-sm cursor-pointer shadow-lg"
            >
              <Play className="w-4 h-4 fill-slate-950" />
              <span>Avvia Guida Libera</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
