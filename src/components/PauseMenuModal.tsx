import {
  Compass,
  Flag,
  GraduationCap,
  Hammer,
  LayoutGrid,
  Play,
  RotateCcw,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import type { AppMode } from '../scene/SimulationCanvas';

interface PauseMenuModalProps {
  appMode: AppMode;
  trackName: string;
  academyLessonTitle?: string;
  vehicleLabel: string;
  onResume: () => void;
  onOpenWorkshop: () => void;
  onRetrySession: () => void;
  onChangeTrack: () => void;
  onChangeAcademyLesson: () => void;
  onOpenEditor: () => void;
  onOpenLeaderboard?: () => void;
  onBackToRealMap?: () => void;
  onReturnToMainMenu: () => void;
}

export function PauseMenuModal({
  appMode,
  trackName,
  academyLessonTitle,
  vehicleLabel,
  onResume,
  onOpenWorkshop,
  onRetrySession,
  onChangeTrack,
  onChangeAcademyLesson,
  onOpenEditor,
  onOpenLeaderboard,
  onBackToRealMap,
  onReturnToMainMenu,
}: PauseMenuModalProps) {
  const isTimeAttack = appMode === 'time_attack';
  const isTrackDrive = appMode === 'track_drive';
  const isRealWorld = appMode === 'real_world_drive';
  const isAcademy = appMode === 'academy';
  const isTrackMode = isTimeAttack || isTrackDrive;

  const modeTitle =
    appMode === 'academy'
      ? 'Accademia · Scuola Guida'
      : appMode === 'real_world_drive'
        ? 'Circuito da Mappa Reale'
        : appMode === 'time_attack'
          ? 'Corsa contro il Tempo'
          : appMode === 'track_drive'
            ? 'Laboratorio Libero · Pista'
            : appMode === 'track_editor'
              ? 'Editor Piste 3D'
              : 'Laboratorio Libero · Piazzale';

  return (
    <div
      data-testid="pause-menu-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#0b0f17]/76 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onResume();
        }
      }}
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#0b0f17]/96 border border-sky-400/40 p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
              {modeTitle}
            </p>
            <h2 className="font-display text-xl font-bold text-white">
              Menu Pausa &amp; Opzioni
            </h2>
            {(isTrackMode || isRealWorld) && (
              <p className="text-xs text-slate-300 mt-0.5 truncate max-w-[260px]">
                Pista: <span className="font-semibold text-white">{trackName}</span>
              </p>
            )}
            {isAcademy && academyLessonTitle && (
              <p className="text-xs text-emerald-300 mt-0.5 truncate max-w-[260px]">
                Lezione: <span className="font-semibold text-white">{academyLessonTitle}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            tabIndex={-1}
            data-testid="pause-btn-close"
            onClick={(e) => {
              e.currentTarget.blur();
              onResume();
            }}
            aria-label="Chiudi menu pausa"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-slate-900/85 border border-slate-700/60 px-3 py-2 text-[11px] text-slate-300">
          Veicolo attivo: <span className="font-semibold text-white">{vehicleLabel}</span>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            tabIndex={-1}
            data-testid="pause-btn-resume"
            onClick={(e) => {
              e.currentTarget.blur();
              onResume();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm cursor-pointer shadow-lg"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Riprendi Guida [Esc]</span>
          </button>

          {appMode !== 'track_editor' && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-workshop"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenWorkshop();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-100 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Wrench className="w-4 h-4 text-sky-400" />
              <span>Officina Tecnica [G]</span>
            </button>
          )}

          {(isTrackMode || isAcademy || isRealWorld) && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-retry"
              onClick={(e) => {
                e.currentTarget.blur();
                onRetrySession();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-100 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-amber-400" />
              <span>{isAcademy ? 'Ricomincia Lezione [R]' : 'Riparti da Griglia [R]'}</span>
            </button>
          )}

          {isTrackMode && onOpenLeaderboard && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-leaderboard"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenLeaderboard();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-400/18 hover:bg-amber-400/28 border border-amber-400/55 text-amber-200 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-amber-300" />
              <span>Classifica &amp; Specifiche</span>
            </button>
          )}

          {isAcademy ? (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-change-academy"
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeAcademyLesson();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/55 text-emerald-200 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <GraduationCap className="w-4 h-4 text-emerald-300" />
              <span>Cambia Lezione Accademia</span>
            </button>
          ) : isTimeAttack ? (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-change-track"
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeTrack();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-400/18 hover:bg-amber-400/28 border border-amber-400/55 text-amber-200 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Flag className="w-4 h-4 text-amber-300" />
              <span>Cambia Pista</span>
            </button>
          ) : isRealWorld && onBackToRealMap ? (
            <button
              type="button"
              tabIndex={-1}
              data-testid="pause-btn-real-map"
              onClick={(e) => {
                e.currentTarget.blur();
                onBackToRealMap();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/50 text-emerald-200 font-semibold text-xs sm:text-sm cursor-pointer"
            >
              <Compass className="w-4 h-4 text-emerald-300" />
              <span>Torna alla Mappa 2D</span>
            </button>
          ) : (
            appMode !== 'track_editor' && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="pause-btn-editor"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenEditor();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/50 text-emerald-200 font-semibold text-xs sm:text-sm cursor-pointer"
              >
                <Hammer className="w-4 h-4 text-emerald-300" />
                <span>Apri Editor Piste</span>
              </button>
            )
          )}

          <button
            type="button"
            tabIndex={-1}
            data-testid="pause-btn-main-menu"
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnToMainMenu();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-600/50 text-slate-300 hover:text-white font-semibold text-xs sm:text-sm cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4 text-sky-400" />
            <span>Torna al Menu Principale</span>
          </button>
        </div>
      </div>
    </div>
  );
}
