import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Lightbulb,
  Play,
  RotateCcw,
  Star,
  Wrench,
} from 'lucide-react';
import {
  ACADEMY_LEVEL_META,
  getLessonById,
  getNextAcademyLesson,
  type AcademyLessonId,
  type AcademySessionPhase,
  type AcademySessionRuntime,
} from '../academy/academyModel';
import {
  formatAidLevelLabel,
  normalizeAidLevel,
  type DrivetrainType,
  type TireCompound,
  type VehicleSetup,
} from '../physics/vehicleConfig';
import type { HudLayoutMode } from './hudLayoutModel';

interface AcademyHUDProps {
  lessonId: AcademyLessonId;
  variant: string;
  phase: AcademySessionPhase;
  runtime: AcademySessionRuntime | null;
  vehicleSetup: VehicleSetup;
  hudMode: HudLayoutMode;
  garageOpen: boolean;
  envOpen: boolean;
  onStartDrive: () => void;
  onRetryLesson: () => void;
  onNextLesson: (nextId: AcademyLessonId) => void;
  onOpenCurriculum: () => void;
  onOpenWorkshop: () => void;
  onChangeVariant: (variant: string) => void;
  onQuickDrivetrain: (dt: DrivetrainType) => void;
  onQuickTire: (tire: TireCompound) => void;
  onToggleAbs: () => void;
  onToggleTcs: () => void;
  onToggleEsp: () => void;
  onFinishSkidpadEarly: () => void;
}

export function AcademyHUD({
  lessonId,
  variant,
  phase,
  runtime,
  vehicleSetup,
  hudMode,
  garageOpen,
  envOpen,
  onStartDrive,
  onRetryLesson,
  onNextLesson,
  onOpenCurriculum,
  onOpenWorkshop,
  onChangeVariant,
  onQuickDrivetrain,
  onQuickTire,
  onToggleAbs,
  onToggleTcs,
  onToggleEsp,
  onFinishSkidpadEarly,
}: AcademyHUDProps) {
  const lesson = getLessonById(lessonId);
  const levelMeta = ACADEMY_LEVEL_META[lesson.level];
  const nextLesson = getNextAcademyLesson(lessonId);

  const renderQuickSwitches = (compact: boolean) => {
    const hasAny =
      (lesson.variants && lesson.variants.length > 0) ||
      lesson.supportsDrivetrainQuickSwitch ||
      lesson.supportsTireQuickSwitch ||
      lesson.supportsAidsQuickToggle;
    if (!hasAny) return null;

    return (
      <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-1'}`}>
        {lesson.variants?.map((v) => (
          <button
            key={v.id}
            type="button"
            tabIndex={-1}
            data-testid={`academy-variant-${v.id}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onChangeVariant(v.id);
            }}
            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
              variant === v.id
                ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                : 'bg-slate-800/90 hover:bg-slate-700 border-slate-600/50 text-slate-300'
            }`}
          >
            {v.label}
          </button>
        ))}

        {lesson.supportsDrivetrainQuickSwitch &&
          (['FWD', 'RWD', 'AWD'] as DrivetrainType[]).map((dt) => (
            <button
              key={dt}
              type="button"
              tabIndex={-1}
              data-testid={`academy-dt-${dt}`}
              onClick={(e) => {
                e.currentTarget.blur();
                onQuickDrivetrain(dt);
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                vehicleSetup.drivetrain === dt
                  ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                  : 'bg-slate-800/90 hover:bg-slate-700 border-slate-600/50 text-slate-300'
              }`}
            >
              {dt}
            </button>
          ))}

        {lesson.supportsTireQuickSwitch &&
          (
            [
              { id: 'slick', label: 'Slick' },
              { id: 'street', label: 'Stradali' },
              { id: 'winter', label: 'Invernali' },
            ] as { id: TireCompound; label: string }[]
          ).map((tc) => (
            <button
              key={tc.id}
              type="button"
              tabIndex={-1}
              data-testid={`academy-tire-${tc.id}`}
              onClick={(e) => {
                e.currentTarget.blur();
                onQuickTire(tc.id);
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                vehicleSetup.tireCompound === tc.id
                  ? 'bg-amber-400/25 border-amber-400 text-amber-100'
                  : 'bg-slate-800/90 hover:bg-slate-700 border-slate-600/50 text-slate-300'
              }`}
            >
              {tc.label}
            </button>
          ))}

        {lesson.supportsAidsQuickToggle && (
          <>
            <button
              type="button"
              tabIndex={-1}
              data-testid="academy-toggle-abs"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleAbs();
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                normalizeAidLevel(vehicleSetup.aids.abs) === 'full'
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : normalizeAidLevel(vehicleSetup.aids.abs) === 'sport'
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-slate-800 border-slate-600/60 text-slate-400'
              }`}
            >
              ABS {formatAidLevelLabel(vehicleSetup.aids.abs)}
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="academy-toggle-tcs"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleTcs();
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                normalizeAidLevel(vehicleSetup.aids.tcs) === 'full'
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : normalizeAidLevel(vehicleSetup.aids.tcs) === 'sport'
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-slate-800 border-slate-600/60 text-slate-400'
              }`}
            >
              TCS {formatAidLevelLabel(vehicleSetup.aids.tcs)}
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="academy-toggle-esp"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleEsp();
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                normalizeAidLevel(vehicleSetup.aids.esp) === 'full'
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : normalizeAidLevel(vehicleSetup.aids.esp) === 'sport'
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-slate-800 border-slate-600/60 text-slate-400'
              }`}
            >
              ESP {formatAidLevelLabel(vehicleSetup.aids.esp)}
            </button>
          </>
        )}
      </div>
    );
  };

  // =========================================================================
  // 1. INITIAL BRIEF CARD (hidden if user opened Officina or Ambiente)
  // =========================================================================
  if (phase === 'brief' && !garageOpen && !envOpen) {
    return (
      <div
        data-testid="academy-brief-modal"
        className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0b0f17]/72 pointer-events-auto"
      >
        <div className="w-full max-w-xl rounded-2xl bg-[#0b0f17]/96 border border-emerald-400/45 p-5 sm:p-6 shadow-2xl space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${levelMeta.accentClass}`}>
                  Livello {lesson.level} · Lezione {lesson.order}/12
                </span>
                <span className="text-[11px] text-slate-400 font-medium">
                  {lesson.durationHint}
                </span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
                {lesson.title}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">{lesson.subtitle}</p>
            </div>
            <GraduationCap className="w-7 h-7 text-emerald-400 shrink-0" />
          </div>

          <div className="space-y-2.5">
            <div className="rounded-xl bg-slate-900/90 border border-slate-700/70 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-300 mb-1">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Tecnica da imparare</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {lesson.techniqueSummary}
              </p>
            </div>

            <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300 mb-1">
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Consiglio pratico</span>
              </div>
              <p className="text-xs sm:text-sm text-amber-100/95 leading-relaxed">
                {lesson.practicalTip}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 border border-slate-700/50 px-3.5 py-2.5 space-y-2">
            <div className="text-[11px] text-slate-300">
              <span className="font-semibold text-slate-100">Setup rapido:</span>{' '}
              {lesson.recommendedSetupNote}
            </div>
            {renderQuickSwitches(false)}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                tabIndex={-1}
                data-testid="academy-brief-curriculum-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenCurriculum();
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Tutte le Lezioni
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="academy-brief-workshop-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenWorkshop();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-sky-400/45 text-xs font-semibold text-sky-200 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 text-sky-400" />
                <span>Officina [G]</span>
              </button>
            </div>

            <button
              type="button"
              tabIndex={-1}
              data-testid="academy-brief-start-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartDrive();
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-sm tracking-wide cursor-pointer shadow-lg"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Inizia Lezione</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. EDUCATIONAL DEBRIEF MODAL
  // =========================================================================
  if (phase === 'completed' && runtime?.debrief) {
    const d = runtime.debrief;
    const gradeMeta =
      d.grade === 'oro'
        ? { label: 'ORO', boxClass: 'border-amber-400/65 bg-amber-500/16 text-amber-200', badge: 'text-amber-300' }
        : d.grade === 'argento'
          ? { label: 'ARGENTO', boxClass: 'border-slate-300/60 bg-slate-400/15 text-slate-100', badge: 'text-slate-200' }
          : d.grade === 'bronzo'
            ? { label: 'BRONZO', boxClass: 'border-orange-400/60 bg-orange-500/16 text-orange-200', badge: 'text-orange-300' }
            : { label: 'DA RIPETERE', boxClass: 'border-rose-400/60 bg-rose-500/16 text-rose-200', badge: 'text-rose-300' };

    return (
      <div
        data-testid="academy-debrief-modal"
        className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0b0f17]/78 pointer-events-auto"
      >
        <div className="w-full max-w-xl rounded-2xl bg-[#0b0f17]/97 border border-slate-500/45 p-5 sm:p-6 shadow-2xl space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                Debriefing Accademia · Lezione {lesson.order}/12
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
                {lesson.title}
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-slate-200 mt-1 flex items-center gap-1.5">
                {d.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{d.headline}</span>
              </p>
            </div>

            <div className={`rounded-xl border px-3.5 py-2 text-center shrink-0 ${gradeMeta.boxClass}`}>
              <div className="flex items-center justify-center gap-1 mb-0.5">
                <Award className={`w-4 h-4 ${gradeMeta.badge}`} />
                <span className={`font-display font-extrabold text-sm tracking-wider ${gradeMeta.badge}`}>
                  {gradeMeta.label}
                </span>
              </div>
              <div className="flex items-center justify-center gap-0.5 my-0.5">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-3.5 h-3.5 ${
                      s <= d.stars ? 'text-amber-400 fill-amber-400' : 'text-slate-600'
                    }`}
                  />
                ))}
              </div>
              <div className="text-[11px] font-mono font-bold tabular-nums">
                {d.score} / 100
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {d.metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-xl bg-slate-900/90 border border-slate-700/60 px-3 py-2"
              >
                <div className="text-[10.5px] text-slate-400">{m.label}</div>
                <div
                  className={`font-mono font-bold text-sm tabular-nums mt-0.5 ${
                    m.highlight === 'good'
                      ? 'text-emerald-300'
                      : m.highlight === 'warn'
                        ? 'text-amber-300'
                        : m.highlight === 'bad'
                          ? 'text-rose-300'
                          : 'text-white'
                  }`}
                >
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-sky-500/10 border border-sky-400/35 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300 mb-1">
              Spiegazione Fisica
            </div>
            <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
              {d.physicsExplanation}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                tabIndex={-1}
                data-testid="academy-debrief-curriculum-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenCurriculum();
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Menu Accademia
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="academy-debrief-workshop-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenWorkshop();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-sky-400/45 text-xs font-semibold text-sky-200 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 text-sky-400" />
                <span>Officina</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                tabIndex={-1}
                data-testid="academy-debrief-retry-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRetryLesson();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-xs sm:text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Riprova</span>
              </button>

              {nextLesson && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="academy-debrief-next-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onNextLesson(nextLesson.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-bold text-xs sm:text-sm cursor-pointer"
                >
                  <span>Prossima Lezione</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. COMPACT LIVE GUIDANCE STRIP (ready / active driving)
  // =========================================================================
  const statusText = runtime?.liveStatusText ?? lesson.objectiveHudHint;
  const warningText = runtime?.liveWarningText ?? null;

  if (hudMode === 'essential') {
    return (
      <div
        data-testid="academy-live-micro"
        className="fixed top-2.5 right-3 z-20 pointer-events-auto flex items-center gap-2 rounded-lg bg-[#0b0f17]/86 border border-emerald-400/40 px-2.5 py-1 shadow-lg text-[11px]"
      >
        <GraduationCap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="font-semibold text-white truncate max-w-[260px]">
          {statusText}
        </span>
        <button
          type="button"
          tabIndex={-1}
          data-testid="academy-retry-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onRetryLesson();
          }}
          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-200 text-[10px] font-semibold cursor-pointer"
        >
          [R]
        </button>
      </div>
    );
  }

  const kammLatOffset = ((runtime?.kammLatPct ?? 0) / 100) * 18;
  const kammBrakeOffset = ((runtime?.kammBrakePct ?? 0) / 100) * 18;
  const kammOver = (runtime?.kammTotalPct ?? 0) > 95;

  return (
    <div
      data-testid="academy-live-hud"
      className={`fixed top-11 z-20 pointer-events-none flex flex-col items-center gap-1.5 ${
        hudMode === 'extended' ? 'left-[298px] right-[462px]' : 'left-3 right-3'
      }`}
    >
      <div className="pointer-events-auto w-fit max-w-full rounded-xl bg-[#0b0f17]/90 border border-emerald-400/40 px-3 py-1.5 shadow-xl flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px]">
        <div className="flex items-center gap-1.5">
          <GraduationCap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="font-bold text-white">{lesson.shortTitle}</span>
          <span className="text-[10px] text-slate-400 tabular-nums">
            ({lesson.order}/12)
          </span>
        </div>

        <span className="border-l border-slate-700/80 pl-2 text-slate-100 font-medium">
          {statusText}
        </span>

        {lessonId === 'kamm_circle' && runtime && (
          <div className="flex items-center gap-1.5 border-l border-slate-700/80 pl-2">
            <svg width="42" height="42" viewBox="0 0 44 44" aria-label="Indicatore Cerchio di Kamm">
              <circle cx="22" cy="22" r="19" fill="#0f172a" stroke={kammOver ? '#f43f5e' : '#38bdf8'} strokeWidth="1.5" />
              <line x1="22" y1="3" x2="22" y2="41" stroke="#334155" strokeWidth="1" />
              <line x1="3" y1="22" x2="41" y2="22" stroke="#334155" strokeWidth="1" />
              <line
                x1="22"
                y1="22"
                x2={22 + Math.min(18, kammLatOffset)}
                y2={22 + Math.min(18, kammBrakeOffset)}
                stroke={kammOver ? '#f43f5e' : '#10b981'}
                strokeWidth="2.5"
              />
              <circle
                cx={22 + Math.min(18, kammLatOffset)}
                cy={22 + Math.min(18, kammBrakeOffset)}
                r="3"
                fill={kammOver ? '#fb7185' : '#34d399'}
              />
            </svg>
            <span className={`font-mono font-bold tabular-nums ${kammOver ? 'text-rose-300' : 'text-emerald-300'}`}>
              Kamm {runtime.kammTotalPct}%
            </span>
          </div>
        )}

        {lessonId === 'circular_skidpad' && runtime && runtime.bestDriftStreakSec >= 2.0 && (
          <button
            type="button"
            tabIndex={-1}
            data-testid="academy-finish-skidpad-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onFinishSkidpadEarly();
            }}
            className="px-2 py-0.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[10.5px] cursor-pointer"
          >
            Valuta Ora ({runtime.bestDriftStreakSec.toFixed(1)}s)
          </button>
        )}

        <div className="flex items-center gap-1 border-l border-slate-700/80 pl-2">
          {renderQuickSwitches(true)}
          <button
            type="button"
            tabIndex={-1}
            data-testid="academy-retry-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onRetryLesson();
            }}
            title="Ricomincia questa lezione"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-200 text-[10.5px] font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Riprova [R]</span>
          </button>
        </div>
      </div>

      {warningText && (
        <div
          data-testid="academy-live-warning"
          className="pointer-events-none flex items-center gap-1.5 rounded-lg bg-rose-950/90 border border-rose-400/65 px-3 py-1 text-xs font-bold text-rose-200 shadow-lg"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>{warningText}</span>
        </div>
      )}
    </div>
  );
}
