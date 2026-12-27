import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  Award,
  CarFront,
  CheckCircle2,
  Clock,
  Compass,
  Flag,
  FlaskConical,
  Ghost,
  Globe,
  GraduationCap,
  Hammer,
  Map as MapIcon,
  Play,
  Sliders,
  Star,
  Trophy,
  Upload,
  Wrench,
} from 'lucide-react';
import { PhysicsDiagnosticsModal } from './PhysicsDiagnosticsModal';
import { TrackSpecSheet } from './TrackSpecSheet';
import {
  ACADEMY_LESSONS,
  ACADEMY_LEVEL_META,
  type AcademyLessonId,
  type AcademyLevelId,
} from '../academy/academyModel';
import type { AcademyLessonProgressRecord } from '../academy/academyStorage';
import type { SavedCustomVehicle } from '../physics/customVehicleStorage';
import type { VehicleSetup } from '../physics/vehicleConfig';
import {
  getTrackDualRecords,
  type LeaderboardEntry,
} from '../race/leaderboardRepository';
import {
  countArchivedRecordsForTrack,
  findGhostForTrackLayout,
  findRecordForTrackLayout,
  formatLapTimeSec,
  formatSetupGhostLabel,
  type GhostRecording,
  type TimeAttackRecord,
} from '../race/timeAttackModel';
import {
  BIOME_CATALOG,
  computeTrackLayoutHash,
  computeTrackStats,
  type CustomTrack,
} from '../tracks/trackModel';
import { BUILTIN_TRACKS } from '../tracks/trackPresets';
import {
  computeRealTrackLayoutHash,
  createRealTrackMetadataProxy,
  type RealWorldTrackProxy,
} from '../realMaps/realTrackNavModel';
import type { RealWorldTrackData } from '../realMaps/types';

export type MenuInitialView = 'overview' | 'time_attack_setup' | 'academy_curriculum';

interface MainMenuOverlayProps {
  initialView?: MenuInitialView;
  customTrack: CustomTrack;
  savedTracks: CustomTrack[];
  vehicleSetup: VehicleSetup;
  savedVehicles?: SavedCustomVehicle[];
  activeSetupSignature: string;
  timeAttackRecords: Record<string, TimeAttackRecord>;
  storedGhosts: Record<string, GhostRecording>;
  leaderboardEntries: Record<string, LeaderboardEntry>;
  ghostsById: Record<string, GhostRecording>;
  academyProgress: Record<string, AcademyLessonProgressRecord>;
  externalOverlayOpen?: boolean;
  realWorldDraftCount?: number;
  realWorldTracks?: RealWorldTrackData[];
  onEnterFreeLab: (targetMode?: 'proving_ground' | 'track_editor') => void;
  onOpenGarage: () => void;
  onOpenWorkshop: () => void;
  onOpenRealMapCreator: () => void;
  onOpenFreeRoam?: () => void;
  onLaunchTimeAttack: (track: CustomTrack, openWorkshopFirst: boolean) => void;
  onLaunchTrackDrive?: (track: CustomTrack) => void;
  onLaunchRealWorldTimeAttack?: (track: RealWorldTrackData, openWorkshopFirst: boolean) => void;
  onLaunchRealWorldDrive?: (track: RealWorldTrackData) => void;
  onDeleteRealWorldTrack?: (id: string) => void;
  onImportJsonText?: (
    jsonText: string,
    options?: { fromMenu?: boolean }
  ) => { ok: boolean; track?: CustomTrack; error?: string };
  onOpenLeaderboard: (track: CustomTrack) => void;
  onLaunchAcademyLesson: (lessonId: AcademyLessonId) => void;
  onOpenWheelWizard?: () => void;
  wheelActive?: boolean;
}

export function MainMenuOverlay({
  initialView = 'overview',
  customTrack,
  savedTracks,
  vehicleSetup,
  savedVehicles = [],
  activeSetupSignature,
  timeAttackRecords,
  storedGhosts,
  leaderboardEntries,
  ghostsById,
  academyProgress,
  externalOverlayOpen = false,
  realWorldDraftCount = 0,
  realWorldTracks = [],
  onEnterFreeLab,
  onOpenGarage,
  onOpenWorkshop,
  onOpenRealMapCreator,
  onOpenFreeRoam,
  onLaunchTimeAttack,
  onLaunchTrackDrive,
  onLaunchRealWorldTimeAttack,
  onLaunchRealWorldDrive,
  onDeleteRealWorldTrack,
  onImportJsonText,
  onOpenLeaderboard,
  onLaunchAcademyLesson,
  onOpenWheelWizard,
  wheelActive = false,
}: MainMenuOverlayProps) {
  const [view, setView] = useState<MenuInitialView>(initialView);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState<boolean>(false);
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string>(() => {
    const allIds = new Set([...BUILTIN_TRACKS, ...savedTracks].map((t) => t.id));
    if (customTrack.blocks.length > 0 && allIds.has(customTrack.id)) {
      return customTrack.id;
    }
    return BUILTIN_TRACKS[0].id;
  });

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  const handleImportFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onImportJsonText) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const res = onImportJsonText(reader.result, { fromMenu: true });
      if (res.ok && res.track) {
        setSelectedTrackId(res.track.id);
        setImportFeedback({
          ok: true,
          text: `Importata "${res.track.name}" (${res.track.blocks.length} segmenti) e aggiunta alle piste salvate.`,
        });
      } else {
        setImportFeedback({
          ok: false,
          text: res.error ?? "Errore durante l'importazione del file JSON.",
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const availableTracks: CustomTrack[] = (() => {
    const map = new Map<string, CustomTrack>();
    for (const preset of BUILTIN_TRACKS) {
      map.set(preset.id, preset);
    }
    for (const saved of savedTracks) {
      if (saved.blocks.length > 0) {
        map.set(saved.id, saved);
      }
    }
    if (customTrack.blocks.length > 0 && !map.has(customTrack.id)) {
      map.set(customTrack.id, customTrack);
    }
    return Array.from(map.values());
  })();

  const realWorldById = new Map<string, RealWorldTrackData>();
  for (const rt of realWorldTracks) {
    realWorldById.set(rt.id, rt);
  }
  const realTrackEntries = realWorldTracks.map((rt) => ({
    raw: rt,
    proxy: createRealTrackMetadataProxy(rt),
  }));

  const selectedRealWorld = realWorldById.get(selectedTrackId) ?? null;
  const selectedTrack =
    (selectedRealWorld ? createRealTrackMetadataProxy(selectedRealWorld) : null) ??
    availableTracks.find((t) => t.id === selectedTrackId) ??
    realTrackEntries[0]?.proxy ??
    availableTracks[0];
  const selectedTrackHash = selectedRealWorld
    ? selectedRealWorld.layoutHash ?? computeRealTrackLayoutHash(selectedRealWorld)
    : computeTrackLayoutHash(selectedTrack);
  const selectedTrackStats =
    'realWorldStats' in selectedTrack && selectedTrack.realWorldStats
      ? (selectedTrack as RealWorldTrackProxy).realWorldStats
      : computeTrackStats(selectedTrack);
  const selectedDualRecords = getTrackDualRecords(
    leaderboardEntries,
    selectedTrack.id,
    selectedTrackHash,
    activeSetupSignature
  );
  const selectedTrackGhost =
    (selectedDualRecords.absoluteRecord?.ghostId
      ? ghostsById[selectedDualRecords.absoluteRecord.ghostId]
      : null) ??
    findGhostForTrackLayout(ghostsById, selectedTrack.id, selectedTrackHash) ??
    findGhostForTrackLayout(storedGhosts, selectedTrack.id, selectedTrackHash);
  const selectedArchivedCount = countArchivedRecordsForTrack(
    timeAttackRecords,
    selectedTrack.id,
    selectedTrackHash
  );

  const completedAcademyCount = ACADEMY_LESSONS.filter(
    (l) => academyProgress[l.id]?.completed
  ).length;
  const totalAcademyStars = ACADEMY_LESSONS.reduce(
    (sum, l) => sum + (academyProgress[l.id]?.bestStars ?? 0),
    0
  );

  // Enter / Space starts Laboratorio Libero cleanly from the main overview (accessibility & quick launch)
  useEffect(() => {
    if (view !== 'overview' || diagnosticsOpen || externalOverlayOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onEnterFreeLab('proving_ground');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, diagnosticsOpen, externalOverlayOpen, onEnterFreeLab]);

  const currentVehicleLabel = formatSetupGhostLabel(vehicleSetup);

  return (
    <div
      data-testid="main-menu-overlay"
      className="fixed inset-0 z-30 flex flex-col justify-between p-5 sm:p-8 overflow-y-auto bg-gradient-to-r from-[#0b0f17]/95 via-[#0b0f17]/84 to-[#0b0f17]/52"
    >
      {/* Top Header Lockup */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <svg
            width="42"
            height="42"
            viewBox="0 0 44 44"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="2"
              width="40"
              height="40"
              rx="8"
              fill="#0f172a"
              stroke="#38bdf8"
              strokeWidth="2"
            />
            <circle
              cx="22"
              cy="22"
              r="11"
              stroke="#94a3b8"
              strokeWidth="1.5"
              strokeDasharray="3 2"
            />
            <path d="M22 7V13M22 31V37M7 22H13M31 22H37" stroke="#38bdf8" strokeWidth="2" />
            <circle cx="22" cy="22" r="4" fill="#ef4444" />
          </svg>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-sky-400">
              Laboratorio Ingegneristico 3D · Dinamica Veicoli &amp; Multiasse
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Laboratorio Dinamica Veicolo
              </h1>
              <span
                data-testid="app-version-badge"
                className="inline-flex items-center rounded-md bg-sky-500/20 border border-sky-400/45 px-2 py-0.5 font-mono-num text-[11px] font-bold text-sky-200 tracking-wide"
              >
                v2.4.3
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-testid="menu-btn-physics-bench"
            onClick={(e) => {
              e.currentTarget.blur();
              setDiagnosticsOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0f172a]/95 hover:bg-slate-800 border border-sky-400/45 px-3.5 py-2 text-xs font-semibold text-sky-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Banco Prova Fisica (12 Test + Rulli)</span>
          </button>

          {onOpenWheelWizard && (
            <button
              type="button"
              data-testid="menu-btn-wheel-wizard"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenWheelWizard();
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                wheelActive
                  ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/55 text-emerald-200'
                  : 'bg-[#0f172a]/95 hover:bg-slate-800 border-slate-500/45 text-slate-200'
              }`}
            >
              <Sliders className={`w-3.5 h-3.5 shrink-0 ${wheelActive ? 'text-emerald-300' : 'text-sky-400'}`} />
              <span>{wheelActive ? 'Volante 1:1 Attivo' : 'Volante & Pedali'}</span>
            </button>
          )}

          <div className="flex items-center gap-2 rounded-xl bg-[#0f172a]/95 border border-slate-500/30 px-3 py-2 text-xs text-slate-200">
            <Wrench className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-slate-400">Veicolo attivo:</span>
            <span className="font-semibold text-white">{currentVehicleLabel}</span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {view === 'overview' ? (
        <div className="my-auto py-4 max-w-5xl w-full">
          <div className="mb-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              Seleziona Modalità
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 1. Laboratorio Libero */}
            <div className="rounded-2xl bg-[#0f172a]/92 border border-sky-400/50 p-5 flex flex-col justify-between gap-4 shadow-xl">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-300">
                    <Compass className="w-4 h-4" />
                    Modalità 1 · Libera &amp; Ghost A/B
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/30">
                    Attiva
                  </span>
                </div>
                <h3 className="font-display text-xl font-bold text-white mb-1.5">
                  Laboratorio Libero
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Piazzale di Prova multi-superficie, Officina Tecnica unificata, Meteo e
                  Editor Piste 3D. Confronta ogni assetto dal vivo con Ghost A/B.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-start="true"
                  data-testid="menu-btn-free-lab"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onEnterFreeLab('proving_ground');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm tracking-wide transition-colors cursor-pointer shadow-lg"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Entra nel Piazzale</span>
                </button>
                <button
                  type="button"
                  data-testid="menu-btn-editor"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onEnterFreeLab('track_editor');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/45 text-emerald-200 font-semibold text-xs transition-colors cursor-pointer"
                >
                  <Hammer className="w-3.5 h-3.5" />
                  <span>Apri Editor Piste</span>
                </button>
                {realWorldTracks.length > 0 && (
                  <button
                    type="button"
                    data-testid="menu-btn-free-lab-real-tracks"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setSelectedTrackId(realWorldTracks[0].id);
                      setView('time_attack_setup');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/45 text-sky-200 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    <span>
                      🗺️ {realWorldTracks.length}{' '}
                      {realWorldTracks.length === 1 ? 'Pista Reale' : 'Piste Reali'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* 2. Corsa contro il Tempo (Time Attack) */}
            <div className="rounded-2xl bg-[#0f172a]/92 border border-amber-400/50 p-5 flex flex-col justify-between gap-4 shadow-xl">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                    <Flag className="w-4 h-4" />
                    Modalità 2 · Cronometro &amp; Telemetria
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35">
                    Attiva
                  </span>
                </div>
                <h3 className="font-display text-xl font-bold text-white mb-1.5">
                  Corsa contro il Tempo
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Scegli una pista preset o salvata dall&apos;Editor, prepara il veicolo in Officina,
                  parti al Semaforo 3-2-1-VIA! con giri continui e sfida il Ghost A/B.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  data-testid="menu-btn-time-attack"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setView('time_attack_setup');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm tracking-wide transition-colors cursor-pointer shadow-lg"
                >
                  <Clock className="w-4 h-4" />
                  <span>Scegli Pista &amp; Gareggia</span>
                </button>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {availableTracks.length + realWorldTracks.length} piste disponibili
                </span>
              </div>
            </div>

            {/* 3. Accademia — Scuola Guida & Guida Sicura (Full 12-Lesson Featured Card) */}
            <div
              data-testid="menu-card-academy"
              className="md:col-span-2 rounded-2xl bg-[#0f172a]/94 border border-emerald-400/55 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl"
            >
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-300">
                    <GraduationCap className="w-4 h-4" />
                    Modalità 3 · Scuola Guida &amp; Guida Sicura
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                    3 Livelli · 12 Lezioni Pratiche
                  </span>
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
                  Accademia — Scuola Guida &amp; Guida Sicura
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Dai fondamentali (frenata ABS, Apex, Cerchio di Kamm, slalom, salita al 16,5%) alle
                  emergenze reali (Test dell&apos;Alce, μ-Split, aquaplaning, gomme a -4°C) fino al
                  controllo al limite (sottosterzo, piastra di sbandamento e skidpad circolare).
                </p>
              </div>

              <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
                <div className="flex items-center gap-3 text-xs tabular-nums">
                  <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {completedAcademyCount}/12 completate
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {totalAcademyStars}/36 stelle
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="menu-btn-academy"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setView('academy_curriculum');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm tracking-wide transition-colors cursor-pointer shadow-lg"
                >
                  <GraduationCap className="w-4 h-4" />
                  <span>Apri Curriculum Accademia</span>
                </button>
              </div>
            </div>

            {/* 4. Garage — Showroom 3D */}
            <div
              data-testid="menu-card-garage"
              className="rounded-2xl bg-[#0f172a]/92 border border-cyan-400/45 p-4 flex items-center justify-between gap-4 shadow-xl"
            >
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  <CarFront className="w-4 h-4" />
                  Showroom 3D · 5 Categorie
                </span>
                <h3 className="font-display text-lg font-bold text-white">
                  Garage Veicoli
                </h3>
                <p className="text-xs text-slate-300 leading-snug">
                  Auto Reali, Elettriche, d&apos;Epoca, Prototipi &amp; F1, Esperimenti e Le Mie Auto.
                </p>
              </div>

              <button
                type="button"
                data-testid="menu-open-garage"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenGarage();
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-lg whitespace-nowrap shrink-0"
              >
                <CarFront className="w-4 h-4" />
                <span>Apri Garage</span>
              </button>
            </div>

            {/* 5. Officina Tecnica Full-Screen */}
            <div
              data-testid="menu-card-workshop"
              className="rounded-2xl bg-[#0f172a]/92 border border-violet-400/45 p-4 flex items-center justify-between gap-4 shadow-xl"
            >
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-violet-300">
                  <Wrench className="w-4 h-4" />
                  Banco Ingegneria · Da 6 a 1.150 CV
                </span>
                <h3 className="font-display text-lg font-bold text-white">
                  Officina Tecnica
                </h3>
                <p className="text-xs text-slate-300 leading-snug">
                  Carrozzeria 3D, Pneumatici, Motore, Freni, Assetto &amp; Aero con guida [?].
                </p>
              </div>

              <button
                type="button"
                data-testid="menu-open-workshop"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenWorkshop();
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-400 hover:bg-violet-300 text-slate-950 font-display font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-lg whitespace-nowrap shrink-0"
              >
                <Wrench className="w-4 h-4" />
                <span>Apri Officina</span>
              </button>
            </div>

            {/* 6. Crea Pista da Mappa Reale (Step 1) */}
            <div
              data-testid="menu-card-real-map-creator"
              className="rounded-2xl bg-[#0f172a]/92 border border-sky-400/45 p-4 flex items-center justify-between gap-4 shadow-xl"
            >
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  <MapIcon className="w-4 h-4" />
                  Mappe Reali 2D · OpenStreetMap
                  {realWorldDraftCount > 0 ? ` · ${realWorldDraftCount} bozze` : ''}
                </span>
                <h3 className="font-display text-lg font-bold text-white">
                  Crea Pista da Mappa Reale
                </h3>
                <p className="text-xs text-slate-300 leading-snug">
                  Disegna circuiti su strade reali con quote altimetriche, larghezze ed edifici OSM.
                </p>
              </div>

              <button
                type="button"
                data-testid="menu-btn-real-map-creator"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenRealMapCreator();
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-lg whitespace-nowrap shrink-0"
              >
                <MapIcon className="w-4 h-4" />
                <span>Mappa Reale</span>
              </button>
            </div>

            {/* 7. 3ª Modalità: Guida Libera Mondo Reale */}
            <div
              data-testid="menu-card-free-roam"
              className="rounded-2xl bg-[#0f172a]/92 border border-emerald-400/50 p-4 flex items-center justify-between gap-4 shadow-xl"
            >
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  <Globe className="w-4 h-4 text-emerald-300" />
                  3ª Modalità · Streaming OpenFreeMap
                </span>
                <h3 className="font-display text-lg font-bold text-white">
                  Guida Libera Mondo Reale
                </h3>
                <p className="text-xs text-slate-300 leading-snug">
                  Esplorazione continua su strade reali in 3D, GPS Heading-Up, meteo e sole dal vivo.
                </p>
              </div>

              <button
                type="button"
                data-testid="menu-btn-free-roam"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenFreeRoam?.();
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-lg whitespace-nowrap shrink-0"
              >
                <Globe className="w-4 h-4" />
                <span>Guida Libera</span>
              </button>
            </div>
          </div>
        </div>
      ) : view === 'academy_curriculum' ? (
        /* Academy 3-Level 12-Lesson Curriculum Sub-view */
        <div
          data-testid="academy-curriculum-view"
          className="my-auto py-3 max-w-6xl w-full rounded-2xl bg-[#0b0f17]/95 border border-emerald-400/40 p-5 shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-700/60">
            <div className="flex items-center gap-3">
              <button
                type="button"
                data-testid="academy-back-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setView('overview');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-xs font-semibold text-slate-100 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>
              <div>
                <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-emerald-400" />
                  Accademia — Scuola Guida &amp; Guida Sicura (12 Lezioni)
                </h2>
                <p className="text-xs text-slate-400">
                  Ogni lezione include Briefing tecnico, prova pratica 3D con coni e sensori reali, e Debriefing fisico con medaglia.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs tabular-nums">
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-emerald-300 font-semibold">
                {completedAcademyCount} / 12 Completate
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 font-semibold inline-flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {totalAcademyStars} / 36
              </span>
            </div>
          </div>

          <div className="space-y-4 my-4 max-h-[min(62vh,560px)] overflow-y-auto pr-1">
            {([1, 2, 3] as AcademyLevelId[]).map((levelId) => {
              const meta = ACADEMY_LEVEL_META[levelId];
              const lessons = ACADEMY_LESSONS.filter((l) => l.level === levelId);
              return (
                <section key={levelId} className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                    <h3 className="font-display text-sm sm:text-base font-bold text-white">
                      {meta.title}
                    </h3>
                    <span className="text-[11px] text-slate-400">{meta.subtitle}</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {lessons.map((lesson) => {
                      const prog = academyProgress[lesson.id];
                      const gradeBadge =
                        prog?.bestGrade === 'oro'
                          ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                          : prog?.bestGrade === 'argento'
                            ? 'bg-slate-400/20 border-slate-300/50 text-slate-100'
                            : prog?.bestGrade === 'bronzo'
                              ? 'bg-orange-400/20 border-orange-400/50 text-orange-200'
                              : '';

                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          data-testid={`academy-lesson-card-${lesson.id}`}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onLaunchAcademyLesson(lesson.id);
                          }}
                          className="text-left rounded-xl p-3.5 bg-slate-900/90 hover:bg-slate-800/95 border border-slate-700/70 hover:border-emerald-400/60 transition-colors cursor-pointer flex flex-col justify-between gap-2.5"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${meta.accentClass}`}>
                                Lezione {lesson.order}
                              </span>

                              {prog?.completed ? (
                                <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${gradeBadge}`}>
                                  <Award className="w-3 h-3" />
                                  {prog.bestGrade}
                                </span>
                              ) : (
                                <span className="text-[10.5px] text-slate-400">
                                  {lesson.durationHint}
                                </span>
                              )}
                            </div>
                            <div className="font-display font-bold text-sm text-white leading-snug">
                              {lesson.title}
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                              {lesson.subtitle}
                            </p>
                          </div>

                          <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3].map((s) => (
                                <Star
                                  key={s}
                                  className={`w-3 h-3 ${
                                    s <= (prog?.bestStars ?? 0)
                                      ? 'text-amber-400 fill-amber-400'
                                      : 'text-slate-700'
                                  }`}
                                />
                              ))}
                              {prog?.summaryMetric && (
                                <span className="ml-1.5 text-slate-300 font-mono text-[10px] truncate max-w-[125px]">
                                  {prog.summaryMetric}
                                </span>
                              )}
                            </div>
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-300">
                              <Play className="w-3 h-3 fill-current" />
                              Apri
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        /* Time Attack Track & Setup Selection Sub-view */
        <div
          data-testid="time-attack-setup-view"
          className="my-auto py-3 max-w-5xl w-full rounded-2xl bg-[#0b0f17]/94 border border-amber-400/35 p-5 shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-700/60">
            <div className="flex items-center gap-3">
              <button
                type="button"
                data-testid="time-attack-back-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setView('overview');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-xs font-semibold text-slate-100 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>
              <div>
                <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                  <Flag className="w-4 h-4 text-amber-400" />
                  Corsa contro il Tempo — Seleziona Pista
                </h2>
                <p className="text-xs text-slate-400">
                  Scegli un circuito preset, una pista dell&apos;Editor o importa un circuito reale (.json).
                </p>
              </div>
            </div>

            {onImportJsonText && (
              <div className="flex items-center gap-2">
                <input
                  ref={importFileRef}
                  type="file"
                  accept=".json,application/json"
                  data-testid="menu-input-import-track-file"
                  onChange={handleImportFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  data-testid="menu-btn-import-track"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    importFileRef.current?.click();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/55 text-sky-200 text-xs font-semibold cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-sky-400" />
                  <span>Importa (.json)</span>
                </button>
              </div>
            )}
          </div>

          {importFeedback && (
            <div
              data-testid="menu-import-feedback"
              className={`mt-2.5 rounded-lg px-3 py-1.5 text-xs border flex items-center justify-between gap-2 ${
                importFeedback.ok
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-400/50 text-rose-200'
              }`}
            >
              <span>{importFeedback.text}</span>
              <button
                type="button"
                onClick={() => setImportFeedback(null)}
                className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 my-3 max-h-[305px] overflow-y-auto pr-1">
            {realWorldTracks.map((rt) => {
              const isSelected = rt.id === selectedTrack.id;
              const layoutHash = rt.layoutHash ?? computeRealTrackLayoutHash(rt);
              const dual = getTrackDualRecords(
                leaderboardEntries,
                rt.id,
                layoutHash,
                activeSetupSignature
              );
              const legacyRec = findRecordForTrackLayout(
                timeAttackRecords,
                rt.id,
                layoutHash
              );
              const absBestSec = dual.absoluteRecord?.bestLapSec ?? legacyRec?.bestLapSec ?? null;
              const setupBestSec = dual.setupRecord?.bestLapSec ?? null;
              const ghost =
                (dual.absoluteRecord?.ghostId
                  ? ghostsById[dual.absoluteRecord.ghostId]
                  : null) ??
                findGhostForTrackLayout(ghostsById, rt.id, layoutHash) ??
                findGhostForTrackLayout(storedGhosts, rt.id, layoutHash);
              const scenarioLabel =
                rt.config.scenario === 'rally'
                  ? 'Rally'
                  : rt.config.scenario === 'track'
                    ? 'Pista'
                    : 'Circuito';
              const topoLabel = rt.stats.isClosedLoop ? 'Chiuso' : 'Tappa';

              return (
                <div
                  key={rt.id}
                  role="button"
                  tabIndex={0}
                  data-testid={`track-option-${rt.id}`}
                  onClick={() => setSelectedTrackId(rt.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedTrackId(rt.id);
                    }
                  }}
                  className={`text-left rounded-xl p-3 border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'bg-sky-500/18 border-sky-400 shadow-lg'
                      : 'bg-slate-900/85 hover:bg-slate-800/90 border-sky-500/35'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-200 border border-sky-400/35">
                        🗺️ Reale
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                          {rt.stats.totalLengthKm >= 1
                            ? `${rt.stats.totalLengthKm.toFixed(2)} km`
                            : `${Math.round(rt.stats.totalLengthM)} m`}
                          {' · '}
                          +{Math.round(rt.stats.elevationGainM)}m
                        </span>
                        {onDeleteRealWorldTrack && (
                          <button
                            type="button"
                            data-testid={`delete-real-track-${rt.id}`}
                            title="Elimina pista reale salvata"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.currentTarget.blur();
                              onDeleteRealWorldTrack(rt.id);
                            }}
                            className="px-1 py-0.2 rounded text-[10px] text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="font-display font-bold text-sm text-white leading-snug">
                      {rt.config.name}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {scenarioLabel} · {topoLabel} · {rt.stats.buildingCount} edifici
                      {rt.weather
                        ? ` · ${Math.round(rt.weather.temperatureC)}°C ${rt.weather.weatherLabel}`
                        : ''}
                    </div>
                  </div>

                  <div className="pt-1.5 border-t border-slate-700/50 space-y-1 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <Trophy className="w-3 h-3 text-amber-400" />
                        Record Assoluto:
                      </span>
                      <span className="font-mono font-bold text-amber-300 tabular-nums">
                        {formatLapTimeSec(absBestSec)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Auto Attuale:</span>
                      <span className="font-mono font-bold text-sky-300 tabular-nums">
                        {formatLapTimeSec(setupBestSec)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-slate-400 shrink-0">
                        <Ghost className="w-3 h-3 text-cyan-300" />
                        Ghost:
                      </span>
                      <span className="text-cyan-200 truncate text-right">
                        {ghost ? ghost.setupLabel : 'Nessuno'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            {availableTracks.map((track) => {
              const isSelected = track.id === selectedTrack.id;
              const layoutHash = computeTrackLayoutHash(track);
              const stats = computeTrackStats(track);
              const dual = getTrackDualRecords(
                leaderboardEntries,
                track.id,
                layoutHash,
                activeSetupSignature
              );
              const legacyRec = findRecordForTrackLayout(
                timeAttackRecords,
                track.id,
                layoutHash
              );
              const absBestSec = dual.absoluteRecord?.bestLapSec ?? legacyRec?.bestLapSec ?? null;
              const setupBestSec = dual.setupRecord?.bestLapSec ?? null;
              const ghost =
                (dual.absoluteRecord?.ghostId
                  ? ghostsById[dual.absoluteRecord.ghostId]
                  : null) ??
                findGhostForTrackLayout(ghostsById, track.id, layoutHash) ??
                findGhostForTrackLayout(storedGhosts, track.id, layoutHash);
              const isBuiltin = BUILTIN_TRACKS.some((b) => b.id === track.id);
              const biomeLabel =
                BIOME_CATALOG[track.biome ?? 'green_plains']?.label ?? 'Pianura Verde';

              return (
                <button
                  key={track.id}
                  type="button"
                  data-testid={`track-option-${track.id}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setSelectedTrackId(track.id);
                  }}
                  className={`text-left rounded-xl p-3 border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'bg-amber-500/16 border-amber-400 shadow-lg'
                      : 'bg-slate-900/85 hover:bg-slate-800/90 border-slate-700/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                          isBuiltin
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {isBuiltin ? 'Preset' : 'Editor Salvata'}
                      </span>
                      <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                        {stats.totalLengthKm >= 1
                          ? `${stats.totalLengthKm.toFixed(2)} km`
                          : `${Math.round(stats.totalLengthM)} m`}
                        {' · '}
                        +{Math.round(stats.elevationGainM)}m
                      </span>
                    </div>
                    <div className="font-display font-bold text-sm text-white leading-snug">
                      {track.name}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {biomeLabel} · {stats.topologyLabel} · {stats.barrierLabel}
                    </div>
                  </div>

                  <div className="pt-1.5 border-t border-slate-700/50 space-y-1 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <Trophy className="w-3 h-3 text-amber-400" />
                        Record Assoluto:
                      </span>
                      <span className="font-mono font-bold text-amber-300 tabular-nums">
                        {formatLapTimeSec(absBestSec)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Auto Attuale:</span>
                      <span className="font-mono font-bold text-sky-300 tabular-nums">
                        {formatLapTimeSec(setupBestSec)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-slate-400 shrink-0">
                        <Ghost className="w-3 h-3 text-cyan-300" />
                        Ghost:
                      </span>
                      <span className="text-cyan-200 truncate text-right">
                        {ghost ? ghost.setupLabel : 'Nessuno'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mb-3 space-y-2">
            <TrackSpecSheet
              stats={selectedTrackStats}
              trackName={selectedTrack.name}
              compact
              testId="menu-selected-track-spec-sheet"
              archivedRecordCount={selectedArchivedCount}
            />
            {selectedRealWorld && (
              <div className="rounded-lg bg-sky-950/30 border border-sky-400/25 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-sky-200">
                    Mappa reale · {selectedRealWorld.stats.buildingCount} edifici
                  </span>
                  <span className="font-mono">
                    -{Math.round(selectedRealWorld.stats.elevationLossM)} m discesa
                  </span>
                  {selectedRealWorld.weather && (
                    <span className="text-sky-300">
                      Meteo locale: {Math.round(selectedRealWorld.weather.temperatureC)}°C ·{' '}
                      {selectedRealWorld.weather.weatherLabel}
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10.5px] text-slate-400">
                  Hash {selectedTrackHash}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-700/60">
            <div className="text-xs text-slate-300 space-y-0.5">
              <div>
                Pista selezionata:{' '}
                <span className="font-bold text-white">{selectedTrack.name}</span>
                {selectedTrackGhost && (
                  <span className="ml-2 text-cyan-300">
                    · Ghost attivo: {selectedTrackGhost.setupLabel}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
                <span>
                  Assoluto:{' '}
                  <strong className="font-mono text-amber-300">
                    {formatLapTimeSec(selectedDualRecords.absoluteRecord?.bestLapSec ?? null)}
                  </strong>
                </span>
                <span>
                  Configurazione Attuale:{' '}
                  <strong className="font-mono text-sky-300">
                    {formatLapTimeSec(selectedDualRecords.setupRecord?.bestLapSec ?? null)}
                  </strong>
                </span>
                <span className="text-slate-400">
                  ({selectedDualRecords.entries.length}{' '}
                  {selectedDualRecords.entries.length === 1 ? 'setup registrato' : 'setup registrati'})
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="time-attack-open-leaderboard-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenLeaderboard(selectedTrack);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-500/16 hover:bg-amber-500/26 border border-amber-400/50 text-amber-200 font-semibold text-xs sm:text-sm cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-300" />
                <span>Classifica &amp; Specifiche</span>
              </button>

              {(selectedRealWorld ? onLaunchRealWorldDrive : onLaunchTrackDrive) && (
                <button
                  type="button"
                  data-testid="time-attack-free-drive-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    if (selectedRealWorld && onLaunchRealWorldDrive) {
                      onLaunchRealWorldDrive(selectedRealWorld);
                    } else if (onLaunchTrackDrive) {
                      onLaunchTrackDrive(selectedTrack);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-500/16 hover:bg-emerald-500/26 border border-emerald-400/50 text-emerald-200 font-semibold text-xs sm:text-sm cursor-pointer"
                >
                  <Compass className="w-4 h-4 text-emerald-300" />
                  <span>Guida Libera</span>
                </button>
              )}

              <button
                type="button"
                data-testid="time-attack-open-workshop-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (selectedRealWorld && onLaunchRealWorldTimeAttack) {
                    onLaunchRealWorldTimeAttack(selectedRealWorld, true);
                  } else {
                    onLaunchTimeAttack(selectedTrack, true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-sky-400/45 text-sky-200 font-semibold text-xs sm:text-sm cursor-pointer"
              >
                <Wrench className="w-4 h-4 text-sky-400" />
                <span>Prepara Auto in Officina</span>
              </button>

              <button
                type="button"
                data-testid="time-attack-start-race-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (selectedRealWorld && onLaunchRealWorldTimeAttack) {
                    onLaunchRealWorldTimeAttack(selectedRealWorld, false);
                  } else {
                    onLaunchTimeAttack(selectedTrack, false);
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm tracking-wide cursor-pointer shadow-lg"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Avvia Semaforo 3-2-1</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Controls Hint */}
      <p className="text-xs text-slate-300 text-center max-w-4xl">
        W/S o Frecce: Gas/Freno (Shift: 50%) · A/D: Sterzo · Spazio: Freno a mano · E/Q: Cambio Man · Volante USB 1:1 · Pad Xbox/PS: RT/LT gas/freno, Stick sx sterzo, A/✕ freno a mano, Y/△ visuale · C/G/M/H/R/P. Su Xbox Edge attiva Menu ☰ → Usa controlli di gioco.
      </p>

      <PhysicsDiagnosticsModal
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        activeSetup={vehicleSetup}
        savedVehicles={savedVehicles}
      />
    </div>
  );
}
