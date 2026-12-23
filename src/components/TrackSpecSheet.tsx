import { Mountain, Route, Shield, Layers } from 'lucide-react';
import type { TrackStats } from '../tracks/trackModel';

interface TrackSpecSheetProps {
  stats: TrackStats;
  trackName?: string;
  compact?: boolean;
  columns?: 2 | 4;
  testId?: string;
  archivedRecordCount?: number;
}

export function TrackSpecSheet({
  stats,
  trackName,
  compact = false,
  columns = 4,
  testId = 'track-spec-sheet',
  archivedRecordCount = 0,
}: TrackSpecSheetProps) {
  const widthText =
    stats.minWidthM === stats.maxWidthM
      ? `${stats.minWidthM} m`
      : `${stats.minWidthM}–${stats.maxWidthM} m`;

  const topologyClass =
    stats.topologyLabel === 'Circuito Chiuso'
      ? 'text-emerald-300 border-emerald-400/40 bg-emerald-500/12'
      : stats.topologyLabel === 'Tappa Aperta'
        ? 'text-sky-300 border-sky-400/40 bg-sky-500/12'
        : 'text-slate-400 border-slate-600/50 bg-slate-800/70';

  return (
    <div
      data-testid={testId}
      className={`rounded-xl bg-[#0b0f17]/94 border border-slate-500/35 text-slate-100 ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-700/60 pb-1.5">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
            Scheda Tecnica Pista
          </p>
          {trackName && (
            <p className="text-xs font-bold text-white truncate" title={trackName}>
              {trackName}
            </p>
          )}
        </div>
        <span
          data-testid={`${testId}-topology`}
          className={`shrink-0 px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${topologyClass}`}
        >
          {stats.topologyLabel}
        </span>
      </div>

      {stats.blockCount === 0 && stats.totalLengthM <= 0 ? (
        <p className="text-[11px] text-slate-400 py-1">
          Aggiungi almeno un blocco per calcolare lunghezza, dislivelli e superfici della pista.
        </p>
      ) : (
        <>
          <div
            className={`grid ${
              columns === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
            } gap-x-3 gap-y-2 text-[11px] tabular-nums`}
          >
            <div className="flex flex-col">
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                <Route className="w-3 h-3 text-sky-400 shrink-0" />
                Lunghezza
              </span>
              <span data-testid={`${testId}-length`} className="font-mono font-bold text-white">
                {stats.totalLengthKm >= 1
                  ? `${stats.totalLengthKm.toFixed(2)} km`
                  : `${Math.round(stats.totalLengthM)} m`}
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {stats.blockCount > 0
                  ? `${Math.round(stats.totalLengthM)} m · ${stats.blockCount} blocchi`
                  : `${Math.round(stats.totalLengthM)} m · Tracciato reale`}
              </span>
            </div>

            <div className="flex flex-col">
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                <Mountain className="w-3 h-3 text-emerald-400 shrink-0" />
                Dislivello (+)
              </span>
              <span data-testid={`${testId}-elevation-gain`} className="font-mono font-bold text-emerald-300">
                +{stats.elevationGainM.toFixed(1)} m
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                Quota {stats.minElevationM.toFixed(1)}–{stats.maxElevationM.toFixed(1)} m
              </span>
            </div>

            <div className="flex flex-col">
              <span className="text-[10px] text-slate-400">Pendenza Max</span>
              <span data-testid={`${testId}-max-slope`} className="font-mono font-bold text-amber-300">
                {stats.maxSlopePct.toFixed(1)}%
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                Largh. {widthText}
              </span>
            </div>

            <div className="flex flex-col">
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                <Shield className="w-3 h-3 text-amber-400 shrink-0" />
                Protezioni
              </span>
              <span data-testid={`${testId}-barriers`} className="font-bold text-white">
                {stats.barrierMode === 'circuit' ? 'Pista (Racing)' : 'Strada (Guardrail)'}
              </span>
              {archivedRecordCount > 0 ? (
                <span className="text-[10px] text-amber-300/90">
                  {archivedRecordCount} record ver. prec.
                </span>
              ) : (
                <span className="text-[10px] text-slate-400">
                  {stats.barrierMode === 'circuit' ? 'Cordoli + Barriere' : 'Solo curve/rampe'}
                </span>
              )}
            </div>
          </div>

          <div className="pt-1.5 border-t border-slate-700/60 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider">
                <Layers className="w-3 h-3 text-sky-400" />
                Composizione Superfici
              </span>
              <span className="tabular-nums">{stats.surfaces.length} tipologie</span>
            </div>

            <div className="h-2 w-full rounded overflow-hidden flex bg-slate-800">
              {stats.surfaces.map((surf) => (
                <div
                  key={`${surf.surfaceType}:${surf.surfaceLevel}`}
                  style={{
                    width: `${Math.max(2, surf.percentage)}%`,
                    backgroundColor: surf.accentHex,
                  }}
                  title={`${surf.label}: ${surf.percentage.toFixed(0)}%`}
                />
              ))}
            </div>

            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] tabular-nums">
              {stats.surfaces.map((surf) => (
                <div
                  key={`${surf.surfaceType}:${surf.surfaceLevel}`}
                  data-testid={`${testId}-surface-${surf.surfaceType}-${surf.surfaceLevel}`}
                  className="inline-flex items-center gap-1.5 text-slate-200"
                >
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: surf.accentHex }}
                  />
                  <span className="truncate max-w-[140px]">{surf.label}</span>
                  <span className="font-mono font-bold text-white">
                    {Math.round(surf.percentage)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
