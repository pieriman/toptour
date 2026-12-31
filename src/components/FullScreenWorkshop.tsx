import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  CarFront,
  Check,
  Disc,
  Download,
  Fuel,
  HelpCircle,
  Play,
  PlusCircle,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
  Undo2,
  Upload,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import { AiPromptModal } from './AiPromptModal';
import { JsonImportModal, type JsonImportResult } from './JsonImportModal';
import { VehicleShowroom3D } from './VehicleShowroom3D';
import {
  PARAMETER_HELP,
  type WorkshopParamDocKey,
} from './workshopParameterDocs';
import {
  MAX_WORKSHOP_UNDO,
  areVehicleSetupsEqual,
  cloneVehicleSetupSnapshot,
  popWorkshopUndoSnapshot,
  pushWorkshopUndoSnapshot,
} from '../vehicles/workshopUndo';
import {
  parseCustomVehicleJson,
  serializeCustomVehicleToJson,
  type SavedCustomVehicle,
} from '../physics/customVehicleStorage';
import { TIRE_THERMAL_WINDOWS } from '../physics/environment';
import {
  AERO_PROFILES,
  BRAKE_TYPE_SPECS,
  CYLINDER_OPTIONS,
  CYLINDER_SPECS,
  DIFFERENTIAL_SPECS,
  ENGINE_SPECS,
  SHIFT_MODE_ORDER,
  SHIFT_MODE_SPECS,
  THERMAL_GEAR_OPTIONS,
  TIRE_COMPOUND_PROFILES,
  VEHICLE_BODY_TEMPLATES,
  computeVehicleEngineeringEstimate,
  getPresetBaselineForSetup,
  recalculateVehicleSetupMass,
  resolveGearCount,
  sectionWidthToTireWidthTier,
  type AeroLevel,
  type AxleCount,
  type BodyArchetypeId,
  type BodyVariant,
  type BrakeConfig,
  type BrakeType,
  type CylinderCount,
  type DifferentialType,
  type DrivetrainType,
  type ElectronicAids,
  type EnginePosition,
  type EngineType,
  type ShiftMode,
  type SuspensionTuning,
  type ThermalGearCount,
  type TireCompound,
  type VehicleBodyShape,
  type VehicleBodyType,
  type VehicleDimensions,
  type VehicleSetup,
  normalizeAidLevel,
  type AidLevel,
} from '../physics/vehicleConfig';
import { resolveCarArchetype } from '../scene/sculptedCarBuilder';

export type FullScreenWorkshopTab =
  | 'body'
  | 'tires'
  | 'powertrain'
  | 'brakes'
  | 'suspension_aero'
  | 'aids';

interface FullScreenWorkshopProps {
  setup: VehicleSetup;
  savedVehicles: SavedCustomVehicle[];
  liveMassKg?: number;
  fuelLevelPct?: number;
  fuelRemainingUnits?: number;
  fuelMassKg?: number;
  engineStalled?: boolean;
  initialTab?: FullScreenWorkshopTab;
  onChangeSetup: (next: VehicleSetup) => void;
  onSaveVehicle: (name: string) => string | void;
  onImportVehicle?: (name: string, setup: VehicleSetup) => string | void;
  onLoadVehicle: (saved: SavedCustomVehicle) => void;
  onDeleteVehicle: (id: string) => void;
  onCreateFromScratch: () => void;
  onRefuelVehicle: () => void;
  onOpenGarage: () => void;
  onApplyAndDrive: () => void;
  applyButtonLabel?: string;
  onClose: () => void;
}

const BODY_TEMPLATE_ORDER: VehicleBodyType[] = [
  'sportiva',
  'utilitaria',
  'suv',
  'furgone',
  'camion',
];

const BODY_VARIANTS: { id: BodyVariant; label: string }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'formula', label: 'Formula F1' },
  { id: 'prototype', label: 'Prototipo LMP' },
  { id: 'monovolume', label: 'Monovolume' },
  { id: 'camper_van', label: 'Camper Mans.' },
];

const BODY_ARCHETYPE_UI_ITEMS: { id: BodyArchetypeId; label: string; hint: string }[] = [
  { id: 'bubble_classic', label: 'Bolla Classica', hint: "500 '70 / City" },
  { id: 'hatchback', label: 'Hatchback', hint: 'Seg. B / C' },
  { id: 'sedan_fastback', label: 'Berlina', hint: 'Seg. D–F / EV' },
  { id: 'suv_crossover', label: 'SUV 4×4', hint: 'Crossover' },
  { id: 'multipla_mpv', label: 'Monovolume', hint: 'Multipla / MPV' },
  { id: 'coupe_gt', label: 'Coupé GT', hint: 'Sport / GT3' },
  { id: 'micro_pod', label: 'Microcar Pod', hint: 'Tipo Ami' },
  { id: 'van_camper', label: 'Furgone / Camper', hint: 'Van / Mansarda' },
  { id: 'truck_cab', label: 'Camion / Dakar', hint: '2–4 Assi' },
  { id: 'formula_cigar', label: 'F1 Sigaro', hint: "Anni '50/'60" },
  { id: 'formula_wing', label: 'F1 / Formula E', hint: 'Ali & Halo' },
  { id: 'lemans_prototype', label: 'Hypercar LMH', hint: 'Le Mans 24h' },
];

const ENGINE_TYPES: EngineType[] = [
  'petrol',
  'petrol_turbo',
  'diesel',
  'diesel_na',
  'electric',
];

const ENGINE_POSITIONS: { id: EnginePosition; label: string }[] = [
  { id: 'front', label: 'Anteriore' },
  { id: 'mid', label: 'Centrale' },
  { id: 'rear', label: 'Posteriore' },
];

const DRIVETRAINS: DrivetrainType[] = ['FWD', 'RWD', 'AWD'];
const DIFFERENTIALS: DifferentialType[] = ['open', 'lsd', 'locked'];
const AXLE_OPTIONS: { count: AxleCount; label: string }[] = [
  { count: 2, label: '2 Assi (4 ruote)' },
  { count: 3, label: '3 Assi (6 ruote)' },
  { count: 4, label: '4 Assi (8×4)' },
];
const TIRE_COMPOUNDS: TireCompound[] = ['slick', 'street', 'offroad', 'winter'];
const BRAKE_TYPES: BrakeType[] = ['steel', 'vented_sport', 'carbon_ceramic', 'air_heavy'];
const AERO_LEVELS: AeroLevel[] = ['none', 'medium', 'high', 'extreme', 'formula'];

const PAINT_SWATCHES = [
  '#b91c1c',
  '#e11d48',
  '#2563eb',
  '#06b6d4',
  '#10b981',
  '#d97706',
  '#eab308',
  '#e2e8f0',
  '#334155',
  '#0f172a',
];

function SingleResetButton({
  isModified,
  onReset,
  label,
  testId,
}: {
  isModified: boolean;
  onReset: () => void;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      data-testid={testId}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.blur();
        onReset();
      }}
      title={`Ripristina ${label} al valore originale`}
      aria-label={`Ripristina ${label}`}
      className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-[11px] font-bold transition-colors cursor-pointer shrink-0 ${
        isModified
          ? 'bg-amber-500/20 border-amber-400/70 text-amber-200 hover:bg-amber-500/35'
          : 'bg-slate-900/70 border-slate-700/70 text-slate-500 hover:text-slate-200 hover:border-slate-500'
      }`}
    >
      ↺
    </button>
  );
}

function HelpBadgeButton({
  docKey,
  openDoc,
  onToggle,
}: {
  docKey: WorkshopParamDocKey;
  openDoc: WorkshopParamDocKey | null;
  onToggle: (k: WorkshopParamDocKey) => void;
}) {
  const isOpen = openDoc === docKey;
  return (
    <button
      type="button"
      tabIndex={-1}
      data-testid={`workshop-help-${docKey}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.blur();
        onToggle(docKey);
      }}
      title={`Cos'è e che effetto ha: ${PARAMETER_HELP[docKey].title}`}
      aria-label={`Spiegazione ${PARAMETER_HELP[docKey].title}`}
      className={`inline-flex items-center justify-center w-4 h-4 rounded-full border text-[10px] font-bold transition-colors cursor-pointer shrink-0 ${
        isOpen
          ? 'bg-sky-400 text-slate-950 border-sky-300'
          : 'bg-slate-800/90 text-sky-300 border-slate-600/80 hover:border-sky-400 hover:text-white'
      }`}
    >
      ?
    </button>
  );
}

function InlineHelpCard({
  docKey,
  onClose,
}: {
  docKey: WorkshopParamDocKey;
  onClose: () => void;
}) {
  const doc = PARAMETER_HELP[docKey];
  return (
    <div
      data-testid={`workshop-help-card-${docKey}`}
      className="rounded-xl bg-[#0b1526] border border-sky-400/50 p-2.5 text-xs flex flex-col gap-1 shadow-lg mt-1"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-sky-300 flex items-center gap-1.5">
          <HelpCircle className="w-3.5 h-3.5 shrink-0" />
          {doc.title}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-white cursor-pointer"
          aria-label="Chiudi spiegazione"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-slate-200 leading-snug">
        <strong className="text-slate-300">Cos&apos;è:</strong> {doc.what}
      </p>
      <p className="text-slate-300 leading-snug">
        <strong className="text-emerald-300">Effetto (+ / −):</strong> {doc.effect}
      </p>
      <p className="text-[11px] text-amber-200/90 leading-snug">
        <strong>Esempio reale:</strong> {doc.example}
      </p>
    </div>
  );
}

const WorkshopSliderDragContext = createContext<{
  onDragStart: () => void;
  onDragEnd: () => void;
} | null>(null);

function SliderRow({
  label,
  valueLabel,
  testId,
  min,
  max,
  step,
  value,
  onChange,
  accentClass = 'accent-sky-400',
  disabled = false,
  docKey,
  openDoc,
  onToggleDoc,
  onCloseDoc,
  onReset,
  isModified = false,
  resetTestId,
}: {
  label: string;
  valueLabel: string;
  testId: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
  accentClass?: string;
  disabled?: boolean;
  docKey?: WorkshopParamDocKey;
  openDoc?: WorkshopParamDocKey | null;
  onToggleDoc?: (k: WorkshopParamDocKey) => void;
  onCloseDoc?: () => void;
  onReset?: () => void;
  isModified?: boolean;
  resetTestId?: string;
}) {
  const dragHandlers = useContext(WorkshopSliderDragContext);
  return (
    <div className={`flex flex-col gap-1 ${disabled ? 'opacity-50' : ''}`}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-slate-300 truncate">{label}</span>
          {docKey && onToggleDoc && (
            <HelpBadgeButton
              docKey={docKey}
              openDoc={openDoc ?? null}
              onToggle={onToggleDoc}
            />
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="font-mono-num font-bold text-white">{valueLabel}</span>
          {onReset && (
            <SingleResetButton
              isModified={isModified}
              onReset={onReset}
              label={label}
              testId={resetTestId}
            />
          )}
        </div>
      </div>
      <input
        type="range"
        tabIndex={-1}
        data-testid={testId}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onPointerDown={() => dragHandlers?.onDragStart()}
        onMouseDown={() => dragHandlers?.onDragStart()}
        onTouchStart={() => dragHandlers?.onDragStart()}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => {
          e.currentTarget.blur();
          dragHandlers?.onDragEnd();
        }}
        onMouseUp={(e) => {
          e.currentTarget.blur();
          dragHandlers?.onDragEnd();
        }}
        onTouchEnd={(e) => {
          e.currentTarget.blur();
          dragHandlers?.onDragEnd();
        }}
        onBlur={() => dragHandlers?.onDragEnd()}
        className={`w-full ${accentClass} cursor-pointer h-1.5 bg-slate-800 rounded-lg`}
      />
      {docKey && openDoc === docKey && onCloseDoc && (
        <InlineHelpCard docKey={docKey} onClose={onCloseDoc} />
      )}
    </div>
  );
}

function SectionResetHeader({
  title,
  docKey,
  openDoc,
  onToggleDoc,
  onResetSection,
  resetLabel = 'Ripristina Sezione',
}: {
  title: string;
  docKey?: WorkshopParamDocKey;
  openDoc: WorkshopParamDocKey | null;
  onToggleDoc: (k: WorkshopParamDocKey) => void;
  onResetSection: () => void;
  resetLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
      <div className="flex items-center gap-2">
        <h3 className="font-display text-sm font-bold text-white">{title}</h3>
        {docKey && (
          <HelpBadgeButton docKey={docKey} openDoc={openDoc} onToggle={onToggleDoc} />
        )}
      </div>
      <button
        type="button"
        data-testid="workshop-reset-section"
        onClick={(e) => {
          e.currentTarget.blur();
          onResetSection();
        }}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[11px] font-semibold text-amber-200 transition-colors cursor-pointer"
      >
        <RotateCcw className="w-3 h-3 text-amber-300" />
        <span>{resetLabel}</span>
      </button>
    </div>
  );
}

export function FullScreenWorkshop({
  setup,
  savedVehicles,
  liveMassKg,
  fuelLevelPct = 100,
  fuelRemainingUnits,
  fuelMassKg,
  engineStalled = false,
  initialTab = 'body',
  onChangeSetup,
  onSaveVehicle,
  onImportVehicle,
  onLoadVehicle,
  onDeleteVehicle,
  onCreateFromScratch,
  onRefuelVehicle,
  onOpenGarage,
  onApplyAndDrive,
  applyButtonLabel = 'Applica e Guida',
  onClose,
}: FullScreenWorkshopProps) {
  const [activeTab, setActiveTab] = useState<FullScreenWorkshopTab>(initialTab);
  const [openDoc, setOpenDoc] = useState<WorkshopParamDocKey | null>(null);
  const [buildName, setBuildName] = useState<string>(
    setup.customName || `${VEHICLE_BODY_TEMPLATES[setup.bodyType].shortLabel} Custom`
  );
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [aiPromptOpen, setAiPromptOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [undoStack, setUndoStack] = useState<VehicleSetup[]>([]);
  const undoStackRef = useRef<VehicleSetup[]>(undoStack);
  undoStackRef.current = undoStack;

  const setupRef = useRef<VehicleSetup>(setup);
  setupRef.current = setup;
  const latestNextSetupRef = useRef<VehicleSetup>(setup);
  latestNextSetupRef.current = setup;
  const isDraggingSliderRef = useRef<boolean>(false);
  const dragBaselineRef = useRef<VehicleSetup | null>(null);

  const handleSliderDragStart = useCallback(() => {
    if (isDraggingSliderRef.current) return;
    isDraggingSliderRef.current = true;
    dragBaselineRef.current = cloneVehicleSetupSnapshot(setupRef.current);
  }, []);

  const handleSliderDragEnd = useCallback(() => {
    if (!isDraggingSliderRef.current) return;
    isDraggingSliderRef.current = false;
    const baseSnap = dragBaselineRef.current;
    dragBaselineRef.current = null;
    if (baseSnap && !areVehicleSetupsEqual(baseSnap, latestNextSetupRef.current)) {
      const nextStack = pushWorkshopUndoSnapshot(
        undoStackRef.current,
        baseSnap,
        MAX_WORKSHOP_UNDO
      );
      undoStackRef.current = nextStack;
      setUndoStack(nextStack);
    }
  }, []);

  const sliderDragHandlers = useMemo(
    () => ({
      onDragStart: handleSliderDragStart,
      onDragEnd: handleSliderDragEnd,
    }),
    [handleSliderDragStart, handleSliderDragEnd]
  );

  useEffect(() => {
    window.addEventListener('pointerup', handleSliderDragEnd);
    window.addEventListener('pointercancel', handleSliderDragEnd);
    window.addEventListener('mouseup', handleSliderDragEnd);
    window.addEventListener('touchend', handleSliderDragEnd);
    return () => {
      window.removeEventListener('pointerup', handleSliderDragEnd);
      window.removeEventListener('pointercancel', handleSliderDragEnd);
      window.removeEventListener('mouseup', handleSliderDragEnd);
      window.removeEventListener('touchend', handleSliderDragEnd);
    };
  }, [handleSliderDragEnd]);

  const applySetupChange = useCallback(
    (next: VehicleSetup, recalculateMass = true) => {
      const prevSnap = setupRef.current;
      const finalNext = recalculateMass ? recalculateVehicleSetupMass(next) : next;
      if (!isDraggingSliderRef.current && !areVehicleSetupsEqual(prevSnap, finalNext)) {
        const nextStack = pushWorkshopUndoSnapshot(
          undoStackRef.current,
          prevSnap,
          MAX_WORKSHOP_UNDO
        );
        undoStackRef.current = nextStack;
        setUndoStack(nextStack);
      }
      latestNextSetupRef.current = finalNext;
      onChangeSetup(finalNext);
    },
    [onChangeSetup]
  );

  const handleUndo = useCallback(() => {
    if (isDraggingSliderRef.current) {
      handleSliderDragEnd();
    }
    const { previous, nextStack } = popWorkshopUndoSnapshot(undoStackRef.current);
    if (!previous) return;
    undoStackRef.current = nextStack;
    setUndoStack(nextStack);
    const restored = recalculateVehicleSetupMass(previous);
    latestNextSetupRef.current = restored;
    onChangeSetup(restored);
    setBuildName(
      restored.customName || `${VEHICLE_BODY_TEMPLATES[restored.bodyType].shortLabel} Custom`
    );
    setSaveNotice('Modifica annullata');
    window.setTimeout(() => setSaveNotice(null), 1800);
  }, [handleSliderDragEnd, onChangeSetup]);

  useEffect(() => {
    if (setup.customName) {
      setBuildName(setup.customName);
    }
  }, [setup.customName, setup.garagePresetId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const tag = activeEl?.tagName;
      const inputType =
        activeEl instanceof HTMLInputElement ? activeEl.type.toLowerCase() : '';
      const isTextFocused =
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (tag === 'INPUT' && inputType !== 'range' && inputType !== 'checkbox');
      if (isTextFocused) return;

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, handleUndo]);

  const closeDoc = () => setOpenDoc(null);
  const toggleDoc = (key: WorkshopParamDocKey) => {
    setOpenDoc((prev) => (prev === key ? null : key));
  };

  const baseline = getPresetBaselineForSetup(setup);
  const est = computeVehicleEngineeringEstimate(setup);
  const displayedMassKg = liveMassKg ?? est.massBreakdown.totalMassKg;
  const displayedFuelMassKg = fuelMassKg ?? est.massBreakdown.fuelMassKg;
  const frontPct = Math.round(est.frontWeightRatio * 100);
  const rearPct = 100 - frontPct;
  const kw = Math.round(setup.powerHp * 0.7355);
  const rimInches = (est.rimRadiusM * 2 * 39.3701).toFixed(1);
  const sidewallMm = Math.round(est.tireSidewallM * 1000);
  const ssfColor =
    est.staticStabilityFactor >= 1.25
      ? 'text-emerald-300'
      : est.staticStabilityFactor >= 1.05
        ? 'text-amber-300'
        : 'text-rose-300';

  const commitSetup = (draft: VehicleSetup) => {
    applySetupChange(draft, true);
  };

  const patchSetup = (partial: Partial<VehicleSetup>) => {
    commitSetup({
      ...setup,
      ...partial,
      presetId: 'custom',
    });
  };

  const patchDimensions = (partial: Partial<VehicleDimensions>) => {
    const nextDims = { ...setup.dimensions, ...partial };
    commitSetup({
      ...setup,
      presetId: 'custom',
      dimensions: nextDims,
      tireWidth: sectionWidthToTireWidthTier(nextDims.tireSectionWidthMm),
    });
  };

  const patchBodyShape = (partial: Partial<VehicleBodyShape>) => {
    commitSetup({
      ...setup,
      presetId: 'custom',
      bodyShape: { ...setup.bodyShape, ...partial },
    });
  };

  const patchSuspension = (partial: Partial<SuspensionTuning>) => {
    commitSetup({
      ...setup,
      presetId: 'custom',
      suspension: { ...setup.suspension, ...partial },
    });
  };

  const patchBrakes = (partial: Partial<BrakeConfig>) => {
    commitSetup({
      ...setup,
      presetId: 'custom',
      brakes: { ...setup.brakes, ...partial },
    });
  };

  const setAidLevel = (key: keyof ElectronicAids, level: AidLevel) => {
    applySetupChange(
      {
        ...setup,
        aids: {
          ...setup.aids,
          [key]: level,
        },
      },
      false
    );
  };

  const applyBodyTemplate = (bodyType: VehicleBodyType) => {
    const tpl = VEHICLE_BODY_TEMPLATES[bodyType];
    const next = recalculateVehicleSetupMass({
      ...setup,
      presetId: 'custom',
      garagePresetId: undefined,
      bodyType,
      axleCount: tpl.defaultAxleCount,
      engineType: tpl.defaultEngineType,
      cylinders: tpl.defaultCylinders,
      powerHp: tpl.defaultPowerHp,
      tankCapacityL: tpl.defaultTankCapacityL,
      batteryCapacityKwh: tpl.defaultBatteryCapacityKwh,
      chassisMassOffsetKg: 0,
      finalDriveMult: undefined,
      redlineRpmOverride: undefined,
      topSpeedCapKmh: undefined,
      turboLagMult: undefined,
      enginePosition: tpl.defaultEnginePosition,
      drivetrain: tpl.defaultDrivetrain,
      differentialType: tpl.defaultDifferential,
      tireCompound: tpl.defaultTireCompound,
      aeroLevel: tpl.defaultAeroLevel,
      dimensions: { ...tpl.dimensions },
      bodyShape: { ...tpl.bodyShape, bodyVariant: 'standard' },
      suspension: { ...tpl.suspension },
      brakes: {
        ...setup.brakes,
        brakeType: tpl.defaultBrakeType,
        discDiameterMm: tpl.defaultDiscMm,
      },
      tireWidth: sectionWidthToTireWidthTier(tpl.dimensions.tireSectionWidthMm),
    });
    applySetupChange(next, false);
    setBuildName(`${tpl.shortLabel} Custom`);
  };

  const handleRestoreAllBase = () => {
    const base = getPresetBaselineForSetup(setup);
    applySetupChange(base, true);
    if (base.customName) setBuildName(base.customName);
    setSaveNotice('Ripristinati tutti i parametri di fabbrica');
    window.setTimeout(() => setSaveNotice(null), 2400);
  };

  const handleResetActiveSection = () => {
    const base = getPresetBaselineForSetup(setup);
    if (activeTab === 'body') {
      commitSetup({
        ...setup,
        bodyType: base.bodyType,
        axleCount: base.axleCount,
        payloadKg: base.payloadKg,
        chassisMassOffsetKg: base.chassisMassOffsetKg ?? 0,
        bodyShape: { ...base.bodyShape },
        dimensions: {
          ...setup.dimensions,
          trackWidthM: base.dimensions.trackWidthM,
          wheelbaseM: base.dimensions.wheelbaseM,
          bodyHeightScale: base.dimensions.bodyHeightScale,
          groundClearanceM: base.dimensions.groundClearanceM,
        },
      });
    } else if (activeTab === 'tires') {
      commitSetup({
        ...setup,
        tireCompound: base.tireCompound,
        tireWidth: base.tireWidth,
        dimensions: {
          ...setup.dimensions,
          tireSectionWidthMm: base.dimensions.tireSectionWidthMm,
          tireProfilePct: base.dimensions.tireProfilePct,
          wheelDiameterM: base.dimensions.wheelDiameterM,
        },
      });
    } else if (activeTab === 'powertrain') {
      commitSetup({
        ...setup,
        engineType: base.engineType,
        cylinders: base.cylinders,
        powerHp: base.powerHp,
        enginePosition: base.enginePosition,
        drivetrain: base.drivetrain,
        differentialType: base.differentialType,
        tankCapacityL: base.tankCapacityL,
        batteryCapacityKwh: base.batteryCapacityKwh,
        infiniteFuel: base.infiniteFuel,
        finalDriveMult: base.finalDriveMult,
        redlineRpmOverride: base.redlineRpmOverride,
        topSpeedCapKmh: base.topSpeedCapKmh,
        turboLagMult: base.turboLagMult,
        shiftMode: base.shiftMode ?? 'standard',
      });
    } else if (activeTab === 'brakes') {
      commitSetup({
        ...setup,
        brakes: { ...base.brakes },
      });
    } else if (activeTab === 'suspension_aero') {
      commitSetup({
        ...setup,
        aeroLevel: base.aeroLevel,
        suspension: { ...base.suspension },
      });
    } else if (activeTab === 'aids') {
      applySetupChange(
        {
          ...setup,
          aids: { ...base.aids },
        },
        false
      );
    }
    setSaveNotice('Sezione ripristinata ai valori originali');
    window.setTimeout(() => setSaveNotice(null), 2200);
  };

  const handleSave = () => {
    const clean =
      buildName.trim() || `${VEHICLE_BODY_TEMPLATES[setup.bodyType].shortLabel} Custom`;
    const savedName = onSaveVehicle(clean) || clean;
    setBuildName(savedName);
    setImportError(null);
    setSaveNotice(
      savedName !== clean
        ? `Nome già presente: salvato come "${savedName}" in Le Mie Auto`
        : `Salvato "${savedName}" in Le Mie Auto`
    );
    window.setTimeout(() => setSaveNotice(null), 3200);
  };

  const handleExportVehicleJson = () => {
    const clean =
      buildName.trim() ||
      setup.customName?.trim() ||
      `${VEHICLE_BODY_TEMPLATES[setup.bodyType].shortLabel} Custom`;
    const json = serializeCustomVehicleToJson(clean, setup);
    const slug =
      clean
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '_')
        .replace(/^_+|_+$/g, '') || 'auto_custom';
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setImportError(null);
    setSaveNotice(`Esportato "${slug}.json"`);
    window.setTimeout(() => setSaveNotice(null), 2600);
  };

  const handleImportVehicleText = (rawText: string): JsonImportResult => {
    const result = parseCustomVehicleJson(rawText);
    if (!result.ok || !result.setup || !result.name) {
      return {
        ok: false,
        error: result.error || 'Impossibile importare il veicolo dal testo incollato.',
      };
    }
    setImportError(null);
    if (onImportVehicle) {
      const finalName = onImportVehicle(result.name, result.setup) || result.name;
      setBuildName(finalName);
      setSaveNotice(
        finalName !== result.name
          ? `Nome già presente: importata come "${finalName}"`
          : `Importata "${finalName}" in Le Mie Auto`
      );
      window.setTimeout(() => setSaveNotice(null), 3600);
      return { ok: true, label: finalName };
    }
    applySetupChange(result.setup, true);
    setBuildName(result.name);
    setSaveNotice(`Importata "${result.name}"`);
    window.setTimeout(() => setSaveNotice(null), 3600);
    return { ok: true, label: result.name };
  };

  const tabs: { id: FullScreenWorkshopTab; label: string }[] = [
    { id: 'body', label: 'Carrozzeria' },
    { id: 'tires', label: 'Pneumatici' },
    { id: 'powertrain', label: 'Motore & Trasm.' },
    { id: 'brakes', label: 'Freni' },
    { id: 'suspension_aero', label: 'Assetto & Aero' },
    { id: 'aids', label: 'Aiuti Elettr.' },
  ];

  const remainingLabel =
    setup.engineType === 'electric'
      ? `${(fuelRemainingUnits ?? setup.batteryCapacityKwh).toFixed(1)}/${setup.batteryCapacityKwh} kWh`
      : `${(fuelRemainingUnits ?? setup.tankCapacityL).toFixed(1)}/${setup.tankCapacityL} L`;

  return (
    <section
      data-testid="fullscreen-workshop"
      aria-label="Officina Tecnica Completa"
      className="fixed inset-0 z-40 flex flex-col bg-[#070b12] text-slate-100 select-none overflow-x-hidden"
    >
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-2.5 border-b border-slate-800 bg-[#0b101b]">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="workshop-back-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-xs font-semibold text-slate-100 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Chiudi Officina</span>
          </button>

          <div className="flex items-center gap-2">
            <Wrench className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h1 className="font-display text-base sm:text-lg font-bold text-white leading-tight">
                Officina Tecnica &amp; Banco Ingegneria
              </h1>
              <p className="text-[11px] text-slate-400 leading-tight hidden sm:block">
                Da Microcar EV 8 CV fino a Formula 1 da 1.050 CV · Clicca [?] su qualsiasi parametro
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="workshop-open-garage-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenGarage();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <CarFront className="w-3.5 h-3.5 text-sky-400" />
            <span>Apri Garage 3D</span>
          </button>

          <button
            type="button"
            data-testid="workshop-create-scratch-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onCreateFromScratch();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <PlusCircle className="w-3.5 h-3.5 text-emerald-400" />
            <span>Crea da Zero</span>
          </button>

          <button
            type="button"
            data-testid="workshop-undo-btn"
            disabled={undoStack.length === 0}
            onClick={(e) => {
              e.currentTarget.blur();
              handleUndo();
            }}
            title="Annulla ultima modifica (Ctrl+Z)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:bg-slate-900 disabled:border-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed border border-sky-400/45 text-xs font-semibold text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Undo2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>↩ Annulla{undoStack.length > 0 ? ` (${undoStack.length})` : ''}</span>
          </button>

          <button
            type="button"
            data-testid="workshop-reset-all"
            onClick={(e) => {
              e.currentTarget.blur();
              handleRestoreAllBase();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-400/45 text-xs font-semibold text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
            <span>Ripristina Base</span>
          </button>

          <button
            type="button"
            data-testid="workshop-apply-drive-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onApplyAndDrive();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-lg whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{applyButtonLabel}</span>
          </button>
        </div>
      </header>

      {/* Main 2-Column Workbench */}
      <WorkshopSliderDragContext.Provider value={sliderDragHandlers}>
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-5 overflow-y-auto lg:overflow-hidden">
        {/* LEFT COLUMN: 3D Preview + Live Scheda Tecnica + Save */}
        <div className="lg:col-span-5 flex flex-col gap-3 min-h-0 lg:overflow-y-auto pr-1">
          <div
            data-testid="workshop-showroom-3d"
            className="h-[270px] sm:h-[310px] shrink-0 rounded-2xl overflow-hidden border border-slate-700/70 bg-[#0b1220] shadow-2xl"
          >
            <VehicleShowroom3D
              setup={setup}
              label={buildName || setup.customName || VEHICLE_BODY_TEMPLATES[setup.bodyType].label}
              subLabel={`${setup.powerHp} CV · ${setup.drivetrain} · ${displayedMassKg} kg`}
            />
          </div>

          {/* Live Scheda Tecnica */}
          <div
            data-testid="workshop-tech-sheet"
            className="rounded-xl bg-[#0c1321] border border-sky-500/30 p-3 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-sky-300">
                Scheda Tecnica Live
              </span>
              <span className="font-mono-num text-slate-400">
                {setup.axleCount} assi ({setup.axleCount * 2} ruote) · RC{' '}
                {est.rollCenterHeightM.toFixed(2)}m
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 text-[11px]">
              <div className="bg-[#080d17] rounded-lg px-2 py-1.5">
                <span className="block text-[9px] uppercase text-slate-400">Massa Live</span>
                <span
                  data-testid="workshop-mass-value"
                  className="font-mono-num font-bold text-white"
                >
                  {displayedMassKg} kg
                </span>
              </div>
              <div className="bg-[#080d17] rounded-lg px-2 py-1.5">
                <span className="block text-[9px] uppercase text-slate-400">Pesi Ant/Post</span>
                <span className="font-mono-num font-bold text-white">
                  {frontPct}/{rearPct}%
                </span>
              </div>
              <div className="bg-[#080d17] rounded-lg px-2 py-1.5">
                <span className="block text-[9px] uppercase text-slate-400">Stabilità SSF</span>
                <span className={`font-mono-num font-bold ${ssfColor}`}>
                  {est.staticStabilityFactor.toFixed(2)}
                </span>
              </div>
              <div className="bg-[#080d17] rounded-lg px-2 py-1.5">
                <span className="block text-[9px] uppercase text-slate-400">Vel. Max St.</span>
                <span className="font-mono-num font-bold text-amber-300">
                  {est.estimatedTopSpeedKmh} km/h
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-slate-300 pt-1 border-t border-slate-800/80">
              <span>
                Cx <strong className="text-white">{est.effectiveCd.toFixed(2)}</strong> · Area{' '}
                <strong className="text-white">{est.frontalAreaM2.toFixed(2)} m²</strong>
              </span>
              <span>
                CoG <strong className="text-white">{est.effectiveCoGHeightM.toFixed(2)} m</strong> ·{' '}
                <strong className="text-sky-300">
                  {est.powerToWeightKgPerHp.toFixed(2)} kg/CV
                </strong>
              </span>
            </div>

            {/* Fuel / Energy Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-[11px]">
              <div className="flex items-center gap-2">
                <Fuel
                  className={`w-3.5 h-3.5 ${
                    engineStalled ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                />
                <span className="font-mono-num font-semibold text-white">
                  {remainingLabel} ({Math.round(fuelLevelPct)}%)
                </span>
                {setup.engineType !== 'electric' && (
                  <span className="font-mono-num text-slate-400">
                    +{Math.round(displayedFuelMassKg)} kg
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    tabIndex={-1}
                    data-testid="checkbox-infinite-fuel"
                    checked={setup.infiniteFuel}
                    onChange={(e) =>
                      applySetupChange({ ...setup, infiniteFuel: e.target.checked }, false)
                    }
                    className="accent-sky-400"
                  />
                  <span>Infinito</span>
                </label>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-workshop-refuel"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRefuelVehicle();
                  }}
                  className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-bold cursor-pointer"
                >
                  {setup.engineType === 'electric' ? 'Ricarica' : 'Pieno'}
                </button>
              </div>
            </div>
          </div>

          {/* Save Custom Vehicle + Export/Import JSON + AI Prompt */}
          <div className="rounded-xl bg-[#0c1321] border border-slate-800 p-3 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Salva nel Garage (&quot;Le Mie Auto&quot;)
              </span>
              {saveNotice && (
                <span
                  data-testid="workshop-save-notice"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300"
                >
                  <Check className="w-3 h-3" />
                  {saveNotice}
                </span>
              )}
              {importError && (
                <span
                  data-testid="workshop-import-error"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-300"
                >
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {importError}
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                data-testid="input-custom-vehicle-name"
                value={buildName}
                onChange={(e) => setBuildName(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    handleSave();
                    e.currentTarget.blur();
                  }
                }}
                placeholder="Nome progetto veicolo..."
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                data-testid="btn-save-custom-vehicle"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleSave();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salva</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-0.5">
              <button
                type="button"
                data-testid="btn-export-vehicle-json"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleExportVehicleJson();
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[11px] font-semibold text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Esporta (.json)</span>
              </button>

              <button
                type="button"
                data-testid="btn-import-vehicle-json"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setImportModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[11px] font-semibold text-emerald-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Importa (.json)</span>
              </button>

              <button
                type="button"
                data-testid="btn-vehicle-ai-prompt"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setAiPromptOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/55 text-[11px] font-bold text-violet-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                <span>Prompt AI</span>
              </button>
            </div>

            {savedVehicles.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {savedVehicles.slice(0, 6).map((sv) => (
                  <div
                    key={sv.id}
                    className="inline-flex items-center gap-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onLoadVehicle(sv);
                        setBuildName(sv.name);
                      }}
                      className="text-slate-200 hover:text-sky-300 font-medium cursor-pointer"
                    >
                      {sv.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteVehicle(sv.id)}
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                      aria-label={`Elimina ${sv.name}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: 6-Tab Engineering Workbench */}
        <div className="lg:col-span-7 flex flex-col min-h-0 rounded-2xl bg-[#0c1321] border border-slate-800 overflow-hidden">
          {/* Single-Line 6 Primary Tabs */}
          <div className="flex items-center gap-1 p-2 border-b border-slate-800 bg-[#090e18] overflow-x-auto">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  tabIndex={-1}
                  data-testid={`workshop-tab-${tab.id}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setActiveTab(tab.id);
                    setOpenDoc(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                      : 'bg-slate-900/70 text-slate-300 border-slate-700/60 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Scrollable Tab Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
            {/* TAB 1: CARROZZERIA, ASSI & DIMENSIONI */}
            {activeTab === 'body' && (
              <div className="flex flex-col gap-4">
                <SectionResetHeader
                  title="Carrozzeria 3D, Assi & Dimensioni Telaio"
                  docKey="body_template"
                  openDoc={openDoc}
                  onToggleDoc={toggleDoc}
                  onResetSection={handleResetActiveSection}
                />

                {/* Base Body Templates */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span>Architettura Telaio</span>
                      <HelpBadgeButton
                        docKey="body_template"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <SingleResetButton
                      isModified={setup.bodyType !== baseline.bodyType}
                      onReset={() => applyBodyTemplate(baseline.bodyType)}
                      label="Architettura Telaio"
                      testId="reset-body-template"
                    />
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {BODY_TEMPLATE_ORDER.map((bt) => {
                      const tpl = VEHICLE_BODY_TEMPLATES[bt];
                      const active = setup.bodyType === bt;
                      return (
                        <button
                          key={bt}
                          type="button"
                          data-testid={`body-template-${bt}`}
                          onClick={() => applyBodyTemplate(bt)}
                          className={`py-2 px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-xs font-bold border transition-colors cursor-pointer truncate ${
                            active
                              ? 'bg-sky-500 text-slate-950 border-sky-400'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {tpl.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  {openDoc === 'body_template' && (
                    <InlineHelpCard docKey="body_template" onClose={closeDoc} />
                  )}
                </div>

                {/* Silhouette Variant + Color */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <span>Silhouette 3D</span>
                        <HelpBadgeButton
                          docKey="body_variant"
                          openDoc={openDoc}
                          onToggle={toggleDoc}
                        />
                      </div>
                      <SingleResetButton
                        isModified={
                          (setup.bodyShape.bodyVariant ?? 'standard') !==
                          (baseline.bodyShape.bodyVariant ?? 'standard')
                        }
                        onReset={() =>
                          patchBodyShape({ bodyVariant: baseline.bodyShape.bodyVariant ?? 'standard' })
                        }
                        label="Silhouette 3D"
                        testId="reset-body-variant"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {BODY_VARIANTS.map((v) => {
                        const active = (setup.bodyShape.bodyVariant ?? 'standard') === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            data-testid={`body-variant-${v.id}`}
                            onClick={() => patchBodyShape({ bodyVariant: v.id })}
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-amber-400 text-slate-950 border-amber-300'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            {v.label}
                          </button>
                        );
                      })}
                    </div>
                    {openDoc === 'body_variant' && (
                      <InlineHelpCard docKey="body_variant" onClose={closeDoc} />
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <span>Colore Vernice Carrozzeria</span>
                        <HelpBadgeButton
                          docKey="paint_color"
                          openDoc={openDoc}
                          onToggle={toggleDoc}
                        />
                      </div>
                      <SingleResetButton
                        isModified={
                          setup.bodyShape.paintColor.toLowerCase() !==
                          baseline.bodyShape.paintColor.toLowerCase()
                        }
                        onReset={() => patchBodyShape({ paintColor: baseline.bodyShape.paintColor })}
                        label="Colore Vernice"
                        testId="reset-paint-color"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PAINT_SWATCHES.map((hex) => {
                        const active =
                          setup.bodyShape.paintColor.toLowerCase() === hex.toLowerCase();
                        return (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => patchBodyShape({ paintColor: hex })}
                            aria-label={`Vernice ${hex}`}
                            className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                              active ? 'border-white scale-110' : 'border-slate-600'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        );
                      })}
                      <input
                        type="color"
                        value={setup.bodyShape.paintColor}
                        onChange={(e) => patchBodyShape({ paintColor: e.target.value })}
                        className="w-7 h-6 rounded border border-slate-600 bg-transparent cursor-pointer"
                        title="Colore personalizzato"
                      />
                    </div>
                    {openDoc === 'paint_color' && (
                      <InlineHelpCard docKey="paint_color" onClose={closeDoc} />
                    )}
                  </div>
                </div>

                {/* Sculpted 3D Body Archetype Selector (12 sagome — Plastica Opaca & Hot Wheels) */}
                {(() => {
                  const explicitArch = setup.bodyShape.bodyArchetype;
                  const resolvedArch = resolveCarArchetype({
                    ...setup,
                    bodyShape: { ...setup.bodyShape, bodyArchetype: undefined },
                  });
                  const resolvedLabel =
                    BODY_ARCHETYPE_UI_ITEMS.find((i) => i.id === resolvedArch)?.label ?? resolvedArch;
                  return (
                    <div className="flex flex-col gap-2 rounded-xl border border-slate-700/80 bg-slate-900/55 p-3">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                        <div className="flex items-center gap-1.5">
                          <span>Archetipo Carrozzeria (12 sagome)</span>
                          <HelpBadgeButton
                            docKey="body_archetype"
                            openDoc={openDoc}
                            onToggle={toggleDoc}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="hidden sm:inline text-[10px] font-medium normal-case tracking-normal text-slate-400">
                            Plastica Opaca &amp; Hot Wheels
                          </span>
                          <SingleResetButton
                            isModified={explicitArch !== baseline.bodyShape.bodyArchetype}
                            onReset={() =>
                              patchBodyShape({ bodyArchetype: baseline.bodyShape.bodyArchetype })
                            }
                            label="Archetipo Carrozzeria"
                            testId="reset-body-archetype"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1.5">
                        <button
                          type="button"
                          data-testid="body-archetype-auto"
                          onClick={() => patchBodyShape({ bodyArchetype: undefined })}
                          className={`flex flex-col items-start px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                            !explicitArch
                              ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                              : 'bg-slate-950/70 border-slate-700 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <span className="text-[11px] font-bold leading-tight">Automatico</span>
                          <span className="text-[10px] text-slate-400 leading-tight truncate w-full">
                            Rileva: {resolvedLabel}
                          </span>
                        </button>
                        {BODY_ARCHETYPE_UI_ITEMS.map((item) => {
                          const active = explicitArch === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              data-testid={`body-archetype-${item.id}`}
                              onClick={() => patchBodyShape({ bodyArchetype: item.id })}
                              className={`flex flex-col items-start px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                                active
                                  ? 'bg-sky-500/25 border-sky-400 text-white'
                                  : 'bg-slate-950/70 border-slate-700 text-slate-300 hover:border-slate-500'
                              }`}
                            >
                              <span className="text-[11px] font-bold leading-tight truncate w-full">
                                {item.label}
                              </span>
                              <span className="text-[10px] text-slate-400 leading-tight truncate w-full">
                                {item.hint}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {openDoc === 'body_archetype' && (
                        <InlineHelpCard docKey="body_archetype" onClose={closeDoc} />
                      )}
                    </div>
                  );
                })()}

                {/* Axle Count */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span>Configurazione Assi</span>
                      <HelpBadgeButton
                        docKey="axle_count"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <SingleResetButton
                      isModified={setup.axleCount !== baseline.axleCount}
                      onReset={() => patchSetup({ axleCount: baseline.axleCount })}
                      label="Configurazione Assi"
                      testId="reset-axle-count"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {AXLE_OPTIONS.map((ax) => {
                      const active = setup.axleCount === ax.count;
                      return (
                        <button
                          key={ax.count}
                          type="button"
                          data-testid={`axle-count-${ax.count}`}
                          onClick={() => patchSetup({ axleCount: ax.count })}
                          className={`py-2 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {ax.label}
                        </button>
                      );
                    })}
                  </div>
                  {openDoc === 'axle_count' && (
                    <InlineHelpCard docKey="axle_count" onClose={closeDoc} />
                  )}
                </div>

                {/* Structural Dimensions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 pt-2 border-t border-slate-800/80">
                  <SliderRow
                    label="Carreggiata (Larghezza)"
                    valueLabel={`${setup.dimensions.trackWidthM.toFixed(2)} m`}
                    testId="slider-track-width"
                    resetTestId="reset-track-width"
                    min={1.12}
                    max={2.25}
                    step={0.01}
                    value={setup.dimensions.trackWidthM}
                    onChange={(v) => patchDimensions({ trackWidthM: v })}
                    isModified={
                      Math.abs(setup.dimensions.trackWidthM - baseline.dimensions.trackWidthM) > 0.005
                    }
                    onReset={() =>
                      patchDimensions({ trackWidthM: baseline.dimensions.trackWidthM })
                    }
                    docKey="track_width"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="Passo (Interasse)"
                    valueLabel={`${setup.dimensions.wheelbaseM.toFixed(2)} m`}
                    testId="slider-wheelbase"
                    resetTestId="reset-wheelbase"
                    min={1.65}
                    max={5.2}
                    step={0.02}
                    value={setup.dimensions.wheelbaseM}
                    onChange={(v) => patchDimensions({ wheelbaseM: v })}
                    isModified={
                      Math.abs(setup.dimensions.wheelbaseM - baseline.dimensions.wheelbaseM) > 0.005
                    }
                    onReset={() =>
                      patchDimensions({ wheelbaseM: baseline.dimensions.wheelbaseM })
                    }
                    docKey="wheelbase"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="Altezza Carrozzeria"
                    valueLabel={`${setup.dimensions.bodyHeightScale.toFixed(2)}×`}
                    testId="slider-body-height"
                    resetTestId="reset-body-height"
                    min={0.65}
                    max={1.95}
                    step={0.02}
                    value={setup.dimensions.bodyHeightScale}
                    onChange={(v) => patchDimensions({ bodyHeightScale: v })}
                    isModified={
                      Math.abs(setup.dimensions.bodyHeightScale - baseline.dimensions.bodyHeightScale) >
                      0.005
                    }
                    onReset={() =>
                      patchDimensions({ bodyHeightScale: baseline.dimensions.bodyHeightScale })
                    }
                    docKey="body_height"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="Luce da Terra (Fondo)"
                    valueLabel={`${(setup.dimensions.groundClearanceM * 100).toFixed(1)} cm`}
                    testId="slider-ground-clearance"
                    resetTestId="reset-ground-clearance"
                    min={0.015}
                    max={0.5}
                    step={0.005}
                    value={setup.dimensions.groundClearanceM}
                    onChange={(v) => patchDimensions({ groundClearanceM: v })}
                    isModified={
                      Math.abs(setup.dimensions.groundClearanceM - baseline.dimensions.groundClearanceM) >
                      0.002
                    }
                    onReset={() =>
                      patchDimensions({ groundClearanceM: baseline.dimensions.groundClearanceM })
                    }
                    docKey="ground_clearance"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                </div>

                {/* Sculpt Body Volumes + Payload */}
                <div className="flex flex-col gap-2 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <span>Scultura Cofano / Cabina / Coda</span>
                      <HelpBadgeButton
                        docKey="body_sculpt"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        patchBodyShape({
                          hoodLengthM: setup.bodyShape.hoodLengthM < 0.15 ? 1.0 : 0.0,
                          hoodHeightM: setup.bodyShape.hoodLengthM < 0.15 ? 0.28 : 0.0,
                        })
                      }
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[11px] font-semibold text-sky-300 cursor-pointer"
                    >
                      {setup.bodyShape.hoodLengthM < 0.15
                        ? 'Aggiungi Cofano'
                        : 'Muso Piatto (0 m)'}
                    </button>
                  </div>
                  {openDoc === 'body_sculpt' && (
                    <InlineHelpCard docKey="body_sculpt" onClose={closeDoc} />
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
                    <SliderRow
                      label="Lunghezza Cofano"
                      valueLabel={`${setup.bodyShape.hoodLengthM.toFixed(2)} m`}
                      testId="slider-hood-length"
                      resetTestId="reset-hood-length"
                      min={0}
                      max={1.85}
                      step={0.04}
                      value={setup.bodyShape.hoodLengthM}
                      onChange={(v) => {
                        if (v < 0.04) {
                          patchBodyShape({ hoodLengthM: 0, hoodHeightM: 0 });
                        } else if (setup.bodyShape.hoodHeightM < 0.08) {
                          patchBodyShape({ hoodLengthM: v, hoodHeightM: 0.24 });
                        } else {
                          patchBodyShape({ hoodLengthM: v });
                        }
                      }}
                      isModified={
                        Math.abs(setup.bodyShape.hoodLengthM - baseline.bodyShape.hoodLengthM) > 0.01
                      }
                      onReset={() =>
                        patchBodyShape({
                          hoodLengthM: baseline.bodyShape.hoodLengthM,
                          hoodHeightM: baseline.bodyShape.hoodHeightM,
                        })
                      }
                      accentClass="accent-amber-400"
                      docKey="hood_length"
                      openDoc={openDoc}
                      onToggleDoc={toggleDoc}
                      onCloseDoc={closeDoc}
                    />
                    <SliderRow
                      label="Altezza Cabina"
                      valueLabel={`${setup.bodyShape.cabinHeightM.toFixed(2)} m`}
                      testId="slider-cabin-height"
                      resetTestId="reset-cabin-height"
                      min={0.32}
                      max={1.45}
                      step={0.03}
                      value={setup.bodyShape.cabinHeightM}
                      onChange={(v) => patchBodyShape({ cabinHeightM: v })}
                      isModified={
                        Math.abs(setup.bodyShape.cabinHeightM - baseline.bodyShape.cabinHeightM) > 0.01
                      }
                      onReset={() =>
                        patchBodyShape({ cabinHeightM: baseline.bodyShape.cabinHeightM })
                      }
                      accentClass="accent-amber-400"
                      docKey="cabin_height"
                      openDoc={openDoc}
                      onToggleDoc={toggleDoc}
                      onCloseDoc={closeDoc}
                    />
                    <SliderRow
                      label="Lunghezza Coda"
                      valueLabel={`${setup.bodyShape.rearLengthM.toFixed(2)} m`}
                      testId="slider-rear-length"
                      resetTestId="reset-rear-length"
                      min={0.15}
                      max={3.6}
                      step={0.05}
                      value={setup.bodyShape.rearLengthM}
                      onChange={(v) => patchBodyShape({ rearLengthM: v })}
                      isModified={
                        Math.abs(setup.bodyShape.rearLengthM - baseline.bodyShape.rearLengthM) > 0.01
                      }
                      onReset={() =>
                        patchBodyShape({ rearLengthM: baseline.bodyShape.rearLengthM })
                      }
                      accentClass="accent-amber-400"
                      docKey="rear_length"
                      openDoc={openDoc}
                      onToggleDoc={toggleDoc}
                      onCloseDoc={closeDoc}
                    />
                    <SliderRow
                      label="Inclinazione Parabrezza"
                      valueLabel={`${Math.round(setup.bodyShape.windshieldRake * 100)}%`}
                      testId="slider-windshield-rake"
                      resetTestId="reset-windshield-rake"
                      min={0.05}
                      max={1.0}
                      step={0.02}
                      value={setup.bodyShape.windshieldRake}
                      onChange={(v) => patchBodyShape({ windshieldRake: v })}
                      isModified={
                        Math.abs(setup.bodyShape.windshieldRake - baseline.bodyShape.windshieldRake) >
                        0.01
                      }
                      onReset={() =>
                        patchBodyShape({ windshieldRake: baseline.bodyShape.windshieldRake })
                      }
                      accentClass="accent-amber-400"
                      docKey="windshield_rake"
                      openDoc={openDoc}
                      onToggleDoc={toggleDoc}
                      onCloseDoc={closeDoc}
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80">
                  <SliderRow
                    label="Carico Extra / Zavorra Posteriore"
                    valueLabel={`+${setup.payloadKg} kg`}
                    testId="slider-payload-kg"
                    resetTestId="reset-payload-kg"
                    min={0}
                    max={3500}
                    step={25}
                    value={setup.payloadKg}
                    onChange={(v) => patchSetup({ payloadKg: v })}
                    isModified={Math.abs(setup.payloadKg - baseline.payloadKg) > 1}
                    onReset={() => patchSetup({ payloadKg: baseline.payloadKg })}
                    accentClass="accent-amber-400"
                    docKey="payload_kg"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                </div>
              </div>
            )}

            {/* TAB 2: PNEUMATICI (DEDICATO) */}
            {activeTab === 'tires' && (
              <div className="flex flex-col gap-4">
                <SectionResetHeader
                  title="Pneumatici — Mescola, Finestra Termica & Misure"
                  docKey="tire_compound"
                  openDoc={openDoc}
                  onToggleDoc={toggleDoc}
                  onResetSection={handleResetActiveSection}
                />

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span>Mescola Gomme</span>
                      <HelpBadgeButton
                        docKey="tire_compound"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <SingleResetButton
                      isModified={setup.tireCompound !== baseline.tireCompound}
                      onReset={() => patchSetup({ tireCompound: baseline.tireCompound })}
                      label="Mescola Gomme"
                      testId="reset-tire-compound"
                    />
                  </div>
                  {/* 4 Compound Cards with Thermal Window & Surface Grip Bars */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {TIRE_COMPOUNDS.map((tc) => {
                      const prof = TIRE_COMPOUND_PROFILES[tc];
                      const therm = TIRE_THERMAL_WINDOWS[tc];
                      const active = setup.tireCompound === tc;
                      const dryPct = Math.round((prof.gripBySurface.dry_asphalt / 1.4) * 100);
                      const wetPct = Math.round((prof.gripBySurface.wet_asphalt / 1.2) * 100);
                      const mudPct = Math.round((prof.gripBySurface.dirt_mud / 1.45) * 100);
                      const gravelPct = Math.round((prof.gripBySurface.gravel / 1.45) * 100);
                      const icePct = Math.round((prof.gripBySurface.snow_ice / 1.75) * 100);

                      return (
                        <button
                          key={tc}
                          type="button"
                          data-testid={`tire-compound-${tc}`}
                          onClick={() => patchSetup({ tireCompound: tc })}
                          className={`text-left rounded-xl p-3 border transition-colors cursor-pointer flex flex-col gap-2 ${
                            active
                              ? 'bg-sky-500/15 border-sky-400 shadow-lg'
                              : 'bg-[#080d17] border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                              <Disc className="w-3.5 h-3.5 text-sky-400" />
                              {prof.label}
                            </span>
                            <span className="font-mono-num text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/35 px-1.5 py-0.5 rounded">
                              {therm.optimalMinC}..{therm.optimalMaxC}°C
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
                            <div>
                              <div className="flex justify-between text-slate-400">
                                <span>Asciutto</span>
                                <span className="font-mono-num text-slate-200">
                                  {prof.gripBySurface.dry_asphalt.toFixed(2)}×
                                </span>
                              </div>
                              <div className="h-1 bg-slate-800 rounded overflow-hidden mt-0.5">
                                <div
                                  className="h-full bg-amber-400"
                                  style={{ width: `${Math.min(100, dryPct)}%` }}
                                />
                              </div>
                            </div>

                            <div>
                              <div className="flex justify-between text-slate-400">
                                <span>Bagnato</span>
                                <span className="font-mono-num text-slate-200">
                                  {prof.gripBySurface.wet_asphalt.toFixed(2)}×
                                </span>
                              </div>
                              <div className="h-1 bg-slate-800 rounded overflow-hidden mt-0.5">
                                <div
                                  className="h-full bg-sky-400"
                                  style={{ width: `${Math.min(100, wetPct)}%` }}
                                />
                              </div>
                            </div>

                            <div>
                              <div className="flex justify-between text-slate-400">
                                <span>Fango / Terra</span>
                                <span className="font-mono-num text-slate-200">
                                  {prof.gripBySurface.dirt_mud.toFixed(2)}×
                                </span>
                              </div>
                              <div className="h-1 bg-slate-800 rounded overflow-hidden mt-0.5">
                                <div
                                  className="h-full bg-orange-400"
                                  style={{ width: `${Math.min(100, mudPct)}%` }}
                                />
                              </div>
                            </div>

                            <div>
                              <div className="flex justify-between text-slate-400">
                                <span>Ghiaia</span>
                                <span className="font-mono-num text-slate-200">
                                  {prof.gripBySurface.gravel.toFixed(2)}×
                                </span>
                              </div>
                              <div className="h-1 bg-slate-800 rounded overflow-hidden mt-0.5">
                                <div
                                  className="h-full bg-stone-300"
                                  style={{ width: `${Math.min(100, gravelPct)}%` }}
                                />
                              </div>
                            </div>

                            <div className="col-span-2">
                              <div className="flex justify-between text-slate-400">
                                <span>Neve / Ghiaccio</span>
                                <span className="font-mono-num text-slate-200">
                                  {prof.gripBySurface.snow_ice.toFixed(2)}×
                                </span>
                              </div>
                              <div className="h-1 bg-slate-800 rounded overflow-hidden mt-0.5">
                                <div
                                  className="h-full bg-cyan-300"
                                  style={{ width: `${Math.min(100, icePct)}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {openDoc === 'tire_compound' && (
                    <InlineHelpCard docKey="tire_compound" onClose={closeDoc} />
                  )}
                </div>

                {/* Physical Tire Size Readout */}
                <div className="rounded-xl bg-[#080d17] border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-300">
                    Misura calcolata:{' '}
                    <strong className="font-mono-num text-white">
                      {setup.dimensions.tireSectionWidthMm}/
                      {setup.dimensions.tireProfilePct} R{rimInches}
                    </strong>
                  </span>
                  <span className="font-mono-num text-sky-300">
                    Spalla {sidewallMm} mm · Raggio {(est.wheelRadiusM * 100).toFixed(1)} cm
                  </span>
                </div>

                {/* Tire Dimension Sliders */}
                <div className="grid grid-cols-1 gap-3 pt-1">
                  <SliderRow
                    label="Larghezza Battistrada (Sezione)"
                    valueLabel={`${setup.dimensions.tireSectionWidthMm} mm`}
                    testId="slider-tire-width-mm"
                    resetTestId="reset-tire-width-mm"
                    min={125}
                    max={425}
                    step={5}
                    value={setup.dimensions.tireSectionWidthMm}
                    onChange={(v) => patchDimensions({ tireSectionWidthMm: v })}
                    isModified={
                      Math.abs(
                        setup.dimensions.tireSectionWidthMm -
                          baseline.dimensions.tireSectionWidthMm
                      ) >= 1
                    }
                    onReset={() =>
                      patchDimensions({
                        tireSectionWidthMm: baseline.dimensions.tireSectionWidthMm,
                      })
                    }
                    accentClass="accent-amber-400"
                    docKey="tire_width_mm"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="Spalla / Profilo Pneumatico (%)"
                    valueLabel={`/${setup.dimensions.tireProfilePct} (${sidewallMm} mm)`}
                    testId="slider-tire-profile"
                    resetTestId="reset-tire-profile"
                    min={22}
                    max={75}
                    step={1}
                    value={setup.dimensions.tireProfilePct}
                    onChange={(v) => patchDimensions({ tireProfilePct: v })}
                    isModified={
                      Math.abs(
                        setup.dimensions.tireProfilePct - baseline.dimensions.tireProfilePct
                      ) >= 1
                    }
                    onReset={() =>
                      patchDimensions({ tireProfilePct: baseline.dimensions.tireProfilePct })
                    }
                    accentClass="accent-amber-400"
                    docKey="tire_profile_pct"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="Diametro Totale Ruota"
                    valueLabel={`${setup.dimensions.wheelDiameterM.toFixed(2)} m (R${rimInches})`}
                    testId="slider-wheel-diameter"
                    resetTestId="reset-wheel-diameter"
                    min={0.38}
                    max={1.15}
                    step={0.01}
                    value={setup.dimensions.wheelDiameterM}
                    onChange={(v) => patchDimensions({ wheelDiameterM: v })}
                    isModified={
                      Math.abs(
                        setup.dimensions.wheelDiameterM - baseline.dimensions.wheelDiameterM
                      ) > 0.005
                    }
                    onReset={() =>
                      patchDimensions({ wheelDiameterM: baseline.dimensions.wheelDiameterM })
                    }
                    accentClass="accent-amber-400"
                    docKey="wheel_diameter"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                </div>
              </div>
            )}

            {/* TAB 3: MOTORE & TRASMISSIONE */}
            {activeTab === 'powertrain' && (
              <div className="flex flex-col gap-4">
                <SectionResetHeader
                  title="Propulsore, Frazionamento & Trasmissione"
                  docKey="engine_type"
                  openDoc={openDoc}
                  onToggleDoc={toggleDoc}
                  onResetSection={handleResetActiveSection}
                />

                {/* Engine Type */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span>Tipologia Motore</span>
                      <HelpBadgeButton
                        docKey="engine_type"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <SingleResetButton
                      isModified={setup.engineType !== baseline.engineType}
                      onReset={() =>
                        patchSetup({
                          engineType: baseline.engineType,
                          topSpeedCapKmh: baseline.topSpeedCapKmh,
                        })
                      }
                      label="Tipologia Motore"
                      testId="reset-engine-type"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {ENGINE_TYPES.map((et) => {
                      const active = setup.engineType === et;
                      return (
                        <button
                          key={et}
                          type="button"
                          data-testid={`engine-type-${et}`}
                          onClick={() =>
                            patchSetup({
                              engineType: et,
                              gearCount:
                                et === 'electric'
                                  ? 1
                                  : setup.engineType === 'electric'
                                    ? 6
                                    : resolveGearCount({ ...setup, engineType: et }),
                              ...(et !== 'electric' ? { topSpeedCapKmh: undefined } : {}),
                            })
                          }
                          className={`py-2 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-sky-500 text-slate-950 border-sky-400'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {ENGINE_SPECS[et].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  {openDoc === 'engine_type' && (
                    <InlineHelpCard docKey="engine_type" onClose={closeDoc} />
                  )}
                </div>

                {/* Cylinders */}
                {setup.engineType !== 'electric' && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <span>Cilindri ({CYLINDER_SPECS[setup.cylinders]?.label})</span>
                        <HelpBadgeButton
                          docKey="cylinders"
                          openDoc={openDoc}
                          onToggle={toggleDoc}
                        />
                      </div>
                      <SingleResetButton
                        isModified={setup.cylinders !== baseline.cylinders}
                        onReset={() => patchSetup({ cylinders: baseline.cylinders })}
                        label="Cilindri"
                        testId="reset-cylinders"
                      />
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                      {CYLINDER_OPTIONS.map((cyl: CylinderCount) => {
                        const active = setup.cylinders === cyl;
                        return (
                          <button
                            key={cyl}
                            type="button"
                            data-testid={`cylinders-${cyl}`}
                            onClick={() => patchSetup({ cylinders: cyl })}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-amber-400 text-slate-950 border-amber-300'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            {CYLINDER_SPECS[cyl].shortLabel}
                          </button>
                        );
                      })}
                    </div>
                    {openDoc === 'cylinders' && (
                      <InlineHelpCard docKey="cylinders" onClose={closeDoc} />
                    )}
                  </div>
                )}

                {/* Power CV Slider (6 .. 1150 CV) */}
                <SliderRow
                  label="Potenza Massima Motore"
                  valueLabel={`${setup.powerHp} CV (${kw} kW)`}
                  testId="slider-power-hp"
                  resetTestId="reset-power-hp"
                  min={6}
                  max={1150}
                  step={2}
                  value={setup.powerHp}
                  onChange={(v) =>
                    patchSetup({
                      powerHp: v,
                      ...(v > 25 ? { topSpeedCapKmh: undefined } : {}),
                    })
                  }
                  isModified={Math.abs(setup.powerHp - baseline.powerHp) >= 1}
                  onReset={() =>
                    patchSetup({
                      powerHp: baseline.powerHp,
                      topSpeedCapKmh: baseline.topSpeedCapKmh,
                    })
                  }
                  accentClass="accent-rose-400"
                  docKey="power_hp"
                  openDoc={openDoc}
                  onToggleDoc={toggleDoc}
                  onCloseDoc={closeDoc}
                />

                {/* Engine Position & Drivetrain */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-slate-800/80">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <span>Posizione Motore</span>
                        <HelpBadgeButton
                          docKey="engine_position"
                          openDoc={openDoc}
                          onToggle={toggleDoc}
                        />
                      </div>
                      <SingleResetButton
                        isModified={setup.enginePosition !== baseline.enginePosition}
                        onReset={() => patchSetup({ enginePosition: baseline.enginePosition })}
                        label="Posizione Motore"
                        testId="reset-engine-pos"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {ENGINE_POSITIONS.map((ep) => {
                        const active = setup.enginePosition === ep.id;
                        return (
                          <button
                            key={ep.id}
                            type="button"
                            data-testid={`engine-pos-${ep.id}`}
                            onClick={() => patchSetup({ enginePosition: ep.id })}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                              active
                                ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            {ep.label}
                          </button>
                        );
                      })}
                    </div>
                    {openDoc === 'engine_position' && (
                      <InlineHelpCard docKey="engine_position" onClose={closeDoc} />
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <span>Trazione</span>
                        <HelpBadgeButton
                          docKey="drivetrain"
                          openDoc={openDoc}
                          onToggle={toggleDoc}
                        />
                      </div>
                      <SingleResetButton
                        isModified={setup.drivetrain !== baseline.drivetrain}
                        onReset={() => patchSetup({ drivetrain: baseline.drivetrain })}
                        label="Trazione"
                        testId="reset-drivetrain"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {DRIVETRAINS.map((dt) => {
                        const active = setup.drivetrain === dt;
                        return (
                          <button
                            key={dt}
                            type="button"
                            data-testid={`drivetrain-${dt}`}
                            onClick={() => patchSetup({ drivetrain: dt })}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                              active
                                ? 'bg-sky-500 text-slate-950 border-sky-400'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            {dt}
                          </button>
                        );
                      })}
                    </div>
                    {openDoc === 'drivetrain' && (
                      <InlineHelpCard docKey="drivetrain" onClose={closeDoc} />
                    )}
                  </div>
                </div>

                {/* Differential */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span>Differenziale</span>
                      <HelpBadgeButton
                        docKey="differential"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <SingleResetButton
                      isModified={setup.differentialType !== baseline.differentialType}
                      onReset={() => patchSetup({ differentialType: baseline.differentialType })}
                      label="Differenziale"
                      testId="reset-differential"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {DIFFERENTIALS.map((d) => {
                      const active = setup.differentialType === d;
                      return (
                        <button
                          key={d}
                          type="button"
                          data-testid={`diff-${d}`}
                          onClick={() => patchSetup({ differentialType: d })}
                          className={`py-2 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                            active
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {DIFFERENTIAL_SPECS[d].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  {openDoc === 'differential' && (
                    <InlineHelpCard docKey="differential" onClose={closeDoc} />
                  )}
                </div>

                {/* Gear Count Selector (4 / 5 / 6 / 7 / 8 thermal, 1 single-speed EV) */}
                <div className="flex flex-col gap-1.5 pt-1 border-t border-slate-800/80">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>
                      Numero Marce (
                      {setup.engineType === 'electric'
                        ? '1 — Monomarcia EV'
                        : `${resolveGearCount(setup)} rapporti`}
                      )
                    </span>
                    <SingleResetButton
                      isModified={
                        setup.engineType !== 'electric' &&
                        resolveGearCount(setup) !== resolveGearCount(baseline)
                      }
                      onReset={() =>
                        patchSetup({ gearCount: resolveGearCount(baseline) })
                      }
                      label="Numero Marce"
                      testId="reset-gear-count"
                    />
                  </div>
                  {setup.engineType === 'electric' ? (
                    <div
                      data-testid="gear-count-electric-note"
                      className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-400"
                    >
                      Monomarcia (1 rapporto fisso) — la trasmissione elettrica lavora in presa diretta senza cambio marce.
                    </div>
                  ) : (
                    <div className="grid grid-cols-5 gap-1.5">
                      {THERMAL_GEAR_OPTIONS.map((gc: ThermalGearCount) => {
                        const active = resolveGearCount(setup) === gc;
                        return (
                          <button
                            key={gc}
                            type="button"
                            data-testid={`gear-count-${gc}`}
                            onClick={() => patchSetup({ gearCount: gc })}
                            className={`py-2 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-sky-500 text-slate-950 border-sky-400'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                          >
                            {gc} Marce
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Automatic Transmission Shift Logic (Eco / Standard / Sport) */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span>Logica Cambio Automatico</span>
                      <HelpBadgeButton
                        docKey="shift_mode"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <SingleResetButton
                      isModified={(setup.shiftMode ?? 'standard') !== (baseline.shiftMode ?? 'standard')}
                      onReset={() => patchSetup({ shiftMode: baseline.shiftMode ?? 'standard' })}
                      label="Logica Cambio"
                      testId="reset-shift-mode"
                    />
                  </div>
                  {setup.engineType === 'electric' ? (
                    <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-400">
                      Propulsione elettrica monomarcia a presa diretta (nessuna cambiata meccanica).
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {SHIFT_MODE_ORDER.map((mode: ShiftMode) => {
                        const active = (setup.shiftMode ?? 'standard') === mode;
                        const spec = SHIFT_MODE_SPECS[mode];
                        return (
                          <button
                            key={mode}
                            type="button"
                            data-testid={`workshop-shift-mode-${mode}`}
                            onClick={() => patchSetup({ shiftMode: mode })}
                            className={`py-2 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                              active
                                ? mode === 'eco'
                                  ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                                  : mode === 'sport'
                                    ? 'bg-rose-400 text-slate-950 border-rose-300'
                                    : mode === 'manual'
                                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                                      : 'bg-sky-400 text-slate-950 border-sky-300'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                            }`}
                            title={spec.description}
                          >
                            {spec.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {openDoc === 'shift_mode' && (
                    <InlineHelpCard docKey="shift_mode" onClose={closeDoc} />
                  )}
                </div>

                {/* Energy Capacity */}
                <div className="pt-1 border-t border-slate-800/80">
                  {setup.engineType === 'electric' ? (
                    <SliderRow
                      label="Capacità Batteria EV"
                      valueLabel={`${setup.batteryCapacityKwh} kWh`}
                      testId="slider-battery-kwh"
                      resetTestId="reset-battery-kwh"
                      min={4}
                      max={130}
                      step={0.5}
                      value={setup.batteryCapacityKwh}
                      onChange={(v) => patchSetup({ batteryCapacityKwh: v })}
                      isModified={
                        Math.abs(setup.batteryCapacityKwh - baseline.batteryCapacityKwh) > 0.2
                      }
                      onReset={() =>
                        patchSetup({ batteryCapacityKwh: baseline.batteryCapacityKwh })
                      }
                      accentClass="accent-emerald-400"
                      docKey="energy_capacity"
                      openDoc={openDoc}
                      onToggleDoc={toggleDoc}
                      onCloseDoc={closeDoc}
                    />
                  ) : (
                    <SliderRow
                      label="Capacità Serbatoio Carburante"
                      valueLabel={`${setup.tankCapacityL} L`}
                      testId="slider-tank-l"
                      resetTestId="reset-tank-l"
                      min={12}
                      max={250}
                      step={5}
                      value={setup.tankCapacityL}
                      onChange={(v) => patchSetup({ tankCapacityL: v })}
                      isModified={Math.abs(setup.tankCapacityL - baseline.tankCapacityL) >= 1}
                      onReset={() => patchSetup({ tankCapacityL: baseline.tankCapacityL })}
                      accentClass="accent-emerald-400"
                      docKey="energy_capacity"
                      openDoc={openDoc}
                      onToggleDoc={toggleDoc}
                      onCloseDoc={closeDoc}
                    />
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: FRENI (DEDICATO) */}
            {activeTab === 'brakes' && (
              <div className="flex flex-col gap-4">
                <SectionResetHeader
                  title="Impianto Frenante, Dischi & Ripartizione"
                  docKey="brake_type"
                  openDoc={openDoc}
                  onToggleDoc={toggleDoc}
                  onResetSection={handleResetActiveSection}
                />

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span>Tipologia Impianto</span>
                      <HelpBadgeButton
                        docKey="brake_type"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <SingleResetButton
                      isModified={setup.brakes.brakeType !== baseline.brakes.brakeType}
                      onReset={() => patchBrakes({ brakeType: baseline.brakes.brakeType })}
                      label="Tipologia Impianto"
                      testId="reset-brake-type"
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {BRAKE_TYPES.map((bt) => {
                      const active = setup.brakes.brakeType === bt;
                      const spec = BRAKE_TYPE_SPECS[bt];
                      return (
                        <button
                          key={bt}
                          type="button"
                          data-testid={`brake-type-${bt}`}
                          onClick={() => patchBrakes({ brakeType: bt })}
                          className={`py-2 px-2.5 rounded-xl text-left border transition-colors cursor-pointer flex flex-col gap-0.5 ${
                            active
                              ? 'bg-rose-500 text-white border-rose-300'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          <span className="text-xs font-bold">{spec.shortLabel}</span>
                          <span
                            className={`font-mono-num text-[10px] ${
                              active ? 'text-rose-100' : 'text-slate-400'
                            }`}
                          >
                            Coppia {spec.torqueMult.toFixed(2)}× · Bite {spec.biteMult.toFixed(2)}×
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {openDoc === 'brake_type' && (
                    <InlineHelpCard docKey="brake_type" onClose={closeDoc} />
                  )}
                </div>

                <SliderRow
                  label="Diametro Dischi Freno"
                  valueLabel={`${setup.brakes.discDiameterMm} mm`}
                  testId="slider-brake-disc-mm"
                  resetTestId="reset-brake-disc-mm"
                  min={220}
                  max={440}
                  step={10}
                  value={setup.brakes.discDiameterMm}
                  onChange={(v) => patchBrakes({ discDiameterMm: v })}
                  isModified={
                    Math.abs(setup.brakes.discDiameterMm - baseline.brakes.discDiameterMm) >= 1
                  }
                  onReset={() => patchBrakes({ discDiameterMm: baseline.brakes.discDiameterMm })}
                  accentClass="accent-rose-400"
                  docKey="brake_disc_mm"
                  openDoc={openDoc}
                  onToggleDoc={toggleDoc}
                  onCloseDoc={closeDoc}
                />

                <div className="flex flex-col gap-2 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-slate-300">
                      <span>Bilanciamento Frenata Auto-Bias</span>
                      <HelpBadgeButton
                        docKey="brake_auto_bias"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        tabIndex={-1}
                        data-testid="btn-brake-auto-bias"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          patchBrakes({ autoBias: !setup.brakes.autoBias });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          setup.brakes.autoBias
                            ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                            : 'bg-slate-800 border-slate-600 text-slate-300'
                        }`}
                      >
                        {setup.brakes.autoBias ? 'Auto (Coerente Pesi)' : 'Manuale'}
                      </button>
                      <SingleResetButton
                        isModified={setup.brakes.autoBias !== baseline.brakes.autoBias}
                        onReset={() =>
                          patchBrakes({
                            autoBias: baseline.brakes.autoBias,
                            brakeBiasFront: baseline.brakes.brakeBiasFront,
                          })
                        }
                        label="Auto-Bias Frenata"
                        testId="reset-brake-auto-bias"
                      />
                    </div>
                  </div>
                  {openDoc === 'brake_auto_bias' && (
                    <InlineHelpCard docKey="brake_auto_bias" onClose={closeDoc} />
                  )}

                  <SliderRow
                    label="Ripartizione Anteriore"
                    valueLabel={`${Math.round(setup.brakes.brakeBiasFront * 100)}% Ant / ${
                      100 - Math.round(setup.brakes.brakeBiasFront * 100)
                    }% Post`}
                    testId="slider-brake-bias"
                    resetTestId="reset-brake-bias"
                    min={0.46}
                    max={0.78}
                    step={0.01}
                    disabled={setup.brakes.autoBias}
                    value={setup.brakes.brakeBiasFront}
                    onChange={(v) => patchBrakes({ brakeBiasFront: v, autoBias: false })}
                    isModified={
                      Math.abs(setup.brakes.brakeBiasFront - baseline.brakes.brakeBiasFront) > 0.005 ||
                      setup.brakes.autoBias !== baseline.brakes.autoBias
                    }
                    onReset={() =>
                      patchBrakes({
                        brakeBiasFront: baseline.brakes.brakeBiasFront,
                        autoBias: baseline.brakes.autoBias,
                      })
                    }
                    accentClass="accent-rose-400"
                    docKey="brake_bias"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                </div>

                <div className="pt-2 border-t border-slate-800/80">
                  <SliderRow
                    label={
                      setup.engineType === 'electric'
                        ? 'Frenata Rigenerativa in Rilascio'
                        : 'Freno Motore in Rilascio'
                    }
                    valueLabel={`${setup.brakes.engineBrakingMult.toFixed(2)}×`}
                    testId="slider-engine-braking"
                    resetTestId="reset-engine-braking"
                    min={0.4}
                    max={1.8}
                    step={0.05}
                    value={setup.brakes.engineBrakingMult}
                    onChange={(v) => patchBrakes({ engineBrakingMult: v })}
                    isModified={
                      Math.abs(
                        setup.brakes.engineBrakingMult - baseline.brakes.engineBrakingMult
                      ) > 0.02
                    }
                    onReset={() =>
                      patchBrakes({ engineBrakingMult: baseline.brakes.engineBrakingMult })
                    }
                    accentClass="accent-emerald-400"
                    docKey="engine_braking"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                </div>
              </div>
            )}

            {/* TAB 5: ASSETTO & AERODINAMICA */}
            {activeTab === 'suspension_aero' && (
              <div className="flex flex-col gap-4">
                <SectionResetHeader
                  title="Sospensioni & Pacchetto Aerodinamico"
                  docKey="spring_stiffness"
                  openDoc={openDoc}
                  onToggleDoc={toggleDoc}
                  onResetSection={handleResetActiveSection}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
                  <SliderRow
                    label="Escursione Sospensioni"
                    valueLabel={`${Math.round(setup.suspension.rideHeightM * 100)} cm`}
                    testId="slider-ride-height"
                    resetTestId="reset-ride-height"
                    min={0.22}
                    max={0.78}
                    step={0.01}
                    value={setup.suspension.rideHeightM}
                    onChange={(v) => patchSuspension({ rideHeightM: v })}
                    isModified={
                      Math.abs(setup.suspension.rideHeightM - baseline.suspension.rideHeightM) >
                      0.005
                    }
                    onReset={() =>
                      patchSuspension({ rideHeightM: baseline.suspension.rideHeightM })
                    }
                    accentClass="accent-emerald-400"
                    docKey="ride_height"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="Rigidità Molle"
                    valueLabel={`${setup.suspension.springStiffnessMult.toFixed(2)}×`}
                    testId="slider-spring-stiffness"
                    resetTestId="reset-spring-stiffness"
                    min={0.55}
                    max={2.6}
                    step={0.05}
                    value={setup.suspension.springStiffnessMult}
                    onChange={(v) => patchSuspension({ springStiffnessMult: v })}
                    isModified={
                      Math.abs(
                        setup.suspension.springStiffnessMult -
                          baseline.suspension.springStiffnessMult
                      ) > 0.02
                    }
                    onReset={() =>
                      patchSuspension({
                        springStiffnessMult: baseline.suspension.springStiffnessMult,
                      })
                    }
                    accentClass="accent-emerald-400"
                    docKey="spring_stiffness"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="Ammortizzatori"
                    valueLabel={`${setup.suspension.damperMult.toFixed(2)}×`}
                    testId="slider-dampers"
                    resetTestId="reset-dampers"
                    min={0.55}
                    max={2.4}
                    step={0.05}
                    value={setup.suspension.damperMult}
                    onChange={(v) => patchSuspension({ damperMult: v })}
                    isModified={
                      Math.abs(setup.suspension.damperMult - baseline.suspension.damperMult) > 0.02
                    }
                    onReset={() =>
                      patchSuspension({ damperMult: baseline.suspension.damperMult })
                    }
                    accentClass="accent-emerald-400"
                    docKey="dampers"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="Barre Antirollio (ARB Master)"
                    valueLabel={`${setup.suspension.antiRollBarMult.toFixed(2)}×`}
                    testId="slider-antiroll"
                    resetTestId="reset-antiroll"
                    min={0.3}
                    max={2.6}
                    step={0.05}
                    value={setup.suspension.antiRollBarMult}
                    onChange={(v) =>
                      patchSuspension({
                        antiRollBarMult: v,
                        antiRollBarFrontMult: undefined,
                        antiRollBarRearMult: undefined,
                      })
                    }
                    isModified={
                      Math.abs(
                        setup.suspension.antiRollBarMult - baseline.suspension.antiRollBarMult
                      ) > 0.02
                    }
                    onReset={() =>
                      patchSuspension({
                        antiRollBarMult: baseline.suspension.antiRollBarMult,
                        antiRollBarFrontMult: baseline.suspension.antiRollBarFrontMult,
                        antiRollBarRearMult: baseline.suspension.antiRollBarRearMult,
                      })
                    }
                    accentClass="accent-emerald-400"
                    docKey="antiroll_bar"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="ARB Anteriore (+ Sottosterzo)"
                    valueLabel={`${(setup.suspension.antiRollBarFrontMult ?? setup.suspension.antiRollBarMult).toFixed(2)}×`}
                    testId="slider-antiroll-front"
                    resetTestId="reset-antiroll-front"
                    min={0.3}
                    max={2.6}
                    step={0.05}
                    value={setup.suspension.antiRollBarFrontMult ?? setup.suspension.antiRollBarMult}
                    onChange={(v) => patchSuspension({ antiRollBarFrontMult: v })}
                    isModified={
                      Math.abs(
                        (setup.suspension.antiRollBarFrontMult ?? setup.suspension.antiRollBarMult) -
                          (baseline.suspension.antiRollBarFrontMult ?? baseline.suspension.antiRollBarMult)
                      ) > 0.02
                    }
                    onReset={() =>
                      patchSuspension({
                        antiRollBarFrontMult: baseline.suspension.antiRollBarFrontMult,
                      })
                    }
                    accentClass="accent-sky-400"
                    docKey="antiroll_bar"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                  <SliderRow
                    label="ARB Posteriore (+ Inserimento)"
                    valueLabel={`${(setup.suspension.antiRollBarRearMult ?? setup.suspension.antiRollBarMult).toFixed(2)}×`}
                    testId="slider-antiroll-rear"
                    resetTestId="reset-antiroll-rear"
                    min={0.3}
                    max={2.6}
                    step={0.05}
                    value={setup.suspension.antiRollBarRearMult ?? setup.suspension.antiRollBarMult}
                    onChange={(v) => patchSuspension({ antiRollBarRearMult: v })}
                    isModified={
                      Math.abs(
                        (setup.suspension.antiRollBarRearMult ?? setup.suspension.antiRollBarMult) -
                          (baseline.suspension.antiRollBarRearMult ?? baseline.suspension.antiRollBarMult)
                      ) > 0.02
                    }
                    onReset={() =>
                      patchSuspension({
                        antiRollBarRearMult: baseline.suspension.antiRollBarRearMult,
                      })
                    }
                    accentClass="accent-amber-400"
                    docKey="antiroll_bar"
                    openDoc={openDoc}
                    onToggleDoc={toggleDoc}
                    onCloseDoc={closeDoc}
                  />
                </div>

                {/* Aerodynamics */}
                <div className="flex flex-col gap-2 pt-3 border-t border-slate-800/80">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <Wind className="w-3.5 h-3.5 text-sky-400" />
                      <span>Livello Aerodinamica &amp; Effetto Suolo</span>
                      <HelpBadgeButton
                        docKey="aero_level"
                        openDoc={openDoc}
                        onToggle={toggleDoc}
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-[11px] text-sky-300 hidden sm:inline">
                        ClA Ant {AERO_PROFILES[setup.aeroLevel].downforceFrontClA.toFixed(2)} / Post{' '}
                        {AERO_PROFILES[setup.aeroLevel].downforceRearClA.toFixed(2)}
                      </span>
                      <SingleResetButton
                        isModified={setup.aeroLevel !== baseline.aeroLevel}
                        onReset={() => patchSetup({ aeroLevel: baseline.aeroLevel })}
                        label="Livello Aerodinamica"
                        testId="reset-aero-level"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {AERO_LEVELS.map((aero) => {
                      const active = setup.aeroLevel === aero;
                      return (
                        <button
                          key={aero}
                          type="button"
                          data-testid={`aero-${aero}`}
                          onClick={() => patchSetup({ aeroLevel: aero })}
                          className={`py-2 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                              : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {AERO_PROFILES[aero].label}
                        </button>
                      );
                    })}
                  </div>
                  {openDoc === 'aero_level' && (
                    <InlineHelpCard docKey="aero_level" onClose={closeDoc} />
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: AIUTI ELETTRONICI */}
            {activeTab === 'aids' && (
              <div className="flex flex-col gap-4">
                <SectionResetHeader
                  title="Aiuti Elettronici Indipendenti"
                  openDoc={openDoc}
                  onToggleDoc={toggleDoc}
                  onResetSection={handleResetActiveSection}
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">
                    Attiva o disattiva ogni sistema anche durante la guida con i tasti [1] [2] [3].
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        applySetupChange(
                          { ...setup, aids: { abs: true, tcs: true, esp: true } },
                          false
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-bold cursor-pointer"
                    >
                      Tutto ON
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applySetupChange(
                          { ...setup, aids: { abs: true, tcs: false, esp: false } },
                          false
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-bold cursor-pointer"
                    >
                      Solo ABS
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applySetupChange(
                          { ...setup, aids: { abs: false, tcs: false, esp: false } },
                          false
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] font-bold cursor-pointer"
                    >
                      Tutto OFF
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  {(
                    [
                      {
                        key: 'abs' as const,
                        docKey: 'aid_abs' as WorkshopParamDocKey,
                        title: 'ABS — Antibloccaggio Freni [1]',
                        desc: 'OFF: libero · MEDIO: sportivo/ghiaia (~15–18%) · TOTALE: sicurezza (~10–12%).',
                      },
                      {
                        key: 'tcs' as const,
                        docKey: 'aid_tcs' as WorkshopParamDocKey,
                        title: 'TCS — Controllo Trazione [2]',
                        desc: 'OFF: libero · MEDIO: sportivo (~15–22%) · TOTALE: taglio deciso (~8–10% + bagnato).',
                      },
                      {
                        key: 'esp' as const,
                        docKey: 'aid_esp' as WorkshopParamDocKey,
                        title: 'ESP — Controllo Stabilità [3]',
                        desc: 'OFF: libero · MEDIO: deriva fino a ~8–12° · TOTALE: sicurezza già a ~4–5°.',
                      },
                    ] as const
                  ).map((aid) => {
                    const level = normalizeAidLevel(setup.aids[aid.key]);
                    const baseLevel = normalizeAidLevel(baseline.aids[aid.key]);
                    const cardTone =
                      level === 'full'
                        ? 'bg-cyan-500/10 border-cyan-400/55'
                        : level === 'sport'
                          ? 'bg-amber-400/12 border-amber-400/60'
                          : 'bg-[#080d17] border-slate-800';
                    const iconTone =
                      level === 'full'
                        ? 'text-cyan-300'
                        : level === 'sport'
                          ? 'text-amber-300'
                          : 'text-slate-500';
                    return (
                      <div key={aid.key} className="flex flex-col gap-1">
                        <div
                          className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${cardTone}`}
                        >
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <ShieldCheck className={`w-4 h-4 shrink-0 ${iconTone}`} />
                              <span className="text-xs font-bold text-white">{aid.title}</span>
                              <HelpBadgeButton
                                docKey={aid.docKey}
                                openDoc={openDoc}
                                onToggle={toggleDoc}
                              />
                            </div>
                            <span className="text-[11px] text-slate-400 leading-snug">
                              {aid.desc}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <div
                              className="inline-flex rounded-lg bg-slate-950/80 border border-slate-800 p-0.5"
                              data-testid={`workshop-aid-${aid.key}`}
                              data-level={level}
                            >
                              {(
                                [
                                  { id: 'off' as const, label: 'OFF', activeCls: 'bg-slate-600 text-white' },
                                  { id: 'sport' as const, label: 'MEDIO', activeCls: 'bg-amber-400 text-slate-950' },
                                  { id: 'full' as const, label: 'TOTALE', activeCls: 'bg-cyan-400 text-slate-950' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  data-testid={`workshop-aid-${aid.key}-${opt.id}`}
                                  onClick={() => setAidLevel(aid.key, opt.id)}
                                  className={`px-2.5 py-1 rounded-md font-mono-num text-[11px] font-extrabold transition-colors cursor-pointer ${
                                    level === opt.id
                                      ? opt.activeCls
                                      : 'text-slate-400 hover:text-white'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                            <SingleResetButton
                              isModified={level !== baseLevel}
                              onReset={() => setAidLevel(aid.key, baseLevel)}
                              label={aid.title}
                              testId={`reset-aid-${aid.key}`}
                            />
                          </div>
                        </div>
                        {openDoc === aid.docKey && (
                          <InlineHelpCard docKey={aid.docKey} onClose={closeDoc} />
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-xl bg-[#080d17] border border-slate-800 p-3 text-[11px] text-slate-300 leading-relaxed flex items-start gap-2">
                  <Sliders className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-sky-300">Sterzo Progressivo in Velocità:</strong>{' '}
                    sotto i <span className="font-mono-num text-white">30 km/h</span> sterzo diretto
                    per manovre; oltre <span className="font-mono-num text-white">100 km/h</span>{' '}
                    risposta smorzata per evitare colpi bruschi da tastiera.
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      </WorkshopSliderDragContext.Provider>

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
