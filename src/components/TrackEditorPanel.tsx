import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  CopyPlus,
  CornerUpLeft,
  Download,
  Eraser,
  Eye,
  FilePlus2,
  FlipHorizontal2,
  FolderOpen,
  Hammer,
  Home,
  Link2,
  Map as MapIcon,
  Paintbrush,
  PenTool,
  Pencil,
  Play,
  RotateCw,
  Save,
  Shield,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AiPromptModal } from './AiPromptModal';
import { JsonImportModal, type JsonImportResult } from './JsonImportModal';
import type { FreeDrawNode, FreeDrawSubTool } from '../tracks/freeDrawSpline';
import { TrackSpecSheet } from './TrackSpecSheet';
import {
  SURFACE_CATALOG,
  SURFACE_ORDER,
  type SurfaceLevel,
  type SurfaceType,
} from '../physics/surfaces';
import {
  BARRIER_MODE_CATALOG,
  BARRIER_MODE_ORDER,
  BIOME_CATALOG,
  BIOME_ORDER,
  BLOCK_CATALOG,
  ELEVATION_STEP_M,
  MANUAL_BLOCK_ORDER,
  MAX_TRACK_ELEVATION_M,
  MIN_TRACK_ELEVATION_M,
  ROAD_WIDTH_OPTIONS,
  SCENERY_CATALOG,
  SCENERY_ORDER,
  TRACK_TERRAIN_PROFILE_CATALOG,
  TRACK_TERRAIN_PROFILE_ORDER,
  computeTrackStats,
  getOpenTrackPorts,
  getReliefDimensions,
  sanitizeTerrainProfile,
  sanitizeTerrainSeed,
  type BlockBarrierOverride,
  type BlockType,
  type CustomTrack,
  type EditorTab,
  type EditorTool,
  type RoadWidthOption,
  type SceneryItemType,
  type TrackBarrierMode,
  type TrackBiome,
  type TrackTerrainProfile,
} from '../tracks/trackModel';
import { BUILTIN_TRACKS } from '../tracks/trackPresets';

export interface EditorHoverStatus {
  worldXZ: { x: number; z: number } | null;
  snappedElevationM: number | null;
  snappedFromBlockId: string | null;
  hoveredBlockId: string | null;
  hoveredSceneryId: string | null;
}

interface TrackEditorPanelProps {
  track: CustomTrack;
  savedTracks: CustomTrack[];
  editorTab: EditorTab;
  tool: EditorTool;
  blockType: BlockType;
  sceneryType: SceneryItemType;
  sceneryScale: number;
  mirror: boolean;
  freeYawDeg: number;
  freeElevationSteps: number;
  blockWidthM: RoadWidthOption;
  barrierOverride: BlockBarrierOverride;
  continueFromLast: boolean;
  brushSurface: SurfaceType;
  brushLevel: SurfaceLevel;
  paintAppliesSurface: boolean;
  paintAppliesWidth: boolean;
  paintAppliesBarrier: boolean;
  canUndo: boolean;
  hasUnsavedChanges: boolean;
  savedBaselineName: string | null;
  hoverStatus: EditorHoverStatus;
  statusBanner: string | null;
  onChangeEditorTab: (tab: EditorTab) => void;
  onSelectBiome: (biome: TrackBiome) => void;
  onSelectTerrainProfile: (profile: TrackTerrainProfile) => void;
  onChangeTerrainSeed: (seed: number) => void;
  onSelectBarrierMode: (mode: TrackBarrierMode) => void;
  onSelectSceneryType: (type: SceneryItemType) => void;
  onChangeSceneryScale: (scale: number) => void;
  onDeleteLastScenery: () => void;
  onChangeTrackName: (name: string) => void;
  onChangeBlockWidth: (width: RoadWidthOption) => void;
  onApplyWidthToAll: (width: RoadWidthOption) => void;
  onSelectTool: (tool: EditorTool) => void;
  onSelectBlockType: (type: BlockType) => void;
  onMirrorToggle: () => void;
  onToggleContinueMode: () => void;
  onQuickAttachNext: () => void;
  onUndo: () => void;
  onDeleteLast: () => void;
  onCloseLoop: () => void;
  onRotate: () => void;
  onElevationDelta: (delta: number) => void;
  followTerrain: boolean;
  onToggleFollowTerrain: () => void;
  onChangeBarrierOverride: (override: BlockBarrierOverride) => void;
  onResetAllBlockBarriersAuto: () => void;
  onChangeBrushSurface: (surface: SurfaceType) => void;
  onChangeBrushLevel: (level: SurfaceLevel) => void;
  onTogglePaintAppliesSurface: () => void;
  onTogglePaintAppliesWidth: () => void;
  onTogglePaintAppliesBarrier: () => void;
  onZoomDelta: (delta: number) => void;
  onDriveTrack: () => void;
  onReturnToMainMenu: () => void;
  onReturnToProvingGround?: () => void;
  onSaveTrack: () => void;
  onSaveTrackAs: (newName: string) => void;
  onRenameSavedTrack: (id: string, newName: string) => void;
  onLoadTrack: (track: CustomTrack) => void;
  onDeleteSavedTrack: (id: string) => void;
  onNewEmptyTrack: () => void;
  onExportTrack: () => void;
  onImportJsonText: (
    json: string
  ) => { ok: boolean; track?: CustomTrack; error?: string } | void;
  freeDrawSubTool: FreeDrawSubTool;
  freeDrawNodes: FreeDrawNode[];
  freeDrawClosed: boolean;
  freeDrawSelectedNodeId: string | null;
  freeDrawDefaultY: number;
  freeDrawIsTopView: boolean;
  onChangeFreeDrawSubTool: (subTool: FreeDrawSubTool) => void;
  onToggleFreeDrawTopView: () => void;
  onFreeDrawCloseLoop: () => void;
  onFreeDrawUndoNode: () => void;
  onFreeDrawClear: () => void;
  onFreeDrawNodeElevationDelta: (nodeId: string, deltaM: number) => void;
  onFreeDrawResetNodeToGround: (nodeId: string) => void;
  onFreeDrawDefaultElevationDelta: (deltaM: number) => void;
  onFreeDrawDeleteNode: (nodeId: string) => void;
  onFreeDrawGenerateTrack: () => void;
  onOpenRealMapCreator?: () => void;
}

function formatSignedMeters(valueM: number, decimals = 0): string {
  const rounded = Number(valueM.toFixed(decimals));
  if (Object.is(rounded, -0) || Math.abs(rounded) < 1e-6) {
    return `${(0).toFixed(decimals)}m`;
  }
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(decimals)}m`;
}

const GROUP_DEFS: Array<{
  title: string;
  category: 'base' | 'curves' | 'slopes';
}> = [
  { title: 'Base & Rettilinei', category: 'base' },
  { title: 'Curve, Tornanti & Banking', category: 'curves' },
  { title: 'Salite, Discese & Dosso', category: 'slopes' },
];

const SCENERY_GROUP_DEFS: Array<{
  title: string;
  category: 'nature' | 'buildings' | 'terrain';
}> = [
  { title: 'Natura & Alberi', category: 'nature' },
  { title: 'Edifici & Circuito', category: 'buildings' },
  { title: 'Terreno & Acqua', category: 'terrain' },
];

const BLOCK_BARRIER_OPTIONS: Array<{
  id: BlockBarrierOverride;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'auto',
    label: 'Auto (Tracciato)',
    shortLabel: 'Auto',
    description: 'Eredita il tipo di protezione globale della pista',
  },
  {
    id: 'circuit',
    label: 'Pista (Cordoli+Muretto)',
    shortLabel: 'Pista',
    description: 'Cordoli bassi e muretto racing su entrambi i lati',
  },
  {
    id: 'road',
    label: 'Strada (Guardrail)',
    shortLabel: 'Strada',
    description: 'Guardrail su curve e ponti, rettilinei liberi senza cordoli',
  },
  {
    id: 'off',
    label: 'Aperta (No Barriere)',
    shortLabel: 'Aperta',
    description: 'Senza barriere laterali né cordoli',
  },
];

export function TrackEditorPanel({
  track,
  savedTracks,
  editorTab,
  tool,
  blockType,
  sceneryType,
  sceneryScale,
  mirror,
  freeYawDeg,
  freeElevationSteps,
  blockWidthM,
  barrierOverride,
  continueFromLast,
  brushSurface,
  brushLevel,
  paintAppliesSurface,
  paintAppliesWidth,
  paintAppliesBarrier,
  canUndo,
  hasUnsavedChanges,
  savedBaselineName,
  hoverStatus,
  statusBanner,
  onChangeEditorTab,
  onSelectBiome,
  onSelectTerrainProfile,
  onChangeTerrainSeed,
  onSelectBarrierMode,
  onSelectSceneryType,
  onChangeSceneryScale,
  onDeleteLastScenery,
  onChangeTrackName,
  onChangeBlockWidth,
  onApplyWidthToAll,
  onSelectTool,
  onSelectBlockType,
  onMirrorToggle,
  onToggleContinueMode,
  onQuickAttachNext,
  onUndo,
  onDeleteLast,
  onCloseLoop,
  onRotate,
  onElevationDelta,
  followTerrain,
  onToggleFollowTerrain,
  onChangeBarrierOverride,
  onResetAllBlockBarriersAuto,
  onChangeBrushSurface,
  onChangeBrushLevel,
  onTogglePaintAppliesSurface,
  onTogglePaintAppliesWidth,
  onTogglePaintAppliesBarrier,
  onZoomDelta,
  onDriveTrack,
  onReturnToMainMenu,
  onSaveTrack,
  onSaveTrackAs,
  onRenameSavedTrack,
  onLoadTrack,
  onDeleteSavedTrack,
  onNewEmptyTrack,
  onExportTrack,
  onImportJsonText,
  freeDrawSubTool,
  freeDrawNodes,
  freeDrawClosed,
  freeDrawSelectedNodeId,
  freeDrawDefaultY,
  freeDrawIsTopView,
  onChangeFreeDrawSubTool,
  onToggleFreeDrawTopView,
  onFreeDrawCloseLoop,
  onFreeDrawUndoNode,
  onFreeDrawClear,
  onFreeDrawNodeElevationDelta,
  onFreeDrawResetNodeToGround,
  onFreeDrawDefaultElevationDelta,
  onFreeDrawDeleteNode,
  onFreeDrawGenerateTrack,
  onOpenRealMapCreator,
}: TrackEditorPanelProps) {
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [specSheetOpen, setSpecSheetOpen] = useState(true);
  const [saveAsModalOpen, setSaveAsModalOpen] = useState(false);
  const [saveAsDraft, setSaveAsDraft] = useState('');
  const [renamingTrackId, setRenamingTrackId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [aiPromptOpen, setAiPromptOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const trackStats = useMemo(() => computeTrackStats(track), [track]);
  const hasStartBlock = track.blocks.some((b) => b.type === 'start' || Boolean(b.isStart));
  const selectedFreeDrawNodeIdx = freeDrawSelectedNodeId
    ? freeDrawNodes.findIndex((n) => n.id === freeDrawSelectedNodeId)
    : -1;
  const selectedFreeDrawNode =
    selectedFreeDrawNodeIdx >= 0 ? freeDrawNodes[selectedFreeDrawNodeIdx] : null;
  const canGenerateFreeDraw = freeDrawNodes.length >= (freeDrawClosed ? 3 : 2);
  const activeSurfaceCat = SURFACE_CATALOG[brushSurface];
  const openPorts = getOpenTrackPorts(track.blocks);
  const openCount = openPorts.openExits.length + openPorts.openEntries.length;
  const activeEntryInfo = BLOCK_CATALOG[blockType];
  const activeBiome = track.biome ?? 'green_plains';
  const activeTerrainProfile = sanitizeTerrainProfile(track.terrainProfile);
  const activeTerrainSeed = sanitizeTerrainSeed(track.terrainSeed);
  const activeBarrierMode: TrackBarrierMode = track.barrierMode ?? 'circuit';
  const sceneryCount = track.scenery?.length ?? 0;
  const activeScenerySpec = SCENERY_CATALOG[sceneryType];
  const nameChangedFromSaved =
    savedBaselineName !== null && track.name.trim() !== savedBaselineName.trim();

  const openSaveAsModal = () => {
    const base = track.name.trim() || 'Pista Personalizzata';
    setSaveAsDraft(`${base} (Copia)`);
    setSaveAsModalOpen(true);
  };

  const handleSubmitSaveAs = (e: FormEvent) => {
    e.preventDefault();
    const clean = saveAsDraft.trim();
    if (!clean) return;
    onSaveTrackAs(clean);
    setSaveAsModalOpen(false);
  };

  const handleImportTrackText = (rawText: string): JsonImportResult => {
    const res = onImportJsonText(rawText);
    if (res && !res.ok) {
      return {
        ok: false,
        error: res.error || 'Impossibile importare la pista dal testo incollato.',
      };
    }
    return { ok: true, label: res?.track?.name };
  };

  return (
    <>
      {/* Top Action Bar */}
      <div
        data-testid="track-editor-topbar"
        className="fixed top-3 left-3 right-3 z-30 flex flex-wrap items-start justify-between gap-2 pointer-events-none"
      >
        <div className="pointer-events-auto flex flex-col gap-1.5 bg-[#0b0f17]/95 border border-slate-400/25 rounded-xl px-2.5 py-2 shadow-xl max-w-full">
          {/* Row 1: Home, Track Name, Save Status & Primary Drive CTA */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-home"
              title="Torna al Menu Principale"
              onClick={(e) => {
                e.currentTarget.blur();
                onReturnToMainMenu();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-500/40 text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Home className="w-3.5 h-3.5 text-sky-300" />
              <span>Home</span>
            </button>

            <div className="h-4 w-px bg-slate-700/80 mx-0.5 hidden sm:block" />

            <input
              type="text"
              data-testid="input-track-name"
              value={track.name}
              onChange={(e) => onChangeTrackName(e.target.value)}
              maxLength={42}
              placeholder="Nome pista..."
              className="bg-slate-900 border border-slate-600/70 rounded-md px-2.5 py-1 text-xs font-semibold text-white w-44 sm:w-52 focus:outline-none focus:border-sky-400"
            />

            <span
              data-testid="editor-dirty-indicator"
              data-dirty={hasUnsavedChanges ? 'true' : 'false'}
              title={
                hasUnsavedChanges
                  ? 'Ci sono modifiche non ancora salvate rispetto all’ultimo salvataggio'
                  : 'Tutte le modifiche risultano salvate'
              }
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-semibold whitespace-nowrap ${
                hasUnsavedChanges
                  ? 'bg-amber-500/16 border-amber-400/50 text-amber-200'
                  : 'bg-emerald-500/14 border-emerald-400/40 text-emerald-300'
              }`}
            >
              <span>{hasUnsavedChanges ? '● Non salvato' : '✓ Salvato'}</span>
            </span>

            {onOpenRealMapCreator && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-editor-open-real-map"
                title="Apri mappa reale 2D per estrarre un circuito da OpenStreetMap"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenRealMapCreator();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/45 text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <MapIcon className="w-3.5 h-3.5 text-sky-400" />
                <span>Mappa Reale</span>
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-drive-track"
              onClick={(e) => {
                e.currentTarget.blur();
                onDriveTrack();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer whitespace-nowrap shadow ml-auto"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Guida su questa Pista</span>
            </button>
          </div>

          {/* Row 2: Coherent File Actions + AI Prompt */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/90">
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-new-clean-base"
              title="Svuota tutti i blocchi, alberi, edifici, laghi e montagne e riparti su terreno Piatto da zero"
              onClick={(e) => {
                e.currentTarget.blur();
                onNewEmptyTrack();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/14 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-amber-300" />
              <span>Nuova Base Pulita</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-toggle-track-library"
              onClick={(e) => {
                e.currentTarget.blur();
                setLibraryOpen((o) => !o);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                libraryOpen
                  ? 'bg-sky-500 text-slate-950 border-sky-400'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-500/35 text-slate-100'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Apri</span>
            </button>

            <div className="h-4 w-px bg-slate-700/80 mx-0.5 hidden sm:block" />

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-save-track"
              title={
                nameChangedFromSaved
                  ? `Il nome è cambiato rispetto a "${savedBaselineName}": Salva creerà un nuovo file lasciando intatto l'originale`
                  : 'Aggiorna la pista corrente (se il nome cambia crea un nuovo file)'
              }
              onClick={(e) => {
                e.currentTarget.blur();
                onSaveTrack();
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                hasUnsavedChanges
                  ? 'bg-sky-500 hover:bg-sky-400 border-sky-300 text-slate-950 shadow'
                  : 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/50 text-sky-200'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{nameChangedFromSaved ? 'Salva Nuovo' : 'Salva'}</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-save-track-as"
              title="Salva sempre una nuova copia con un altro nome"
              onClick={(e) => {
                e.currentTarget.blur();
                openSaveAsModal();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-500/35 text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <CopyPlus className="w-3.5 h-3.5 text-cyan-300" />
              <span>Salva con Nome</span>
            </button>

            <div className="h-4 w-px bg-slate-700/80 mx-0.5 hidden sm:block" />

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-import-track"
              onClick={(e) => {
                e.currentTarget.blur();
                setImportModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-500/35 text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              <span>Importa</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-export-track"
              onClick={(e) => {
                e.currentTarget.blur();
                onExportTrack();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-500/35 text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span>Esporta</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-ai-prompt"
              title="Genera un prompt pronto per creare una pista reale o inventata con un'AI esterna"
              onClick={(e) => {
                e.currentTarget.blur();
                setAiPromptOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-violet-500/20 hover:bg-violet-500/32 border border-violet-400/55 text-violet-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bot className="w-3.5 h-3.5 text-violet-300" />
              <span>Prompt AI</span>
            </button>
          </div>
        </div>

        {/* Right Status, Zoom Controls & Live Track Spec Sheet */}
        <div className="flex flex-col items-end gap-2 pointer-events-none ml-auto">
          <div className="pointer-events-auto flex items-center gap-1.5 bg-[#0b0f17]/92 border border-slate-400/25 rounded-xl px-2.5 py-1.5 text-[11px] text-slate-200 shadow-xl">
            <span className="font-mono-num text-slate-300">
              Blocchi: <strong className="text-white">{track.blocks.length}</strong>
              {' · '}
              Giunti liberi:{' '}
              <strong className={openCount === 0 ? 'text-emerald-400' : 'text-cyan-300'}>
                {openCount}
              </strong>
              {' · '}
              Paesaggio: <strong className="text-emerald-300">{sceneryCount}</strong>
              {editorTab === 'blocks' && hoverStatus.snappedElevationM !== null
                ? ` · Aggancio ${formatSignedMeters(hoverStatus.snappedElevationM, 1)}`
                : hoverStatus.worldXZ
                  ? ` · (${Math.round(hoverStatus.worldXZ.x)}, ${Math.round(hoverStatus.worldXZ.z)})`
                  : ''}
            </span>
            <div className="h-3.5 w-px bg-slate-700 mx-0.5" />
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-zoom-in"
              onClick={(e) => {
                e.currentTarget.blur();
                onZoomDelta(-45);
              }}
              title="Zoom avanti"
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-zoom-out"
              onClick={(e) => {
                e.currentTarget.blur();
                onZoomDelta(45);
              }}
              title="Zoom indietro"
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-toggle-editor-spec-sheet"
              onClick={(e) => {
                e.currentTarget.blur();
                setSpecSheetOpen((o) => !o);
              }}
              title="Mostra / nascondi Scheda Tecnica Pista dal vivo"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-[10px] font-semibold text-sky-300 cursor-pointer"
            >
              <span>Scheda</span>
              {specSheetOpen ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          </div>

          {specSheetOpen && (
            <div className="pointer-events-auto w-[288px] shadow-2xl">
              <TrackSpecSheet
                stats={trackStats}
                compact
                columns={2}
                testId="editor-track-spec-sheet"
              />
            </div>
          )}
        </div>
      </div>

      {/* Left Modular Construction Palette */}
      <aside
        data-testid="track-editor-palette"
        className="fixed top-[98px] left-3 z-30 w-[306px] max-h-[calc(100vh-140px)] overflow-y-auto bg-[#0b0f17]/95 border border-slate-400/25 rounded-xl p-2 text-slate-100 shadow-2xl flex flex-col gap-2 pointer-events-auto"
      >
        {!hasStartBlock && (
          <div className="px-2 py-1 rounded bg-amber-950/90 border border-amber-400/60 text-[10px] font-semibold text-amber-200">
            {editorTab === 'freedraw'
              ? 'Disegna la curva e premi "Genera Tracciato" per creare pista e Partenza.'
              : editorTab === 'scenery'
                ? 'Step 1: scegli Paesaggio e Terreno, poi passa a Blocchi o Disegno per il tracciato.'
                : 'Aggiungi un blocco Partenza / Traguardo per definire lo spawn!'}
          </div>
        )}

        {statusBanner && (
          <div
            data-testid="editor-status-banner"
            className="px-2 py-1 rounded bg-sky-950/90 border border-sky-400/50 text-[10px] font-semibold text-sky-200"
          >
            {statusBanner}
          </div>
        )}

        {/* Primary Mode Tabs: 1. Paesaggio (Step 1) → 2. Blocchi → 3. Disegno Libero */}
        <div className="grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-lg border border-slate-700/70">
          <button
            type="button"
            tabIndex={-1}
            data-testid="editor-tab-scenery"
            onClick={(e) => {
              e.currentTarget.blur();
              onChangeEditorTab('scenery');
            }}
            className={`py-1.5 px-1 rounded text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
              editorTab === 'scenery'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            1 · Paesaggio
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="editor-tab-blocks"
            onClick={(e) => {
              e.currentTarget.blur();
              onChangeEditorTab('blocks');
            }}
            className={`py-1.5 px-1 rounded text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
              editorTab === 'blocks'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            2 · Blocchi
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="editor-tab-freedraw"
            onClick={(e) => {
              e.currentTarget.blur();
              onChangeEditorTab('freedraw');
            }}
            className={`py-1.5 px-1 rounded text-[10.5px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
              editorTab === 'freedraw'
                ? 'bg-cyan-400 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            3 · Disegno
          </button>
        </div>

        {editorTab === 'freedraw' ? (
          <div data-testid="editor-freedraw-panel" className="flex flex-col gap-2">
            {/* Sub-tool: Penna Vettoriale vs Mano Libera + Vista 2D/3D */}
            <section className="flex flex-col gap-1.5 bg-slate-900/80 border border-cyan-500/35 rounded-lg p-2">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="freedraw-subtool-pen"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onChangeFreeDrawSubTool('pen');
                  }}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded text-[10.5px] font-bold border cursor-pointer transition-colors whitespace-nowrap ${
                    freeDrawSubTool === 'pen'
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5 shrink-0" />
                  <span>Penna Vettoriale</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="freedraw-subtool-freehand"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onChangeFreeDrawSubTool('freehand');
                  }}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded text-[10.5px] font-bold border cursor-pointer transition-colors whitespace-nowrap ${
                    freeDrawSubTool === 'freehand'
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span>Mano Libera</span>
                </button>
              </div>

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-freedraw-topview"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleFreeDrawTopView();
                }}
                className={`flex items-center justify-between px-2 py-1 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                  freeDrawIsTopView
                    ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                    : 'bg-slate-800 border-slate-600/60 text-slate-200 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-sky-300" />
                  <span>{freeDrawIsTopView ? 'Vista 2D Dall’Alto (Attiva)' : 'Vista 3D Prospettica'}</span>
                </span>
                <span className="text-[9.5px] text-sky-300">
                  {freeDrawIsTopView ? 'Passa a 3D' : 'Torna 2D'}
                </span>
              </button>

              <p className="text-[10px] text-slate-300 leading-snug">
                {freeDrawSubTool === 'pen'
                  ? 'Clicca sul terreno per posare nodi. Trascina un nodo per curvare la pista o clicca per regolarne la quota Y.'
                  : 'Tieni premuto il tasto sinistro e traccia il circuito. Al rilascio la curva viene lisciata e resa modificabile.'}
              </p>
            </section>

            {/* Spline Nodes, Closure & Elevation Y */}
            <section className="flex flex-col gap-1.5 bg-slate-900/75 border border-slate-700/60 rounded-lg p-2">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-slate-300 shrink-0">
                  Tracciato
                </span>
                <span className="font-mono-num font-bold text-cyan-300 text-right truncate">
                  Nodi: {freeDrawNodes.length} ·{' '}
                  {freeDrawClosed && freeDrawNodes.length >= 3 ? 'Anello Chiuso' : 'Aperto'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-freedraw-close-loop"
                  disabled={freeDrawNodes.length < 3 || freeDrawClosed}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onFreeDrawCloseLoop();
                  }}
                  className="flex items-center justify-center gap-1 py-1 px-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 disabled:bg-slate-900 disabled:text-slate-500 disabled:border-slate-800 disabled:cursor-not-allowed border border-emerald-400/60 text-[10px] font-bold text-emerald-200 cursor-pointer whitespace-nowrap"
                >
                  <CornerUpLeft className="w-3 h-3 shrink-0" />
                  <span>Chiudi Anello</span>
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-freedraw-undo-node"
                  disabled={freeDrawNodes.length === 0}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onFreeDrawUndoNode();
                  }}
                  className="flex items-center justify-center gap-1 py-1 px-1 rounded bg-slate-800 hover:bg-slate-700 disabled:bg-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-slate-600/50 text-[10px] font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <Undo2 className="w-3 h-3 shrink-0 text-sky-400" />
                  <span>Annulla</span>
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-freedraw-clear"
                  disabled={freeDrawNodes.length === 0}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onFreeDrawClear();
                  }}
                  className="flex items-center justify-center gap-1 py-1 px-1 rounded bg-slate-800 hover:bg-rose-950 disabled:bg-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-slate-600/50 text-[10px] font-semibold text-rose-300 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3 h-3 shrink-0" />
                  <span>Svuota</span>
                </button>
              </div>

              {/* Quota Strada: Segui Paesaggio vs Piana + Selected Node Elevation Y */}
              <div className="pt-1.5 border-t border-slate-700/60 flex flex-col gap-1.5">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-follow-terrain-toggle"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleFollowTerrain();
                  }}
                  className={`flex items-center justify-between px-2 py-1 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                    followTerrain
                      ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                      : 'bg-slate-800 border-slate-600/60 text-slate-300 hover:text-white'
                  }`}
                >
                  <span>Quota Strada:</span>
                  <span className="font-mono-num">
                    {followTerrain ? 'Segui Paesaggio' : 'Piana (Fissa)'}
                  </span>
                </button>
                <p className="text-[9.5px] text-slate-400 leading-snug">
                  {followTerrain
                    ? 'I nodi seguono valli e colline con transizioni dolci (~20m). Alza un nodo oltre il terreno per creare un ponte con piloni.'
                    : 'I nodi mantengono una quota Y assoluta fissa (utile per ponti dritti o piani).'}
                </p>

                {selectedFreeDrawNode ? (
                  <div className="flex flex-col gap-1 bg-amber-950/30 border border-amber-400/40 rounded-md p-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold text-amber-200">
                        Nodo #{selectedFreeDrawNodeIdx + 1}
                        {selectedFreeDrawNode.manualY ? ' · Ponte/Manuale' : ''}
                      </span>
                      <span className="font-mono-num text-[9.5px] text-slate-300">
                        ({Math.round(selectedFreeDrawNode.x)}, {Math.round(selectedFreeDrawNode.z)})
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] text-slate-200 font-semibold">
                        Quota (Y):
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          tabIndex={-1}
                          data-testid="freedraw-node-elev-down"
                          disabled={selectedFreeDrawNode.y <= MIN_TRACK_ELEVATION_M}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onFreeDrawNodeElevationDelta(selectedFreeDrawNode.id, -2);
                          }}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <span
                          data-testid="freedraw-node-elev-value"
                          className="font-mono-num text-[11px] font-bold text-amber-300 min-w-[46px] text-center"
                        >
                          {formatSignedMeters(selectedFreeDrawNode.y)}
                        </span>
                        <button
                          type="button"
                          tabIndex={-1}
                          data-testid="freedraw-node-elev-up"
                          disabled={selectedFreeDrawNode.y >= MAX_TRACK_ELEVATION_M}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onFreeDrawNodeElevationDelta(selectedFreeDrawNode.id, 2);
                          }}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          tabIndex={-1}
                          data-testid="btn-freedraw-delete-node"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onFreeDrawDeleteNode(selectedFreeDrawNode.id);
                          }}
                          title="Elimina questo nodo"
                          className="p-1 rounded bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-rose-200 cursor-pointer ml-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    {followTerrain && selectedFreeDrawNode.manualY && (
                      <button
                        type="button"
                        tabIndex={-1}
                        data-testid="btn-freedraw-reset-node-ground"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onFreeDrawResetNodeToGround(selectedFreeDrawNode.id);
                        }}
                        className="mt-0.5 py-1 px-2 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/50 text-[9.5px] font-semibold text-emerald-200 cursor-pointer"
                      >
                        Riporta nodo sul terreno naturale
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-1 text-[10px] text-slate-300">
                    <span>
                      {followTerrain ? 'Offset sopra terreno (Y):' : 'Quota base nuovi nodi (Y):'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        tabIndex={-1}
                        data-testid="freedraw-default-elev-down"
                        disabled={freeDrawDefaultY <= MIN_TRACK_ELEVATION_M}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onFreeDrawDefaultElevationDelta(-2);
                        }}
                        className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <span
                        data-testid="freedraw-default-elev-value"
                        className="font-mono-num text-[11px] font-bold text-cyan-300 min-w-[44px] text-center"
                      >
                        {formatSignedMeters(freeDrawDefaultY)}
                      </span>
                      <button
                        type="button"
                        tabIndex={-1}
                        data-testid="freedraw-default-elev-up"
                        disabled={freeDrawDefaultY >= MAX_TRACK_ELEVATION_M}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onFreeDrawDefaultElevationDelta(2);
                        }}
                        className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Initial Width, Surface & Barrier Style for Generated Segments */}
            <section className="flex flex-col gap-1.5 bg-slate-900/75 border border-slate-700/60 rounded-lg p-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Parametri Iniziali Segmenti
              </span>

              <div className="grid grid-cols-3 gap-1">
                {ROAD_WIDTH_OPTIONS.map((opt) => {
                  const active = blockWidthM === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      tabIndex={-1}
                      data-testid={`freedraw-width-${opt.value}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onChangeBlockWidth(opt.value);
                      }}
                      className={`py-1 px-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1">
                {BLOCK_BARRIER_OPTIONS.map((opt) => {
                  const active = barrierOverride === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      tabIndex={-1}
                      data-testid={`freedraw-barrier-${opt.id}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onChangeBarrierOverride(opt.id);
                      }}
                      className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors text-left ${
                        active
                          ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-1 pt-0.5">
                {SURFACE_ORDER.map((sType) => {
                  const cat = SURFACE_CATALOG[sType];
                  const active = brushSurface === sType;
                  return (
                    <button
                      key={sType}
                      type="button"
                      tabIndex={-1}
                      data-testid={`freedraw-surface-${sType}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onChangeBrushSurface(sType);
                      }}
                      className={`flex items-center gap-2 px-2 py-1 rounded text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-slate-700 border-sky-400 text-white'
                          : 'bg-slate-800/75 border-slate-700/60 text-slate-300 hover:text-white'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: cat.accentHex }}
                      />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-1">
                {([1, 2, 3] as SurfaceLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    tabIndex={-1}
                    data-testid={`freedraw-level-${lvl}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onChangeBrushLevel(lvl);
                    }}
                    className={`py-1 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                      brushLevel === lvl
                        ? 'bg-sky-500 text-slate-950 border-sky-400'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    Livello {lvl}
                  </button>
                ))}
              </div>
            </section>

            {/* Primary CTA: Genera Tracciato */}
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-freedraw-generate"
              disabled={!canGenerateFreeDraw}
              onClick={(e) => {
                e.currentTarget.blur();
                onFreeDrawGenerateTrack();
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-slate-950 text-xs font-bold shadow-lg cursor-pointer transition-colors"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>Genera Tracciato ({freeDrawNodes.length} nodi)</span>
            </button>
            <p className="text-[9.5px] text-slate-400 leading-snug px-0.5">
              Converte la curva in segmenti liberi continui modificabili singolarmente con il Pennello.
            </p>
          </div>
        ) : editorTab === 'scenery' ? (
          <>
            {/* Biome / World Scenario Selector */}
            <section className="flex flex-col gap-1.5 bg-slate-900/75 border border-emerald-500/30 rounded-lg p-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  Bioma di Sfondo
                </span>
                <span className="text-[10px] font-semibold text-emerald-300">
                  {BIOME_CATALOG[activeBiome].shortLabel}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {BIOME_ORDER.map((bId) => {
                  const bInfo = BIOME_CATALOG[bId];
                  const active = activeBiome === bId;
                  return (
                    <button
                      key={bId}
                      type="button"
                      tabIndex={-1}
                      data-testid={`biome-btn-${bId}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectBiome(bId);
                      }}
                      title={bInfo.description}
                      className={`px-2 py-1.5 rounded text-left text-[10px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-500/25 border-emerald-400 text-white'
                          : 'bg-slate-800/85 border-slate-700/60 text-slate-300 hover:text-white'
                      }`}
                    >
                      {bInfo.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-slate-400 leading-snug">
                {BIOME_CATALOG[activeBiome].description}
              </p>
            </section>

            {/* Procedural Solid Undulating Terrain Profile & Seed */}
            <section className="flex flex-col gap-1.5 bg-slate-900/75 border border-sky-500/35 rounded-lg p-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  Profilo Terreno
                </span>
                <span className="font-mono-num text-[10px] font-semibold text-sky-300">
                  {TRACK_TERRAIN_PROFILE_CATALOG[activeTerrainProfile].maxAmplitudeM > 0
                    ? `±${TRACK_TERRAIN_PROFILE_CATALOG[activeTerrainProfile].maxAmplitudeM}m`
                    : '0m'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {TRACK_TERRAIN_PROFILE_ORDER.map((pId) => {
                  const pInfo = TRACK_TERRAIN_PROFILE_CATALOG[pId];
                  const active = activeTerrainProfile === pId;
                  const ampText = pInfo.maxAmplitudeM > 0 ? `±${pInfo.maxAmplitudeM}m` : '0m';
                  return (
                    <button
                      key={pId}
                      type="button"
                      tabIndex={-1}
                      data-testid={`terrain-profile-${pId}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectTerrainProfile(pId);
                      }}
                      title={pInfo.description}
                      className={`px-2 py-1.5 rounded text-left text-[10px] font-bold border transition-colors cursor-pointer flex items-center justify-between gap-1 ${
                        active
                          ? 'bg-sky-500/25 border-sky-400 text-white'
                          : 'bg-slate-800/85 border-slate-700/60 text-slate-300 hover:text-white'
                      }`}
                    >
                      <span className="truncate">{pInfo.shortLabel}</span>
                      <span className="font-mono-num text-[9px] text-sky-300 shrink-0">
                        {ampText}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-700/50">
                <span className="text-[10px] font-semibold text-slate-300 whitespace-nowrap">
                  Variazione / Seed:{' '}
                  <strong data-testid="terrain-seed-value" className="font-mono-num text-sky-300">
                    {activeTerrainSeed}
                  </strong>
                </span>
                <input
                  type="range"
                  data-testid="slider-terrain-seed"
                  min={1}
                  max={100}
                  step={1}
                  value={activeTerrainSeed}
                  onChange={(e) => onChangeTerrainSeed(parseInt(e.target.value, 10))}
                  className="flex-1 accent-sky-400 h-1.5 cursor-pointer"
                />
              </div>

              <p className="text-[9.5px] text-slate-400 leading-snug">
                {TRACK_TERRAIN_PROFILE_CATALOG[activeTerrainProfile].description}
              </p>
            </section>

            {/* Scenery Place / Erase & Transform */}
            <section className="flex flex-col gap-1.5 bg-slate-900/75 border border-slate-700/60 rounded-lg p-2">
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="scenery-tool-place"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectTool('place');
                  }}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                    tool !== 'erase'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <Hammer className="w-3.5 h-3.5" />
                  <span>Piazza Oggetto</span>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="scenery-tool-erase"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectTool('erase');
                  }}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                    tool === 'erase'
                      ? 'bg-rose-500 text-white'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Gomma</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-scenery-rotate"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRotate();
                  }}
                  className="flex items-center justify-center gap-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-[10px] font-semibold cursor-pointer"
                >
                  <RotateCw className="w-3 h-3 text-emerald-400" />
                  <span>Ruota [R]: {freeYawDeg}°</span>
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-scenery-undo"
                  disabled={!canUndo}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUndo();
                  }}
                  className="flex items-center justify-center gap-1 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:bg-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-slate-600/50 text-[10px] font-semibold text-slate-200 cursor-pointer"
                >
                  <Undo2 className="w-3 h-3 text-sky-400" />
                  <span>Annulla [Z]</span>
                </button>
              </div>

              <div className="flex flex-col gap-1.5 pt-0.5 border-t border-slate-700/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-slate-300">
                    {sceneryType === 'hill_gentle' || sceneryType === 'mountain_rock'
                      ? 'Dimensione / Scala:'
                      : 'Scala:'}{' '}
                    <strong
                      data-testid="scenery-scale-value"
                      className="font-mono-num text-emerald-300"
                    >
                      {sceneryScale.toFixed(1)}×
                    </strong>
                  </span>
                  <input
                    type="range"
                    data-testid="slider-scenery-scale"
                    min={activeScenerySpec.minScale}
                    max={activeScenerySpec.maxScale}
                    step={0.1}
                    value={Math.max(
                      activeScenerySpec.minScale,
                      Math.min(activeScenerySpec.maxScale, sceneryScale)
                    )}
                    onChange={(e) => onChangeSceneryScale(parseFloat(e.target.value))}
                    className="flex-1 accent-emerald-400 h-1.5 cursor-pointer"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="btn-scenery-delete-last"
                    disabled={sceneryCount === 0}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onDeleteLastScenery();
                    }}
                    title="Rimuovi ultimo oggetto paesaggio"
                    className="px-1.5 py-1 rounded bg-slate-800 hover:bg-rose-950 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-600/50 text-[10px] text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                {(sceneryType === 'hill_gentle' || sceneryType === 'mountain_rock') && (() => {
                  const clampedScale = Math.max(
                    activeScenerySpec.minScale,
                    Math.min(activeScenerySpec.maxScale, sceneryScale)
                  );
                  const dims = getReliefDimensions(sceneryType, clampedScale);
                  const diamX = Math.round(dims.rx * 2);
                  const diamZ = Math.round(dims.rz * 2);
                  const heightM = Math.round(dims.maxH);
                  return (
                    <div
                      data-testid="relief-scale-presets"
                      className="flex flex-col gap-1 bg-slate-950/65 border border-emerald-500/30 rounded-md p-1.5"
                    >
                      <div className="flex items-center justify-between text-[9.5px] text-slate-300">
                        <span>Scala rapida</span>
                        <span
                          data-testid="relief-dimensions-readout"
                          className="font-mono-num text-emerald-300 font-semibold"
                        >
                          Ø ~{diamX}×{diamZ}m · H {heightM}m
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {[1, 2, 3, 4, 5].map((presetScale) => {
                          const isCurrent = Math.abs(clampedScale - presetScale) < 0.06;
                          return (
                            <button
                              key={presetScale}
                              type="button"
                              tabIndex={-1}
                              data-testid={`btn-relief-scale-${presetScale}x`}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onChangeSceneryScale(presetScale);
                              }}
                              className={`py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                              }`}
                            >
                              {presetScale}×
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </section>

            {/* Categorized Scenery Catalog */}
            <section className="flex flex-col gap-1.5 bg-slate-900/70 border border-slate-700/50 rounded-lg p-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Oggetti Piazzabili (Fuori Pista)
              </span>
              {SCENERY_GROUP_DEFS.map((grp) => (
                <div key={grp.category} className="flex flex-col gap-1">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    {grp.title}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {SCENERY_ORDER.filter(
                      (t) => SCENERY_CATALOG[t].category === grp.category
                    ).map((sType) => {
                      const info = SCENERY_CATALOG[sType];
                      const active = tool !== 'erase' && sceneryType === sType;
                      return (
                        <button
                          key={sType}
                          type="button"
                          tabIndex={-1}
                          data-testid={`scenery-btn-${sType}`}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onSelectTool('place');
                            onSelectSceneryType(sType);
                          }}
                          title={info.description}
                          className={`px-2 py-1 rounded text-left text-[10px] font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-500/25 border-emerald-400 text-white'
                              : 'bg-slate-800/80 border-slate-700/60 text-slate-300 hover:text-white'
                          }`}
                        >
                          {info.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-700/50 leading-snug">
                {activeScenerySpec.description}
              </p>
            </section>

            {/* Quick Step 1 -> Step 2 workflow button */}
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-landscape-next-blocks"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onChangeEditorTab('blocks');
                }}
                className="flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[10.5px] font-bold cursor-pointer transition-colors"
              >
                <span>2 · Blocchi</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-landscape-next-freedraw"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onChangeEditorTab('freedraw');
                }}
                className="flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/55 text-cyan-100 text-[10.5px] font-bold cursor-pointer transition-colors"
              >
                <span>3 · Disegno</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <>
        {/* Tool Mode Selector */}
        <section className="grid grid-cols-3 gap-1 bg-slate-900/90 p-1 rounded-lg border border-slate-700/60">
          <button
            type="button"
            tabIndex={-1}
            data-testid="tool-place"
            onClick={(e) => {
              e.currentTarget.blur();
              onSelectTool('place');
            }}
            className={`flex flex-col items-center gap-0.5 py-1.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
              tool === 'place'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>Piazza</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="tool-paint"
            onClick={(e) => {
              e.currentTarget.blur();
              onSelectTool('paint');
            }}
            className={`flex flex-col items-center gap-0.5 py-1.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
              tool === 'paint'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            <span>Pennello</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="tool-erase"
            onClick={(e) => {
              e.currentTarget.blur();
              onSelectTool('erase');
            }}
            className={`flex flex-col items-center gap-0.5 py-1.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
              tool === 'erase'
                ? 'bg-rose-500 text-white'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>Gomma</span>
          </button>
        </section>

        {tool === 'paint' ? (
          /* DEDICATED BRUSH (PENNELLO) PANEL */
          <div
            data-testid="editor-brush-panel"
            className="flex flex-col gap-2 rounded-lg border border-sky-400/45 bg-sky-950/20 p-2"
          >
            <div className="flex items-center justify-between gap-1.5 border-b border-sky-400/25 pb-1.5">
              <div className="flex items-center gap-1.5">
                <Paintbrush className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-200">
                  Scheda Pennello
                </span>
              </div>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-editor-undo"
                disabled={!canUndo}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onUndo();
                }}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:bg-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-slate-600/50 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                <Undo2 className="w-3 h-3 text-sky-400" />
                <span>Annulla [Z]</span>
              </button>
            </div>

            <p className="text-[10px] text-sky-100/85 leading-snug">
              Attiva quali proprietà modificare e clicca direttamente su un blocco esistente in pista.
            </p>

            {!paintAppliesSurface && !paintAppliesWidth && !paintAppliesBarrier && (
              <div className="px-2 py-1 rounded bg-amber-950/80 border border-amber-400/50 text-[10px] font-semibold text-amber-200">
                Seleziona almeno 1 proprietà da pennellare qui sotto.
              </div>
            )}

            {/* 1. Surface & Grip Level */}
            <section className="flex flex-col gap-1.5 bg-slate-900/85 border border-slate-700/60 rounded-lg p-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-200">
                  Superficie &amp; Livello
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-toggle-paint-surface"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePaintAppliesSurface();
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                    paintAppliesSurface
                      ? 'bg-sky-500 text-slate-950 border-sky-300'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  Pennella: {paintAppliesSurface ? 'SI' : 'NO'}
                </button>
              </div>

              <div className={`flex flex-col gap-1.5 ${paintAppliesSurface ? '' : 'opacity-55'}`}>
                <div className="grid grid-cols-1 gap-1">
                  {SURFACE_ORDER.map((sType) => {
                    const cat = SURFACE_CATALOG[sType];
                    const active = brushSurface === sType;
                    return (
                      <button
                        key={sType}
                        type="button"
                        tabIndex={-1}
                        data-testid={`brush-surface-${sType}`}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onChangeBrushSurface(sType);
                        }}
                        className={`flex items-center justify-between gap-2 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-slate-700 border-sky-400 text-white'
                            : 'bg-slate-800/75 border-slate-700/60 text-slate-300 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: cat.accentHex }}
                          />
                          <span>{cat.label}</span>
                        </span>
                        {active && <span className="text-[9px] text-sky-300">Attivo</span>}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {([1, 2, 3] as SurfaceLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      tabIndex={-1}
                      data-testid={`brush-level-${lvl}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onChangeBrushLevel(lvl);
                      }}
                      className={`py-1 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                        brushLevel === lvl
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      Livello {lvl}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* 2. Road Width */}
            <section className="flex flex-col gap-1.5 bg-slate-900/85 border border-slate-700/60 rounded-lg p-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-200">
                  Larghezza Carreggiata
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-toggle-paint-width"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePaintAppliesWidth();
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                    paintAppliesWidth
                      ? 'bg-sky-500 text-slate-950 border-sky-300'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  Pennella: {paintAppliesWidth ? 'SI' : 'NO'}
                </button>
              </div>

              <div className={`grid grid-cols-3 gap-1 ${paintAppliesWidth ? '' : 'opacity-55'}`}>
                {ROAD_WIDTH_OPTIONS.map((opt) => {
                  const active = blockWidthM === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      tabIndex={-1}
                      data-testid={`road-width-${opt.value}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onChangeBlockWidth(opt.value);
                      }}
                      className={`py-1 px-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-apply-width-all"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onApplyWidthToAll(blockWidthM);
                }}
                className="py-1 px-2 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[10px] font-semibold text-sky-300 cursor-pointer"
              >
                Applica {blockWidthM}m a tutta la pista
              </button>
            </section>

            {/* 3. Road Type & Block Barriers */}
            <section className="flex flex-col gap-1.5 bg-slate-900/85 border border-slate-700/60 rounded-lg p-2">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-200">
                  <Shield className="w-3 h-3 text-amber-400" />
                  <span>Tipo Strada &amp; Barriere</span>
                </span>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-toggle-paint-barrier"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePaintAppliesBarrier();
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                    paintAppliesBarrier
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                  }`}
                >
                  Pennella: {paintAppliesBarrier ? 'SI' : 'NO'}
                </button>
              </div>

              <div className={`grid grid-cols-2 gap-1 ${paintAppliesBarrier ? '' : 'opacity-55'}`}>
                {BLOCK_BARRIER_OPTIONS.map((opt) => {
                  const active = barrierOverride === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      tabIndex={-1}
                      data-testid={`block-barrier-${opt.id}`}
                      title={opt.description}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onChangeBarrierOverride(opt.id);
                      }}
                      className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors text-left ${
                        active
                          ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-barrier-reset-auto"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResetAllBlockBarriersAuto();
                }}
                className="py-1 px-2 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[10px] font-semibold text-slate-300 cursor-pointer"
              >
                Reimposta tutti i blocchi su Auto
              </button>
            </section>
          </div>
        ) : (
          <>
        {/* Magnetic Port Actions & Rapid Build Controls */}
        <section className="flex flex-col gap-1.5 bg-slate-900/75 border border-cyan-500/30 rounded-lg p-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-toggle-continue-mode"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleContinueMode();
              }}
              className={`flex-1 flex items-center justify-center gap-1 py-1 px-1.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                continueFromLast
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                  : 'bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              <Link2 className="w-3 h-3" />
              <span>Continua da ultimo: {continueFromLast ? 'ON' : 'OFF'}</span>
            </button>

            {tool === 'place' &&
              continueFromLast &&
              (openPorts.openExits.length > 0 || track.blocks.length === 0) && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-quick-attach"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onQuickAttachNext();
                }}
                title="Aggancia subito il blocco selezionato all'ultimo giunto aperto [Invio]"
                className="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-bold cursor-pointer shrink-0"
              >
                + Aggancia
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-mirror"
              onClick={(e) => {
                e.currentTarget.blur();
                onMirrorToggle();
              }}
              className={`flex items-center justify-center gap-1 py-1 rounded text-[10px] font-semibold border cursor-pointer transition-colors ${
                mirror
                  ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              <FlipHorizontal2 className="w-3 h-3" />
              <span>
                {activeEntryInfo.mirrorable
                  ? `Specchia [F]: ${mirror ? 'SX' : 'DX'}`
                  : `Specchia [F]`}
              </span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-undo"
              disabled={!canUndo}
              onClick={(e) => {
                e.currentTarget.blur();
                onUndo();
              }}
              className="flex items-center justify-center gap-1 px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:bg-slate-900 disabled:border-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed border border-slate-600/50 text-[10px] font-semibold text-slate-200 cursor-pointer whitespace-nowrap overflow-hidden"
            >
              <Undo2 className="w-3 h-3 shrink-0 text-sky-400" />
              <span>Annulla [Z]</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-delete-last"
              disabled={track.blocks.length === 0}
              onClick={(e) => {
                e.currentTarget.blur();
                onDeleteLast();
              }}
              className="flex items-center justify-center gap-1 px-1.5 py-1 rounded bg-slate-800 hover:bg-rose-950 disabled:bg-slate-900 disabled:border-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed border border-slate-600/50 text-[10px] font-semibold text-rose-300 cursor-pointer whitespace-nowrap overflow-hidden"
            >
              <Trash2 className="w-3 h-3 shrink-0" />
              <span>Elimina ultimo</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-close-loop"
              disabled={track.blocks.length < 2 || openPorts.openExits.length === 0}
              onClick={(e) => {
                e.currentTarget.blur();
                onCloseLoop();
              }}
              className="flex items-center justify-center gap-1 px-1.5 py-1 rounded bg-sky-500/25 hover:bg-sky-500/40 disabled:bg-slate-900 disabled:border-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed border border-sky-400/60 text-[10px] font-bold text-sky-100 cursor-pointer whitespace-nowrap overflow-hidden"
            >
              <CornerUpLeft className="w-3 h-3 shrink-0" />
              <span>Chiudi Circuito</span>
            </button>
          </div>
        </section>

        {/* Rotation, Free Elevation, Follow Terrain, Per-Block Road Type/Barriers & Width */}
        <section className="flex flex-col gap-1.5 bg-slate-900/70 border border-slate-700/50 rounded-lg p-2">
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-editor-rotate"
              onClick={(e) => {
                e.currentTarget.blur();
                onRotate();
              }}
              title="Ruota orientamento libero (quando non agganciato ad un giunto)"
              className="flex-1 flex items-center justify-center gap-1 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-[10px] font-semibold cursor-pointer"
            >
              <RotateCw className="w-3 h-3 text-sky-400" />
              <span>Ruota [R]: {freeYawDeg}°</span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-elev-down"
                disabled={freeElevationSteps * ELEVATION_STEP_M <= MIN_TRACK_ELEVATION_M}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onElevationDelta(-1);
                }}
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
              <span
                data-testid="editor-elevation-value"
                title="Quota libera [Q/E]; con aggancio magnetico si eredita automaticamente"
                className="font-mono-num text-[11px] font-bold text-sky-300 min-w-[42px] text-center"
              >
                {formatSignedMeters(freeElevationSteps * ELEVATION_STEP_M)}
              </span>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-elev-up"
                disabled={freeElevationSteps * ELEVATION_STEP_M >= MAX_TRACK_ELEVATION_M}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onElevationDelta(1);
                }}
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
            </div>
          </div>

          <button
            type="button"
            tabIndex={-1}
            data-testid="btn-follow-terrain-toggle"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleFollowTerrain();
            }}
            className={`flex items-center justify-between px-2 py-1 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
              followTerrain
                ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                : 'bg-slate-800 border-slate-600/60 text-slate-300 hover:text-white'
            }`}
          >
            <span>Quota Strada (Libera):</span>
            <span className="font-mono-num">
              {followTerrain ? 'Segui Paesaggio' : 'Piana (Fissa)'}
            </span>
          </button>

          <div className="flex flex-col gap-1 pt-1 border-t border-slate-700/50">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                <Shield className="w-3 h-3 text-amber-400" />
                <span>Protezione Tracciato</span>
              </span>
              <span className="text-[10px] font-semibold text-amber-300">
                {BARRIER_MODE_CATALOG[activeBarrierMode].shortLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {BARRIER_MODE_ORDER.map((modeId) => {
                const info = BARRIER_MODE_CATALOG[modeId];
                const active = activeBarrierMode === modeId;
                return (
                  <button
                    key={modeId}
                    type="button"
                    tabIndex={-1}
                    data-testid={`barrier-mode-${modeId}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectBarrierMode(modeId);
                    }}
                    title={info.description}
                    className={`py-1 px-1.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                    }`}
                  >
                    {info.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[9.5px] text-slate-400 leading-snug">
              {BARRIER_MODE_CATALOG[activeBarrierMode].description}
            </p>

            <div className="flex items-center justify-between pt-0.5">
              <span className="text-[9.5px] font-semibold text-slate-300">
                Tipo Strada &amp; Barriere Blocco:
              </span>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-barrier-reset-auto"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResetAllBlockBarriersAuto();
                }}
                title="Reimposta tutti i blocchi su Automatico"
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[9px] font-semibold text-slate-300 cursor-pointer"
              >
                Tutti: Auto
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {BLOCK_BARRIER_OPTIONS.map((opt) => {
                const active = barrierOverride === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    tabIndex={-1}
                    data-testid={`block-barrier-${opt.id}`}
                    title={opt.description}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onChangeBarrierOverride(opt.id);
                    }}
                    className={`py-1 px-1.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors text-left ${
                      active
                        ? 'bg-sky-500/25 border-sky-400 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1 pt-0.5 border-t border-slate-700/50">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Larghezza Blocco
              </span>
              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-apply-width-all"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onApplyWidthToAll(blockWidthM);
                }}
                title="Imposta questa larghezza su tutta la pista"
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[9px] font-semibold text-sky-300 cursor-pointer"
              >
                Applica a tutti
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {ROAD_WIDTH_OPTIONS.map((opt) => {
                const active = blockWidthM === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    tabIndex={-1}
                    data-testid={`road-width-${opt.value}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onChangeBlockWidth(opt.value);
                    }}
                    className={`py-1 px-1 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500 text-slate-950 border-sky-400'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Grouped Modular Block Catalog */}
        <section className="flex flex-col gap-1.5 bg-slate-900/70 border border-slate-700/50 rounded-lg p-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
            Catalogo Pezzi (Aggancio Magnetico)
          </span>
          {GROUP_DEFS.map((grp) => (
            <div key={grp.category} className="flex flex-col gap-1">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                {grp.title}
              </span>
              <div className="grid grid-cols-2 gap-1">
                {MANUAL_BLOCK_ORDER.filter(
                  (t) => BLOCK_CATALOG[t].category === grp.category
                ).map((bType) => {
                  const info = BLOCK_CATALOG[bType];
                  const active = tool === 'place' && blockType === bType;
                  return (
                    <button
                      key={bType}
                      type="button"
                      tabIndex={-1}
                      data-testid={`block-btn-${bType}`}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectTool('place');
                        onSelectBlockType(bType);
                      }}
                      title={info.description}
                      className={`px-2 py-1 rounded text-left text-[10px] font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-500/25 border-sky-400 text-white'
                          : 'bg-slate-800/80 border-slate-700/60 text-slate-300 hover:text-white'
                      }`}
                    >
                      {info.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        {/* Per-Block Surface & Grip Level for New Blocks */}
        <section className="flex flex-col gap-1.5 bg-slate-900/70 border border-slate-700/50 rounded-lg p-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Superficie Blocco
            </span>
            <span className="text-[10px] text-sky-300 font-semibold">
              {activeSurfaceCat.label}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-1">
            {SURFACE_ORDER.map((sType) => {
              const cat = SURFACE_CATALOG[sType];
              const active = brushSurface === sType;
              return (
                <button
                  key={sType}
                  type="button"
                  tabIndex={-1}
                  data-testid={`brush-surface-${sType}`}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onChangeBrushSurface(sType);
                  }}
                  className={`flex items-center gap-2 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
                    active
                      ? 'bg-slate-700 border-sky-400 text-white'
                      : 'bg-slate-800/75 border-slate-700/60 text-slate-300 hover:text-white'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: cat.accentHex }}
                  />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-1 pt-0.5">
            {([1, 2, 3] as SurfaceLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                tabIndex={-1}
                data-testid={`brush-level-${lvl}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onChangeBrushLevel(lvl);
                }}
                className={`py-1 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                  brushLevel === lvl
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                Livello {lvl}
              </button>
            ))}
          </div>
        </section>
          </>
        )}
        </>
        )}
      </aside>

      {/* Preset & Saved Tracks Modal Drawer */}
      {libraryOpen && (
        <div
          data-testid="track-library-drawer"
          className="fixed top-[98px] left-[320px] z-40 w-[330px] max-h-[calc(100vh-140px)] overflow-y-auto bg-[#0b0f17]/95 border border-slate-400/30 rounded-xl p-3 text-slate-100 shadow-2xl flex flex-col gap-2.5 pointer-events-auto"
        >
          <div className="flex items-center justify-between border-b border-slate-700/60 pb-1.5">
            <h3 className="font-display text-sm font-bold text-white">
              Piste & Circuiti Preset
            </h3>
            <button
              type="button"
              tabIndex={-1}
              data-testid="btn-new-empty-track"
              onClick={(e) => {
                e.currentTarget.blur();
                onNewEmptyTrack();
                setLibraryOpen(false);
              }}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-semibold text-sky-300 cursor-pointer"
            >
              <span>+ Nuova Base Pulita</span>
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Circuiti di Esempio
            </span>
            {BUILTIN_TRACKS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                tabIndex={-1}
                data-testid={`load-preset-${preset.id}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onLoadTrack(preset);
                  setLibraryOpen(false);
                }}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-left text-xs cursor-pointer"
              >
                <span className="font-semibold text-white">{preset.name}</span>
                <span className="font-mono-num text-[10px] text-sky-300">
                  {preset.blocks.length} blocchi
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Salvate nel Browser ({savedTracks.length})
            </span>
            {savedTracks.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-1">
                Nessuna pista salvata. Usa "Salva" per memorizzarla qui.
              </p>
            ) : (
              savedTracks.map((saved) => {
                const isRenaming = renamingTrackId === saved.id;
                const savedStats = computeTrackStats(saved);
                return (
                  <div key={saved.id} className="flex items-center gap-1">
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const clean = renameDraft.trim();
                          if (!clean) return;
                          onRenameSavedTrack(saved.id, clean);
                          setRenamingTrackId(null);
                        }}
                        className="flex-1 flex items-center gap-1"
                      >
                        <input
                          type="text"
                          data-testid={`input-rename-saved-${saved.id}`}
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          maxLength={42}
                          autoFocus
                          className="flex-1 min-w-0 bg-slate-950 border border-sky-400 rounded-md px-2 py-1 text-xs font-semibold text-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          data-testid={`confirm-rename-saved-${saved.id}`}
                          title="Conferma nuovo nome"
                          className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingTrackId(null)}
                          title="Annulla"
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          tabIndex={-1}
                          data-testid={`load-saved-${saved.id}`}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onLoadTrack(saved);
                            setLibraryOpen(false);
                          }}
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-left text-xs cursor-pointer"
                        >
                          <span className="font-semibold text-white truncate">{saved.name}</span>
                          <span className="font-mono-num text-[10px] text-emerald-300 shrink-0">
                            {savedStats.totalLengthKm >= 1
                              ? `${savedStats.totalLengthKm.toFixed(2)} km`
                              : `${Math.round(savedStats.totalLengthM)} m`}
                          </span>
                        </button>
                        <button
                          type="button"
                          tabIndex={-1}
                          data-testid={`rename-saved-${saved.id}`}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            setRenamingTrackId(saved.id);
                            setRenameDraft(saved.name);
                          }}
                          title="Rinomina pista senza duplicarla"
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          tabIndex={-1}
                          data-testid={`delete-saved-${saved.id}`}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onDeleteSavedTrack(saved.id);
                          }}
                          title="Elimina pista salvata"
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950 border border-slate-700 text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Save As Copy Modal (No window.prompt) */}
      {saveAsModalOpen && (
        <div
          data-testid="save-as-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 pointer-events-auto"
        >
          <form
            onSubmit={handleSubmitSaveAs}
            className="w-full max-w-sm rounded-2xl bg-[#0b0f17] border border-sky-400/45 p-5 shadow-2xl space-y-3.5 text-slate-100"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <CopyPlus className="w-4 h-4 text-cyan-300" />
                Salva Pista con Nuovo Nome
              </h3>
              <button
                type="button"
                onClick={() => setSaveAsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Crea un nuovo salvataggio separato lasciando intatta la pista precedente.
            </p>
            <input
              type="text"
              data-testid="input-save-as-name"
              value={saveAsDraft}
              onChange={(e) => setSaveAsDraft(e.target.value)}
              maxLength={42}
              autoFocus
              placeholder="Nome nuova pista..."
              className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-sm font-semibold text-white focus:outline-none focus:border-sky-400"
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                data-testid="btn-save-as-cancel"
                onClick={() => setSaveAsModalOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Annulla
              </button>
              <button
                type="submit"
                data-testid="btn-save-as-confirm"
                disabled={!saveAsDraft.trim()}
                className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Salva Nuovo File
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bottom Controls Hint Bar */}
      <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-lg bg-[#0b0f17]/88 border border-slate-400/20 text-[10px] text-slate-300 pointer-events-none whitespace-nowrap shadow-lg">
        {editorTab === 'freedraw'
          ? freeDrawSubTool === 'pen'
            ? 'Click sx: Piazza nodo · Trascina nodo: Modella curva · Click dx su nodo: Elimina · Trascina dx: Orbita · Shift+Trascina / WASD: Sposta'
            : 'Tieni premuto sx e disegna il tracciato · Rilascia: Semplifica & Liscia · Trascina nodo: Rifinisci · Trascina dx: Orbita'
          : editorTab === 'scenery'
            ? 'Step 1 · Scegli bioma e profilo terreno · Click sx: Piazza oggetto · Click dx: Cancella · R: Ruota · Trascina: Orbita'
            : 'Click sx: Piazza/Aggancia · Click dx: Cancella · F: Specchia · Z: Annulla · Invio: Aggancia · R: Ruota · Q/E: Quota · Trascina: Orbita · Shift+Trascina / WASD: Sposta'}
      </div>

      <AiPromptModal
        open={aiPromptOpen}
        mode="track"
        onClose={() => setAiPromptOpen(false)}
      />

      <JsonImportModal
        open={importModalOpen}
        mode="track"
        onClose={() => setImportModalOpen(false)}
        onImportText={handleImportTrackText}
        onOpenAiPrompt={() => setAiPromptOpen(true)}
      />
    </>
  );
}
