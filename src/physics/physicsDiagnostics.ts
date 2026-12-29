import { DEFAULT_ENVIRONMENT_CONFIG } from './environment';
import { SURFACE_CATALOG, type SurfaceLevel, type SurfaceType, type TerrainSample } from './surfaces';
import {
  GARAGE_CATALOG,
  computeVehicleEngineeringEstimate,
  createSetupFromBodyType,
  resolveEffectivePowertrain,
  type DrivetrainType,
  type EngineType,
  type VehicleSetup,
} from './vehicleConfig';
import { computeTireReferenceLoadN, solveTireForces } from './tireModel';
import { VehiclePhysicsEngine } from './vehiclePhysics';

export type DiagnosticStatus = 'pending' | 'running' | 'pass' | 'fail';

export interface PhysicsDiagnosticSpec {
  id: string;
  order: number;
  title: string;
  condition: string;
  expectedRange: string;
}

export interface PhysicsDiagnosticResult {
  id: string;
  order: number;
  title: string;
  condition: string;
  measuredValue: string;
  expectedRange: string;
  passed: boolean;
  durationMs: number;
  detail?: string;
}

export const PHYSICS_DIAGNOSTIC_SPECS: PhysicsDiagnosticSpec[] = [
  {
    id: 'hill_hold_15',
    order: 1,
    title: 'Fermo in salita 15% col freno',
    condition: 'Pendenza costante 15% su asfalto asciutto, freno premuto per 3 secondi',
    expectedRange: '< 0.10 km/h',
  },
  {
    id: 'dry_braking_100',
    order: 2,
    title: 'Frenata 100 → 0 km/h (Utilitaria FWD + ABS)',
    condition: 'Asfalto Asciutto Lv.2, frenata massima da 100 km/h fino ad arresto',
    expectedRange: '34.0 – 48.0 m',
  },
  {
    id: 'ice_braking_100',
    order: 3,
    title: 'Frenata 100 → 0 km/h su Ghiaccio Vivo Lv.3',
    condition: 'Superficie Ghiaccio Lv.3, ABS attivo, frenata da 100 km/h',
    expectedRange: '> 160.0 m',
  },
  {
    id: 'skidpad_75_glat',
    order: 4,
    title: 'Skidpad curva costante ~75 km/h',
    condition: 'Sportiva su Asfalto Asciutto Lv.2, sterzata continua per 2+ secondi',
    expectedRange: 'gLat >= 0.80 g (costante)',
  },
  {
    id: 'brake_load_transfer',
    order: 5,
    title: 'Trasferimento di carico in frenata (100 km/h)',
    condition: 'Confronto carico verticale asse anteriore/posteriore vs statico',
    expectedRange: 'Ant > statico (+15%), Post < statico (-15%)',
  },
  {
    id: 'top_speed_real',
    order: 6,
    title: 'Velocità Massima Reale (Utilitaria 95 CV vs Camion 320 CV)',
    condition: 'Rettilineo asciutto piano a pieno carico fino a regime di equilibrio',
    expectedRange: 'Util. 165–205 km/h · Camion 105–140 km/h',
  },
  {
    id: 'aero_downforce_180',
    order: 7,
    title: 'Carico Aerodinamico a 180 km/h (Alettone Alto)',
    condition: 'Sportiva con alettone Alto: carico ruote a 180 km/h vs massa statica',
    expectedRange: 'Downforce > 90 kg',
  },
  {
    id: 'coasting_100_5s',
    order: 8,
    title: 'Coasting in folle da 100 km/h (5 secondi)',
    condition: 'Decelerazione naturale per resistenza aria e rotolamento senza freno',
    expectedRange: '65.0 – 92.0 km/h',
  },
  {
    id: 'crosswind_60',
    order: 9,
    title: 'Vento Laterale 60 km/h (Furgone vs Sportiva)',
    condition: 'Vento trasversale a 60 km/h in rettilineo a 90 km/h',
    expectedRange: 'Forza e rollio Furgone > 1.4x Sportiva',
  },
  {
    id: 'cold_black_ice_consumption',
    order: 10,
    title: 'Ghiaccio Nero (-4°C), Invernali vs Slick & Consumi',
    condition: 'Pioggia a -4°C, più consumo in salita/fango e calo massa serbatoio',
    expectedRange: 'BlackIce=Sì · Inv > Slick · Fango > Pianura · Massa ↓',
  },
  {
    id: 'slick_tire_heating_25s',
    order: 11,
    title: 'Riscaldamento Gomme Slick in Pista (25s)',
    condition: 'Guida sportiva 25s su asfalto asciutto a 20°C (curve veloci + frenate 90–130 km/h)',
    expectedRange: 'Slick >= 62.0 °C · Crociera < 48.0 °C',
  },
  {
    id: 'sportiva_rwd_esp_stability',
    order: 12,
    title: 'Stabilità Sportiva RWD in Curva a 100 km/h (ESP ON)',
    condition: 'Sportiva RWD in curva veloce a 100 km/h sotto gas con ESP attivo',
    expectedRange: '|Angolo Deriva| < 12.0° (linea stabile)',
  },
];

function makeFlatOrSlopeSampler(
  surfaceType: SurfaceType = 'dry_asphalt',
  level: SurfaceLevel = 2,
  slope: number = 0
): (x: number, z: number) => TerrainSample {
  const denom = Math.sqrt(1 + slope * slope);
  const ny = 1 / denom;
  const nz = slope / denom;
  const surface = SURFACE_CATALOG[surfaceType].levels[level];
  return (_x: number, z: number) => ({
    height: -z * slope,
    normalX: 0,
    normalY: ny,
    normalZ: nz,
    surface,
    onRamp: slope !== 0,
  });
}

function primeEngineSpeed(
  engine: VehiclePhysicsEngine,
  wheelRadiusM: number,
  speedMs: number
): void {
  engine.vel.z = -speedMs;
  const internalWheels = (engine as unknown as { wheels: Record<string, { omega: number }> })
    .wheels;
  for (const id of ['FL', 'FR', 'F2L', 'F2R', 'RL', 'RR', 'R2L', 'R2R']) {
    if (internalWheels[id]) {
      internalWheels[id].omega = speedMs / wheelRadiusM;
    }
  }
}

function runTestById(id: string): PhysicsDiagnosticResult {
  const t0 = performance.now();
  const spec = PHYSICS_DIAGNOSTIC_SPECS.find((s) => s.id === id)!;

  switch (id) {
    case 'hill_hold_15': {
      const engine = new VehiclePhysicsEngine();
      engine.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2, 0.15));
      engine.reset(0, 0, 0);
      // Roll briefly and brake to standstill to latch service-brake hill hold, then hold 3s
      engine.vel.z = -0.9;
      for (let i = 0; i < 60; i++) {
        engine.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
      }
      for (let i = 0; i < 360; i++) {
        engine.step(1 / 120, { throttle: 0, brake: 0.85, steer: 0, handbrake: false });
      }
      const speedKmh = engine.getTelemetrySnapshot().speedKmh;
      return {
        ...spec,
        measuredValue: `${speedKmh.toFixed(3)} km/h`,
        passed: speedKmh < 0.1,
        durationMs: performance.now() - t0,
      };
    }

    case 'dry_braking_100': {
      const setup = createSetupFromBodyType('utilitaria', {
        drivetrain: 'FWD',
        aids: { abs: true, tcs: true, esp: true },
      });
      const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
      const engine = new VehiclePhysicsEngine();
      engine.setVehicleSetup(setup);
      engine.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
      engine.reset(0, 0, 0);
      primeEngineSpeed(engine, r, 100 / 3.6);
      const z0 = engine.pos.z;
      for (let i = 0; i < 1200; i++) {
        engine.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
        if (engine.getTelemetrySnapshot().speedKmh <= 0.5) break;
      }
      const distM = Math.abs(engine.pos.z - z0);
      return {
        ...spec,
        measuredValue: `${distM.toFixed(1)} m`,
        passed: distM >= 34 && distM <= 48,
        durationMs: performance.now() - t0,
      };
    }

    case 'ice_braking_100': {
      const setup = createSetupFromBodyType('utilitaria', {
        aids: { abs: true, tcs: true, esp: true },
      });
      const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
      const engine = new VehiclePhysicsEngine();
      engine.setVehicleSetup(setup);
      engine.setCustomGroundSampler(makeFlatOrSlopeSampler('snow_ice', 3));
      engine.reset(0, 0, 0);
      primeEngineSpeed(engine, r, 100 / 3.6);
      let distM = 0;
      let prevZ = engine.pos.z;
      for (let i = 0; i < 5400; i++) {
        engine.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
        distM += Math.abs(engine.pos.z - prevZ);
        if (Math.abs(engine.pos.z) > 180) {
          engine.pos.z = 0;
        }
        prevZ = engine.pos.z;
        if (engine.getTelemetrySnapshot().speedKmh <= 1.0) break;
      }
      return {
        ...spec,
        measuredValue: `${distM.toFixed(1)} m`,
        passed: distM > 160,
        durationMs: performance.now() - t0,
      };
    }

    case 'skidpad_75_glat': {
      const setup = createSetupFromBodyType('sportiva', {
        aids: { abs: true, tcs: true, esp: true },
      });
      const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
      const engine = new VehiclePhysicsEngine();
      engine.setVehicleSetup(setup);
      engine.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
      engine.reset(0, 0, 0);
      primeEngineSpeed(engine, r, 75 / 3.6);
      let minSteadyGLat = 99;
      let avgSteadyGLat = 0;
      let steadyCount = 0;
      for (let i = 0; i < 360; i++) {
        engine.step(1 / 120, { throttle: 0.42, brake: 0, steer: 1.0, handbrake: false });
        if (i >= 120) {
          const g = Math.abs(engine.getTelemetrySnapshot().gLateral);
          minSteadyGLat = Math.min(minSteadyGLat, g);
          avgSteadyGLat += g;
          steadyCount++;
        }
      }
      avgSteadyGLat /= Math.max(1, steadyCount);
      return {
        ...spec,
        measuredValue: `min ${minSteadyGLat.toFixed(2)} g · med ${avgSteadyGLat.toFixed(2)} g`,
        passed: minSteadyGLat >= 0.80,
        durationMs: performance.now() - t0,
      };
    }

    case 'brake_load_transfer': {
      const setup = createSetupFromBodyType('utilitaria', {
        aids: { abs: true, tcs: true, esp: true },
      });
      const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
      const engine = new VehiclePhysicsEngine();
      engine.setVehicleSetup(setup);
      engine.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
      engine.reset(0, 0, 0);
      const staticSnap = engine.getTelemetrySnapshot();
      const staticFrontKg = staticSnap.wheels.FL.verticalLoadKg + staticSnap.wheels.FR.verticalLoadKg;
      const staticRearKg = staticSnap.wheels.RL.verticalLoadKg + staticSnap.wheels.RR.verticalLoadKg;

      primeEngineSpeed(engine, r, 100 / 3.6);
      let peakFrontKg = staticFrontKg;
      let minRearKg = staticRearKg;
      for (let i = 0; i < 120; i++) {
        engine.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
        const sn = engine.getTelemetrySnapshot();
        if (sn.speedKmh > 25) {
          peakFrontKg = Math.max(peakFrontKg, sn.wheels.FL.verticalLoadKg + sn.wheels.FR.verticalLoadKg);
          minRearKg = Math.min(minRearKg, sn.wheels.RL.verticalLoadKg + sn.wheels.RR.verticalLoadKg);
        }
      }
      const passed = peakFrontKg > staticFrontKg * 1.15 && minRearKg < staticRearKg * 0.85;
      return {
        ...spec,
        measuredValue: `Ant ${Math.round(staticFrontKg)}→${Math.round(peakFrontKg)} kg · Post ${Math.round(staticRearKg)}→${Math.round(minRearKg)} kg`,
        passed,
        durationMs: performance.now() - t0,
      };
    }

    case 'top_speed_real': {
      const measureTopKmh = (bodyType: 'utilitaria' | 'camion', powerHp: number) => {
        const setup = createSetupFromBodyType(bodyType, { powerHp });
        const engine = new VehiclePhysicsEngine();
        engine.setVehicleSetup(setup);
        engine.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
        engine.reset(0, 0, 0);
        for (let i = 0; i < 3600; i++) {
          engine.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false });
          if (Math.abs(engine.pos.z) > 180) {
            engine.pos.z = 0;
          }
        }
        return engine.getTelemetrySnapshot().speedKmh;
      };
      const utilKmh = measureTopKmh('utilitaria', 95);
      const camionKmh = measureTopKmh('camion', 320);
      const passed = utilKmh >= 165 && utilKmh <= 205 && camionKmh >= 105 && camionKmh <= 140;
      return {
        ...spec,
        measuredValue: `Util. ${utilKmh.toFixed(1)} km/h · Camion ${camionKmh.toFixed(1)} km/h`,
        passed,
        durationMs: performance.now() - t0,
      };
    }

    case 'aero_downforce_180': {
      const setup = createSetupFromBodyType('sportiva', {
        aeroLevel: 'high',
        powerHp: 450,
      });
      const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
      const engine = new VehiclePhysicsEngine();
      engine.setVehicleSetup(setup);
      engine.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
      engine.reset(0, 0, 0);
      const staticWheelSumKg = Object.values(engine.getTelemetrySnapshot().wheels).reduce(
        (acc, w) => acc + w.verticalLoadKg,
        0
      );
      primeEngineSpeed(engine, r, 180 / 3.6);
      for (let i = 0; i < 60; i++) {
        engine.step(1 / 120, { throttle: 0.4, brake: 0, steer: 0, handbrake: false });
      }
      const snap = engine.getTelemetrySnapshot();
      const load180Kg = Object.values(snap.wheels).reduce((acc, w) => acc + w.verticalLoadKg, 0);
      const aeroKg = snap.aeroDownforceKg;
      return {
        ...spec,
        measuredValue: `+${aeroKg.toFixed(1)} kg aero (${Math.round(staticWheelSumKg)}→${Math.round(load180Kg)} kg)`,
        passed: aeroKg > 90 && load180Kg > staticWheelSumKg + 80,
        durationMs: performance.now() - t0,
      };
    }

    case 'coasting_100_5s': {
      const setup = createSetupFromBodyType('utilitaria');
      const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
      const engine = new VehiclePhysicsEngine();
      engine.setVehicleSetup(setup);
      engine.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
      engine.reset(0, 0, 0);
      primeEngineSpeed(engine, r, 100 / 3.6);
      for (let i = 0; i < 600; i++) {
        engine.step(1 / 120, { throttle: 0, brake: 0, steer: 0, handbrake: false });
        if (Math.abs(engine.pos.z) > 180) {
          engine.pos.z = 0;
        }
      }
      const endKmh = engine.getTelemetrySnapshot().speedKmh;
      return {
        ...spec,
        measuredValue: `${endKmh.toFixed(1)} km/h`,
        passed: endKmh >= 65 && endKmh <= 92,
        durationMs: performance.now() - t0,
      };
    }

    case 'crosswind_60': {
      const runWindCase = (bodyType: 'furgone' | 'sportiva') => {
        const setup = createSetupFromBodyType(bodyType);
        const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
        const engine = new VehiclePhysicsEngine();
        engine.setVehicleSetup(setup);
        engine.setEnvironmentConfig({
          ...DEFAULT_ENVIRONMENT_CONFIG,
          windSpeedKmh: 60,
          windDirectionDeg: 90,
        });
        engine.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
        engine.reset(0, 0, 0);
        primeEngineSpeed(engine, r, 90 / 3.6);
        let maxWindN = 0;
        let maxRollDeg = 0;
        for (let i = 0; i < 180; i++) {
          engine.step(1 / 120, { throttle: 0.25, brake: 0, steer: 0, handbrake: false });
          const sn = engine.getTelemetrySnapshot();
          maxWindN = Math.max(maxWindN, Math.abs(sn.crosswindForceN));
          maxRollDeg = Math.max(maxRollDeg, Math.abs((sn.rollRad * 180) / Math.PI));
        }
        return { maxWindN, maxRollDeg };
      };
      const furg = runWindCase('furgone');
      const sport = runWindCase('sportiva');
      const passed =
        furg.maxWindN > sport.maxWindN * 1.4 && furg.maxRollDeg > sport.maxRollDeg * 1.4;
      return {
        ...spec,
        measuredValue: `Furg. ${Math.round(furg.maxWindN)} N (${furg.maxRollDeg.toFixed(2)}°) vs Sport. ${Math.round(sport.maxWindN)} N (${sport.maxRollDeg.toFixed(2)}°)`,
        passed,
        durationMs: performance.now() - t0,
      };
    }

    case 'slick_tire_heating_25s': {
      const trackSetup = createSetupFromBodyType('sportiva', {
        tireCompound: 'slick',
        aids: { abs: true, tcs: true, esp: true },
      });
      const r = computeVehicleEngineeringEstimate(trackSetup).wheelRadiusM;
      const trackEng = new VehiclePhysicsEngine();
      trackEng.setVehicleSetup(trackSetup);
      trackEng.setEnvironmentConfig({ ...DEFAULT_ENVIRONMENT_CONFIG, temperatureC: 20, weather: 'sunny' });
      trackEng.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
      trackEng.reset(0, 0, 0);
      primeEngineSpeed(trackEng, r, 110 / 3.6);

      // 25 seconds (1500 steps @ 60Hz) of alternating fast corners, braking & acceleration (90–130 km/h)
      for (let i = 0; i < 1500; i++) {
        const cyclePos = (i % 280) / 280; // ~4.67s cycle
        let steer = 0;
        let throttle = 0;
        let brake = 0;
        const spdKmh = trackEng.getTelemetrySnapshot().speedKmh;
        if (cyclePos < 0.38) {
          steer = -0.82;
          throttle = spdKmh < 122 ? 0.85 : 0.45;
        } else if (cyclePos < 0.49) {
          steer = 0;
          brake = spdKmh > 88 ? 0.65 : 0;
          throttle = spdKmh <= 88 ? 0.5 : 0;
        } else if (cyclePos < 0.87) {
          steer = 0.82;
          throttle = spdKmh < 122 ? 0.85 : 0.45;
        } else {
          steer = 0;
          throttle = spdKmh < 126 ? 0.92 : 0.35;
        }
        trackEng.step(1 / 60, { throttle, brake, steer, handbrake: false });
        if (Math.hypot(trackEng.pos.x, trackEng.pos.z) > 200) {
          trackEng.pos.x = 0;
          trackEng.pos.z = 0;
        }
      }
      const trackSnap = trackEng.getTelemetrySnapshot();
      const slickAvgTempC =
        (trackSnap.wheels.FL.tireTempC +
          trackSnap.wheels.FR.tireTempC +
          trackSnap.wheels.RL.tireTempC +
          trackSnap.wheels.RR.tireTempC) /
        4;
      const slickMaxTempC = Math.max(
        trackSnap.wheels.FL.tireTempC,
        trackSnap.wheels.FR.tireTempC,
        trackSnap.wheels.RL.tireTempC,
        trackSnap.wheels.RR.tireTempC
      );

      // Straight-line slow/normal cruise sanity check (60 km/h for 25s -> must NOT overheat)
      const cruiseSetup = createSetupFromBodyType('utilitaria', { tireCompound: 'street' });
      const rCruise = computeVehicleEngineeringEstimate(cruiseSetup).wheelRadiusM;
      const cruiseEng = new VehiclePhysicsEngine();
      cruiseEng.setVehicleSetup(cruiseSetup);
      cruiseEng.setEnvironmentConfig({ ...DEFAULT_ENVIRONMENT_CONFIG, temperatureC: 20, weather: 'sunny' });
      cruiseEng.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
      cruiseEng.reset(0, 0, 0);
      primeEngineSpeed(cruiseEng, rCruise, 60 / 3.6);
      for (let i = 0; i < 1500; i++) {
        const spdKmh = cruiseEng.getTelemetrySnapshot().speedKmh;
        cruiseEng.step(1 / 60, {
          throttle: spdKmh < 60 ? 0.25 : 0.12,
          brake: 0,
          steer: 0,
          handbrake: false,
        });
        if (Math.abs(cruiseEng.pos.z) > 180) cruiseEng.pos.z = 0;
      }
      const cruiseSnap = cruiseEng.getTelemetrySnapshot();
      const cruiseAvgTempC =
        (cruiseSnap.wheels.FL.tireTempC +
          cruiseSnap.wheels.FR.tireTempC +
          cruiseSnap.wheels.RL.tireTempC +
          cruiseSnap.wheels.RR.tireTempC) /
        4;

      const passed =
        slickMaxTempC >= 62.0 &&
        slickAvgTempC >= 60.0 &&
        slickMaxTempC <= 105.0 &&
        cruiseAvgTempC < 48.0;

      return {
        ...spec,
        measuredValue: `Slick med ${slickAvgTempC.toFixed(1)}°C (picco ${slickMaxTempC.toFixed(1)}°C) · Crociera ${cruiseAvgTempC.toFixed(1)}°C`,
        passed,
        durationMs: performance.now() - t0,
      };
    }

    case 'sportiva_rwd_esp_stability': {
      const setup = createSetupFromBodyType('sportiva', {
        drivetrain: 'RWD',
        aids: { abs: true, tcs: true, esp: true },
      });
      const r = computeVehicleEngineeringEstimate(setup).wheelRadiusM;
      const engine = new VehiclePhysicsEngine();
      engine.setVehicleSetup(setup);
      engine.setCustomGroundSampler(makeFlatOrSlopeSampler('dry_asphalt', 2));
      engine.reset(0, 0, 0);
      primeEngineSpeed(engine, r, 100 / 3.6);

      let maxAbsSlipDeg = 0;
      let maxGLat = 0;
      for (let i = 0; i < 360; i++) {
        engine.step(1 / 120, { throttle: 0.88, brake: 0, steer: 0.88, handbrake: false });
        const sn = engine.getTelemetrySnapshot();
        const localVel = (
          engine as unknown as { _chassisLocalVel: { x: number; z: number } }
        )._chassisLocalVel;
        const slipDeg =
          (Math.atan2(Math.abs(localVel.x), Math.max(4.0, Math.abs(localVel.z))) * 180) / Math.PI;
        maxAbsSlipDeg = Math.max(maxAbsSlipDeg, slipDeg);
        maxGLat = Math.max(maxGLat, Math.abs(sn.gLateral));
      }
      const endSpeedKmh = engine.getTelemetrySnapshot().speedKmh;
      const passed = maxAbsSlipDeg < 12.0 && endSpeedKmh > 65 && maxGLat >= 0.70;
      return {
        ...spec,
        measuredValue: `Max deriva ${maxAbsSlipDeg.toFixed(1)}° · ${maxGLat.toFixed(2)}g · fine ${endSpeedKmh.toFixed(0)} km/h`,
        passed,
        durationMs: performance.now() - t0,
      };
    }

    case 'cold_black_ice_consumption':
    default: {
      const runColdCompound = (tireCompound: 'slick' | 'winter') => {
        const setup = createSetupFromBodyType('utilitaria', { tireCompound });
        const engine = new VehiclePhysicsEngine();
        engine.setVehicleSetup(setup);
        engine.setEnvironmentConfig({
          ...DEFAULT_ENVIRONMENT_CONFIG,
          weather: 'light_rain',
          temperatureC: -4,
        });
        engine.setCustomGroundSampler(makeFlatOrSlopeSampler('wet_asphalt', 2));
        engine.reset(0, 0, 0);
        engine.vel.z = -15;
        engine.step(1 / 60, { throttle: 0.1, brake: 0, steer: 0, handbrake: false });
        const fl = engine.getTelemetrySnapshot().wheels.FL;
        return { isBlackIce: fl.isBlackIce, mu: fl.effectiveMu };
      };
      const slick = runColdCompound('slick');
      const winter = runColdCompound('winter');

      const consSetup = createSetupFromBodyType('sportiva', {
        infiniteFuel: false,
        drivetrain: 'AWD',
        powerHp: 380,
        tankCapacityL: 55,
      });
      const r = computeVehicleEngineeringEstimate(consSetup).wheelRadiusM;
      const runCons = (type: SurfaceType, level: SurfaceLevel, slope: number, steps: number) => {
        const engine = new VehiclePhysicsEngine();
        engine.setVehicleSetup(consSetup);
        engine.setCustomGroundSampler(makeFlatOrSlopeSampler(type, level, slope));
        engine.reset(0, 0, 0);
        const startMassKg = engine.getTelemetrySnapshot().totalMassKg;
        primeEngineSpeed(engine, r, 50 / 3.6);
        for (let i = 0; i < steps; i++) {
          engine.step(1 / 60, { throttle: 0.65, brake: 0, steer: 0, handbrake: false });
          if (Math.abs(engine.pos.z) > 180) {
            engine.pos.z = 0;
          }
        }
        const sn = engine.getTelemetrySnapshot();
        return {
          l100: sn.instantConsumptionPer100Km,
          startMassKg,
          endMassKg: sn.totalMassKg,
        };
      };
      const flat = runCons('dry_asphalt', 2, 0, 1200);
      const mudSlope = runCons('dirt_mud', 1, 0.06, 1200);
      const longMass = runCons('dry_asphalt', 2, 0, 3600);

      const passed =
        slick.isBlackIce &&
        winter.isBlackIce &&
        winter.mu > slick.mu &&
        mudSlope.l100 > flat.l100 &&
        longMass.endMassKg < longMass.startMassKg;

      return {
        ...spec,
        measuredValue: `μ Inv ${winter.mu.toFixed(2)}>${slick.mu.toFixed(2)} · ${mudSlope.l100.toFixed(1)}>${flat.l100.toFixed(1)} L/100 · ${longMass.startMassKg}→${longMass.endMassKg} kg`,
        passed,
        durationMs: performance.now() - t0,
      };
    }
  }
}

export function runAllPhysicsDiagnosticsSync(): PhysicsDiagnosticResult[] {
  return PHYSICS_DIAGNOSTIC_SPECS.map((spec) => runTestById(spec.id));
}

export async function runPhysicsDiagnosticSuite(
  onProgress?: (completed: number, total: number, latest: PhysicsDiagnosticResult) => void
): Promise<PhysicsDiagnosticResult[]> {
  const results: PhysicsDiagnosticResult[] = [];
  const total = PHYSICS_DIAGNOSTIC_SPECS.length;
  for (let i = 0; i < total; i++) {
    const res = runTestById(PHYSICS_DIAGNOSTIC_SPECS[i].id);
    results.push(res);
    onProgress?.(i + 1, total, res);
    // Yield to browser event loop between isolated tests so UI updates smoothly without freezing
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return results;
}

export interface VehicleBenchCheckItem {
  id: string;
  label: string;
  value: string;
  expectedHint: string;
  status: 'ok' | 'warn' | 'fail';
}

export interface VehicleTrackBenchReport {
  vehicleLabel: string;
  powerHp: number;
  totalMassKg: number;
  drivetrain: DrivetrainType;
  engineType: EngineType;
  redlineRpm: number;
  peakRpmReached: number;
  zeroTo50Sec: number | null;
  zeroTo100Sec: number | null;
  topSpeedKmh: number;
  brakingStartKmh: number;
  brakingDistanceM: number;
  brakingPeakDecelG: number;
  maxLateralG: number;
  downforceRefSpeedKmh: number;
  aeroDownforceAtRefKg: number;
  ssf: number;
  frontWeightPct: number;
  rearWeightPct: number;
  maxSuspensionComp: number;
  hasBottomingIssue: boolean;
  avgConsumptionPer100Km: number;
  consumptionUnit: 'L/100km' | 'kWh/100km';
  passed: boolean;
  anomalies: string[];
  checks: VehicleBenchCheckItem[];
  durationMs: number;
}

export function runVehicleTrackBenchTest(setup: VehicleSetup): VehicleTrackBenchReport {
  const t0 = performance.now();
  const est = computeVehicleEngineeringEstimate(setup);
  const pt = resolveEffectivePowertrain(setup);
  const drySampler = makeFlatOrSlopeSampler('dry_asphalt', 2);
  const benchEnv = {
    ...DEFAULT_ENVIRONMENT_CONFIG,
    weather: 'sunny' as const,
    temperatureC: 20,
    windSpeedKmh: 0,
  };

  // Phase 1: Static settle & weight balance
  const accelEng = new VehiclePhysicsEngine();
  accelEng.setVehicleSetup(setup);
  accelEng.setEnvironmentConfig(benchEnv);
  accelEng.setCustomGroundSampler(drySampler);
  accelEng.reset(0, 0, 0);
  for (let i = 0; i < 45; i++) {
    accelEng.step(1 / 120, { throttle: 0, brake: 0.9, steer: 0, handbrake: false });
  }
  const staticSnap = accelEng.getTelemetrySnapshot();
  let frontKg = 0;
  let rearKg = 0;
  for (const w of staticSnap.allWheels) {
    if (w.isFront) frontKg += w.verticalLoadKg;
    else rearKg += w.verticalLoadKg;
  }
  const totalLoadKg = Math.max(1, frontKg + rearKg);
  const frontWeightPct = Math.round((frontKg / totalLoadKg) * 100);
  const rearWeightPct = 100 - frontWeightPct;

  // Phase 2: 0 -> Vmax full-throttle acceleration run (up to 38 seconds @ 60Hz steps = 120Hz physics)
  let zeroTo50Sec: number | null = null;
  let zeroTo100Sec: number | null = null;
  let topSpeedKmh = 0;
  let peakRpmReached = 0;
  let maxSuspensionComp = 0;
  let bottomingTicks = 0;
  let downforceAt180Kg: number | null = null;
  let downforceAtPeakKg = 0;
  let hasNaN = false;
  let prevSampledSpeed = 0;

  const dtAccel = 1 / 60;
  for (let i = 1; i <= 2280; i++) {
    const tSec = i * dtAccel;
    accelEng.step(dtAccel, { throttle: 1, brake: 0, steer: 0, handbrake: false });
    if (Math.abs(accelEng.pos.z) > 200) {
      accelEng.pos.z = 0;
    }
    const sn = accelEng.getTelemetrySnapshot();
    if (!Number.isFinite(sn.speedKmh) || !Number.isFinite(sn.posY) || !Number.isFinite(sn.rpm)) {
      hasNaN = true;
      break;
    }
    if (zeroTo50Sec === null && sn.speedKmh >= 50) {
      zeroTo50Sec = tSec;
    }
    if (zeroTo100Sec === null && sn.speedKmh >= 100) {
      zeroTo100Sec = tSec;
    }
    if (sn.speedKmh > topSpeedKmh) {
      topSpeedKmh = sn.speedKmh;
      downforceAtPeakKg = sn.aeroDownforceKg;
    }
    if (downforceAt180Kg === null && sn.speedKmh >= 180) {
      downforceAt180Kg = sn.aeroDownforceKg;
    }
    if (sn.rpm > peakRpmReached) {
      peakRpmReached = sn.rpm;
    }
    for (const w of sn.allWheels) {
      maxSuspensionComp = Math.max(maxSuspensionComp, w.suspensionCompression);
      if (w.suspensionCompression >= 0.992) {
        bottomingTicks++;
      }
    }
    // Early plateau exit after 14s when speed stabilized within 0.15 km/h over 2s
    if (i % 120 === 0) {
      if (tSec >= 14 && sn.speedKmh > 18 && Math.abs(sn.speedKmh - prevSampledSpeed) < 0.15) {
        break;
      }
      prevSampledSpeed = sn.speedKmh;
    }
  }

  // Phase 2b: Steady-cruise consumption run (~85% of Vmax or 95 km/h max)
  const consEng = new VehiclePhysicsEngine();
  consEng.setVehicleSetup(setup);
  consEng.setEnvironmentConfig(benchEnv);
  consEng.setCustomGroundSampler(drySampler);
  consEng.reset(0, 0, 0);
  const targetCruiseKmh = Math.max(28, Math.min(95, topSpeedKmh * 0.78));
  primeEngineSpeed(consEng, est.wheelRadiusM, targetCruiseKmh / 3.6);
  let consSum = 0;
  let consCount = 0;
  for (let i = 0; i < 360; i++) {
    const curKmh = consEng.getTelemetrySnapshot().speedKmh;
    const cruiseThrottle = Math.max(0.06, Math.min(0.95, 0.22 + (targetCruiseKmh - curKmh) * 0.04));
    consEng.step(1 / 60, { throttle: cruiseThrottle, brake: 0, steer: 0, handbrake: false });
    if (Math.abs(consEng.pos.z) > 200) consEng.pos.z = 0;
    if (i >= 180) {
      const sn = consEng.getTelemetrySnapshot();
      if (Number.isFinite(sn.instantConsumptionPer100Km) && sn.instantConsumptionPer100Km >= 0) {
        consSum += sn.instantConsumptionPer100Km;
        consCount++;
      }
    }
  }
  const avgConsumptionPer100Km = consCount > 0 ? consSum / consCount : 0;
  const consumptionUnit = setup.engineType === 'electric' ? 'kWh/100km' : 'L/100km';

  // Phase 3: Braking distance from 100 km/h (or 90% of Vmax if slower than 104 km/h)
  const brakingStartKmh = topSpeedKmh >= 104 ? 100 : Math.max(25, Math.round(topSpeedKmh * 0.9));
  const brakeEng = new VehiclePhysicsEngine();
  brakeEng.setVehicleSetup(setup);
  brakeEng.setEnvironmentConfig(benchEnv);
  brakeEng.setCustomGroundSampler(drySampler);
  brakeEng.reset(0, 0, 0);
  primeEngineSpeed(brakeEng, est.wheelRadiusM, brakingStartKmh / 3.6);
  for (let i = 0; i < 8; i++) {
    brakeEng.step(1 / 120, { throttle: 0.08, brake: 0, steer: 0, handbrake: false });
  }
  let brakingDistanceM = 0;
  let brakingPeakDecelG = 0;
  let prevZ = brakeEng.pos.z;
  for (let i = 0; i < 1440; i++) {
    brakeEng.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
    brakingDistanceM += Math.abs(brakeEng.pos.z - prevZ);
    if (Math.abs(brakeEng.pos.z) > 190) {
      brakeEng.pos.z = 0;
    }
    prevZ = brakeEng.pos.z;
    const sn = brakeEng.getTelemetrySnapshot();
    if (!Number.isFinite(sn.speedKmh)) {
      hasNaN = true;
      break;
    }
    brakingPeakDecelG = Math.max(brakingPeakDecelG, Math.abs(sn.gLongitudinal));
    for (const w of sn.allWheels) {
      maxSuspensionComp = Math.max(maxSuspensionComp, w.suspensionCompression);
      if (w.suspensionCompression >= 0.992) bottomingTicks++;
    }
    if (sn.speedKmh <= 0.6) break;
  }

  // Phase 4: Cornering / Skidpad test (medium speed + high-speed aero sweep if fast)
  let maxLateralG = 0;
  let overturnedDuringTest = false;
  const cornerSpeedsKmh =
    topSpeedKmh >= 240
      ? [Math.min(105, topSpeedKmh * 0.45), Math.min(205, topSpeedKmh * 0.72)]
      : [Math.max(24, Math.min(95, topSpeedKmh * 0.68))];

  for (const spdKmh of cornerSpeedsKmh) {
    const skidEng = new VehiclePhysicsEngine();
    skidEng.setVehicleSetup(setup);
    skidEng.setEnvironmentConfig(benchEnv);
    skidEng.setCustomGroundSampler(drySampler);
    skidEng.reset(0, 0, 0);
    primeEngineSpeed(skidEng, est.wheelRadiusM, spdKmh / 3.6);
    for (let i = 0; i < 240; i++) {
      const steerRamp = Math.min(1, i / 50) * 0.85;
      skidEng.step(1 / 120, {
        throttle: spdKmh > 140 ? 0.85 : 0.55,
        brake: 0,
        steer: steerRamp,
        handbrake: false,
      });
      if (Math.hypot(skidEng.pos.x, skidEng.pos.z) > 200) {
        skidEng.pos.x = 0;
        skidEng.pos.z = 0;
      }
      const sn = skidEng.getTelemetrySnapshot();
      if (!Number.isFinite(sn.gLateral)) {
        hasNaN = true;
        break;
      }
      if (i >= 30) {
        maxLateralG = Math.max(maxLateralG, Math.abs(sn.gLateral));
      }
      if (sn.isOverturned) {
        overturnedDuringTest = true;
      }
      for (const w of sn.allWheels) {
        maxSuspensionComp = Math.max(maxSuspensionComp, w.suspensionCompression);
        if (w.suspensionCompression >= 0.992) bottomingTicks++;
      }
    }
  }

  const downforceRefSpeedKmh = downforceAt180Kg !== null ? 180 : Math.round(topSpeedKmh);
  const aeroDownforceAtRefKg = downforceAt180Kg !== null ? downforceAt180Kg : downforceAtPeakKg;
  const hasBottomingIssue = bottomingTicks > 18 && maxSuspensionComp >= 0.995;

  // Evaluate engineering sanity & anomaly checks
  const anomalies: string[] = [];
  const checks: VehicleBenchCheckItem[] = [];

  // 1. Stability & numerical integrity
  const ssf = est.staticStabilityFactor;
  const stabilityStatus: 'ok' | 'warn' | 'fail' =
    hasNaN || overturnedDuringTest || ssf < 0.72
      ? 'fail'
      : ssf < 0.92
        ? 'warn'
        : 'ok';
  if (hasNaN) anomalies.push('Rilevati valori numerici instabili (NaN) durante la simulazione.');
  if (overturnedDuringTest) anomalies.push('Ribaltamento rilevato durante la prova di tenuta in curva (SSF troppo basso).');
  if (ssf < 0.72) anomalies.push(`SSF critico (${ssf.toFixed(2)} < 0.72): rischio ribaltamento elevato.`);
  checks.push({
    id: 'stability',
    label: 'Stabilità Statico/Dinamica (SSF & Bilanciamento)',
    value: `SSF ${ssf.toFixed(2)} · Ant ${frontWeightPct}% / Post ${rearWeightPct}%`,
    expectedHint: 'SSF >= 0.92 · Nessun ribaltamento',
    status: stabilityStatus,
  });

  // 2. Top speed & power coherence
  let speedStatus: 'ok' | 'warn' | 'fail' = 'ok';
  let expectedSpeedHint = '45 – 420 km/h coerente con CV/CdA';
  if (pt.topSpeedCapKmh !== null) {
    expectedSpeedHint = `Limitata ~${Math.round(pt.topSpeedCapKmh)} km/h (±8)`;
    if (topSpeedKmh > pt.topSpeedCapKmh + 10 || topSpeedKmh < pt.topSpeedCapKmh * 0.72) {
      speedStatus = 'fail';
      anomalies.push(
        `Velocità massima (${topSpeedKmh.toFixed(1)} km/h) fuori dal limitatore impostato (${Math.round(pt.topSpeedCapKmh)} km/h).`
      );
    }
  } else if (setup.aeroLevel === 'formula' || setup.bodyShape.bodyVariant === 'formula') {
    expectedSpeedHint = setup.powerHp >= 750 ? '>= 295 km/h' : '>= 215 km/h';
    const minFormula = setup.powerHp >= 750 ? 290 : 210;
    if (topSpeedKmh < minFormula) {
      speedStatus = 'fail';
      anomalies.push(`Monoposto sotto-velocità: Vmax ${topSpeedKmh.toFixed(1)} km/h < ${minFormula} km/h attesi.`);
    }
  } else if (setup.powerHp >= 650 && est.massBreakdown.totalMassKg <= 1250) {
    expectedSpeedHint = '>= 280 km/h';
    if (topSpeedKmh < 265) {
      speedStatus = 'fail';
      anomalies.push(`Prototipo ad alta potenza lento: Vmax ${topSpeedKmh.toFixed(1)} km/h.`);
    }
  } else if (topSpeedKmh < 35 || topSpeedKmh > 430) {
    speedStatus = 'fail';
    anomalies.push(`Velocità massima anomala: ${topSpeedKmh.toFixed(1)} km/h.`);
  }
  checks.push({
    id: 'top_speed',
    label: 'Velocità Massima Rilevata (Pista)',
    value: `${topSpeedKmh.toFixed(1)} km/h`,
    expectedHint: expectedSpeedHint,
    status: speedStatus,
  });

  // 3. Acceleration & RPM stretch
  const rpmRatio = peakRpmReached / Math.max(1000, pt.redlineRpm);
  const accelStatus: 'ok' | 'warn' | 'fail' =
    pt.topSpeedCapKmh !== null
      ? peakRpmReached >= 2200
        ? 'ok'
        : 'fail'
      : setup.engineType === 'electric'
        ? rpmRatio < 0.35
          ? 'fail'
          : rpmRatio < 0.55
            ? 'warn'
            : 'ok'
        : rpmRatio < 0.62
          ? 'fail'
          : rpmRatio < 0.75
            ? 'warn'
            : 'ok';
  if (accelStatus === 'fail') {
    anomalies.push(
      `Motore murato: picco ${Math.round(peakRpmReached)} RPM su ${Math.round(pt.redlineRpm)} RPM di zona rossa.`
    );
  }
  checks.push({
    id: 'accel_rpm',
    label: 'Accelerazione & Allungo Motore',
    value: `${
      zeroTo100Sec !== null
        ? `0-100: ${zeroTo100Sec.toFixed(2)}s`
        : zeroTo50Sec !== null
          ? `0-50: ${zeroTo50Sec.toFixed(2)}s (0-100: N/D)`
          : '0-100: N/D'
    } · Picco ${Math.round(peakRpmReached)} RPM`,
    expectedHint:
      pt.topSpeedCapKmh !== null
        ? `Limitata a ${Math.round(pt.topSpeedCapKmh)} km/h (regime fluido)`
        : setup.engineType === 'electric'
          ? `Allungo EV fino >= ${(pt.redlineRpm * 0.55).toFixed(0)} RPM`
          : `Allungo fino >= ${(pt.redlineRpm * 0.75).toFixed(0)} RPM`,
    status: accelStatus,
  });

  // 4. Braking performance
  const startMs = brakingStartKmh / 3.6;
  const avgBrakeG = (startMs * startMs) / (2 * Math.max(0.5, brakingDistanceM) * 9.81);
  const minExpectedBrakeG =
    setup.bodyType === 'camion' || setup.brakes.brakeType === 'air_heavy' ? 0.48 : 0.60;
  const brakeStatus: 'ok' | 'warn' | 'fail' =
    avgBrakeG < minExpectedBrakeG * 0.82 || brakingDistanceM < 2.5
      ? 'fail'
      : avgBrakeG < minExpectedBrakeG
        ? 'warn'
        : 'ok';
  if (brakeStatus === 'fail') {
    anomalies.push(
      `Frenata anomala: ${brakingDistanceM.toFixed(1)} m da ${brakingStartKmh} km/h (${avgBrakeG.toFixed(2)}g medi).`
    );
  }
  checks.push({
    id: 'braking',
    label: `Spazio di Frenata (${brakingStartKmh} → 0 km/h)`,
    value: `${brakingDistanceM.toFixed(1)} m (picco ${brakingPeakDecelG.toFixed(2)}g)`,
    expectedHint: `Decelerazione media >= ${minExpectedBrakeG.toFixed(2)}g`,
    status: brakeStatus,
  });

  // 5. Lateral grip & downforce
  const minLatG =
    setup.aeroLevel === 'formula'
      ? 1.45
      : setup.bodyType === 'camion' || setup.dimensions.groundClearanceM > 0.35
        ? 0.44
        : 0.62;
  const gripStatus: 'ok' | 'warn' | 'fail' =
    maxLateralG < minLatG * 0.78 ? 'fail' : maxLateralG < minLatG ? 'warn' : 'ok';
  if (gripStatus === 'fail') {
    anomalies.push(`Aderenza laterale insufficiente: ${maxLateralG.toFixed(2)}g < ${minLatG.toFixed(2)}g.`);
  }
  checks.push({
    id: 'lateral_aero',
    label: 'Aderenza Laterale & Carico Aero',
    value: `${maxLateralG.toFixed(2)} g · +${aeroDownforceAtRefKg.toFixed(0)} kg @ ${downforceRefSpeedKmh} km/h`,
    expectedHint: `Picco laterale >= ${minLatG.toFixed(2)}g`,
    status: gripStatus,
  });

  // 6. Suspension travel / bottoming & consumption
  const suspStatus: 'ok' | 'warn' | 'fail' =
    hasBottomingIssue && maxSuspensionComp >= 0.999 ? 'fail' : hasBottomingIssue ? 'warn' : 'ok';
  if (hasBottomingIssue) {
    anomalies.push(
      `Fondo corsa sospensioni rilevato (${(maxSuspensionComp * 100).toFixed(1)}% corsa): aumenta rigidezza o altezza da terra.`
    );
  }
  checks.push({
    id: 'suspension_cons',
    label: 'Sospensioni & Consumi in Crociera',
    value: `Corsa max ${(maxSuspensionComp * 100).toFixed(0)}% · ${avgConsumptionPer100Km.toFixed(1)} ${consumptionUnit}`,
    expectedHint: 'Nessun fondo corsa persistente (< 99%)',
    status: suspStatus,
  });

  const passed = anomalies.length === 0 && checks.every((c) => c.status !== 'fail');
  const garageMatch = setup.garagePresetId
    ? GARAGE_CATALOG.find((g) => g.id === setup.garagePresetId)?.label
    : undefined;
  const vehicleLabel =
    setup.customName?.trim() ||
    garageMatch ||
    `${setup.bodyType.toUpperCase()} · ${setup.powerHp} CV · ${setup.drivetrain}`;

  return {
    vehicleLabel,
    powerHp: setup.powerHp,
    totalMassKg: est.massBreakdown.totalMassKg,
    drivetrain: setup.drivetrain,
    engineType: setup.engineType,
    redlineRpm: Math.round(pt.redlineRpm),
    peakRpmReached: Math.round(peakRpmReached),
    zeroTo50Sec,
    zeroTo100Sec,
    topSpeedKmh,
    brakingStartKmh,
    brakingDistanceM,
    brakingPeakDecelG,
    maxLateralG,
    downforceRefSpeedKmh,
    aeroDownforceAtRefKg,
    ssf,
    frontWeightPct,
    rearWeightPct,
    maxSuspensionComp,
    hasBottomingIssue,
    avgConsumptionPer100Km,
    consumptionUnit,
    passed,
    anomalies,
    checks,
    durationMs: performance.now() - t0,
  };
}

export const AB_COHERENCE_SPECS: PhysicsDiagnosticSpec[] = [
  {
    id: 'ab_sidewall',
    order: 1,
    title: 'Spalla Bassa vs Alta (35% vs 70%)',
    condition: 'Stessa auto e carico (3.600 N) a 3.5° di deriva su asciutto: 35% vs 70%',
    expectedRange: 'Fy(35%) > Fy(70%)',
  },
  {
    id: 'ab_load_fz0',
    order: 2,
    title: 'Carico/Peso (Fiat 500 520 kg vs Camion 6.500 kg) & Fz0',
    condition: 'Scala dimensionale Fz0 + frenata reale 100→0 su asfalto asciutto',
    expectedRange: 'Fz0 500 < Camion · 500 < Camion (m)',
  },
  {
    id: 'ab_arb_tlltd',
    order: 3,
    title: 'ARB Anteriore vs Posteriore (TLLTD)',
    condition: 'Stessa curva @ 86 km/h: solo ARB ant rigida (2.5×) vs solo ARB post rigida (2.5×)',
    expectedRange: 'Yaw(ARB post) > Yaw(ARB ant)',
  },
  {
    id: 'ab_diff',
    order: 4,
    title: 'Differenziale Aperto vs Bloccato (fondo misto)',
    condition: 'Partenza split-μ (SX asciutto / DX ghiaccio) per 2.0 s',
    expectedRange: 'ΔSlit Bloccato < Aperto & più vel.',
  },
  {
    id: 'ab_aids_3level',
    order: 5,
    title: 'Aiuti OFF vs MEDIO vs TOTALE (3 livelli)',
    condition: 'Sovrasterzo in curva veloce a gas aperto su RWD sportiva',
    expectedRange: 'Deriva TOTALE < MEDIO < OFF',
  },
  {
    id: 'ab_trail_braking',
    order: 6,
    title: 'Trail Braking / Lift-Off in curva',
    condition: 'Ingresso curva @ 88 km/h: rilascio/frenata 25% vs gas pieno 100%',
    expectedRange: 'Yaw(Trail/Lift) > Yaw(Gas 100%)',
  },
  {
    id: 'ab_smoke_squeal',
    order: 7,
    title: 'Fumo (tireSurfaceTempC) & Stridio',
    condition: 'Curva pulita vs sgommata asciutta (carcassa 55°C) vs bagnato',
    expectedRange: 'Pulita = 0 · Asciutto > 0 · Bagnato = 0',
  },
];

function runAbTestById(id: string): PhysicsDiagnosticResult {
  const spec = AB_COHERENCE_SPECS.find((s) => s.id === id)!;
  const t0 = performance.now();

  switch (id) {
    case 'ab_sidewall': {
      const dry = SURFACE_CATALOG.dry_asphalt.levels[2];
      const latVel = 20 * Math.tan((3.5 * Math.PI) / 180);
      const lowProf = solveTireForces({
        normalLoadN: 3600,
        longitudinalVelMs: 20,
        lateralVelMs: latVel,
        wheelLinearSpeedMs: 20,
        surface: dry,
        handbrakeFactor: 0,
        tireCompound: 'street',
        tireSectionWidthMm: 225,
        tireProfilePct: 35,
        wheelDiameterM: 0.66,
        tireTempC: 55,
      });
      const tallProf = solveTireForces({
        normalLoadN: 3600,
        longitudinalVelMs: 20,
        lateralVelMs: latVel,
        wheelLinearSpeedMs: 20,
        surface: dry,
        handbrakeFactor: 0,
        tireCompound: 'street',
        tireSectionWidthMm: 225,
        tireProfilePct: 70,
        wheelDiameterM: 0.66,
        tireTempC: 55,
      });
      const fy35 = Math.abs(lowProf.forceLateralN);
      const fy70 = Math.abs(tallProf.forceLateralN);
      return {
        ...spec,
        measuredValue: `35%: ${fy35.toFixed(0)} N vs 70%: ${fy70.toFixed(0)} N (+${(((fy35 / Math.max(1, fy70)) - 1) * 100).toFixed(1)}%)`,
        passed: fy35 > fy70 * 1.03,
        durationMs: performance.now() - t0,
      };
    }

    case 'ab_load_fz0': {
      const f500 =
        GARAGE_CATALOG.find((g) => g.id === 'fiat_500_epoca_70')?.setup ??
        createSetupFromBodyType('utilitaria', { massKg: 520 });
      const truckBase =
        GARAGE_CATALOG.find((g) => g.id === 'camion_autocarro')?.setup ??
        createSetupFromBodyType('camion');
      const truck6500: VehicleSetup = {
        ...truckBase,
        massKg: 6500,
        payloadKg: Math.max(0, 6500 - 3670),
      };
      const fz500 = computeTireReferenceLoadN(125, 0.51, 1.0);
      const fzTruck = computeTireReferenceLoadN(295, 0.92, 0.73);

      const brake100 = (s: VehicleSetup) => {
        const eng = new VehiclePhysicsEngine();
        eng.setCustomGroundSampler((): TerrainSample => ({
          height: 0,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          onRamp: false,
          surface: SURFACE_CATALOG.dry_asphalt.levels[2],
        }));
        eng.setVehicleSetup(s);
        eng.reset(0, 0, 0);
        eng.gear = 3;
        const r = computeVehicleEngineeringEstimate(s).wheelRadiusM;
        const v0 = 100 / 3.6;
        eng.vel.z = -v0;
        for (const wid of ['FL', 'FR', 'F2L', 'F2R', 'RL', 'RR', 'R2L', 'R2R'] as const) {
          (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[wid].omega = v0 / r;
        }
        const zStart = eng.pos.z;
        for (let i = 0; i < 2400; i++) {
          eng.step(1 / 120, { throttle: 0, brake: 1, steer: 0, handbrake: false });
          if (eng.getTelemetrySnapshot().speedKmh <= 0.8) break;
        }
        return zStart - eng.pos.z;
      };
      const d500 = brake100(f500);
      const dTruck = brake100(truck6500);
      return {
        ...spec,
        measuredValue: `Fz0 ${fz500.toFixed(0)}/${fzTruck.toFixed(0)} N · 100→0: ${d500.toFixed(1)}m / ${dTruck.toFixed(1)}m`,
        passed: fz500 < 2200 && fzTruck > 5000 && d500 >= 32 && d500 <= 62 && dTruck > d500 + 8 && dTruck <= 92,
        durationMs: performance.now() - t0,
      };
    }

    case 'ab_arb_tlltd': {
      const base = createSetupFromBodyType('sportiva', {
        aids: { abs: 'off', tcs: 'off', esp: 'off' },
      });
      const frontStiff: VehicleSetup = {
        ...base,
        suspension: { ...base.suspension, antiRollBarFrontMult: 2.5, antiRollBarRearMult: 0.4 },
      };
      const rearStiff: VehicleSetup = {
        ...base,
        suspension: { ...base.suspension, antiRollBarFrontMult: 0.4, antiRollBarRearMult: 2.5 },
      };
      const runYaw = (s: VehicleSetup) => {
        const eng = new VehiclePhysicsEngine();
        eng.setCustomGroundSampler((): TerrainSample => ({
          height: 0,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          onRamp: false,
          surface: SURFACE_CATALOG.dry_asphalt.levels[2],
        }));
        eng.setVehicleSetup(s);
        eng.reset(0, 0, 0);
        eng.gear = 3;
        const r = computeVehicleEngineeringEstimate(s).wheelRadiusM;
        const v0 = 24;
        eng.vel.z = -v0;
        for (const wid of ['FL', 'FR', 'RL', 'RR'] as const) {
          (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[wid].omega = v0 / r;
        }
        let peakYaw = 0;
        for (let i = 0; i < 240; i++) {
          eng.step(1 / 120, { throttle: 0.25, brake: 0, steer: 0.45, handbrake: false });
          peakYaw = Math.max(peakYaw, Math.abs(eng.angVel.y));
        }
        return peakYaw;
      };
      const yawFront = runYaw(frontStiff);
      const yawRear = runYaw(rearStiff);
      return {
        ...spec,
        measuredValue: `ARB Ant: ${yawFront.toFixed(3)} rad/s vs ARB Post: ${yawRear.toFixed(3)} rad/s`,
        passed: yawRear > yawFront + 0.012,
        durationMs: performance.now() - t0,
      };
    }

    case 'ab_diff': {
      const runSplitMu = (diff: 'open' | 'locked') => {
        const s = createSetupFromBodyType('sportiva', {
          drivetrain: 'RWD',
          differentialType: diff,
          powerHp: 280,
          aids: { abs: 'off', tcs: 'off', esp: 'off' },
        });
        const eng = new VehiclePhysicsEngine();
        eng.setVehicleSetup(s);
        eng.reset(0, 0, 0);
        eng.setCustomGroundSampler((x): TerrainSample => ({
          height: 0,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          onRamp: false,
          surface: x >= 0 ? SURFACE_CATALOG.snow_ice.levels[3] : SURFACE_CATALOG.dry_asphalt.levels[2],
        }));
        let peakDelta = 0;
        for (let i = 0; i < 220; i++) {
          eng.step(1 / 120, { throttle: 1, brake: 0, steer: 0, handbrake: false });
          const sn = eng.getTelemetrySnapshot();
          peakDelta = Math.max(peakDelta, Math.abs(sn.wheels.RR.omegaRadS - sn.wheels.RL.omegaRadS));
        }
        return {
          speedKmh: eng.getTelemetrySnapshot().speedKmh,
          peakDelta,
        };
      };
      const open = runSplitMu('open');
      const locked = runSplitMu('locked');
      return {
        ...spec,
        measuredValue: `Δω Aperto ${open.peakDelta.toFixed(1)} vs Blocc ${locked.peakDelta.toFixed(1)} rad/s · ${open.speedKmh.toFixed(1)}→${locked.speedKmh.toFixed(1)} km/h`,
        passed: locked.peakDelta < open.peakDelta * 0.55 && locked.speedKmh > open.speedKmh + 4,
        durationMs: performance.now() - t0,
      };
    }

    case 'ab_aids_3level': {
      const runSlide = (lvl: 'off' | 'sport' | 'full') => {
        const s = createSetupFromBodyType('sportiva', {
          drivetrain: 'RWD',
          powerHp: 460,
          differentialType: 'lsd',
          aids: { abs: lvl, tcs: lvl, esp: lvl },
        });
        const eng = new VehiclePhysicsEngine();
        eng.setCustomGroundSampler((): TerrainSample => ({
          height: 0,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          onRamp: false,
          surface: SURFACE_CATALOG.dry_asphalt.levels[2],
        }));
        eng.setVehicleSetup(s);
        eng.reset(0, 0, 0);
        eng.gear = 2;
        const r = computeVehicleEngineeringEstimate(s).wheelRadiusM;
        const v0 = 20;
        eng.vel.z = -v0;
        for (const wid of ['FL', 'FR', 'RL', 'RR'] as const) {
          (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[wid].omega = v0 / r;
        }
        let maxSlipDeg = 0;
        for (let i = 0; i < 360; i++) {
          eng.step(1 / 120, { throttle: 1, brake: 0, steer: 0.95, handbrake: false });
          const sn = eng.getTelemetrySnapshot();
          maxSlipDeg = Math.max(maxSlipDeg, sn.wheels.RL.slipAngleDeg, sn.wheels.RR.slipAngleDeg);
        }
        return maxSlipDeg;
      };
      const slipOff = runSlide('off');
      const slipSport = runSlide('sport');
      const slipFull = runSlide('full');
      return {
        ...spec,
        measuredValue: `Deriva post: TOTALE ${slipFull.toFixed(1)}° < MEDIO ${slipSport.toFixed(1)}° < OFF ${slipOff.toFixed(1)}°`,
        passed: slipFull < slipSport && slipSport < slipOff,
        durationMs: performance.now() - t0,
      };
    }

    case 'ab_trail_braking': {
      const runEntry = (throttle: number, brake: number) => {
        const s = createSetupFromBodyType('sportiva', {
          drivetrain: 'RWD',
          powerHp: 300,
          aids: { abs: 'off', tcs: 'off', esp: 'off' },
        });
        const eng = new VehiclePhysicsEngine();
        eng.setCustomGroundSampler((): TerrainSample => ({
          height: 0,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          onRamp: false,
          surface: SURFACE_CATALOG.dry_asphalt.levels[2],
        }));
        eng.setVehicleSetup(s);
        eng.reset(0, 0, 0);
        eng.gear = 3;
        const r = computeVehicleEngineeringEstimate(s).wheelRadiusM;
        const v0 = 88 / 3.6;
        eng.vel.z = -v0;
        for (const wid of ['FL', 'FR', 'RL', 'RR'] as const) {
          (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[wid].omega = v0 / r;
        }
        let peakYaw = 0;
        for (let i = 0; i < 160; i++) {
          eng.step(1 / 120, { throttle, brake, steer: 0.45, handbrake: false });
          peakYaw = Math.max(peakYaw, Math.abs(eng.angVel.y));
        }
        return peakYaw;
      };
      const yawFullGas = runEntry(0.85, 0.0);
      const yawTrail = runEntry(0.0, 0.25);
      return {
        ...spec,
        measuredValue: `Yaw Trail/Lift: ${yawTrail.toFixed(3)} rad/s vs Gas: ${yawFullGas.toFixed(3)} rad/s`,
        passed: yawTrail > yawFullGas + 0.02,
        durationMs: performance.now() - t0,
      };
    }

    case 'ab_smoke_squeal':
    default: {
      const checkSmokeGate = (
        surface: SurfaceType,
        throttle: number,
        brake: number,
        steer: number,
        initialTempC: number
      ) => {
        const s = createSetupFromBodyType('sportiva', {
          drivetrain: 'RWD',
          powerHp: 420,
          aids: { abs: 'off', tcs: 'off', esp: 'off' },
        });
        const eng = new VehiclePhysicsEngine();
        eng.setCustomGroundSampler((): TerrainSample => ({
          height: 0,
          normalX: 0,
          normalY: 1,
          normalZ: 0,
          onRamp: false,
          surface: SURFACE_CATALOG[surface].levels[2],
        }));
        eng.setVehicleSetup(s);
        eng.reset(0, 0, 0);
        if (steer > 0) eng.gear = 3;
        eng.setWheelTemperaturesForTest(initialTempC);
        const isDry = surface === 'dry_asphalt';
        let maxSurfaceC = initialTempC;
        let maxSmoke = 0;
        let maxUtil = 0;
        for (let i = 0; i < 240; i++) {
          if (i === 0 && steer > 0) {
            const r = computeVehicleEngineeringEstimate(s).wheelRadiusM;
            eng.vel.z = -18;
            for (const wid of ['FL', 'FR', 'RL', 'RR'] as const) {
              (eng as unknown as { wheels: Record<string, { omega: number }> }).wheels[wid].omega = 18 / r;
            }
          }
          eng.step(1 / 120, { throttle, brake, steer, handbrake: false });
          const sn = eng.getTelemetrySnapshot();
          for (const w of sn.allWheels) {
            maxSurfaceC = Math.max(maxSurfaceC, w.tireSurfaceTempC);
            maxUtil = Math.max(maxUtil, w.utilization);
            const frictionKw = w.frictionPowerWatts / 1000;
            const slipExcess = Math.max(0, Math.abs(w.slipRatio), w.slipAngleDeg / 18);
            const flashHot = w.tireSurfaceTempC >= 82 || frictionKw >= 10.0;
            if (isDry && !w.isBlackIce && slipExcess >= 0.24 && frictionKw >= 4.0 && flashHot) {
              const boost = Math.max(0, (w.tireSurfaceTempC - 82) / 55);
              const smoke = Math.min(1, Math.max((frictionKw - 4.0) / 24, boost * 0.9));
              maxSmoke = Math.max(maxSmoke, smoke);
            }
          }
        }
        return { maxSurfaceC, maxSmoke, maxUtil };
      };

      const calmTurn = checkSmokeGate('dry_asphalt', 0.15, 0, 0.18, 55);
      const dryBurnout = checkSmokeGate('dry_asphalt', 1.0, 0, 0, 55);
      const wetBurnout = checkSmokeGate('wet_asphalt', 1.0, 0, 0, 55);
      return {
        ...spec,
        measuredValue: `Pulita: ${calmTurn.maxSmoke.toFixed(2)} · Asciutto: ${dryBurnout.maxSmoke.toFixed(2)} (${dryBurnout.maxSurfaceC.toFixed(0)}°C sup.) · Bagnato: ${wetBurnout.maxSmoke.toFixed(2)}`,
        passed:
          calmTurn.maxSmoke === 0 &&
          dryBurnout.maxSmoke > 0.1 &&
          dryBurnout.maxSurfaceC >= 80 &&
          wetBurnout.maxSmoke === 0,
        durationMs: performance.now() - t0,
      };
    }
  }
}

export function runAllAbCoherenceTestsSync(): PhysicsDiagnosticResult[] {
  return AB_COHERENCE_SPECS.map((s) => runAbTestById(s.id));
}

export async function runAbCoherenceSuite(
  onProgress?: (completed: number, total: number, latest: PhysicsDiagnosticResult) => void
): Promise<PhysicsDiagnosticResult[]> {
  const results: PhysicsDiagnosticResult[] = [];
  const total = AB_COHERENCE_SPECS.length;
  for (let i = 0; i < total; i++) {
    const res = runAbTestById(AB_COHERENCE_SPECS[i].id);
    results.push(res);
    onProgress?.(i + 1, total, res);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return results;
}


