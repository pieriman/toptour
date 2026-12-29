import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  CarFront,
  Check,
  Compass,
  Flame,
  Gauge,
  Play,
  PlusCircle,
  Scale,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  Zap,
} from 'lucide-react';
import { AiPromptModal } from './AiPromptModal';
import { JsonImportModal, type JsonImportResult } from './JsonImportModal';
import { VehicleShowroom3D } from './VehicleShowroom3D';
import {
  parseCustomVehicleJson,
  type SavedCustomVehicle,
} from '../physics/customVehicleStorage';
import {
  AERO_PROFILES,
  BRAKE_TYPE_SPECS,
  ENGINE_SPECS,
  GARAGE_CATALOG,
  GARAGE_CATEGORIES,
  TIRE_COMPOUND_PROFILES,
  VEHICLE_BODY_TEMPLATES,
  computeVehicleEngineeringEstimate,
  recalculateVehicleSetupMass,
  type GarageCategory,
  type GaragePresetSpec,
  type VehicleSetup,
  formatAidLevelLabel,
} from '../physics/vehicleConfig';

type GarageTabId = GarageCategory | 'mine';

interface GarageShowroomViewProps {
  activeSetup: VehicleSetup;
  savedVehicles: SavedCustomVehicle[];
  onClose: () => void;
  onSelectAndDrive: (setup: VehicleSetup) => void;
  onEditInWorkshop: (setup: VehicleSetup) => void;
  onCreateFromScratch: () => void;
  onDeleteSavedVehicle: (id: string) => void;
  onImportVehicle?: (name: string, setup: VehicleSetup) => string | void;
  driveButtonLabel?: string;
}

function cloneVehicleSetup(setup: VehicleSetup): VehicleSetup {
  return recalculateVehicleSetupMass({
    ...setup,
    dimensions: { ...setup.dimensions },
    bodyShape: { ...setup.bodyShape },
    suspension: { ...setup.suspension },
    brakes: { ...setup.brakes },
    aids: { ...setup.aids },
  });
}

function resolveInitialCategory(setup: VehicleSetup): GarageTabId {
  if (setup.garagePresetId) {
    const match = GARAGE_CATALOG.find((g) => g.id === setup.garagePresetId);
    if (match) return match.category;
  }
  const byPreset =
    setup.presetId !== 'custom'
      ? GARAGE_CATALOG.find((g) => g.id === setup.presetId)
      : undefined;
  if (byPreset) return byPreset.category;
  return 'reali';
}

export function GarageShowroomView({
  activeSetup,
  savedVehicles,
  onClose,
  onSelectAndDrive,
  onEditInWorkshop,
  onCreateFromScratch,
  onDeleteSavedVehicle,
  onImportVehicle,
  driveButtonLabel = 'Vai a Guidare',
}: GarageShowroomViewProps) {
  const [activeCategory, setActiveCategory] = useState<GarageTabId>(() =>
    resolveInitialCategory(activeSetup)
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    activeSetup.garagePresetId ||
      (activeSetup.presetId !== 'custom' ? activeSetup.presetId : 'sportiva_rwd')
  );
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(
    savedVehicles[0]?.id ?? null
  );
  const [previewSetup, setPreviewSetup] = useState<VehicleSetup>(() =>
    cloneVehicleSetup(activeSetup)
  );
  const [previewTitle, setPreviewTitle] = useState<string>(() => {
    const match = GARAGE_CATALOG.find((g) => g.id === activeSetup.garagePresetId);
    if (match) return match.label;
    return activeSetup.customName || VEHICLE_BODY_TEMPLATES[activeSetup.bodyType].label;
  });
  const [previewNote, setPreviewNote] = useState<string>(() => {
    const match = GARAGE_CATALOG.find((g) => g.id === activeSetup.garagePresetId);
    return (
      match?.specsNote ??
      VEHICLE_BODY_TEMPLATES[activeSetup.bodyType].description
    );
  });
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [aiPromptOpen, setAiPromptOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const handleImportVehicleText = (rawText: string): JsonImportResult => {
    const result = parseCustomVehicleJson(rawText);
    if (!result.ok || !result.setup || !result.name) {
      return {
        ok: false,
        error: result.error || 'Impossibile importare il veicolo dal testo incollato.',
      };
    }
    const finalName = onImportVehicle
      ? onImportVehicle(result.name, result.setup) || result.name
      : result.name;
    const importedSetup = cloneVehicleSetup({
      ...result.setup,
      customName: finalName,
      presetId: 'custom',
    });
    setActiveCategory('mine');
    setSelectedSavedId(null);
    setPreviewSetup(importedSetup);
    setPreviewTitle(finalName);
    setPreviewNote('Auto importata nel tuo Garage locale ("Le Mie Auto").');
    setImportNotice(
      finalName !== result.name
        ? `Nome già presente: importata come "${finalName}"`
        : `Importata "${finalName}" in Le Mie Auto`
    );
    window.setTimeout(() => setImportNotice(null), 4000);
    return { ok: true, label: finalName };
  };

  // Escape closes Garage cleanly when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const categoryItems = useMemo(() => {
    if (activeCategory === 'mine') return [];
    return GARAGE_CATALOG.filter((item) => item.category === activeCategory);
  }, [activeCategory]);

  const handleSelectCategory = (tab: GarageTabId) => {
    setActiveCategory(tab);
    if (tab === 'mine') {
      const firstSaved = savedVehicles[0];
      if (firstSaved) {
        setSelectedSavedId(firstSaved.id);
        setPreviewSetup(cloneVehicleSetup(firstSaved.setup));
        setPreviewTitle(firstSaved.name);
        setPreviewNote('Configurazione personalizzata salvata nel tuo Garage locale.');
      }
      return;
    }
    const list = GARAGE_CATALOG.filter((g) => g.category === tab);
    const currentInTab = list.find((g) => g.id === selectedPresetId) ?? list[0];
    if (currentInTab) {
      setSelectedPresetId(currentInTab.id);
      setPreviewSetup(cloneVehicleSetup(currentInTab.setup));
      setPreviewTitle(currentInTab.label);
      setPreviewNote(currentInTab.specsNote);
    }
  };

  const handleSelectCatalogItem = (item: GaragePresetSpec) => {
    setSelectedPresetId(item.id);
    setSelectedSavedId(null);
    setPreviewSetup(cloneVehicleSetup(item.setup));
    setPreviewTitle(item.label);
    setPreviewNote(item.specsNote);
  };

  const handleSelectSavedItem = (saved: SavedCustomVehicle) => {
    setSelectedSavedId(saved.id);
    setPreviewSetup(cloneVehicleSetup(saved.setup));
    setPreviewTitle(saved.name);
    setPreviewNote(
      `Salvato il ${new Date(saved.updatedAt).toLocaleDateString('it-IT')} · Configurazione personalizzata.`
    );
  };

  const est = useMemo(
    () => computeVehicleEngineeringEstimate(previewSetup),
    [previewSetup]
  );
  const engineSpec = ENGINE_SPECS[previewSetup.engineType];
  const frontPct = Math.round(est.frontWeightRatio * 100);
  const rearPct = 100 - frontPct;
  const kw = Math.round(previewSetup.powerHp * 0.7355);
  const rimInches = (est.rimRadiusM * 2 * 39.3701).toFixed(1);
  const ssfColor =
    est.staticStabilityFactor >= 1.25
      ? 'text-emerald-300'
      : est.staticStabilityFactor >= 1.05
        ? 'text-amber-300'
        : 'text-rose-300';

  const canDeleteSelected =
    activeCategory === 'mine' &&
    selectedSavedId !== null &&
    savedVehicles.some((v) => v.id === selectedSavedId);

  return (
    <section
      data-testid="garage-showroom-view"
      aria-label="Garage Showroom 3D"
      className="fixed inset-0 z-40 flex flex-col bg-[#070b12] text-slate-100 select-none overflow-x-hidden"
    >
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-6 py-2.5 border-b border-slate-800 bg-[#0b101b] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            data-testid="garage-back-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-xs font-semibold text-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Torna al Menu</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center shrink-0">
              <CarFront className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-xl font-bold tracking-tight text-white leading-tight truncate">
                Garage — Showroom 3D
              </h1>
              <p className="text-[11px] text-slate-400 leading-tight hidden sm:block truncate">
                {GARAGE_CATALOG.length} veicoli in 5 categorie + progetti salvati · Ruota e zooma liberamente in 3D
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {importNotice && (
            <span
              data-testid="garage-import-notice"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/18 border border-emerald-400/45 text-[11px] font-semibold text-emerald-200 whitespace-nowrap"
            >
              <Check className="w-3 h-3 shrink-0" />
              <span>{importNotice}</span>
            </span>
          )}

          {onImportVehicle && (
            <button
              type="button"
              data-testid="garage-import-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                setImportModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-emerald-400/45 text-emerald-200 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              <span>Importa Auto</span>
            </button>
          )}

          <button
            type="button"
            data-testid="garage-create-scratch-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onCreateFromScratch();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-sky-400/45 text-sky-200 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5 text-sky-400" />
            <span>Crea da Zero</span>
          </button>

          <button
            type="button"
            data-testid="garage-edit-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onEditInWorkshop(cloneVehicleSetup(previewSetup));
            }}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/55 text-amber-200 text-[11px] sm:text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Wrench className="w-3.5 h-3.5 text-amber-300" />
            <span>Modifica in Officina</span>
          </button>

          <button
            type="button"
            data-testid="garage-drive-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onSelectAndDrive(cloneVehicleSetup(previewSetup));
            }}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-lg whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
            <span>{driveButtonLabel}</span>
          </button>
        </div>
      </header>

      {/* Strip 1: Category Tabs Bar */}
      <nav
        aria-label="Categorie Garage"
        className="flex items-center gap-1.5 px-3 sm:px-6 py-2 border-b border-slate-800/90 bg-[#090e18] overflow-x-auto shrink-0"
      >
        {GARAGE_CATEGORIES.map((cat) => {
          const isActive = activeCategory === cat.id;
          const count = GARAGE_CATALOG.filter((g) => g.category === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              data-testid={`garage-category-${cat.id}`}
              onClick={(e) => {
                e.currentTarget.blur();
                handleSelectCategory(cat.id);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-sky-500 text-slate-950 border-sky-400'
                  : 'bg-slate-900/80 text-slate-300 border-slate-700/70 hover:border-slate-500 hover:text-white'
              }`}
            >
              <span>{cat.label}</span>
              <span
                className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded ${
                  isActive ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          data-testid="garage-category-mine"
          onClick={(e) => {
            e.currentTarget.blur();
            handleSelectCategory('mine');
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            activeCategory === 'mine'
              ? 'bg-emerald-400 text-slate-950 border-emerald-300'
              : 'bg-slate-900/80 text-slate-300 border-slate-700/70 hover:border-slate-500 hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Le Mie Auto</span>
          <span
            className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded ${
              activeCategory === 'mine'
                ? 'bg-slate-950/20 text-slate-950'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {savedVehicles.length}
          </span>
        </button>
      </nav>

      {/* Strip 2: Horizontal Scrollable Models Bar */}
      <div
        data-testid="garage-vehicle-strip"
        aria-label="Modelli della categoria selezionata"
        className="flex items-stretch gap-2.5 px-3 sm:px-6 py-2.5 border-b border-slate-800/80 bg-[#080d17] overflow-x-auto shrink-0"
      >
        {activeCategory !== 'mine' ? (
          categoryItems.map((item) => {
            const selected = item.id === selectedPresetId && selectedSavedId === null;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`garage-card-${item.id}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleSelectCatalogItem(item);
                }}
                className={`min-w-[220px] max-w-[245px] shrink-0 text-left rounded-xl px-3 py-2 border transition-colors cursor-pointer flex flex-col justify-between gap-1 ${
                  selected
                    ? 'bg-sky-500/15 border-sky-400 shadow-lg'
                    : 'bg-[#0d1422] border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-display text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                    {item.label}
                  </span>
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0 mt-0.5"
                    style={{ backgroundColor: item.setup.bodyShape.paintColor }}
                  />
                </div>
                <span className="text-[11px] font-medium text-sky-300 leading-tight truncate">
                  {item.subtitle}
                </span>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[10px] font-semibold text-slate-400 truncate">
                    {item.badge}
                  </span>
                  {selected && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-sky-300 shrink-0">
                      <Check className="w-3 h-3" />
                      In Pedana
                    </span>
                  )}
                </div>
              </button>
            );
          })
        ) : savedVehicles.length === 0 ? (
          <div className="w-full rounded-xl bg-[#0d1422] border border-slate-800 px-4 py-2.5 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-3">
            <span className="text-slate-400">
              Non hai ancora salvato nessun veicolo personalizzato. Modifica un’auto in Officina oppure inizia da zero!
            </span>
            <button
              type="button"
              onClick={() => onCreateFromScratch()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Crea Primo Progetto</span>
            </button>
          </div>
        ) : (
          savedVehicles.map((saved) => {
            const selected = saved.id === selectedSavedId;
            return (
              <div
                key={saved.id}
                className={`min-w-[230px] max-w-[260px] shrink-0 rounded-xl px-3 py-2 border transition-colors flex items-start justify-between gap-2 ${
                  selected
                    ? 'bg-emerald-500/15 border-emerald-400 shadow-lg'
                    : 'bg-[#0d1422] border-slate-800 hover:border-slate-600'
                }`}
              >
                <button
                  type="button"
                  data-testid={`garage-saved-${saved.id}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleSelectSavedItem(saved);
                  }}
                  className="flex-1 min-w-0 text-left flex flex-col gap-1 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                      style={{ backgroundColor: saved.setup.bodyShape.paintColor }}
                    />
                    <span className="font-display text-xs sm:text-sm font-bold text-white truncate">
                      {saved.name}
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-300 truncate">
                    {saved.setup.powerHp} CV · {saved.setup.drivetrain} · {saved.setup.axleCount} assi · {saved.setup.massKg} kg
                  </span>
                </button>

                <button
                  type="button"
                  data-testid={`garage-delete-${saved.id}`}
                  title="Elimina veicolo salvato"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteSavedVehicle(saved.id);
                  }}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/25 border border-slate-700 hover:border-rose-400/50 text-slate-400 hover:text-rose-200 transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Main Content: 3D Showroom + Scheda Tecnica Responsive Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-3 sm:p-5 overflow-y-auto lg:overflow-hidden">
        {/* Interactive 3D Showroom Pedestal */}
        <div className="lg:col-span-7 flex flex-col gap-3 min-h-[280px] sm:min-h-[340px] lg:min-h-0">
          <div
            data-testid="garage-showroom-3d"
            className="flex-1 min-h-[250px] sm:min-h-[310px] rounded-2xl overflow-hidden border border-slate-700/70 bg-[#0b1220] shadow-2xl"
          >
            <VehicleShowroom3D
              setup={previewSetup}
              label={previewTitle}
              subLabel={`${previewSetup.powerHp} CV · ${previewSetup.drivetrain} · ${
                ENGINE_SPECS[previewSetup.engineType].shortLabel
              }`}
            />
          </div>

          <div className="rounded-xl bg-[#0c1321] border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="text-xs font-bold text-white truncate">{previewTitle}</span>
              <span className="text-[11px] text-slate-400 leading-snug">{previewNote}</span>
            </div>
            {canDeleteSelected && selectedSavedId && (
              <button
                type="button"
                data-testid="garage-delete-selected-btn"
                onClick={() => onDeleteSavedVehicle(selectedSavedId)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-200 text-xs font-semibold cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Elimina</span>
              </button>
            )}
          </div>
        </div>

        {/* Complete Scheda Tecnica */}
        <aside className="lg:col-span-5 flex flex-col gap-3 min-h-0 lg:overflow-y-auto pr-0.5">
          <div className="rounded-2xl bg-[#0c1321] border border-slate-800 p-3.5 sm:p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-sky-300">
                  Scheda Tecnica Completa
                </h2>
                <p className="text-[11px] text-slate-400">
                  Parametri fisici e geometria calcolati dal simulatore
                </p>
              </div>
              <span className="font-mono-num text-xs font-bold text-slate-200 bg-slate-900 border border-slate-700 px-2 py-1 rounded-md shrink-0">
                {previewSetup.axleCount} Assi · {previewSetup.axleCount * 2} Ruote
              </span>
            </div>

            {/* Key KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#080d17] border border-slate-800/80 p-2.5 flex flex-col gap-0.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Scale className="w-3 h-3 text-sky-400" />
                  Massa Totale
                </span>
                <span className="font-mono-num text-base font-bold text-white">
                  {est.massBreakdown.totalMassKg} kg
                </span>
              </div>

              <div className="rounded-xl bg-[#080d17] border border-slate-800/80 p-2.5 flex flex-col gap-0.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  {previewSetup.engineType === 'electric' ? (
                    <Zap className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Flame className="w-3 h-3 text-amber-400" />
                  )}
                  Potenza
                </span>
                <span className="font-mono-num text-base font-bold text-white">
                  {previewSetup.powerHp} CV{' '}
                  <span className="text-[11px] text-slate-400 font-normal">({kw} kW)</span>
                </span>
              </div>

              <div className="rounded-xl bg-[#080d17] border border-slate-800/80 p-2.5 flex flex-col gap-0.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Gauge className="w-3 h-3 text-amber-400" />
                  Vel. Max St.
                </span>
                <span className="font-mono-num text-base font-bold text-amber-300">
                  {est.estimatedTopSpeedKmh} km/h
                </span>
              </div>

              <div className="rounded-xl bg-[#080d17] border border-slate-800/80 p-2.5 flex flex-col gap-0.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                  Peso / Potenza
                </span>
                <span className="font-mono-num text-sm font-bold text-sky-300">
                  {est.powerToWeightKgPerHp.toFixed(2)} kg/CV
                </span>
              </div>

              <div className="rounded-xl bg-[#080d17] border border-slate-800/80 p-2.5 flex flex-col gap-0.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                  Ripartizione Pesi
                </span>
                <span className="font-mono-num text-sm font-bold text-white">
                  {frontPct}% Ant / {rearPct}% Post
                </span>
              </div>

              <div className="rounded-xl bg-[#080d17] border border-slate-800/80 p-2.5 flex flex-col gap-0.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                  Stabilità (SSF)
                </span>
                <span className={`font-mono-num text-sm font-bold ${ssfColor}`}>
                  {est.staticStabilityFactor.toFixed(2)} · CoG {est.effectiveCoGHeightM.toFixed(2)}m
                </span>
              </div>
            </div>

            {/* Detailed Mechanical Breakdown */}
            <div className="flex flex-col gap-1.5 text-xs pt-1">
              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/70">
                <span className="text-slate-400 shrink-0">Propulsore &amp; Trasmissione</span>
                <span className="font-semibold text-white text-right">
                  {engineSpec.label} ·{' '}
                  {previewSetup.engineType === 'electric'
                    ? `${previewSetup.batteryCapacityKwh} kWh`
                    : `${previewSetup.cylinders} Cil. · ${previewSetup.tankCapacityL} L`}{' '}
                  · {previewSetup.drivetrain}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/70">
                <span className="text-slate-400 shrink-0">Pneumatici &amp; Cerchi</span>
                <span className="font-mono-num font-semibold text-white text-right">
                  {TIRE_COMPOUND_PROFILES[previewSetup.tireCompound].shortLabel} ·{' '}
                  {previewSetup.dimensions.tireSectionWidthMm}/
                  {previewSetup.dimensions.tireProfilePct} R{rimInches} (Ø{' '}
                  {previewSetup.dimensions.wheelDiameterM.toFixed(2)} m)
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/70">
                <span className="text-slate-400 shrink-0">Dimensioni &amp; Luce</span>
                <span className="font-mono-num font-semibold text-white text-right">
                  Passo {previewSetup.dimensions.wheelbaseM.toFixed(2)} m · Carr.{' '}
                  {previewSetup.dimensions.trackWidthM.toFixed(2)} m · Luce{' '}
                  {(previewSetup.dimensions.groundClearanceM * 100).toFixed(1)} cm
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/70">
                <span className="text-slate-400 shrink-0">Impianto Frenante</span>
                <span className="font-semibold text-white text-right">
                  {BRAKE_TYPE_SPECS[previewSetup.brakes.brakeType].shortLabel} · Ø{' '}
                  {previewSetup.brakes.discDiameterMm} mm · Bias{' '}
                  {Math.round(previewSetup.brakes.brakeBiasFront * 100)}/
                  {100 - Math.round(previewSetup.brakes.brakeBiasFront * 100)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-800/70">
                <span className="text-slate-400 shrink-0">Aerodinamica</span>
                <span className="font-mono-num font-semibold text-white text-right">
                  {AERO_PROFILES[previewSetup.aeroLevel].label} · Cx{' '}
                  {est.effectiveCd.toFixed(2)} · Area {est.frontalAreaM2.toFixed(2)} m²
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 py-1.5">
                <span className="text-slate-400 shrink-0">Aiuti Elettronici</span>
                <span className="font-mono-num font-semibold text-white">
                  ABS {formatAidLevelLabel(previewSetup.aids.abs)} · TCS{' '}
                  {formatAidLevelLabel(previewSetup.aids.tcs)} · ESP{' '}
                  {formatAidLevelLabel(previewSetup.aids.esp)}
                </span>
              </div>
            </div>

            {/* Bottom Quick Action Footer */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => onEditInWorkshop(cloneVehicleSetup(previewSetup))}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-white font-semibold text-xs cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 text-amber-300" />
                <span>Personalizza in Officina</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectAndDrive(cloneVehicleSetup(previewSetup))}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Guida Ora</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-[#0c1321] border border-slate-800 p-3 text-[11px] text-slate-400 leading-relaxed flex items-start gap-2">
            <BatteryCharging className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <span>
              Ogni modifica su gomme, massa, motore o carico aerodinamico in{' '}
              <strong className="text-slate-200">Officina</strong> aggiorna in tempo reale modello
              3D, firma del setup e record dedicati.
            </span>
          </div>
        </aside>
      </div>

      <AiPromptModal
        open={aiPromptOpen}
        mode="vehicle"
        onClose={() => setAiPromptOpen(false)}
      />

      <JsonImportModal
        open={importModalOpen}
        mode="vehicle"
        onClose={() => setImportModalOpen(false)}
        onImportText={handleImportVehicleText}
        onOpenAiPrompt={() => setAiPromptOpen(true)}
      />
    </section>
  );
}
