import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Cloud,
  Ghost,
  Globe,
  HardDrive,
  Play,
  Trophy,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { TrackSpecSheet } from './TrackSpecSheet';
import {
  onlineLeaderboardRepository,
  type LeaderboardEntry,
} from '../race/leaderboardRepository';
import { formatLapTimeSec, type GhostRecording } from '../race/timeAttackModel';
import {
  computeTrackLayoutHash,
  computeTrackStats,
  type CustomTrack,
} from '../tracks/trackModel';
import type { RealWorldTrackProxy } from '../realMaps/realTrackNavModel';
import { normalizeAidLevel } from '../physics/vehicleConfig';

interface LeaderboardModalProps {
  open: boolean;
  track: CustomTrack;
  localEntries: LeaderboardEntry[];
  ghostsById: Record<string, GhostRecording>;
  activeSetupSignature: string;
  activeAbGhostId: string | null;
  archivedRecordCount: number;
  driverName: string;
  onChangeDriverName: (nextName: string) => void;
  onLoadVehicleFromEntry: (entry: LeaderboardEntry) => void;
  onChallengeGhostFromEntry: (entry: LeaderboardEntry) => void;
  onLaunchTrack?: (track: CustomTrack) => void;
  onClose: () => void;
}

function formatRecordDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('it-IT', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '--/--/--';
  }
}

export function LeaderboardModal({
  open,
  track,
  localEntries,
  ghostsById,
  activeSetupSignature,
  activeAbGhostId,
  archivedRecordCount,
  driverName,
  onChangeDriverName,
  onLoadVehicleFromEntry,
  onChallengeGhostFromEntry,
  onLaunchTrack,
  onClose,
}: LeaderboardModalProps) {
  const [activeTab, setActiveTab] = useState<'local' | 'online'>('local');
  const [driverDraft, setDriverDraft] = useState(driverName);
  const [driverSavedFlash, setDriverSavedFlash] = useState(false);
  const [onlineEntries, setOnlineEntries] = useState<LeaderboardEntry[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);

  const trackStats = useMemo(() => {
    if ('realWorldStats' in track && track.realWorldStats) {
      return (track as RealWorldTrackProxy).realWorldStats;
    }
    return computeTrackStats(track);
  }, [track]);
  const layoutHash = useMemo(() => {
    if ('realWorldLayoutHash' in track && typeof track.realWorldLayoutHash === 'string') {
      return (track as RealWorldTrackProxy).realWorldLayoutHash;
    }
    return computeTrackLayoutHash(track);
  }, [track]);
  const onlineStatus = useMemo(() => onlineLeaderboardRepository.getStatus(), []);

  useEffect(() => {
    setDriverDraft(driverName);
  }, [driverName]);

  useEffect(() => {
    if (!driverSavedFlash) return;
    const t = window.setTimeout(() => setDriverSavedFlash(false), 1600);
    return () => window.clearTimeout(t);
  }, [driverSavedFlash]);

  useEffect(() => {
    if (!open || activeTab !== 'online') return;
    let cancelled = false;
    setOnlineLoading(true);
    onlineLeaderboardRepository
      .getTrackLeaderboard(track.id, layoutHash)
      .then((rows) => {
        if (!cancelled) {
          setOnlineEntries(rows);
          setOnlineLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOnlineEntries([]);
          setOnlineLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, activeTab, track.id, layoutHash]);

  if (!open) return null;

  const handleSaveDriver = (e: FormEvent) => {
    e.preventDefault();
    onChangeDriverName(driverDraft);
    setDriverSavedFlash(true);
  };

  const bestLapSec = localEntries.length > 0 ? localEntries[0].bestLapSec : null;

  return (
    <div
      data-testid="leaderboard-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0b0f17]/84 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-7xl max-h-[92vh] flex flex-col rounded-2xl bg-[#0b0f17] border border-slate-600/45 shadow-2xl text-slate-100 overflow-hidden">
        {/* Top Modal Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-700/70 bg-slate-900/60">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Classifica &amp; Storico Tempi · Vincolata a Geometria Pista
            </p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate">
              {track.name}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <form
              onSubmit={handleSaveDriver}
              className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-700/70 rounded-lg px-2.5 py-1"
            >
              <User className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <label htmlFor="leaderboard-driver-name" className="text-[11px] text-slate-400 whitespace-nowrap">
                Pilota:
              </label>
              <input
                id="leaderboard-driver-name"
                type="text"
                data-testid="leaderboard-driver-name-input"
                value={driverDraft}
                onChange={(e) => setDriverDraft(e.target.value)}
                maxLength={28}
                placeholder="Nome pilota..."
                className="w-32 bg-transparent text-xs font-semibold text-white focus:outline-none border-b border-slate-700 focus:border-sky-400 px-1 py-0.5"
              />
              <button
                type="submit"
                data-testid="leaderboard-driver-name-save"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/45 text-[11px] font-semibold text-sky-200 cursor-pointer whitespace-nowrap"
              >
                {driverSavedFlash ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-300" />
                    <span className="text-emerald-300">Salvato</span>
                  </>
                ) : (
                  <span>Aggiorna</span>
                )}
              </button>
            </form>

            <button
              type="button"
              data-testid="leaderboard-close-btn"
              onClick={onClose}
              aria-label="Chiudi Classifica"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <TrackSpecSheet
            stats={trackStats}
            trackName={track.name}
            compact
            columns={4}
            testId="leaderboard-track-spec-sheet"
            archivedRecordCount={archivedRecordCount}
          />

          {/* Repository Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-700/70">
              <button
                type="button"
                data-testid="leaderboard-tab-local"
                onClick={() => setActiveTab('local')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'local'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>I Miei Record (Locale) · {localEntries.length}</span>
              </button>
              <button
                type="button"
                data-testid="leaderboard-tab-online"
                onClick={() => setActiveTab('online')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'online'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Classifica Globale (Online)</span>
              </button>
            </div>

            <div className="text-[11px] text-slate-400 tabular-nums">
              {activeTab === 'local'
                ? 'Miglior giro per ogni configurazione unica (setupSignature) · Ghost 20Hz su IndexedDB'
                : `${onlineStatus.label}`}
            </div>
          </div>

          {activeTab === 'local' ? (
            localEntries.length === 0 ? (
              <div
                data-testid="leaderboard-empty-state"
                className="rounded-xl bg-slate-900/75 border border-slate-700/60 p-6 text-center space-y-3"
              >
                <Trophy className="w-8 h-8 text-amber-400/75 mx-auto" />
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-white">
                    Nessun giro completato su questo layout
                  </h3>
                  <p className="text-xs text-slate-400 max-w-xl mx-auto">
                    Completa almeno un giro cronometrato in Corsa contro il Tempo o Laboratorio Libero per salvare qui il record assoluto, quello della configurazione attiva e il Ghost 20Hz.
                  </p>
                </div>
                {onLaunchTrack && (
                  <button
                    type="button"
                    data-testid="leaderboard-empty-launch-btn"
                    onClick={() => {
                      onClose();
                      onLaunchTrack(track);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Avvia Sessione su questa Pista</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-700/60 bg-slate-950/60">
                <table
                  data-testid="leaderboard-table"
                  className="w-full text-left border-collapse text-[11.5px] tabular-nums"
                >
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <th className="py-2.5 px-3 whitespace-nowrap">Pos.</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Pilota &amp; Data</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Tempo Giro</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Tipologia &amp; Motore</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Trazione / Diff.</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Gomme</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Peso &amp; Rip.</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Aero / Sosp. / Freni</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Aiuti &amp; Clima</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Azioni Rapide</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {localEntries.map((entry, idx) => {
                      const isAbsolute = idx === 0;
                      const isCurrentSetup = entry.setupSignature === activeSetupSignature;
                      const hasGhost = Boolean(entry.ghostId && ghostsById[entry.ghostId]);
                      const isActiveAb = Boolean(
                        entry.ghostId && activeAbGhostId && entry.ghostId === activeAbGhostId
                      );
                      const gapFromBest =
                        bestLapSec !== null && idx > 0 ? entry.bestLapSec - bestLapSec : 0;
                      const specs = entry.techSpecs;
                      const activeAidsList = (
                        [
                          ['ABS', normalizeAidLevel(specs.aids.abs)],
                          ['TCS', normalizeAidLevel(specs.aids.tcs)],
                          ['ESP', normalizeAidLevel(specs.aids.esp)],
                        ] as const
                      )
                        .filter(([, lvl]) => lvl !== 'off')
                        .map(([name, lvl]) => (lvl === 'sport' ? `${name}:MED` : name))
                        .join(' · ');

                      return (
                        <tr
                          key={entry.id}
                          data-testid={`leaderboard-row-${idx}`}
                          className={`transition-colors ${
                            isCurrentSetup
                              ? 'bg-sky-500/10 hover:bg-sky-500/15'
                              : isAbsolute
                                ? 'bg-amber-500/8 hover:bg-amber-500/12'
                                : 'hover:bg-slate-900/75'
                          }`}
                        >
                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-mono font-bold text-sm text-white">
                              {idx + 1}°
                            </div>
                            {isAbsolute && (
                              <div className="text-[10px] font-semibold text-amber-300">
                                Record Assoluto
                              </div>
                            )}
                            {isCurrentSetup && (
                              <div className="text-[10px] font-semibold text-sky-300">
                                Auto Attuale
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-semibold text-white">{entry.driverName}</div>
                            <div className="text-[10.5px] text-slate-400">
                              {formatRecordDate(entry.recordedAt)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {entry.lapsCompleted} {entry.lapsCompleted === 1 ? 'giro' : 'giri'}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div
                              className={`font-mono font-bold text-sm ${
                                isAbsolute ? 'text-amber-300' : 'text-white'
                              }`}
                            >
                              {formatLapTimeSec(entry.bestLapSec)}
                            </div>
                            {idx > 0 && (
                              <div className="font-mono text-[10.5px] text-rose-300">
                                +{gapFromBest.toFixed(2)}s
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-semibold text-white">
                              {specs.bodyTypeLabel} · {specs.axleCount} Assi
                            </div>
                            <div className="text-[10.5px] text-slate-300">
                              {specs.engineLabel} · {specs.cylindersLabel} ·{' '}
                              <strong className="text-white">{specs.powerHp} CV</strong>
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-semibold text-white">{specs.drivetrain}</div>
                            <div className="text-[10.5px] text-slate-300">
                              Diff. {specs.differentialLabel}
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-semibold text-white">{specs.tireCompoundLabel}</div>
                            <div className="font-mono text-[10.5px] text-slate-300">
                              {specs.tireSectionWidthMm} mm
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-mono font-semibold text-white">
                              {specs.massKg} kg
                            </div>
                            <div className="font-mono text-[10.5px] text-slate-300">
                              {specs.frontWeightPct}/{specs.rearWeightPct}% Ant/Post
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="text-slate-200">
                              Aero: <strong className="text-white">{specs.aeroLabel}</strong>
                            </div>
                            <div className="text-[10.5px] text-slate-300">
                              {specs.suspensionSummary}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Freni {specs.brakeLabel} ({specs.discDiameterMm}mm)
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-semibold text-slate-200">
                              {activeAidsList || 'Nessun aiuto'}
                            </div>
                            <div className="text-[10.5px] text-sky-300">
                              {specs.weatherLabel} · {specs.temperatureC}°C
                            </div>
                          </td>

                          <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                            <div className="flex flex-col items-end gap-1.5">
                              <button
                                type="button"
                                data-testid={`leaderboard-load-setup-${idx}`}
                                onClick={() => onLoadVehicleFromEntry(entry)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/32 border border-sky-400/50 text-[11px] font-semibold text-sky-200 cursor-pointer whitespace-nowrap"
                              >
                                <Wrench className="w-3 h-3 shrink-0" />
                                <span>Carica Auto in Officina</span>
                              </button>

                              <button
                                type="button"
                                data-testid={`leaderboard-challenge-ghost-${idx}`}
                                disabled={!hasGhost}
                                onClick={() => onChallengeGhostFromEntry(entry)}
                                title={
                                  hasGhost
                                    ? 'Imposta questo giro come Ghost Confronto A/B e scendi in pista'
                                    : 'Ghost 20Hz non ancora registrato per questa configurazione'
                                }
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${
                                  hasGhost
                                    ? isActiveAb
                                      ? 'bg-amber-400/25 border-amber-300 text-amber-200 cursor-pointer'
                                      : 'bg-cyan-500/18 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-200 cursor-pointer'
                                    : 'bg-slate-800/50 border-slate-700/60 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                <Ghost className="w-3 h-3 shrink-0" />
                                <span>
                                  {isActiveAb ? 'Ghost A/B Attivo' : 'Sfida questo Ghost'}
                                </span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <div
              data-testid="leaderboard-online-state"
              className="rounded-xl bg-slate-900/75 border border-slate-700/60 p-6 space-y-3"
            >
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 shrink-0">
                  <Cloud className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-white">
                    Classifica Globale Online — {onlineStatus.label}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                    {onlineStatus.detail}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Ogni record locale è già strutturato tramite <code className="text-sky-300">LeaderboardRepository</code> con firma circuito <code className="text-sky-300">{layoutHash}</code>, firma veicolo <code className="text-sky-300">setupSignature</code> e specifiche tecniche complete.
                  </p>
                </div>
              </div>

              {onlineLoading && (
                <p className="text-xs text-slate-400">Verifica connessione classifica online...</p>
              )}

              {!onlineLoading && onlineEntries.length === 0 && (
                <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                  0 record remoti presenti finché non viene collegato un server di classifica.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
