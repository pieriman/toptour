import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapIcon, EyeOff, Navigation, Compass } from 'lucide-react';
import type { VehicleTelemetry } from '../physics/vehiclePhysics';
import type { RaceLiveState } from '../race/timeAttackModel';
import {
  buildRealTrackMinimapGeometry,
  type RallyPaceNote,
} from '../realMaps/realTrackNavModel';
import type { RealWorldTrackData } from '../realMaps/types';
import type { AppMode } from '../scene/SimulationCanvas';
import type { CustomTrack } from '../tracks/trackModel';
import type { HudLayoutMode } from './hudLayoutModel';
import {
  buildTrackMinimapGeometry,
  computeMinimapProjection,
  getProvingGroundMinimapData,
  projectWorldPointToMinimap,
} from './minimapModel';

interface TrackMinimapProps {
  appMode: AppMode;
  hudMode: HudLayoutMode;
  customTrack: CustomTrack;
  realWorldTrack?: RealWorldTrackData | null;
  telemetry: VehicleTelemetry;
  raceLiveState: RaceLiveState;
  ghostVisible: boolean;
  envOpen: boolean;
  streetName?: string | null;
  rallyPaceNote?: RallyPaceNote | null;
  mobileControlsActive?: boolean;
}

const MAP_SIZE_PX = 148;
const MAP_DPR = 2;

export function TrackMinimap({
  appMode,
  hudMode,
  customTrack,
  realWorldTrack = null,
  telemetry,
  raceLiveState,
  ghostVisible,
  envOpen,
  streetName = null,
  rallyPaceNote = null,
  mobileControlsActive = false,
}: TrackMinimapProps) {
  const mapSizePx = mobileControlsActive ? 104 : MAP_SIZE_PX;
  const [collapsed, setCollapsed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isRealWorld =
    appMode === 'real_world_drive' ||
    ((appMode === 'track_drive' || appMode === 'time_attack') && Boolean(realWorldTrack));
  const isTrackMode = appMode === 'track_drive' || appMode === 'time_attack' || appMode === 'real_world_drive';
  const isProvingGround = appMode === 'proving_ground';

  const trackGeom = useMemo(() => {
    if (!isTrackMode) return null;
    if (isRealWorld && realWorldTrack) {
      return buildRealTrackMinimapGeometry(realWorldTrack);
    }
    return buildTrackMinimapGeometry(customTrack);
  }, [isTrackMode, isRealWorld, realWorldTrack, customTrack]);

  const provingData = useMemo(() => getProvingGroundMinimapData(), []);

  const projection = useMemo(() => {
    const bounds = isTrackMode && trackGeom ? trackGeom.bounds : provingData.bounds;
    return computeMinimapProjection(bounds, mapSizePx, mapSizePx, mobileControlsActive ? 9 : 13);
  }, [isTrackMode, trackGeom, provingData, mapSizePx, mobileControlsActive]);

  // Hide only when EnvironmentPanel sits on the right side in essential/slim mode
  const hiddenForEnvPanel = envOpen && hudMode !== 'extended';

  useEffect(() => {
    if (collapsed || hiddenForEnvPanel || (!isTrackMode && !isProvingGround)) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(MAP_DPR, 0, 0, MAP_DPR, 0, 0);
    ctx.clearRect(0, 0, mapSizePx, mapSizePx);

    // Subtle dark navigator background + grid
    ctx.fillStyle = '#0a101d';
    ctx.fillRect(0, 0, mapSizePx, mapSizePx);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    const step = Math.round(mapSizePx / 4);
    for (let g = step; g < mapSizePx; g += step) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, mapSizePx);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(mapSizePx, g);
      ctx.stroke();
    }

    if (isProvingGround) {
      // Draw 5 proving ground surface lanes
      for (const z of provingData.zones) {
        const tl = projectWorldPointToMinimap(projection, z.xMin, z.zMin);
        const br = projectWorldPointToMinimap(projection, z.xMax, z.zMax);
        ctx.fillStyle = z.fillHex;
        ctx.globalAlpha = 0.58;
        ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      }
      // Draw suspension test ramps on center lane
      for (const ramp of provingData.ramps) {
        const tl = projectWorldPointToMinimap(projection, ramp.xMin, ramp.zMin);
        const br = projectWorldPointToMinimap(projection, ramp.xMax, ramp.zMax);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(tl.x, tl.y, br.x - tl.x, Math.max(3, br.y - tl.y));
      }
      // Draw spawn crosshair at (0, 42)
      const sp = projectWorldPointToMinimap(projection, 0, 42);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(sp.x - 4, sp.y);
      ctx.lineTo(sp.x + 4, sp.y);
      ctx.stroke();
    } else if (trackGeom && trackGeom.points.length >= 2) {
      const roadPx = Math.max(4, Math.min(11, trackGeom.roadWidthM * projection.scale));
      const drawTrackPath = () => {
        ctx.beginPath();
        trackGeom.points.forEach((pt, idx) => {
          const p = projectWorldPointToMinimap(projection, pt.x, pt.z);
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
      };

      // Outer road shoulder outline
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      drawTrackPath();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = roadPx + 3;
      ctx.stroke();

      // Inner asphalt ribbon
      drawTrackPath();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = roadPx;
      ctx.stroke();

      // Subtle centerline accent
      drawTrackPath();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Start / Finish perpendicular line tick
      if (trackGeom.startFinish) {
        const sf = trackGeom.startFinish;
        const left = projectWorldPointToMinimap(
          projection,
          sf.x - sf.rx * (sf.halfWidthM + 2),
          sf.z - sf.rz * (sf.halfWidthM + 2)
        );
        const right = projectWorldPointToMinimap(
          projection,
          sf.x + sf.rx * (sf.halfWidthM + 2),
          sf.z + sf.rz * (sf.halfWidthM + 2)
        );
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(right.x, right.y);
        ctx.stroke();
      }
    }

    // Active Ghost dot (if running and visible)
    if (isTrackMode && ghostVisible && raceLiveState.ghostWorldPos) {
      const gp = projectWorldPointToMinimap(
        projection,
        raceLiveState.ghostWorldPos.x,
        raceLiveState.ghostWorldPos.z,
        6
      );
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(gp.x, gp.y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Player directional arrow (North = -Z up; +yawRad turns Left -> rotate(-yawRad))
    const car = projectWorldPointToMinimap(projection, telemetry.posX, telemetry.posZ, 8);
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(-telemetry.yawRad);

    // Outer contrast halo
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(5.2, 5.5);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5.2, 5.5);
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // Subtle North indicator
    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('N', mapSizePx - 11, 10);

    ctx.restore();
  }, [
    collapsed,
    hiddenForEnvPanel,
    isTrackMode,
    isProvingGround,
    provingData,
    trackGeom,
    projection,
    mapSizePx,
    ghostVisible,
    raceLiveState.ghostWorldPos,
    telemetry.posX,
    telemetry.posZ,
    telemetry.yawRad,
  ]);

  if ((!isTrackMode && !isProvingGround) || hiddenForEnvPanel) {
    return null;
  }

  // Zero-overlap HUD corner placement across all layouts
  const positionClass =
    mobileControlsActive
      ? isTrackMode
        ? 'top-12 right-2'
        : 'top-2 right-2'
      : hudMode === 'extended'
        ? 'bottom-3 left-3'
        : hudMode === 'slim'
          ? isTrackMode
            ? 'top-[86px] right-3'
            : 'top-3 right-3'
          : isTrackMode
            ? 'top-12 right-3'
            : 'top-3 right-3';

  const paceNoteBadgeClass =
    rallyPaceNote?.urgency === 'danger'
      ? 'bg-rose-950/92 border-rose-400/80 text-rose-100'
      : rallyPaceNote?.urgency === 'warn'
        ? 'bg-amber-950/92 border-amber-400/75 text-amber-100'
        : rallyPaceNote?.urgency === 'info'
          ? 'bg-sky-950/90 border-sky-400/65 text-sky-100'
          : 'bg-[#0b0f17]/88 border-slate-400/30 text-slate-100';

  const paceNoteNode =
    isRealWorld && rallyPaceNote ? (
      <div
        data-testid="hud-rally-pacenote"
        data-urgency={rallyPaceNote.urgency}
        title={rallyPaceNote.fullText}
        className={`flex items-center gap-1.5 rounded-lg border shadow-lg ${paceNoteBadgeClass} ${
          hudMode === 'essential'
            ? 'px-1.5 py-0.5 text-[10px] font-bold max-w-[162px]'
            : 'px-2.5 py-1.5 text-[11px] font-bold max-w-[232px]'
        }`}
      >
        <Compass className="w-3.5 h-3.5 shrink-0 opacity-90" />
        <span className={hudMode === 'essential' ? 'truncate' : 'leading-tight'}>
          {hudMode === 'essential' ? rallyPaceNote.compactText : rallyPaceNote.fullText}
        </span>
      </div>
    ) : null;

  if (collapsed) {
    return (
      <div
        data-testid="track-minimap"
        data-collapsed="true"
        className={`fixed ${positionClass} z-20 pointer-events-auto flex flex-col items-end gap-1`}
      >
        <button
          type="button"
          tabIndex={-1}
          data-testid="btn-toggle-minimap"
          onClick={(e) => {
            e.currentTarget.blur();
            setCollapsed(false);
          }}
          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0b0f17]/88 hover:bg-slate-800 border border-slate-400/25 text-[10.5px] font-semibold text-slate-200 shadow-md cursor-pointer"
        >
          <MapIcon className="w-3.5 h-3.5 text-sky-400" />
          <span>Mappa</span>
        </button>
        {streetName && (
          <div
            data-testid="hud-street-name"
            title={streetName}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0b0f17]/88 border border-slate-400/25 text-[10px] font-semibold text-sky-200 shadow-md max-w-[168px]"
          >
            <Navigation className="w-2.5 h-2.5 text-sky-400 shrink-0" />
            <span className="truncate">{streetName}</span>
          </div>
        )}
      </div>
    );
  }

  const titleLabel = isProvingGround
    ? 'Piazzale'
    : isRealWorld && realWorldTrack
      ? realWorldTrack.config.name
      : customTrack.name;

  return (
    <div
      data-testid="track-minimap"
      data-collapsed="false"
      className={`fixed ${positionClass} z-20 pointer-events-auto flex flex-col ${
        hudMode === 'extended' ? 'items-start' : 'items-end'
      } gap-1.5`}
    >
      {hudMode === 'extended' && paceNoteNode}
      <div className="rounded-xl bg-[#0b0f17]/88 border border-slate-400/25 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-2 py-1 border-b border-slate-700/60 bg-[#0d1321]/95">
          <div className="flex items-center gap-1 min-w-0">
            <MapIcon className="w-3 h-3 text-sky-400 shrink-0" />
            <span className="text-[10px] font-semibold text-slate-200 truncate max-w-[104px]">
              {titleLabel}
            </span>
          </div>
          <button
            type="button"
            tabIndex={-1}
            data-testid="btn-toggle-minimap"
            title="Nascondi minimappa"
            onClick={(e) => {
              e.currentTarget.blur();
              setCollapsed(true);
            }}
            className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <EyeOff className="w-3 h-3" />
          </button>
        </div>
        <canvas
          ref={canvasRef}
          width={mapSizePx * MAP_DPR}
          height={mapSizePx * MAP_DPR}
          style={{ width: `${mapSizePx}px`, height: `${mapSizePx}px` }}
          className="block"
        />
        {streetName && (
          <div
            data-testid="hud-street-name"
            title={streetName}
            style={{ maxWidth: `${mapSizePx}px` }}
            className="flex items-center gap-1.5 px-2 py-1 border-t border-slate-700/60 bg-[#0d1321]/95 text-[10px] font-semibold text-sky-200"
          >
            <Navigation className="w-2.5 h-2.5 text-sky-400 shrink-0" />
            <span className="truncate">{streetName}</span>
          </div>
        )}
      </div>
      {hudMode !== 'extended' && paceNoteNode}
    </div>
  );
}
