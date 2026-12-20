import { computeTireThermalModifiers } from './environment';
import type { SurfaceSpec } from './surfaces';
import {
  TIRE_COMPOUND_PROFILES,
  TIRE_WIDTH_PROFILES,
  type TireCompound,
  type TireWidth,
} from './vehicleConfig';

export type WheelGripState = 'grip' | 'limit' | 'slip';

export interface TireInput {
  /** Vertical normal load on the tire (N), >= 0 */
  normalLoadN: number;
  /** Longitudinal ground velocity of wheel hub in wheel-local frame (m/s, +forward) */
  longitudinalVelMs: number;
  /** Lateral ground velocity of wheel hub in wheel-local frame (m/s, +right) */
  lateralVelMs: number;
  /** Tire tread surface linear speed = wheelOmega * wheelRadius (m/s) */
  wheelLinearSpeedMs: number;
  /** Surface properties currently under this tire */
  surface: SurfaceSpec;
  /** Handbrake applied (reduces rear lateral stability & adds lock tendency) */
  handbrakeFactor: number;
  /** Selected tire compound / tread pattern */
  tireCompound?: TireCompound;
  /** Selected tire width profile */
  tireWidth?: TireWidth;
  /** Continuous tire section width in mm (165..345) */
  tireSectionWidthMm?: number;
  /** Current tire surface/carcass temperature in Celsius */
  tireTempC?: number;
  /** Wheel is clamped by service brake or handbrake near standstill (enables full Coulomb static hold) */
  isBrakedStatic?: boolean;
  /** Heavy commercial tire compound factor (1.0 passenger, ~0.80 heavy truck) */
  commercialGripScale?: number;
}

export interface TireOutput {
  /** Longitudinal tire force in wheel-local frame (N, +forward) */
  forceLongitudinalN: number;
  /** Lateral tire force in wheel-local frame (N, +right) */
  forceLateralN: number;
  /** Rolling resistance opposing wheel rotation / chassis travel (N) */
  rollingResistanceN: number;
  /** Effective peak friction mu after speed-dependent aquaplaning */
  effectiveMu: number;
  /** Fraction of grip lost due to aquaplaning (0..1) */
  aquaplaningLoss: number;
  /** Combined slip utilization ratio (0 = calm, ~0.75..1.0 = limit, >1.0 = sliding) */
  utilization: number;
  /** Discrete state for HUD feedback: verde / giallo / rosso */
  gripState: WheelGripState;
  /** Longitudinal slip ratio (-1.5..+1.5 clamped) */
  slipRatio: number;
  /** Lateral slip angle (radians) */
  slipAngleRad: number;
  /** Absolute lateral slip angle (degrees) */
  slipAngleDeg: number;
  /** Instantaneous friction power dissipated at the contact patch (Watts) */
  frictionPowerWatts: number;
}

/**
 * Computes aquaplaning grip reduction factor (0 = dry/no lift, 1 = full lift)
 * based on wheel speed (km/h), surface water depth, tire tread, and tire width.
 */
export function computeAquaplaningLoss(
  speedMs: number,
  surface: SurfaceSpec,
  tireCompound: TireCompound = 'street',
  tireWidth: TireWidth = 'medium',
  tireSectionWidthMm?: number
): number {
  if (surface.aquaplaningSeverity <= 0) return 0;

  const compoundProf = TIRE_COMPOUND_PROFILES[tireCompound];
  const widthProf = TIRE_WIDTH_PROFILES[tireWidth];
  const widthDelta =
    typeof tireSectionWidthMm === 'number'
      ? Math.max(-1, Math.min(1.2, (tireSectionWidthMm - 225) / 60))
      : null;

  const startOffsetKmh =
    widthDelta !== null ? -widthDelta * 12 : widthProf.aquaplaningStartOffsetKmh;
  const severityMult =
    widthDelta !== null
      ? Math.max(0.68, Math.min(1.38, 1.0 + widthDelta * 0.24))
      : widthProf.aquaplaningSeverityMult;

  const effectiveStartKmh = Math.max(
    36,
    surface.aquaplaningStartKmh + startOffsetKmh
  );
  const speedKmh = Math.abs(speedMs) * 3.6;
  if (speedKmh <= effectiveStartKmh) return 0;

  // Progressive quadratic hydroplaning ramp over a 55 km/h band above threshold
  const excessRatio = Math.min(1, (speedKmh - effectiveStartKmh) / 55);
  const ramp = excessRatio * (2 - excessRatio);
  const combinedSeverity =
    surface.aquaplaningSeverity *
    compoundProf.aquaplaningSensitivity *
    severityMult;
  return Math.min(0.88, combinedSeverity * ramp);
}

/**
 * Simplified Pacejka-style Magic Formula curve for normalized force vs normalized slip.
 */
function magicSlipCurve(normalizedSlip: number, peakShape: number): number {
  const s = Math.abs(normalizedSlip);
  if (s < 1e-5) return 0;
  const B = 4.2 / Math.max(0.6, peakShape);
  const C = 1.38;
  const E = 0.18;
  const bx = B * s;
  const raw = Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))));
  return Math.sign(normalizedSlip) * Math.max(0, raw);
}

export function solveTireForces(input: TireInput): TireOutput {
  const {
    normalLoadN,
    longitudinalVelMs,
    lateralVelMs,
    wheelLinearSpeedMs,
    surface,
    handbrakeFactor,
    tireCompound = 'street',
    tireWidth = 'medium',
    tireSectionWidthMm,
    tireTempC = 35,
    isBrakedStatic = false,
    commercialGripScale = 1.0,
  } = input;

  const compoundProf = TIRE_COMPOUND_PROFILES[tireCompound];
  const widthProf = TIRE_WIDTH_PROFILES[tireWidth];
  const widthDelta =
    typeof tireSectionWidthMm === 'number'
      ? Math.max(-1, Math.min(1.2, (tireSectionWidthMm - 225) / 60))
      : null;
  const dryGripFromWidth =
    widthDelta !== null
      ? Math.max(0.91, Math.min(1.12, 1.0 + widthDelta * 0.07))
      : widthProf.dryGripMult;
  const thermalMod = computeTireThermalModifiers(tireCompound, tireTempC);

  const compoundGripMult = compoundProf.gripBySurface[surface.type] * thermalMod.gripMult;
  const widthDryMult =
    surface.type === 'dry_asphalt'
      ? dryGripFromWidth
      : surface.type === 'wet_asphalt'
        ? 1.0 - (dryGripFromWidth - 1.0) * 0.35
        : 1.0;

  if (normalLoadN <= 1) {
    return {
      forceLongitudinalN: 0,
      forceLateralN: 0,
      rollingResistanceN: 0,
      effectiveMu: surface.peakGripMu * compoundGripMult * widthDryMult,
      aquaplaningLoss: 0,
      utilization: 0,
      gripState: 'grip',
      slipRatio: 0,
      slipAngleRad: 0,
      slipAngleDeg: 0,
      frictionPowerWatts: 0,
    };
  }

  const groundSpeed = Math.hypot(longitudinalVelMs, lateralVelMs);
  const aquaplaningLoss = computeAquaplaningLoss(
    groundSpeed,
    surface,
    tireCompound,
    tireWidth,
    tireSectionWidthMm
  );

  // Sub-linear tire Load Sensitivity (Pacejka load dependency):
  // Heavy vertical loads lose peak mu per kg, lengthening heavy-truck braking & rewarding multi-axle load sharing.
  const referenceLoad = 3500;
  const loadRatio = Math.max(0.18, normalLoadN / referenceLoad);
  const loadSensitivity = Math.max(
    0.64,
    Math.min(1.10, Math.pow(loadRatio, -0.19))
  );

  const effectiveMu = Math.max(
    0.04,
    surface.peakGripMu *
      compoundGripMult *
      widthDryMult *
      loadSensitivity *
      commercialGripScale *
      (1 - aquaplaningLoss)
  );
  const maxLongForce = effectiveMu * normalLoadN;
  const maxLatForce =
    effectiveMu * surface.lateralGripRatio * normalLoadN * (1 - 0.42 * handbrakeFactor);

  // Explicit < 1 km/h (0.2778 m/s) deadzone on tire slip & slip angle
  const DEADZONE_SPEED_MS = 1 / 3.6;
  const isStandstillDeadzone =
    groundSpeed < DEADZONE_SPEED_MS && Math.abs(wheelLinearSpeedMs) < DEADZONE_SPEED_MS;

  let slipRatio = 0;
  let slipAngleRad = 0;
  if (!isStandstillDeadzone) {
    const vRefLong = Math.max(Math.abs(longitudinalVelMs), Math.abs(wheelLinearSpeedMs), 1.6);
    const rawSlipRatio = (wheelLinearSpeedMs - longitudinalVelMs) / vRefLong;
    slipRatio = Math.max(-1.5, Math.min(1.5, rawSlipRatio));

    if (groundSpeed >= DEADZONE_SPEED_MS) {
      const vRefLat = Math.max(Math.abs(longitudinalVelMs), 1.4);
      slipAngleRad = Math.atan2(lateralVelMs, vRefLat);
    }
  }

  const peakShape =
    surface.slipPeakFactor *
    compoundProf.slipPeakBySurface[surface.type] *
    thermalMod.slipPeakMult;
  const peakSlipRatio = 0.14 * peakShape;
  const peakSlipAngle = 0.125 * peakShape;

  const normLong = slipRatio / peakSlipRatio;
  const normLat = -slipAngleRad / peakSlipAngle;

  const lowSpeedScale = isStandstillDeadzone
    ? 0
    : Math.min(1, (groundSpeed + Math.abs(wheelLinearSpeedMs)) / 0.35);

  let fx = 0;
  let fy = 0;
  if (isStandstillDeadzone) {
    // Full Coulomb static friction when braked on inclines; gentle micro-damping when free-rolling
    const staticClampScale = isBrakedStatic ? 0.96 : 0.25;
    const staticGain = isBrakedStatic ? 6500 : 1800;
    fx = Math.max(
      -maxLongForce * staticClampScale,
      Math.min(maxLongForce * staticClampScale, -longitudinalVelMs * staticGain)
    );
    fy = Math.max(
      -maxLatForce * staticClampScale,
      Math.min(maxLatForce * staticClampScale, -lateralVelMs * staticGain)
    );
  } else {
    fx = maxLongForce * magicSlipCurve(normLong * 0.42, peakShape) * lowSpeedScale;
    fy = maxLatForce * magicSlipCurve(normLat * 0.62, peakShape) * lowSpeedScale;

    // When a wheel locks up or spins violently (|slipRatio| > 0.34), lateral cornering stiffness softens
    // while leaving primary combined grip envelope enforcement to the Kamm circle
    const absLongSlip = Math.abs(slipRatio);
    if (absLongSlip > 0.34) {
      const lockFrac = Math.min(1, (absLongSlip - 0.34) / 0.65);
      fy *= Math.max(0.30, 1 - lockFrac * 0.70);
    }
  }

  const combinedNorm = isStandstillDeadzone
    ? 0
    : Math.hypot(fx / Math.max(1, maxLongForce), fy / Math.max(1, maxLatForce));
  if (combinedNorm > 1) {
    const scale = 1 / combinedNorm;
    fx *= scale;
    fy *= scale;
  }

  // Rolling resistance: wide tires suffer more drag in mud/snow; narrow tires cut through cleanly
  const mudMult =
    widthDelta !== null
      ? Math.max(0.72, Math.min(1.42, 1.0 + widthDelta * 0.28))
      : widthProf.mudRollingMult;
  const widthDragMult =
    surface.type === 'dirt_mud' || surface.type === 'snow_ice' || surface.type === 'grass'
      ? mudMult
      : 1.0 + (mudMult - 1.0) * 0.2;
  const travelSign = Math.abs(longitudinalVelMs) > 0.08 ? Math.sign(longitudinalVelMs) : 0;
  const rrFade = Math.min(1, Math.abs(longitudinalVelMs) / 0.45);
  const rollingResistanceN =
    -travelSign *
    rrFade *
    surface.rollingResistanceCoeff *
    compoundProf.rollingResistanceMult *
    widthDragMult *
    normalLoadN;

  let utilization = 0;
  let gripState: WheelGripState = 'grip';

  if (!isStandstillDeadzone) {
    const activeMotionScale =
      groundSpeed > 0.95 || Math.abs(wheelLinearSpeedMs) > 1.55
        ? 1
        : Math.min(1, Math.max(groundSpeed, Math.abs(wheelLinearSpeedMs) * 0.45) / 0.95);
    const demandMagnitude = Math.hypot(normLong, normLat) * activeMotionScale;
    utilization = Math.max(combinedNorm * activeMotionScale, Math.min(1.6, demandMagnitude * 0.36));

    if (
      aquaplaningLoss > 0.35 ||
      utilization >= 0.94 ||
      (activeMotionScale > 0.4 && (Math.abs(slipAngleRad) > 0.24 || Math.abs(slipRatio) > 0.32))
    ) {
      gripState = 'slip';
    } else if (
      utilization >= 0.65 ||
      aquaplaningLoss > 0.12 ||
      (activeMotionScale > 0.4 && (Math.abs(slipAngleRad) > 0.12 || Math.abs(slipRatio) > 0.15))
    ) {
      gripState = 'limit';
    }
  }

  const vSlipLong = wheelLinearSpeedMs - longitudinalVelMs;
  const frictionPowerWatts = isStandstillDeadzone
    ? 0
    : Math.abs(fx * vSlipLong) + Math.abs(fy * lateralVelMs);
  const slipAngleDeg = isStandstillDeadzone ? 0 : Math.abs(slipAngleRad) * (180 / Math.PI);

  return {
    forceLongitudinalN: fx,
    forceLateralN: fy,
    rollingResistanceN,
    effectiveMu,
    aquaplaningLoss,
    utilization,
    gripState,
    slipRatio,
    slipAngleRad,
    slipAngleDeg,
    frictionPowerWatts,
  };
}
