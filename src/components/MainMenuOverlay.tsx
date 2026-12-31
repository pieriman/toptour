import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CarFront,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Flag,
  FlaskConical,
  Ghost,
  Globe,
  GraduationCap,
  Hammer,
  Keyboard,
  Map as MapIcon,
  Pencil,
  Play,
  Sliders,
  Star,
  Trophy,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import {
  DRIVE_DESTINATION_CATALOG,
  type DriveDestinationId,
  type PendingDriveRequest,
} from '../navigation/appFlowModel';
import { isSetupModifiedFromPreset } from '../race/setupSignature';
import { JsonImportModal, type JsonImportResult } from './JsonImportModal';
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

export type MenuInitialView =
  | 'overview'
  | 'time_attack_setup'
  | 'academy_curriculum'
  | 'drive_destination'
  | 'confirm_vehicle';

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
  pendingDriveRequest?: PendingDriveRequest | null;
  onEnterFreeLab: (targetMode?: 'proving_ground' | 'track_editor') => void;
  onOpenGarage: () => void;
  onOpenWorkshop: () => void;
  onOpenGarageForConfirm?: () => void;
  onOpenWorkshopForConfirm?: () => void;
  onRequestDrive?: (req: PendingDriveRequest) => void;
  onConfirmPendingDrive?: () => void;
  onSelectDriveDestination?: (destId: DriveDestinationId) => void;
  onOpenRealMapCreator: () => void;
  onOpenFreeRoam?: () => void;
  onLaunchTimeAttack: (track: CustomTrack, openWorkshopFirst: boolean) => void;
  onLaunchTrackDrive?: (track: CustomTrack) => void;
  onLaunchRealWorldTimeAttack?: (track: RealWorldTrackData, openWorkshopFirst: boolean) => void;
  onLaunchRealWorldDrive?: (track: RealWorldTrackData) => void;
  onDeleteRealWorldTrack?: (id: string) => void;
  onRenameSavedTrack?: (id: string, newName: string) => void;
  onRenameRealWorldTrack?: (id: string, newName: string) => void;
  onImportJsonText?: (
    jsonText: string,
    options?: { fromMenu?: boolean }
  ) => { ok: boolean; track?: CustomTrack; error?: string };
  onOpenLeaderboard: (track: CustomTrack) => void;
  onLaunchAcademyLesson: (lessonId: AcademyLessonId) => void;
  onOpenWheelWizard?: () => void;
  onOpenShortcuts?: () => void;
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
  pendingDriveRequest = null,
  onEnterFreeLab,
  onOpenGarage,
  onOpenWorkshop,
  onOpenGarageForConfirm,
  onOpenWorkshopForConfirm,
  onRequestDrive,
  onConfirmPendingDrive,
  onSelectDriveDestination,
  onOpenRealMapCreator,
  onOpenFreeRoam,
  onLaunchTimeAttack,
  onLaunchTrackDrive,
  onLaunchRealWorldTimeAttack,
  onLaunchRealWorldDrive,
  onDeleteRealWorldTrack,
  onRenameSavedTrack,
  onRenameRealWorldTrack,
  onImportJsonText,
  onOpenLeaderboard,
  onLaunchAcademyLesson,
  onOpenWheelWizard,
  onOpenShortcuts,
  wheelActive = false,
}: MainMenuOverlayProps) {
  const [view, setView] = useState<MenuInitialView>(initialView);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState<boolean>(false);
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [importTrackModalOpen, setImportTrackModalOpen] = useState(false);
  const [editingTrack, setEditingTrack] = useState<{
    id: string;
    kind: 'saved' | 'real';
    name: string;
  } | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string>(() => {
    const allIds = new Set([...BUILTIN_TRACKS, ...savedTracks].map((t) => t.id));
    if (customTrack.blocks.length > 0 && allIds.has(customTrack.id)) {
      return customTrack.id;
    }
    return BUILTIN_TRACKS[0].id;
  });

  const commitInlineTrackRename = () => {
    if (!editingTrack) return;
    const cleaned = editingTrack.name.trim().slice(0, 48);
    if (cleaned.length > 0) {
      if (editingTrack.kind === 'real') {
        onRenameRealWorldTrack?.(editingTrack.id, cleaned);
      } else {
        onRenameSavedTrack?.(editingTrack.id, cleaned);
      }
    }
    setEditingTrack(null);
  };

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  const handleImportTrackText = (rawText: string): JsonImportResult => {
    if (!onImportJsonText) {
      return { ok: false, error: 'Importazione pista non disponibile in questa vista.' };
    }
    const res = onImportJsonText(rawText, { fromMenu: true });
    if (res.ok && res.track) {
      setSelectedTrackId(res.track.id);
      setImportFeedback({
        ok: true,
        text: `Importata "${res.track.name}" (${res.track.blocks.length} segmenti) e aggiunta alle piste salvate.`,
      });
      return { ok: true, label: res.track.name };
    }
    return {
      ok: false,
      error: res.error ?? "Errore durante l'importazione della pista JSON.",
    };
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

  // Enter / Space starts Piazzale quickly from overview (or confirms vehicle in confirm_vehicle)
  useEffect(() => {
    if (diagnosticsOpen || externalOverlayOpen) return;
    if (view !== 'overview' && view !== 'confirm_vehicle') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter') {
        e.preventDefault();
        if (view === 'confirm_vehicle' && onConfirmPendingDrive) {
          onConfirmPendingDrive();
        } else if (view === 'overview') {
          if (onRequestDrive) {
            onRequestDrive({ kind: 'proving_ground', label: 'Piazzale di Prova' });
          } else {
            onEnterFreeLab('proving_ground');
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, diagnosticsOpen, externalOverlayOpen, onConfirmPendingDrive, onEnterFreeLab, onRequestDrive]);

  const currentVehicleLabel = formatSetupGhostLabel(vehicleSetup);
  const currentVehicleModified = isSetupModifiedFromPreset(vehicleSetup);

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
                v2.19.0
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="menu-btn-physics-bench"
            onClick={(e) => {
              e.currentTarget.blur();
              setDiagnosticsOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f172a]/95 hover:bg-slate-800 border border-sky-400/45 px-3 py-2 text-xs font-semibold text-sky-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Banco Prova Fisica</span>
          </button>

          {onOpenWheelWizard && (
            <button
              type="button"
              data-testid="menu-btn-wheel-wizard"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenWheelWizard();
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                wheelActive
                  ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/55 text-emerald-200'
                  : 'bg-[#0f172a]/95 hover:bg-slate-800 border-slate-500/45 text-slate-200'
              }`}
            >
              <Sliders className={`w-3.5 h-3.5 shrink-0 ${wheelActive ? 'text-emerald-300' : 'text-sky-400'}`} />
              <span>{wheelActive ? 'Volante 1:1' : 'Volante'}</span>
            </button>
          )}

          {onOpenShortcuts && (
            <button
              type="button"
              data-testid="menu-btn-shortcuts"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenShortcuts();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f172a]/95 hover:bg-slate-800 border border-slate-500/45 px-3 py-2 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Comandi</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 rounded-xl bg-[#0f172a]/95 border border-slate-500/30 px-3 py-2 text-xs text-slate-200">
            <Wrench className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="font-semibold text-white max-w-[200px] truncate">{currentVehicleLabel}</span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {view === 'overview' ? (
        <div className="my-auto mx-auto py-4 max-w-6xl w-full">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
            {/* 1. AUTO */}
            <section
              data-testid="menu-card-auto"
              className="rounded-2xl bg-[#0b1220]/94 border border-cyan-400/50 p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-2xl"
            >
              <div className="space-y-2">
                <p className="font-mono-num text-[11px] font-bold uppercase tracking-widest text-cyan-300">
                  1 · AUTO
                </p>
                <h2 className="font-display text-2xl font-bold text-white">
                  Garage &amp; Officina
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Scegli dal catalogo 3D oppure costruisci e tara ogni singolo parametro meccanico e telaistico.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  data-testid="menu-open-garage"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenGarage();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-sm transition-colors cursor-pointer shadow-lg"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <CarFront className="w-4 h-4 shrink-0" />
                    <span>Scegli l&apos;Auto (Garage)</span>
                  </span>
                  <span className="text-[11px] font-semibold opacity-80">Showroom</span>
                </button>

                <button
                  type="button"
                  data-testid="menu-open-workshop"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenWorkshop();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-cyan-400/40 text-slate-100 font-display font-bold text-sm transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Wrench className="w-4 h-4 text-cyan-300 shrink-0" />
                    <span>Crea o Modifica (Officina)</span>
                  </span>
                  <span className="text-[11px] font-normal text-slate-400">Banco 3D</span>
                </button>
              </div>

              <div className="pt-3 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between gap-2">
                <span className="whitespace-nowrap shrink-0">Veicolo attuale</span>
                <span className="font-semibold text-slate-200 truncate">{currentVehicleLabel}</span>
              </div>
            </section>

            {/* 2. PISTA */}
            <section
              data-testid="menu-card-pista"
              className="rounded-2xl bg-[#0b1220]/94 border border-sky-400/50 p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-2xl"
            >
              <div className="space-y-2">
                <p className="font-mono-num text-[11px] font-bold uppercase tracking-widest text-sky-300">
                  2 · PISTA
                </p>
                <h2 className="font-display text-2xl font-bold text-white">
                  Costruisci Tracciati
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Disegna un circuito da zero nell&apos;Editor 3D oppure importa strade reali con rilievi altimetrici OSM.
                </p>
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  data-testid="menu-btn-editor"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onEnterFreeLab('track_editor');
                  }}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-sm transition-colors cursor-pointer shadow-lg"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Hammer className="w-4 h-4 shrink-0" />
                    <span>Crea Pista da Zero</span>
                  </span>
                  <span className="text-[11px] font-semibold opacity-80">Editor 3D</span>
                </button>

                <button
                  type="button"
                  data-testid="menu-btn-real-map-creator"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenRealMapCreator();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-sky-400/40 text-slate-100 font-display font-bold text-sm transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <MapIcon className="w-4 h-4 text-sky-300 shrink-0" />
                    <span>Crea da Mappa Reale</span>
                  </span>
                  <span className="text-[11px] font-normal text-slate-400">
                    {realWorldDraftCount > 0 ? `${realWorldDraftCount} salvate` : 'OSM 2D'}
                  </span>
                </button>
              </div>

              <div className="pt-3 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between gap-2">
                <span>Tracciati in archivio</span>
                <span className="font-mono-num font-semibold text-slate-200">
                  {availableTracks.length + realWorldTracks.length} piste
                </span>
              </div>
            </section>

            {/* 3. GUIDA */}
            <section
              data-testid="menu-card-guida"
              className="rounded-2xl bg-[#0b1220]/94 border border-emerald-400/55 p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-2xl"
            >
              <div className="space-y-1.5">
                <p className="font-mono-num text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                  3 · GUIDA
                </p>
                <h2 className="font-display text-2xl font-bold text-white">
                  Scendi in Pista
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Scegli cosa fare: potrai confermare o modificare l&apos;auto con un click prima di partire.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  data-start="true"
                  data-testid="menu-btn-free-lab"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    if (onRequestDrive) {
                      onRequestDrive({ kind: 'proving_ground', label: 'Piazzale di Prova' });
                    } else {
                      onEnterFreeLab('proving_ground');
                    }
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display font-bold text-sm transition-colors cursor-pointer shadow-md"
                >
                  <span className="inline-flex items-center gap-2">
                    <Compass className="w-4 h-4 shrink-0" />
                    <span>Piazzale di Prova</span>
                  </span>
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                </button>

                <button
                  type="button"
                  data-testid="menu-btn-test-track"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    if (onRequestDrive) {
                      onRequestDrive({ kind: 'test_track', label: 'Pista Test' });
                    } else {
                      onEnterFreeLab('proving_ground');
                    }
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400/50 text-slate-100 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Flag className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>Pista Test</span>
                  </span>
                  <span className="text-[11px] text-slate-400">Rapida</span>
                </button>

                <button
                  type="button"
                  data-testid="menu-btn-academy"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setView('academy_curriculum');
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400/50 text-slate-100 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Scuola Guida (Accademia)</span>
                  </span>
                  <span className="font-mono-num text-[11px] text-emerald-300">
                    {completedAcademyCount}/12
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="menu-btn-time-attack"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setView('time_attack_setup');
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-amber-400/50 text-slate-100 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Scegli Pista</span>
                  </span>
                  <span className="text-[11px] text-amber-300">Top Gear &amp; Time Attack</span>
                </button>

                <button
                  type="button"
                  data-testid="menu-btn-free-roam"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    if (onRequestDrive) {
                      onRequestDrive({ kind: 'free_roam', label: 'Mondo Reale (Guida Libera)' });
                    } else {
                      onOpenFreeRoam?.();
                    }
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400/50 text-slate-100 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 whitespace-nowrap">
                    <Globe className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>Mondo Reale</span>
                  </span>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">OpenFreeMap</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : view === 'drive_destination' ? (
        /* AUTO -> GUIDA Destination Picker */
        <div
          data-testid="drive-destination-view"
          className="my-auto mx-auto py-4 max-w-5xl w-full rounded-2xl bg-[#0b1220]/96 border border-emerald-400/45 p-5 sm:p-6 shadow-2xl space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <button
                type="button"
                data-testid="drive-dest-back-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setView('overview');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-slate-100 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Dove vuoi guidare?
                </h2>
                <p className="text-xs text-slate-400">
                  Auto pronta:{' '}
                  <span className="font-semibold text-cyan-200">{currentVehicleLabel}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenGarage();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <CarFront className="w-3.5 h-3.5 text-cyan-400" />
                <span>Cambia Auto</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenWorkshop();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-400" />
                <span>Officina</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {DRIVE_DESTINATION_CATALOG.map((dest) => {
              const icon =
                dest.id === 'proving_ground' ? (
                  <Compass className="w-5 h-5 text-emerald-400" />
                ) : dest.id === 'test_track' ? (
                  <Flag className="w-5 h-5 text-sky-400" />
                ) : dest.id === 'academy' ? (
                  <GraduationCap className="w-5 h-5 text-emerald-300" />
                ) : dest.id === 'choose_track' ? (
                  <Clock className="w-5 h-5 text-amber-400" />
                ) : (
                  <Globe className="w-5 h-5 text-cyan-400" />
                );
              return (
                <button
                  key={dest.id}
                  type="button"
                  data-testid={`drive-dest-card-${dest.id}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    if (onSelectDriveDestination) {
                      onSelectDriveDestination(dest.id);
                    } else if (dest.id === 'academy') {
                      setView('academy_curriculum');
                    } else if (dest.id === 'choose_track') {
                      setView('time_attack_setup');
                    } else if (dest.id === 'free_roam') {
                      onOpenFreeRoam?.();
                    } else {
                      onEnterFreeLab('proving_ground');
                    }
                  }}
                  className="text-left rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 hover:border-emerald-400/60 p-4 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      {icon}
                      <span className="font-display text-xs font-bold text-emerald-300">
                        {dest.ctaLabel} →
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-white">
                      {dest.title}
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{dest.subtitle}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : view === 'confirm_vehicle' ? (
        /* GUIDA -> Conferma Auto -> Scendi in Pista */
        <div
          data-testid="confirm-vehicle-view"
          className="my-auto py-4 max-w-2xl w-full mx-auto rounded-2xl bg-[#0b1220]/96 border border-cyan-400/50 p-5 sm:p-6 shadow-2xl space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <button
                type="button"
                data-testid="confirm-vehicle-back-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setView('overview');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-slate-100 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Indietro</span>
              </button>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  Destinazione selezionata
                </p>
                <h2 className="font-display text-xl font-bold text-white">
                  {pendingDriveRequest?.label ?? 'Piazzale di Prova'}
                </h2>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-4 h-4 rounded-full border border-white/40 shrink-0"
                  style={{ backgroundColor: vehicleSetup.bodyShape.paintColor }}
                />
                <div className="min-w-0">
                  <p className="text-[10.5px] uppercase tracking-wider text-slate-400">
                    Auto pre-selezionata
                  </p>
                  <p className="font-display text-lg font-bold text-white truncate">
                    {currentVehicleLabel}
                    {currentVehicleModified && (
                      <span className="ml-2 text-xs font-semibold text-amber-300">
                        [Modificata]
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800 text-xs">
              <div>
                <span className="text-[10px] uppercase text-slate-400 block">Potenza</span>
                <span className="font-mono-num font-bold text-white">{vehicleSetup.powerHp} CV</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-400 block">Massa</span>
                <span className="font-mono-num font-bold text-white">{vehicleSetup.massKg} kg</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-400 block">Trazione</span>
                <span className="font-mono-num font-bold text-white">
                  {vehicleSetup.drivetrain} · {vehicleSetup.axleCount} assi
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-400 block">Cambio</span>
                <span className="font-mono-num font-bold text-white uppercase">
                  {vehicleSetup.shiftMode ?? 'standard'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="confirm-vehicle-garage-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (onOpenGarageForConfirm) {
                    onOpenGarageForConfirm();
                  } else {
                    onOpenGarage();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-400/45 text-cyan-200 font-semibold text-xs sm:text-sm cursor-pointer"
              >
                <CarFront className="w-4 h-4 text-cyan-400" />
                <span>Scegli altra Auto</span>
              </button>
              <button
                type="button"
                data-testid="confirm-vehicle-workshop-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  if (onOpenWorkshopForConfirm) {
                    onOpenWorkshopForConfirm();
                  } else {
                    onOpenWorkshop();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-400/45 text-amber-200 font-semibold text-xs sm:text-sm cursor-pointer"
              >
                <Wrench className="w-4 h-4 text-amber-300" />
                <span>Modifica in Officina</span>
              </button>
            </div>

            <button
              type="button"
              data-testid="confirm-vehicle-go-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                if (onConfirmPendingDrive) {
                  onConfirmPendingDrive();
                } else {
                  onEnterFreeLab('proving_ground');
                }
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display font-bold text-sm cursor-pointer shadow-lg"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Scendi in Pista</span>
            </button>
          </div>
        </div>
      ) : view === 'academy_curriculum' ? (
        /* Academy 3-Level 12-Lesson Curriculum Sub-view */
        <div
          data-testid="academy-curriculum-view"
          className="my-auto mx-auto py-3 max-w-6xl w-full rounded-2xl bg-[#0b0f17]/95 border border-emerald-400/40 p-5 shadow-2xl"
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
                            if (onRequestDrive) {
                              onRequestDrive({
                                kind: 'academy_lesson',
                                lessonId: lesson.id,
                                label: `Accademia · ${lesson.title}`,
                              });
                            } else {
                              onLaunchAcademyLesson(lesson.id);
                            }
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
          className="my-auto mx-auto py-3 max-w-5xl w-full rounded-2xl bg-[#0b0f17]/94 border border-amber-400/35 p-5 shadow-2xl"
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
                <button
                  type="button"
                  data-testid="menu-btn-import-track"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setImportTrackModalOpen(true);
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
                        {onRenameRealWorldTrack && (
                          <button
                            type="button"
                            data-testid={`rename-real-track-${rt.id}`}
                            title="Rinomina pista reale"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.currentTarget.blur();
                              setEditingTrack({ id: rt.id, kind: 'real', name: rt.config.name });
                            }}
                            className="p-1 rounded text-sky-300 hover:bg-sky-500/25 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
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
                    {editingTrack?.kind === 'real' && editingTrack.id === rt.id ? (
                      <div
                        className="flex items-center gap-1 mt-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          autoFocus
                          maxLength={48}
                          data-testid={`input-rename-real-track-${rt.id}`}
                          value={editingTrack.name}
                          onChange={(e) =>
                            setEditingTrack({ ...editingTrack, name: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitInlineTrackRename();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingTrack(null);
                            }
                          }}
                          className="min-w-0 flex-1 rounded bg-slate-950 border border-sky-400/70 px-2 py-0.5 text-xs font-semibold text-white outline-none"
                        />
                        <button
                          type="button"
                          data-testid={`confirm-rename-real-track-${rt.id}`}
                          title="Salva nome"
                          onClick={(e) => {
                            e.stopPropagation();
                            commitInlineTrackRename();
                          }}
                          className="p-1 rounded bg-emerald-500/25 text-emerald-300 hover:bg-emerald-500/40 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Annulla"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingTrack(null);
                          }}
                          className="p-1 rounded bg-slate-700/80 text-slate-300 hover:bg-slate-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="font-display font-bold text-sm text-white leading-snug">
                        {rt.config.name}
                      </div>
                    )}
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
                <div
                  key={track.id}
                  role="button"
                  tabIndex={0}
                  data-testid={`track-option-${track.id}`}
                  onClick={() => setSelectedTrackId(track.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedTrackId(track.id);
                    }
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
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                          {stats.totalLengthKm >= 1
                            ? `${stats.totalLengthKm.toFixed(2)} km`
                            : `${Math.round(stats.totalLengthM)} m`}
                          {' · '}
                          +{Math.round(stats.elevationGainM)}m
                        </span>
                        {!isBuiltin && onRenameSavedTrack && (
                          <button
                            type="button"
                            data-testid={`rename-saved-track-${track.id}`}
                            title="Rinomina pista salvata"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.currentTarget.blur();
                              setEditingTrack({ id: track.id, kind: 'saved', name: track.name });
                            }}
                            className="p-1 rounded text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    {editingTrack?.kind === 'saved' && editingTrack.id === track.id ? (
                      <div
                        className="flex items-center gap-1 mt-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          autoFocus
                          maxLength={48}
                          data-testid={`input-rename-saved-track-${track.id}`}
                          value={editingTrack.name}
                          onChange={(e) =>
                            setEditingTrack({ ...editingTrack, name: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitInlineTrackRename();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingTrack(null);
                            }
                          }}
                          className="min-w-0 flex-1 rounded bg-slate-950 border border-emerald-400/70 px-2 py-0.5 text-xs font-semibold text-white outline-none"
                        />
                        <button
                          type="button"
                          data-testid={`confirm-rename-saved-track-${track.id}`}
                          title="Salva nome"
                          onClick={(e) => {
                            e.stopPropagation();
                            commitInlineTrackRename();
                          }}
                          className="p-1 rounded bg-emerald-500/25 text-emerald-300 hover:bg-emerald-500/40 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Annulla"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingTrack(null);
                          }}
                          className="p-1 rounded bg-slate-700/80 text-slate-300 hover:bg-slate-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="font-display font-bold text-sm text-white leading-snug">
                        {track.name}
                      </div>
                    )}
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
                </div>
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
                    if (onRequestDrive) {
                      if (selectedRealWorld) {
                        onRequestDrive({
                          kind: 'real_track',
                          track: selectedRealWorld,
                          mode: 'drive',
                          label: `${selectedRealWorld.config.name} (Guida Libera)`,
                        });
                      } else {
                        onRequestDrive({
                          kind: 'custom_track',
                          track: selectedTrack,
                          mode: 'drive',
                          label: `${selectedTrack.name} (Guida Libera)`,
                        });
                      }
                    } else if (selectedRealWorld && onLaunchRealWorldDrive) {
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
                  if (onRequestDrive) {
                    if (selectedRealWorld) {
                      onRequestDrive({
                        kind: 'real_track',
                        track: selectedRealWorld,
                        mode: 'time_attack',
                        label: `${selectedRealWorld.config.name} (Time Attack)`,
                      });
                    } else {
                      onRequestDrive({
                        kind: 'custom_track',
                        track: selectedTrack,
                        mode: 'time_attack',
                        label: `${selectedTrack.name} (Time Attack)`,
                      });
                    }
                  } else if (selectedRealWorld && onLaunchRealWorldTimeAttack) {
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
      <p className="text-xs text-slate-300 text-center max-w-4xl mx-auto">
        W/S o Frecce: Gas/Freno (Shift: 50%) · A/D: Sterzo · Spazio: Freno a mano · E/Q: Cambio Man · Volante USB 1:1 · Pad Xbox/PS: RT/LT gas/freno, Stick sx sterzo, A/✕ freno a mano, Y/△ visuale · C/G/M/H/R/P. Su Xbox Edge attiva Menu ☰ → Usa controlli di gioco.
      </p>

      <PhysicsDiagnosticsModal
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        activeSetup={vehicleSetup}
        savedVehicles={savedVehicles}
      />

      <JsonImportModal
        open={importTrackModalOpen}
        mode="track"
        onClose={() => setImportTrackModalOpen(false)}
        onImportText={handleImportTrackText}
      />
    </div>
  );
}
