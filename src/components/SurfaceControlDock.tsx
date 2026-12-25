import { useState } from 'react';
import { ChevronDown, ChevronUp, Globe, Layers } from 'lucide-react';
import {
  SURFACE_CATALOG,
  SURFACE_ORDER,
  type ProvingGroundConfig,
  type SurfaceLevel,
  type SurfaceType,
} from '../physics/surfaces';

interface SurfaceControlDockProps {
  config: ProvingGroundConfig;
  selectedSurface: SurfaceType;
  bottomOffsetClass?: string;
  onSelectSurface: (type: SurfaceType) => void;
  onChangeLevel: (type: SurfaceType, level: SurfaceLevel) => void;
  onToggleGlobalOverride: (type: SurfaceType | null) => void;
}

export function SurfaceControlDock({
  config,
  selectedSurface,
  bottomOffsetClass = 'bottom-2',
  onSelectSurface,
  onChangeLevel,
  onToggleGlobalOverride,
}: SurfaceControlDockProps) {
  const [collapsed, setCollapsed] = useState(true);

  const category = SURFACE_CATALOG[selectedSurface];
  const currentLevel = config.levels[selectedSurface];
  const activeSpec = category.levels[currentLevel];
  const isGlobalThis = config.globalOverride === selectedSurface;

  return (
    <div className={`fixed ${bottomOffsetClass} right-3 z-20 flex flex-col items-end w-[min(780px,calc(100vw-24px))] pointer-events-none`}>
      {/* Collapse / Expand Tab */}
      <button
        type="button"
        tabIndex={-1}
        data-testid="btn-toggle-surface-dock"
        onClick={(e) => {
          e.currentTarget.blur();
          setCollapsed((c) => !c);
        }}
        className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0b0f17]/86 border border-slate-400/25 text-[11px] font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shadow-lg"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5 text-sky-400" />
            <span>
              Superfici · {category.label} Lv.{currentLevel}
            </span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5 text-sky-400" />
            <span>Riduci Superfici</span>
          </>
        )}
      </button>

      {!collapsed && (
        <div
          data-testid="surface-control-dock"
          className="pointer-events-auto mt-1 w-full bg-[#0b0f17]/90 border border-slate-400/22 rounded-xl px-3 py-2 text-slate-100 shadow-2xl flex flex-col gap-1.5"
        >
          {/* Row 1: 5 Surface Type Tabs + Global Apply */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 bg-slate-900/90 p-0.5 rounded-lg border border-slate-700/50">
              {SURFACE_ORDER.map((type) => {
                const cat = SURFACE_CATALOG[type];
                const isSelected = selectedSurface === type;
                const lvl = config.levels[type];
                return (
                  <button
                    key={type}
                    type="button"
                    tabIndex={-1}
                    data-testid={`surface-tab-${type}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectSurface(type);
                      if (config.globalOverride !== null) {
                        onToggleGlobalOverride(type);
                      }
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-slate-700 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: cat.accentHex }}
                    />
                    <span>{cat.label}</span>
                    <span className="font-mono-num text-[10px] text-slate-300 opacity-80">
                      Lv.{lvl}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              {config.globalOverride !== null && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="btn-restore-zones"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleGlobalOverride(null);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-500/30 text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Layers className="w-3 h-3 text-slate-300" />
                  <span>Ripristina 5 Zone</span>
                </button>
              )}

              <button
                type="button"
                tabIndex={-1}
                data-testid="btn-apply-global-surface"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleGlobalOverride(isGlobalThis ? null : selectedSurface);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  isGlobalThis
                    ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                }`}
              >
                <Globe className="w-3 h-3" />
                <span>
                  {isGlobalThis
                    ? 'Piazzale Unico Attivo (Disattiva)'
                    : 'Applica questa superficie a tutto il piazzale'}
                </span>
              </button>
            </div>
          </div>

          {/* Row 2: 3 Grip Levels + Spec Summary + Shortcut */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-700/45">
            <div className="flex items-center gap-1">
              {([1, 2, 3] as SurfaceLevel[]).map((lvl) => {
                const spec = category.levels[lvl];
                const active = currentLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    tabIndex={-1}
                    data-testid={`level-btn-${lvl}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onChangeLevel(selectedSurface, lvl);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                      active
                        ? 'bg-slate-100 text-slate-950 border-white font-semibold'
                        : 'bg-slate-900/75 text-slate-300 border-slate-700/60 hover:border-slate-500'
                    }`}
                  >
                    {spec.levelLabel}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 text-[11px] text-slate-300">
              <span className="font-mono-num text-slate-200">
                Grip μ {activeSpec.peakGripMu.toFixed(2)} · Rotol.{' '}
                {(activeSpec.rollingResistanceCoeff * 100).toFixed(1)}%
              </span>
              <span className="hidden md:inline text-slate-400">
                W/S Gas/Freno (Shift 50%) · A/D Sterzo · Spazio Freno a mano · Pad Xbox/PS · C Visuale
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
