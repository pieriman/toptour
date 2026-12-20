import {
  PROVING_GROUND_HALF_SIZE,
  PROVING_GROUND_ZONES,
  SURFACE_CATALOG,
  SUSPENSION_RAMPS,
  getSurfaceSpec,
  type ProvingGroundConfig,
} from '../physics/surfaces';
import type { VehicleTelemetry, WheelId } from '../physics/vehiclePhysics';

const WHEEL_IDS: WheelId[] = ['FL', 'FR', 'RL', 'RR'];

export function renderFallback2DFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  telemetry: VehicleTelemetry,
  config: ProvingGroundConfig
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  // Camera tracks vehicle centered on screen (1m = ~9px)
  const scale = Math.max(6, Math.min(12, Math.min(width, height) / 72));
  ctx.save();
  ctx.translate(width * 0.5, height * 0.52);
  ctx.scale(scale, scale);
  ctx.translate(-telemetry.posX, -telemetry.posZ);

  // Draw the 5 Proving Ground Zones
  for (const zone of PROVING_GROUND_ZONES) {
    const activeType = config.globalOverride ?? zone.type;
    const activeLevel = config.levels[activeType];
    const spec = getSurfaceSpec(activeType, activeLevel);

    ctx.fillStyle = spec.visual.baseColor;
    ctx.fillRect(
      zone.xMin,
      zone.zMin,
      zone.xMax - zone.xMin,
      zone.zMax - zone.zMin
    );

    // Zone boundary line
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
    ctx.lineWidth = 0.28;
    ctx.strokeRect(
      zone.xMin,
      zone.zMin,
      zone.xMax - zone.xMin,
      zone.zMax - zone.zMin
    );

    // Zone ground watermark label (every 60m)
    const cat = SURFACE_CATALOG[activeType];
    ctx.fillStyle = 'rgba(248, 250, 252, 0.22)';
    ctx.font = '700 4.5px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let z = -120; z <= 120; z += 80) {
      ctx.fillText(cat.label.toUpperCase(), zone.centerX, z);
    }
  }

  // Proving ground perimeter outline
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(
    -PROVING_GROUND_HALF_SIZE,
    -PROVING_GROUND_HALF_SIZE,
    PROVING_GROUND_HALF_SIZE * 2,
    PROVING_GROUND_HALF_SIZE * 2
  );

  // Draw the 2 Suspension Test Ramps
  for (const ramp of SUSPENSION_RAMPS) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(
      ramp.xCenter - ramp.halfWidth,
      ramp.zCenter - ramp.halfLength,
      ramp.halfWidth * 2,
      ramp.halfLength * 2
    );
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 0.35;
    ctx.strokeRect(
      ramp.xCenter - ramp.halfWidth,
      ramp.zCenter - ramp.halfLength,
      ramp.halfWidth * 2,
      ramp.halfLength * 2
    );
  }

  // Draw 4 Independent Articulated Wheels
  for (const id of WHEEL_IDS) {
    const w = telemetry.wheels[id];
    ctx.save();
    ctx.translate(w.worldX, w.worldZ);
    ctx.rotate(-(telemetry.yawRad + w.steerAngleRad));
    ctx.fillStyle =
      w.gripState === 'slip'
        ? '#ef4444'
        : w.gripState === 'limit'
        ? '#f59e0b'
        : '#10b981';
    ctx.fillRect(-0.14, -0.34, 0.28, 0.68);
    ctx.restore();
  }

  // Draw Vehicle Chassis
  ctx.save();
  ctx.translate(telemetry.posX, telemetry.posZ);
  ctx.rotate(-telemetry.yawRad);
  ctx.fillStyle = '#a61c1c';
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.roundRect(-0.88, -2.14, 1.76, 4.28, 0.25);
  ctx.fill();
  ctx.stroke();

  // Windshield & Hood Direction Cue (-Z is forward)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-0.7, -0.78, 1.4, 0.65);
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(-0.72, -2.14, 0.32, 0.12);
  ctx.fillRect(0.4, -2.14, 0.32, 0.12);
  ctx.restore();

  ctx.restore();
}
