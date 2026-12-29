import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Gauge,
  Play,
  RotateCcw,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type { SavedCustomVehicle } from '../physics/customVehicleStorage';
import {
  AB_COHERENCE_SPECS,
  PHYSICS_DIAGNOSTIC_SPECS,
  runAbCoherenceSuite,
  runPhysicsDiagnosticSuite,
  runVehicleTrackBenchTest,
  type PhysicsDiagnosticResult,
  type VehicleTrackBenchReport,
} from '../physics/physicsDiagnostics';
import {
  DEFAULT_VEHICLE_SETUP,
  GARAGE_CATALOG,
  GARAGE_CATEGORIES,
  type VehicleSetup,
} from '../physics/vehicleConfig';

interface PhysicsDiagnosticsModalProps {
  open: boolean;
  onClose: () => void;
  activeSetup?: VehicleSetup;
  savedVehicles?: SavedCustomVehicle[];
}

type BenchTab = 'factory' | 'ab' | 'vehicle';

export function PhysicsDiagnosticsModal({
  open,
  onClose,
  activeSetup = DEFAULT_VEHICLE_SETUP,
  savedVehicles = [],
}: PhysicsDiagnosticsModalProps) {
  const [activeTab, setActiveTab] = useState<BenchTab>('factory');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultsById, setResultsById] = useState<Record<string, PhysicsDiagnosticResult>>({});

  // A/B Coherence tests state (v2.12.0)
  const [abRunning, setAbRunning] = useState(false);
  const [abProgress, setAbProgress] = useState(0);
  const [abResultsById, setAbResultsById] = useState<Record<string, PhysicsDiagnosticResult>>({});

  // Selected Vehicle Dyno / Track Bench state
  const [selectedSourceKey, setSelectedSourceKey] = useState<string>('active_setup');
  const [vehicleRunning, setVehicleRunning] = useState(false);
  const [vehicleReport, setVehicleReport] = useState<VehicleTrackBenchReport | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !running && !abRunning && !vehicleRunning) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, running, abRunning, vehicleRunning, onClose]);

  const resolvedSelectedSetup = useMemo<VehicleSetup>(() => {
    if (selectedSourceKey === 'active_setup') {
      return activeSetup;
    }
    if (selectedSourceKey.startsWith('saved:')) {
      const savedId = selectedSourceKey.slice('saved:'.length);
      const found = savedVehicles.find((v) => v.id === savedId);
      if (found) return found.setup;
    }
    if (selectedSourceKey.startsWith('garage:')) {
      const garageId = selectedSourceKey.slice('garage:'.length);
      const found = GARAGE_CATALOG.find((g) => g.id === garageId);
      if (found) return found.setup;
    }
    return activeSetup;
  }, [selectedSourceKey, activeSetup, savedVehicles]);

  if (!open) return null;

  const handleRunSuite = async () => {
    if (running) return;
    setRunning(true);
    setProgress(0);
    setResultsById({});
    try {
      await runPhysicsDiagnosticSuite((completed, _total, latest) => {
        setProgress(completed);
        setResultsById((prev) => ({
          ...prev,
          [latest.id]: latest,
        }));
      });
    } finally {
      setRunning(false);
    }
  };

  const handleRunVehicleBench = () => {
    if (vehicleRunning) return;
    setVehicleRunning(true);
    window.setTimeout(() => {
      try {
        const rep = runVehicleTrackBenchTest(resolvedSelectedSetup);
        setVehicleReport(rep);
      } finally {
        setVehicleRunning(false);
      }
    }, 0);
  };

  const handleRunAbSuite = async () => {
    if (abRunning) return;
    setAbRunning(true);
    setAbProgress(0);
    setAbResultsById({});
    try {
      await runAbCoherenceSuite((completed, _total, latest) => {
        setAbProgress(completed);
        setAbResultsById((prev) => ({
          ...prev,
          [latest.id]: latest,
        }));
      });
    } finally {
      setAbRunning(false);
    }
  };

  const completedList = PHYSICS_DIAGNOSTIC_SPECS.map((s) => resultsById[s.id]).filter(
    (r): r is PhysicsDiagnosticResult => Boolean(r)
  );
  const passedCount = completedList.filter((r) => r.passed).length;
  const failedCount = completedList.filter((r) => !r.passed).length;
  const totalDurationMs = completedList.reduce((sum, r) => sum + r.durationMs, 0);

  const abCompletedList = AB_COHERENCE_SPECS.map((s) => abResultsById[s.id]).filter(
    (r): r is PhysicsDiagnosticResult => Boolean(r)
  );
  const abPassedCount = abCompletedList.filter((r) => r.passed).length;
  const abFailedCount = abCompletedList.filter((r) => !r.passed).length;
  const abTotalDurationMs = abCompletedList.reduce((sum, r) => sum + r.durationMs, 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="physics-bench-title"
      data-testid="physics-diagnostics-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-slate-950/82 backdrop-blur-sm"
    >
      <div className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-xl bg-[#0b0f17] border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[#111827] border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-sky-500/12 border border-sky-400/30 text-sky-400 shrink-0">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="physics-bench-title"
                className="font-display text-base sm:text-lg font-bold text-white tracking-tight truncate"
              >
                Banco Prova Fisica — Diagnostica &amp; Rulli
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Batteria di fabbrica ({PHYSICS_DIAGNOSTIC_SPECS.length} test) + banco rulli e pista per qualsiasi veicolo o setup.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'factory' ? (
              <button
                type="button"
                data-testid="physics-bench-run-btn"
                disabled={running}
                onClick={handleRunSuite}
                className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg font-display font-bold text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors ${
                  running
                    ? 'bg-slate-700 text-slate-300 cursor-wait'
                    : 'bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer shadow-sm'
                }`}
              >
                {completedList.length > 0 && !running ? (
                  <RotateCcw className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                <span>
                  {running
                    ? `Verifica (${progress}/${PHYSICS_DIAGNOSTIC_SPECS.length})...`
                    : completedList.length > 0
                      ? 'Ripeti 12 Test'
                      : 'Avvia 12 Test'}
                </span>
              </button>
            ) : activeTab === 'ab' ? (
              <button
                type="button"
                data-testid="ab-bench-run-btn"
                disabled={abRunning}
                onClick={handleRunAbSuite}
                className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg font-display font-bold text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors ${
                  abRunning
                    ? 'bg-slate-700 text-slate-300 cursor-wait'
                    : 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer shadow-sm'
                }`}
              >
                {abCompletedList.length > 0 && !abRunning ? (
                  <RotateCcw className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                <span>
                  {abRunning
                    ? `Test A/B (${abProgress}/${AB_COHERENCE_SPECS.length})...`
                    : abCompletedList.length > 0
                      ? 'Ripeti 7 Test A/B'
                      : 'Avvia 7 Test A/B'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="vehicle-bench-run-btn"
                disabled={vehicleRunning}
                onClick={handleRunVehicleBench}
                className={`inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg font-display font-bold text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors ${
                  vehicleRunning
                    ? 'bg-slate-700 text-slate-300 cursor-wait'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer shadow-sm'
                }`}
              >
                <Gauge className="w-4 h-4" />
                <span>{vehicleRunning ? 'Simulazione...' : 'Esegui Test Rulli & Pista'}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="physics-bench-close-btn"
              disabled={running || abRunning || vehicleRunning}
              onClick={onClose}
              aria-label="Chiudi Banco Prova Fisica"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Chiudi</span>
            </button>
          </div>
        </div>

        {/* Top Mode Tabs */}
        <div
          role="tablist"
          aria-label="Modalità Banco Prova"
          className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-2.5 bg-[#0d131f] border-b border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'factory'}
            data-testid="bench-tab-factory"
            onClick={() => setActiveTab('factory')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'factory'
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : 'bg-slate-900 text-slate-300 border border-slate-700/70 hover:bg-slate-800'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>{PHYSICS_DIAGNOSTIC_SPECS.length} Test di Fabbrica (Motore Fisico)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ab'}
            data-testid="bench-tab-ab"
            onClick={() => setActiveTab('ab')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'ab'
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'bg-slate-900 text-slate-300 border border-slate-700/70 hover:bg-slate-800'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            <span>Test Coerenza Parametri (A/B) · {AB_COHERENCE_SPECS.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'vehicle'}
            data-testid="bench-tab-vehicle"
            onClick={() => setActiveTab('vehicle')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'vehicle'
                ? 'bg-emerald-500 text-slate-950 shadow-sm'
                : 'bg-slate-900 text-slate-300 border border-slate-700/70 hover:bg-slate-800'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Testa Veicolo Selezionato (Rulli &amp; Pista)</span>
          </button>
        </div>

        {activeTab === 'factory' ? (
          <>
            {/* Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-2 bg-[#0f1623] border-b border-slate-800 text-xs">
              <div className="flex items-center gap-4 font-mono tabular-nums text-slate-300">
                <span>
                  Eseguiti:{' '}
                  <strong className="text-white">
                    {completedList.length}/{PHYSICS_DIAGNOSTIC_SPECS.length}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-emerald-400">
                  Superati: <strong>{passedCount}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className={failedCount > 0 ? 'text-rose-400' : 'text-slate-400'}>
                  Falliti: <strong>{failedCount}</strong>
                </span>
              </div>

              <div className="font-mono tabular-nums text-slate-400">
                {completedList.length > 0
                  ? `Tempo totale simulazione: ${totalDurationMs.toFixed(0)} ms`
                  : 'Premi "Avvia 12 Test" per eseguire la batteria completa'}
              </div>
            </div>

            {/* Diagnostic Table */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3">
              <div className="border border-slate-800 rounded-lg overflow-x-auto">
                <table className="w-full min-w-[660px] table-fixed text-left border-collapse">
                  <thead>
                    <tr className="bg-[#111827] border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-2 px-3 w-11 font-semibold">#</th>
                      <th className="py-2 px-3 w-[34%] font-semibold">Prova Fisica</th>
                      <th className="py-2 px-3 w-[28%] font-semibold">Valore Misurato</th>
                      <th className="py-2 px-3 w-[25%] font-semibold">Range Reale Atteso</th>
                      <th className="py-2 px-3 w-24 text-right font-semibold">Esito</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {PHYSICS_DIAGNOSTIC_SPECS.map((spec) => {
                      const res = resultsById[spec.id];
                      const isNextRunning = running && progress + 1 === spec.order;

                      return (
                        <tr
                          key={spec.id}
                          data-testid={`diag-row-${spec.id}`}
                          className="bg-[#0b0f17] hover:bg-[#111827]/70 transition-colors"
                        >
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500 align-top">
                            {String(spec.order).padStart(2, '0')}
                          </td>
                          <td className="py-2 px-3 align-top">
                            <div className="font-semibold text-slate-100 leading-snug">
                              {spec.title}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                              {spec.condition}
                            </div>
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums align-top text-slate-200 break-words leading-snug">
                            {res ? (
                              <span className="text-white font-semibold">{res.measuredValue}</span>
                            ) : isNextRunning ? (
                              <span className="text-sky-400">Calcolo...</span>
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums align-top text-slate-300 break-words leading-snug">
                            {spec.expectedRange}
                          </td>
                          <td className="py-2 px-3 align-top text-right whitespace-nowrap">
                            {res ? (
                              res.passed ? (
                                <span
                                  data-testid={`diag-status-${spec.id}`}
                                  className="inline-flex items-center justify-end gap-1 font-mono font-bold text-emerald-400"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  PASS
                                </span>
                              ) : (
                                <span
                                  data-testid={`diag-status-${spec.id}`}
                                  className="inline-flex items-center justify-end gap-1 font-mono font-bold text-rose-400"
                                >
                                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                                  FAIL
                                </span>
                              )
                            ) : (
                              <span className="font-mono text-slate-500">
                                {isNextRunning ? 'RUN' : 'ATTESA'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : activeTab === 'ab' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-2 bg-[#0f1623] border-b border-slate-800 text-xs">
              <div className="flex items-center gap-4 font-mono tabular-nums text-slate-300">
                <span>
                  Eseguiti:{' '}
                  <strong className="text-white">
                    {abCompletedList.length}/{AB_COHERENCE_SPECS.length}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-emerald-400">
                  Superati: <strong>{abPassedCount}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className={abFailedCount > 0 ? 'text-rose-400' : 'text-slate-400'}>
                  Falliti: <strong>{abFailedCount}</strong>
                </span>
              </div>
              <div className="font-mono tabular-nums text-slate-400">
                {abCompletedList.length > 0
                  ? `Tempo totale A/B: ${abTotalDurationMs.toFixed(0)} ms`
                  : 'Premi "Avvia 7 Test A/B" per verificare ogni leva fisica'}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3">
              <div className="border border-slate-800 rounded-lg overflow-x-auto">
                <table className="w-full min-w-[660px] table-fixed text-left border-collapse">
                  <thead>
                    <tr className="bg-[#111827] border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-2 px-3 w-11 font-semibold">#</th>
                      <th className="py-2 px-3 w-[34%] font-semibold">Confronto A/B</th>
                      <th className="py-2 px-3 w-[30%] font-semibold">Valori Misurati</th>
                      <th className="py-2 px-3 w-[23%] font-semibold">Direzione Attesa</th>
                      <th className="py-2 px-3 w-24 text-right font-semibold">Esito</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {AB_COHERENCE_SPECS.map((spec) => {
                      const res = abResultsById[spec.id];
                      const isNextRunning = abRunning && abProgress + 1 === spec.order;
                      return (
                        <tr key={spec.id} data-testid={`ab-row-${spec.id}`} className="bg-[#0b0f17] hover:bg-[#111827]/70 transition-colors">
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500 align-top">
                            {String(spec.order).padStart(2, '0')}
                          </td>
                          <td className="py-2 px-3 align-top">
                            <div className="font-semibold text-slate-100 leading-snug">{spec.title}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{spec.condition}</div>
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums align-top text-slate-200 break-words leading-snug">
                            {res ? (
                              <span className="text-white font-semibold">{res.measuredValue}</span>
                            ) : isNextRunning ? (
                              <span className="text-amber-300">Calcolo...</span>
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums align-top text-slate-300 break-words leading-snug">
                            {spec.expectedRange}
                          </td>
                          <td className="py-2 px-3 align-top text-right whitespace-nowrap">
                            {res ? (
                              res.passed ? (
                                <span data-testid={`ab-status-${spec.id}`} className="inline-flex items-center justify-end gap-1 font-mono font-bold text-emerald-400">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  PASS
                                </span>
                              ) : (
                                <span data-testid={`ab-status-${spec.id}`} className="inline-flex items-center justify-end gap-1 font-mono font-bold text-rose-400">
                                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                                  FAIL
                                </span>
                              )
                            ) : (
                              <span className="font-mono text-slate-500">{isNextRunning ? 'RUN' : 'ATTESA'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          /* Vehicle Dyno & Track Bench Mode */
          <div
            data-testid="vehicle-bench-panel"
            className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4"
          >
            {/* Selector Strip */}
            <div className="rounded-xl bg-[#111827] border border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1 min-w-0 space-y-1.5">
                <label
                  htmlFor="vehicle-bench-select"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-300"
                >
                  Veicolo o Configurazione da Testare sul Banco Dinamico
                </label>
                <select
                  id="vehicle-bench-select"
                  data-testid="vehicle-bench-select"
                  value={selectedSourceKey}
                  onChange={(e) => {
                    setSelectedSourceKey(e.target.value);
                    setVehicleReport(null);
                  }}
                  className="w-full rounded-lg bg-[#0b0f17] border border-slate-700 px-3 py-2 text-xs sm:text-sm text-white font-semibold focus:outline-none focus:border-emerald-400"
                >
                  <option value="active_setup">
                    Setup Attivo in Officina —{' '}
                    {activeSetup.customName?.trim() ||
                      `${activeSetup.bodyType.toUpperCase()} (${activeSetup.powerHp} CV · ${activeSetup.drivetrain})`}
                  </option>
                  {savedVehicles.length > 0 && (
                    <optgroup label="Le Mie Auto Salvate">
                      {savedVehicles.map((sv) => (
                        <option key={sv.id} value={`saved:${sv.id}`}>
                          {sv.name} ({sv.setup.powerHp} CV · {sv.setup.drivetrain})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {GARAGE_CATEGORIES.map((cat) => (
                    <optgroup key={cat.id} label={`Garage — ${cat.label}`}>
                      {GARAGE_CATALOG.filter((g) => g.category === cat.id).map((g) => (
                        <option key={g.id} value={`garage:${g.id}`}>
                          {g.label} ({g.setup.powerHp} CV · {g.setup.massKg} kg · {g.setup.drivetrain})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <button
                type="button"
                data-testid="vehicle-bench-run-inline-btn"
                disabled={vehicleRunning}
                onClick={handleRunVehicleBench}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-display font-bold text-xs sm:text-sm whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{vehicleRunning ? 'Simulazione...' : 'Avvia Prova Dinamica'}</span>
              </button>
            </div>

            {!vehicleReport ? (
              <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 p-6 text-center space-y-2">
                <Gauge className="w-8 h-8 text-emerald-400 mx-auto" />
                <div className="font-display font-bold text-sm text-white">
                  Pronto per la Prova Reale su Rulli e Rettilineo Asciutto
                </div>
                <p className="text-xs text-slate-400 max-w-xl mx-auto">
                  Seleziona un veicolo dal Garage o il tuo setup attivo dell&apos;Officina, poi premi{' '}
                  <strong className="text-emerald-300">Avvia Prova Dinamica</strong> per misurare
                  0–100 km/h, Vmax reale, frenata, tenuta laterale G, carico aero, bilanciamento e
                  verificare l&apos;assenza di anomalie meccaniche.
                </p>
              </div>
            ) : (
              <div data-testid="vehicle-bench-report" className="space-y-4">
                {/* Verdict Banner */}
                <div
                  className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                    vehicleReport.passed
                      ? 'bg-emerald-500/12 border-emerald-400/50'
                      : 'bg-rose-500/14 border-rose-400/55'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {vehicleReport.passed ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-6 h-6 text-rose-400 shrink-0" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          data-testid="vehicle-bench-verdict"
                          className={`font-mono font-bold text-xs px-2 py-0.5 rounded ${
                            vehicleReport.passed
                              ? 'bg-emerald-500/25 text-emerald-200'
                              : 'bg-rose-500/25 text-rose-200'
                          }`}
                        >
                          {vehicleReport.passed ? 'PASS · ASSETTO VALIDO' : 'ANOMALIA RILEVATA'}
                        </span>
                        <span className="font-display font-bold text-sm sm:text-base text-white">
                          {vehicleReport.vehicleLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-0.5 font-mono">
                        {vehicleReport.powerHp} CV · {vehicleReport.totalMassKg} kg ·{' '}
                        {vehicleReport.drivetrain} · Zona Rossa {vehicleReport.redlineRpm} RPM ·
                        Calcolo {vehicleReport.durationMs.toFixed(0)} ms
                      </p>
                    </div>
                  </div>
                </div>

                {/* Key KPI Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-lg bg-[#111827] border border-slate-800 p-3">
                    <div className="text-[10.5px] text-slate-400 uppercase font-semibold">
                      0 – 100 km/h
                    </div>
                    <div className="font-mono font-bold text-base sm:text-lg text-white mt-0.5">
                      {vehicleReport.zeroTo100Sec !== null
                        ? `${vehicleReport.zeroTo100Sec.toFixed(2)} s`
                        : 'N/D'}
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-400">
                      {vehicleReport.zeroTo50Sec !== null
                        ? `0–50: ${vehicleReport.zeroTo50Sec.toFixed(2)} s`
                        : 'Sotto 50 km/h'}
                    </div>
                  </div>

                  <div className="rounded-lg bg-[#111827] border border-slate-800 p-3">
                    <div className="text-[10.5px] text-slate-400 uppercase font-semibold">
                      Vmax Reale
                    </div>
                    <div className="font-mono font-bold text-base sm:text-lg text-sky-300 mt-0.5">
                      {vehicleReport.topSpeedKmh.toFixed(1)} km/h
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-400">
                      Picco: {vehicleReport.peakRpmReached} RPM
                    </div>
                  </div>

                  <div className="rounded-lg bg-[#111827] border border-slate-800 p-3">
                    <div className="text-[10.5px] text-slate-400 uppercase font-semibold">
                      Frenata {vehicleReport.brakingStartKmh}→0
                    </div>
                    <div className="font-mono font-bold text-base sm:text-lg text-amber-300 mt-0.5">
                      {vehicleReport.brakingDistanceM.toFixed(1)} m
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-400">
                      Picco: {vehicleReport.brakingPeakDecelG.toFixed(2)} g
                    </div>
                  </div>

                  <div className="rounded-lg bg-[#111827] border border-slate-800 p-3">
                    <div className="text-[10.5px] text-slate-400 uppercase font-semibold">
                      Tenuta Laterale &amp; Aero
                    </div>
                    <div className="font-mono font-bold text-base sm:text-lg text-emerald-300 mt-0.5">
                      {vehicleReport.maxLateralG.toFixed(2)} g
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-400">
                      +{vehicleReport.aeroDownforceAtRefKg.toFixed(0)} kg @{' '}
                      {vehicleReport.downforceRefSpeedKmh} km/h
                    </div>
                  </div>
                </div>

                {/* Secondary Engineering Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-2 flex items-center justify-between">
                    <span className="text-slate-400">Stabilità SSF</span>
                    <strong className="font-mono text-white">
                      {vehicleReport.ssf.toFixed(2)}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-2 flex items-center justify-between">
                    <span className="text-slate-400">Ripartizione Ant / Post</span>
                    <strong className="font-mono text-white">
                      {vehicleReport.frontWeightPct}% / {vehicleReport.rearWeightPct}%
                    </strong>
                  </div>
                  <div className="rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-2 flex items-center justify-between">
                    <span className="text-slate-400">Consumo Crociera</span>
                    <strong className="font-mono text-white">
                      {vehicleReport.avgConsumptionPer100Km.toFixed(1)}{' '}
                      {vehicleReport.consumptionUnit}
                    </strong>
                  </div>
                </div>

                {/* Detailed Checks Table */}
                <div className="border border-slate-800 rounded-lg overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#111827] border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th className="py-2 px-3 font-semibold">Verifica Dinamica</th>
                        <th className="py-2 px-3 font-semibold">Misura Reale</th>
                        <th className="py-2 px-3 font-semibold">Riferimento</th>
                        <th className="py-2 px-3 text-right font-semibold">Esito</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {vehicleReport.checks.map((c) => (
                        <tr key={c.id} className="bg-[#0b0f17]">
                          <td className="py-2 px-3 font-semibold text-slate-200">{c.label}</td>
                          <td className="py-2 px-3 font-mono text-white">{c.value}</td>
                          <td className="py-2 px-3 font-mono text-slate-400">{c.expectedHint}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold whitespace-nowrap">
                            {c.status === 'ok' ? (
                              <span className="text-emerald-400">OK</span>
                            ) : c.status === 'warn' ? (
                              <span className="text-amber-400">ATTENZIONE</span>
                            ) : (
                              <span className="text-rose-400">ANOMALIA</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {vehicleReport.anomalies.length > 0 && (
                  <div className="rounded-lg bg-rose-950/40 border border-rose-500/40 p-3 space-y-1 text-xs text-rose-200">
                    <div className="font-bold text-rose-300">Dettaglio Anomalie:</div>
                    {vehicleReport.anomalies.map((a, idx) => (
                      <div key={idx}>• {a}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
