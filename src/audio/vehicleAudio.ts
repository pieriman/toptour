import type { SurfaceType } from '../physics/surfaces';
import type { CylinderCount, EngineType } from '../physics/vehicleConfig';
import type { VehicleTelemetry, WheelId } from '../physics/vehiclePhysics';

const WHEEL_IDS: WheelId[] = ['FL', 'FR', 'RL', 'RR'];

interface SurfaceAudioProfile {
  freqLow: number;
  freqHigh: number;
  q: number;
  levelScale: number;
  granularityModHz: number;
  granularityDepth: number;
}

const SURFACE_AUDIO_PROFILES: Record<SurfaceType, SurfaceAudioProfile> = {
  dry_asphalt: {
    freqLow: 1250,
    freqHigh: 2150,
    q: 6.2,
    levelScale: 0.34,
    granularityModHz: 0,
    granularityDepth: 0,
  },
  wet_asphalt: {
    freqLow: 750,
    freqHigh: 2350,
    q: 1.1,
    levelScale: 0.42,
    granularityModHz: 0,
    granularityDepth: 0,
  },
  dirt_mud: {
    freqLow: 320,
    freqHigh: 680,
    q: 2.1,
    levelScale: 0.44,
    granularityModHz: 24,
    granularityDepth: 0.35,
  },
  snow_ice: {
    freqLow: 2400,
    freqHigh: 4100,
    q: 2.4,
    levelScale: 0.32,
    granularityModHz: 0,
    granularityDepth: 0,
  },
  grass: {
    freqLow: 460,
    freqHigh: 920,
    q: 1.5,
    levelScale: 0.30,
    granularityModHz: 15,
    granularityDepth: 0.18,
  },
};

/**
 * Procedural Web Audio synthesizer:
 * - Adaptive Engine Synth: Petrol (bright, high-revving), Diesel (deep low-frequency clatter/rumble),
 *   Electric (clean inverter whine proportional to speed + regenerative braking modulation)
 * - Predictive Tire & Surface feedback starting at 60-65% grip utilization.
 */
export class VehicleAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private engineSubOsc: OscillatorNode | null = null;
  private engineMainOsc: OscillatorNode | null = null;
  private engineHarmOsc: OscillatorNode | null = null;
  private engineSubGain: GainNode | null = null;
  private engineMainGain: GainNode | null = null;
  private engineHarmGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private turboAirFilter: BiquadFilterNode | null = null;
  private turboAirGain: GainNode | null = null;
  private bovFilter: BiquadFilterNode | null = null;
  private bovGain: GainNode | null = null;

  private noiseSource: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private sprayFilter: BiquadFilterNode | null = null;
  private sprayGain: GainNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;

  private currentEngineType: EngineType = 'petrol';
  private prevBoostBar = 0;
  private lastBovTime = -10;
  private muted = false;
  private disposed = false;

  public unlock(): void {
    if (this.disposed) return;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.buildGraph(this.ctx);
      } catch {
        this.ctx = null;
        return;
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const target = muted ? 0 : 0.42;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private applyEngineWaveforms(engineType: EngineType): void {
    this.currentEngineType = engineType;
    if (!this.engineSubOsc || !this.engineMainOsc || !this.engineHarmOsc) return;

    if (engineType === 'petrol' || engineType === 'petrol_turbo') {
      this.engineSubOsc.type = 'triangle';
      this.engineMainOsc.type = 'sawtooth';
      this.engineHarmOsc.type = 'triangle';
    } else if (engineType === 'diesel' || engineType === 'diesel_na') {
      this.engineSubOsc.type = 'sawtooth';
      this.engineMainOsc.type = 'square';
      this.engineHarmOsc.type = 'sawtooth';
    } else {
      // Electric inverter hum + clean harmonic whine
      this.engineSubOsc.type = 'sine';
      this.engineMainOsc.type = 'triangle';
      this.engineHarmOsc.type = 'sine';
    }
  }

  private buildGraph(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.42;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. Engine Synth Graph
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 260;
    engineFilter.Q.value = 1.8;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0001;

    const subOsc = ctx.createOscillator();
    subOsc.frequency.value = 28;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.52;

    const mainOsc = ctx.createOscillator();
    mainOsc.frequency.value = 56;
    const mainGain = ctx.createGain();
    mainGain.gain.value = 0.36;

    const harmOsc = ctx.createOscillator();
    harmOsc.frequency.value = 112;
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.18;

    subOsc.connect(subGain);
    mainOsc.connect(mainGain);
    harmOsc.connect(harmGain);

    subGain.connect(engineFilter);
    mainGain.connect(engineFilter);
    harmGain.connect(engineFilter);

    engineFilter.connect(engineGain);
    engineGain.connect(master);

    subOsc.start();
    mainOsc.start();
    harmOsc.start();

    this.engineSubOsc = subOsc;
    this.engineMainOsc = mainOsc;
    this.engineHarmOsc = harmOsc;
    this.engineSubGain = subGain;
    this.engineMainGain = mainGain;
    this.engineHarmGain = harmGain;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;
    this.applyEngineWaveforms(this.currentEngineType);

    // 2. Predictive Tire / Surface Noise + Soft Turbo Air & Blow-off Swoosh Graph
    const sampleRate = ctx.sampleRate;
    const bufferLen = sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferLen, sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferLen; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.08 * white) / 1.08;
      data[i] = white * 0.65 + lastOut * 1.4;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1400;
    tireFilter.Q.value = 4.5;

    const tireGain = ctx.createGain();
    tireGain.gain.value = 0;

    const sprayFilter = ctx.createBiquadFilter();
    sprayFilter.type = 'bandpass';
    sprayFilter.frequency.value = 1300;
    sprayFilter.Q.value = 0.9;

    const sprayGain = ctx.createGain();
    sprayGain.gain.value = 0;

    // Soft broadband intake air rush (replaces annoying high-pitched sine whistle)
    const turboAirFilter = ctx.createBiquadFilter();
    turboAirFilter.type = 'bandpass';
    turboAirFilter.frequency.value = 1650;
    turboAirFilter.Q.value = 1.25;

    const turboAirGain = ctx.createGain();
    turboAirGain.gain.value = 0;

    const bovFilter = ctx.createBiquadFilter();
    bovFilter.type = 'bandpass';
    bovFilter.frequency.value = 2400;
    bovFilter.Q.value = 1.65;

    const bovGain = ctx.createGain();
    bovGain.gain.value = 0;

    const lfoOsc = ctx.createOscillator();
    lfoOsc.type = 'triangle';
    lfoOsc.frequency.value = 22;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0;
    lfoOsc.connect(lfoGain);
    lfoGain.connect(tireFilter.frequency);

    noiseSource.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(master);

    noiseSource.connect(sprayFilter);
    sprayFilter.connect(sprayGain);
    sprayGain.connect(master);

    noiseSource.connect(turboAirFilter);
    turboAirFilter.connect(turboAirGain);
    turboAirGain.connect(master);

    noiseSource.connect(bovFilter);
    bovFilter.connect(bovGain);
    bovGain.connect(master);

    noiseSource.start();
    lfoOsc.start();

    this.noiseSource = noiseSource;
    this.tireFilter = tireFilter;
    this.tireGain = tireGain;
    this.sprayFilter = sprayFilter;
    this.sprayGain = sprayGain;
    this.turboAirFilter = turboAirFilter;
    this.turboAirGain = turboAirGain;
    this.bovFilter = bovFilter;
    this.bovGain = bovGain;
    this.lfoOsc = lfoOsc;
    this.lfoGain = lfoGain;
  }

  public update(telemetry: VehicleTelemetry, simActive: boolean): void {
    if (this.disposed || !this.ctx || this.ctx.state !== 'running') return;
    if (
      !this.engineSubOsc ||
      !this.engineMainOsc ||
      !this.engineHarmOsc ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.tireFilter ||
      !this.tireGain ||
      !this.sprayFilter ||
      !this.sprayGain ||
      !this.lfoOsc ||
      !this.lfoGain
    ) {
      return;
    }

    if (telemetry.engineType !== this.currentEngineType) {
      this.applyEngineWaveforms(telemetry.engineType);
    }

    const t = this.ctx.currentTime;

    if (!simActive || this.muted) {
      this.engineGain.gain.setTargetAtTime(0.0001, t, 0.06);
      this.turboAirGain?.gain.setTargetAtTime(0, t, 0.04);
      this.tireGain.gain.setTargetAtTime(0, t, 0.05);
      this.sprayGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    // --- Adaptive Engine Sound (Cylinder Firing Frequency, Timbre, Soft Turbo Air & BOV, EV) ---
    const load = telemetry.throttleApplied;
    const brakingDrop = telemetry.brakeApplied * 0.25;
    const cyl: CylinderCount = telemetry.cylinders ?? 4;

    if (telemetry.engineStalled) {
      // Fuel / battery empty: complete powertrain silence
      this.engineGain.gain.setTargetAtTime(0.0001, t, 0.08);
      this.turboAirGain?.gain.setTargetAtTime(0, t, 0.05);
      this.prevBoostBar = 0;
    } else if (telemetry.engineType === 'petrol' || telemetry.engineType === 'petrol_turbo') {
      const maxRpm = telemetry.redlineRpm || 8200;
      const rpmClamped = Math.max(800, Math.min(maxRpm, telemetry.rpm));
      const rpmNorm = (rpmClamped - 800) / Math.max(1000, maxRpm - 800);
      // True 4-stroke firing frequency: (RPM / 60) * (cylinders / 2)
      const firingFreq = (rpmClamped / 60) * (cyl / 2);

      // Shape harmonic balance & timbre by cylinder architecture
      let subRatio = 0.5;
      let harmRatio = 2.0;
      let subLevel = 0.46;
      let mainLevel = 0.38;
      let harmLevel = 0.20;
      let cutoffBase = 230;
      let filterQ = 2.0;

      if (cyl === 3) {
        subRatio = 0.5;
        harmRatio = 1.5;
        subLevel = 0.40;
        mainLevel = 0.44;
        harmLevel = 0.26;
        filterQ = 2.5;
      } else if (cyl === 6) {
        subRatio = 0.5;
        harmRatio = 1.5;
        subLevel = 0.48;
        mainLevel = 0.38;
        harmLevel = 0.22;
        cutoffBase = 215;
      } else if (cyl === 8) {
        // Cross-plane V8 deep rumble
        subRatio = 0.25;
        harmRatio = 1.25;
        subLevel = 0.68;
        mainLevel = 0.34;
        harmLevel = 0.16;
        cutoffBase = 175;
        filterQ = 1.6;
      } else if (cyl === 12) {
        // High-pitched V12 harmonic howl
        subRatio = 0.5;
        harmRatio = 2.0;
        subLevel = 0.30;
        mainLevel = 0.42;
        harmLevel = 0.32;
        cutoffBase = 270;
        filterQ = 2.3;
      }

      this.engineSubOsc.frequency.setTargetAtTime(Math.max(16, firingFreq * subRatio), t, 0.038);
      this.engineMainOsc.frequency.setTargetAtTime(Math.max(24, firingFreq), t, 0.038);
      this.engineHarmOsc.frequency.setTargetAtTime(Math.max(36, firingFreq * harmRatio), t, 0.038);

      this.engineSubGain?.gain.setTargetAtTime(subLevel, t, 0.05);
      this.engineMainGain?.gain.setTargetAtTime(mainLevel, t, 0.05);
      this.engineHarmGain?.gain.setTargetAtTime(harmLevel, t, 0.05);

      const filterCutoff = cutoffBase + rpmNorm * 950 + load * 660 - brakingDrop * 120;
      this.engineFilter.frequency.setTargetAtTime(Math.max(150, filterCutoff), t, 0.05);
      this.engineFilter.Q.setTargetAtTime(filterQ, t, 0.05);

      const engineAmp = 0.072 + rpmNorm * 0.14 + load * 0.115 - brakingDrop * 0.025;
      this.engineGain.gain.setTargetAtTime(Math.max(0.048, engineAmp), t, 0.05);
    } else if (telemetry.engineType === 'diesel' || telemetry.engineType === 'diesel_na') {
      const rpmClamped = Math.max(680, Math.min(4600, telemetry.rpm));
      const rpmNorm = (rpmClamped - 680) / (4600 - 680);
      const firingFreq = (rpmClamped / 60) * (cyl / 2) * 0.72;

      this.engineSubOsc.frequency.setTargetAtTime(Math.max(14, firingFreq * 0.5), t, 0.045);
      this.engineMainOsc.frequency.setTargetAtTime(Math.max(22, firingFreq), t, 0.045);
      this.engineHarmOsc.frequency.setTargetAtTime(Math.max(32, firingFreq * 1.5), t, 0.045);

      this.engineSubGain?.gain.setTargetAtTime(0.58, t, 0.05);
      this.engineMainGain?.gain.setTargetAtTime(0.36, t, 0.05);
      this.engineHarmGain?.gain.setTargetAtTime(0.16, t, 0.05);

      // Tight lowpass preserves deep diesel clatter without harsh buzz
      const filterCutoff = 130 + rpmNorm * 290 + load * 250;
      this.engineFilter.frequency.setTargetAtTime(Math.max(105, filterCutoff), t, 0.05);
      this.engineFilter.Q.setTargetAtTime(1.4, t, 0.05);

      const engineAmp = 0.095 + rpmNorm * 0.105 + load * 0.115;
      this.engineGain.gain.setTargetAtTime(Math.max(0.055, engineAmp), t, 0.05);
    } else {
      // Electric: quiet at standstill, clean inverter whine proportional to speed + load/regen
      const speedNorm = Math.min(1, telemetry.speedKmh / 190);
      const regenActive = telemetry.electricPowerPct < -3;
      const baseWhine = 110 + speedNorm * 820;

      this.engineSubOsc.frequency.setTargetAtTime(baseWhine * 0.5, t, 0.04);
      this.engineMainOsc.frequency.setTargetAtTime(baseWhine, t, 0.04);
      this.engineHarmOsc.frequency.setTargetAtTime(baseWhine * (regenActive ? 1.85 : 2.02), t, 0.04);

      this.engineSubGain?.gain.setTargetAtTime(0.30, t, 0.05);
      this.engineMainGain?.gain.setTargetAtTime(0.45, t, 0.05);
      this.engineHarmGain?.gain.setTargetAtTime(0.24, t, 0.05);

      const filterCutoff = 320 + speedNorm * 1400 + load * 420;
      this.engineFilter.frequency.setTargetAtTime(filterCutoff, t, 0.05);
      this.engineFilter.Q.setTargetAtTime(3.2, t, 0.05);

      const activeEffort = Math.max(load, regenActive ? 0.45 : 0);
      const evAmp = telemetry.speedKmh < 1.0 && load < 0.05 ? 0.008 : 0.025 + speedNorm * 0.09 + activeEffort * 0.06;
      this.engineGain.gain.setTargetAtTime(evAmp, t, 0.05);
    }

    // --- Soft Turbo Intake Air Swoosh (high boost only) & Blow-Off 'Pssh' Valve ---
    if (!telemetry.engineStalled && telemetry.hasTurbo && this.turboAirFilter && this.turboAirGain) {
      const posBoost = Math.max(0, telemetry.boostBar);
      const boostNorm = Math.min(1, posBoost / Math.max(0.5, telemetry.maxBoostBar || 1.4));
      // Zero sound below 65% max boost; only gentle broadband air rush at peak boost
      const highBoostFrac = boostNorm > 0.65 ? (boostNorm - 0.65) / 0.35 : 0;
      const airGain = highBoostFrac > 0 ? Math.pow(highBoostFrac, 1.35) * 0.015 : 0;
      this.turboAirFilter.frequency.setTargetAtTime(1450 + highBoostFrac * 820, t, 0.06);
      this.turboAirGain.gain.setTargetAtTime(airGain, t, 0.05);

      // Realistic short wastegate / blow-off 'pssh' burst when lifting throttle after strong boost
      if (
        this.prevBoostBar > 0.44 &&
        load < 0.22 &&
        t - this.lastBovTime > 0.45 &&
        this.bovGain &&
        this.bovFilter
      ) {
        const isPetrolTurbo = telemetry.engineType === 'petrol_turbo';
        if (isPetrolTurbo || this.prevBoostBar > 0.85) {
          this.lastBovTime = t;
          const peakScale = isPetrolTurbo ? 0.13 : 0.055;
          this.bovFilter.frequency.setValueAtTime(2650, t);
          this.bovFilter.frequency.exponentialRampToValueAtTime(980, t + 0.18);
          this.bovGain.gain.cancelScheduledValues(t);
          this.bovGain.gain.setValueAtTime(0.001, t);
          this.bovGain.gain.linearRampToValueAtTime(
            peakScale * Math.min(1, this.prevBoostBar / 1.1),
            t + 0.018
          );
          this.bovGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);
        }
      }
      this.prevBoostBar = telemetry.boostBar;
    } else if (this.turboAirGain) {
      this.turboAirGain.gain.setTargetAtTime(0, t, 0.04);
      this.prevBoostBar = 0;
    }

    // --- Predictive Tire & Surface Audio ---
    let peakUtil = 0;
    let peakAqua = 0;
    let dominantSurface: SurfaceType = 'dry_asphalt';

    for (const id of WHEEL_IDS) {
      const w = telemetry.wheels[id];
      const score = w.utilization + w.aquaplaningLoss * 0.9;
      if (score >= peakUtil + peakAqua * 0.9) {
        peakUtil = w.utilization;
        peakAqua = w.aquaplaningLoss;
        dominantSurface = w.surfaceType;
      }
    }

    const speedKmh = telemetry.speedKmh;
    const wheelR = telemetry.wheelRadiusM || 0.34;
    const anyWheelSpinning = WHEEL_IDS.some(
      (id) => Math.abs(telemetry.wheels[id].omegaRadS * wheelR) > 1.2
    );

    if (speedKmh < 1.0 && !anyWheelSpinning) {
      this.tireGain.gain.setTargetAtTime(0, t, 0.04);
      this.sprayGain.gain.setTargetAtTime(0, t, 0.04);
      return;
    }

    const predictiveIntensity = Math.max(0, Math.min(1, (peakUtil - 0.60) / 0.55));
    const speedFactor = Math.min(1, Math.max(0.25, speedKmh / 45));
    const profile = SURFACE_AUDIO_PROFILES[dominantSurface];

    const centerFreq =
      profile.freqLow +
      (profile.freqHigh - profile.freqLow) * Math.min(1, predictiveIntensity * 0.8 + speedFactor * 0.25);

    this.tireFilter.frequency.setTargetAtTime(centerFreq, t, 0.045);
    this.tireFilter.Q.setTargetAtTime(profile.q, t, 0.06);

    if (profile.granularityModHz > 0) {
      this.lfoOsc.frequency.setTargetAtTime(profile.granularityModHz + speedFactor * 16, t, 0.06);
      this.lfoGain.gain.setTargetAtTime(
        centerFreq * profile.granularityDepth * predictiveIntensity,
        t,
        0.05
      );
    } else {
      this.lfoGain.gain.setTargetAtTime(0, t, 0.05);
    }

    const tireLevel =
      Math.pow(predictiveIntensity, 1.35) * profile.levelScale * (0.45 + 0.55 * speedFactor);
    this.tireGain.gain.setTargetAtTime(tireLevel, t, 0.04);

    const wetSprayDemand =
      dominantSurface === 'wet_asphalt'
        ? Math.min(1, (speedKmh / 85) * 0.45 + peakAqua * 0.95)
        : peakAqua * 0.7;
    this.sprayFilter.frequency.setTargetAtTime(850 + speedKmh * 12, t, 0.06);
    this.sprayGain.gain.setTargetAtTime(wetSprayDemand * 0.22, t, 0.05);
  }

  public dispose(): void {
    this.disposed = true;
    try {
      this.engineSubOsc?.stop();
      this.engineMainOsc?.stop();
      this.engineHarmOsc?.stop();
      this.noiseSource?.stop();
      this.lfoOsc?.stop();
    } catch {
      // Ignore already stopped oscillators
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
