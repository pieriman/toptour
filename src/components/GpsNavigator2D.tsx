import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Minus, Navigation, Plus } from 'lucide-react';
import {
  gpsScreenClickToWorldXZ,
  type FreeRoamGpsSnapshot,
} from '../realMaps/freeRoamEngine';
import type { HudLayoutMode } from './hudLayoutModel';

interface GpsNavigator2DProps {
  snapshot: FreeRoamGpsSnapshot | null;
  hudMode: HudLayoutMode;
  expanded: boolean;
  onToggleExpand: () => void;
  envOpen: boolean;
  mobileControlsActive?: boolean;
  locationLabel?: string;
  onTeleportWorldXZ?: (worldX: number, worldZ: number) => void;
}

const ZOOM_SCALES_M = [110, 180, 290, 440, 680]; // visible radius in meters

export function GpsNavigator2D({
  snapshot,
  hudMode,
  expanded,
  onToggleExpand,
  envOpen,
  mobileControlsActive = false,
  locationLabel,
  onTeleportWorldXZ,
}: GpsNavigator2DProps) {
  const [zoomIdx, setZoomIdx] = useState(1); // default ~180m radius
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const visibleRadiusM = ZOOM_SCALES_M[zoomIdx];
  const sizePx = expanded
    ? mobileControlsActive
      ? 250
      : 340
    : mobileControlsActive
      ? 122
      : 168;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = 2;
    canvas.width = sizePx * dpr;
    canvas.height = sizePx * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const cx = sizePx * 0.5;
    const cy = expanded ? sizePx * 0.52 : sizePx * 0.58;
    const pxPerM = (sizePx * 0.52) / visibleRadiusM;

    // Background radar surface
    ctx.fillStyle = '#0e1623';
    ctx.fillRect(0, 0, sizePx, sizePx);

    if (snapshot) {
      const carX = snapshot.carX;
      const carZ = snapshot.carZ;
      // Heading-Up rotation: in VehiclePhysicsEngine, fwd = (-sin(yaw), 0, -cos(yaw)).
      // Rotate world so car forward vector points strictly UP (screen -Y).
      const cosY = Math.cos(-snapshot.yawRad);
      const sinY = Math.sin(-snapshot.yawRad);

      const toScreen = (wx: number, wz: number): [number, number] => {
        const dx = wx - carX;
        const dz = wz - carZ;
        // Rotate by -yawRad around Y:
        const rx = dx * cosY - dz * sinY;
        const rz = dx * sinY + dz * cosY;
        return [cx + rx * pxPerM, cy + rz * pxPerM];
      };

      // 1. Parks & green spaces
      ctx.fillStyle = '#264331';
      for (let i = 0; i < snapshot.parks.length; i++) {
        const poly = snapshot.parks[i].pointsXZ;
        if (poly.length < 3) continue;
        ctx.beginPath();
        const [x0, y0] = toScreen(poly[0].x, poly[0].z);
        ctx.moveTo(x0, y0);
        for (let k = 1; k < poly.length; k++) {
          const [xk, yk] = toScreen(poly[k].x, poly[k].z);
          ctx.lineTo(xk, yk);
        }
        ctx.closePath();
        ctx.fill();
      }

      // 2. Water bodies
      ctx.fillStyle = '#154d73';
      for (let i = 0; i < snapshot.water.length; i++) {
        const poly = snapshot.water[i].pointsXZ;
        if (poly.length < 3) continue;
        ctx.beginPath();
        const [x0, y0] = toScreen(poly[0].x, poly[0].z);
        ctx.moveTo(x0, y0);
        for (let k = 1; k < poly.length; k++) {
          const [xk, yk] = toScreen(poly[k].x, poly[k].z);
          ctx.lineTo(xk, yk);
        }
        ctx.closePath();
        ctx.fill();
      }

      // 3. Buildings
      ctx.fillStyle = '#2c394a';
      ctx.strokeStyle = '#3b4d63';
      ctx.lineWidth = 0.5;
      for (let i = 0; i < snapshot.buildings.length; i++) {
        const poly = snapshot.buildings[i];
        if (poly.length < 3) continue;
        ctx.beginPath();
        const [x0, y0] = toScreen(poly[0].x, poly[0].z);
        ctx.moveTo(x0, y0);
        for (let k = 1; k < poly.length; k++) {
          const [xk, yk] = toScreen(poly[k].x, poly[k].z);
          ctx.lineTo(xk, yk);
        }
        ctx.closePath();
        ctx.fill();
        if (expanded) ctx.stroke();
      }

      // 3b. Minor streets, alleys, pedestrian squares & service lanes (muted gray so nothing vanishes)
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const minorPaths = snapshot.minorPaths ?? [];
      if (minorPaths.length > 0) {
        ctx.strokeStyle = '#526277';
        ctx.lineWidth = Math.max(expanded ? 1.35 : 0.9, pxPerM * (expanded ? 2.2 : 1.5));
        ctx.beginPath();
        for (let i = 0; i < minorPaths.length; i++) {
          const pts = minorPaths[i].pointsXZ;
          if (pts.length < 2) continue;
          const [x0, y0] = toScreen(pts[0].x, pts[0].z);
          ctx.moveTo(x0, y0);
          for (let k = 1; k < pts.length; k++) {
            const [xk, yk] = toScreen(pts[k].x, pts[k].z);
            ctx.lineTo(xk, yk);
          }
        }
        ctx.stroke();
      }

      // 4. Drivable Roads (asphalt & dirt)
      for (let i = 0; i < snapshot.roads.length; i++) {
        const r = snapshot.roads[i];
        const pts = r.pointsXZ;
        if (pts.length < 2) continue;
        ctx.beginPath();
        const [x0, y0] = toScreen(pts[0].x, pts[0].z);
        ctx.moveTo(x0, y0);
        for (let k = 1; k < pts.length; k++) {
          const [xk, yk] = toScreen(pts[k].x, pts[k].z);
          ctx.lineTo(xk, yk);
        }
        const lw = Math.max(expanded ? 2.4 : 1.5, r.widthM * pxPerM * (expanded ? 0.95 : 0.72));
        ctx.lineWidth = lw + 1.4;
        ctx.strokeStyle =
          r.surface === 'dirt_mud'
            ? '#4a3723'
            : r.surface === 'gravel'
              ? '#5c5346'
              : '#1b2638';
        ctx.stroke();

        ctx.lineWidth = lw;
        ctx.strokeStyle =
          r.surface === 'dirt_mud'
            ? '#8b6239'
            : r.surface === 'gravel'
              ? '#c9bda4'
              : r.roadClass === 'motorway' || r.roadClass === 'trunk' || r.roadClass === 'primary'
                ? '#e2e8f0'
                : '#94a3b8';
        ctx.stroke();
      }

      // 5. Upright street names (from transportation_name layer) with overlap culling
      const labelFontPx = expanded ? 10.5 : 8.5;
      ctx.font = `600 ${labelFontPx}px "Inter", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const maxLabels = expanded ? 14 : 4;
      const placedBoxes: Array<{ minX: number; maxX: number; minY: number; maxY: number }> = [];
      let drawn = 0;
      for (let i = 0; i < snapshot.streetLabels.length && drawn < maxLabels; i++) {
        const lbl = snapshot.streetLabels[i];
        const [sx, sy] = toScreen(lbl.x, lbl.z);
        if (sx < 26 || sx > sizePx - 26 || sy < 20 || sy > sizePx - 26) continue;

        const text = lbl.name.slice(0, 24);
        const halfW = ctx.measureText(text).width * 0.52 + 4;
        const halfH = labelFontPx * 0.72 + 2;
        // Skip overlap against already placed street labels
        const rdx = lbl.dirX * cosY - lbl.dirZ * sinY;
        const rdz = lbl.dirX * sinY + lbl.dirZ * cosY;
        let angle = Math.atan2(rdz, rdx);
        if (angle > Math.PI * 0.5) angle -= Math.PI;
        if (angle < -Math.PI * 0.5) angle += Math.PI;
        const cA = Math.abs(Math.cos(angle));
        const sA = Math.abs(Math.sin(angle));
        const extX = halfW * cA + halfH * sA;
        const extY = halfW * sA + halfH * cA;
        const box = { minX: sx - extX, maxX: sx + extX, minY: sy - extY, maxY: sy + extY };
        let overlaps = false;
        for (let b = 0; b < placedBoxes.length; b++) {
          const other = placedBoxes[b];
          if (
            box.minX < other.maxX &&
            box.maxX > other.minX &&
            box.minY < other.maxY &&
            box.maxY > other.minY
          ) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) continue;
        placedBoxes.push(box);

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(11, 16, 25, 0.92)';
        ctx.strokeText(text, 0, 0);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(text, 0, 0);
        ctx.restore();
        drawn++;
      }

      // 6. North compass badge orbiting the GPS edge
      const northX = sinY; // rotated world (0, -1) => (sinY, -cosY)
      const northY = -cosY;
      const compR = sizePx * 0.5 - 12;
      const nx = cx + northX * compR;
      const ny = sizePx * 0.5 + northY * compR;
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(nx, ny, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f87171';
      ctx.font = '800 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', nx, ny + 0.5);
    }

    // 7. Player arrow ALWAYS pointing UP (Heading-Up)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#0b0f17';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, expanded ? -11 : -8);
    ctx.lineTo(expanded ? 8 : 6, expanded ? 8 : 6);
    ctx.lineTo(0, expanded ? 4 : 3);
    ctx.lineTo(expanded ? -8 : -6, expanded ? 8 : 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [snapshot, sizePx, expanded, visibleRadiusM]);

  if (envOpen && hudMode !== 'extended' && !expanded) {
    return null;
  }

  return (
    <div
      data-testid="gps-navigator-2d"
      data-expanded={expanded ? 'true' : 'false'}
      className={`fixed z-20 pointer-events-auto transition-all ${
        expanded
          ? 'top-[43%] left-1/2 -translate-x-1/2 -translate-y-1/2'
          : mobileControlsActive
            ? 'top-12 right-2'
            : 'top-[54px] right-3'
      }`}
    >
      <div
        style={{ width: sizePx }}
        className="rounded-2xl bg-[#0b1019]/95 border border-sky-400/45 shadow-2xl overflow-hidden"
      >
        {/* Header bar */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-900/90 border-b border-slate-700/60">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <Navigation className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-100 truncate">
              {snapshot?.currentStreetName ?? locationLabel ?? 'GPS Mondo Reale'}
            </span>
          </div>
          <button
            type="button"
            tabIndex={-1}
            data-testid="gps-btn-expand"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleExpand();
            }}
            aria-label={expanded ? 'Riduci mappa GPS [N]' : 'Espandi mappa GPS [N]'}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-[10px] font-semibold text-sky-300 cursor-pointer shrink-0"
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
            {!mobileControlsActive && <span>{expanded ? 'Riduci [N]' : 'Mappa [N]'}</span>}
          </button>
        </div>

        {/* Canvas + large zoom +/- buttons */}
        <div className="relative" style={{ width: sizePx, height: sizePx }}>
          <canvas
            ref={canvasRef}
            data-testid="gps-navigator-canvas"
            style={{ width: sizePx, height: sizePx }}
            className={`block ${expanded && onTeleportWorldXZ ? 'cursor-crosshair' : ''}`}
            onClick={(e) => {
              if (!expanded || !onTeleportWorldXZ || !snapshot) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const clickX = e.clientX - rect.left;
              const clickY = e.clientY - rect.top;
              const cx = sizePx * 0.5;
              const cy = expanded ? sizePx * 0.52 : sizePx * 0.58;
              const pxPerM = (sizePx * 0.52) / visibleRadiusM;
              const target = gpsScreenClickToWorldXZ(
                clickX,
                clickY,
                cx,
                cy,
                pxPerM,
                snapshot.carX,
                snapshot.carZ,
                snapshot.yawRad
              );
              onTeleportWorldXZ(target.x, target.z);
            }}
          />

          {/* Wide ergonomic zoom controls */}
          <div className="absolute right-2 bottom-2 flex flex-col gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              data-testid="gps-btn-zoom-in"
              onClick={(e) => {
                e.currentTarget.blur();
                setZoomIdx((z) => Math.max(0, z - 1));
              }}
              aria-label="Zoom avanti GPS"
              className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 active:bg-sky-500/40 border border-slate-500/70 text-white flex items-center justify-center cursor-pointer shadow-lg"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="gps-btn-zoom-out"
              onClick={(e) => {
                e.currentTarget.blur();
                setZoomIdx((z) => Math.min(ZOOM_SCALES_M.length - 1, z + 1));
              }}
              aria-label="Zoom indietro GPS"
              className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 active:bg-sky-500/40 border border-slate-500/70 text-white flex items-center justify-center cursor-pointer shadow-lg"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>

          <span className="absolute left-2 bottom-2 px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-700/60 text-[9px] font-mono text-slate-300 pointer-events-none">
            {expanded && onTeleportWorldXZ
              ? `Clicca: teletrasporto · ${visibleRadiusM} m`
              : `${visibleRadiusM} m · Heading-Up`}
          </span>
        </div>
      </div>
    </div>
  );
}
