import type { CylinderCount, EngineType } from '../physics/vehicleConfig';
import type { RoadDefectKind, VehicleTelemetry, WheelId } from '../physics/vehiclePhysics';
import {
  DEFAULT_AUDIO_MIXER_SETTINGS,
  DEFAULT_VEHICLE_AUDIO_CONTEXT,
  computeAeroWindMix,
  computeRainAndWiperMix,
  computeShiftCutGain,
  computeSurfaceRumbleMix,
  computeSuspensionImpact,
  computeTireAcousticMix,
  normalizeAudioMixerSettings,
  type AudioMixerSettings,
  type VehicleAudioContext,
} from './audioMixer';

const WHEEL_IDS: WheelId[] = ['FL', 'FR', 'RL', 'RR'];

/**
 * Generates a warm, natural Paul Kellet 7-pole pink noise buffer (-3 dB/oct)
 * that eliminates harsh digital hiss on rubber scrub, wind rush, and cabin rain.
 */
function createPinkNoiseBuffer(ctx: AudioContext, durationSec = 3): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const len = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, len, sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    data[i] = Math.max(-1, Math.min(1, pink * 0.14));
  }

  return buffer;
}

/**
 * Textured bright/brown hybrid noise buffer for water spray, gravel crunch,
 * snow scrape, and metallic guardrail impacts.
 */
function createTexturedNoiseBuffer(ctx: AudioContext, durationSec = 2.5): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const len = Math.floor(sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, len, sampleRate);
  const data = buffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.08 * white) / 1.08;
    data[i] = Math.max(-1, Math.min(1, white * 0.62 + lastOut * 1.18));
  }
  return buffer;
}

/**
 * Procedural Web Audio API Engine 2.0 (zero external audio files):
 * - Sub-bus mixer (Master, Engine, Tires & Suspension, Wind & Rain) + soft DynamicsCompressor
 * - Adaptive 3/4/6/8/12-cyl Petrol/Diesel/Turbo/BOV & Electric inverter synthesis + ~85ms thermal shift cut
 * - Organic dual-bandpass Front (understeer) vs Rear (oversteer) tire scrub with stereo L/R panning
 * - All 5 surfaces distinctly voiced (dry asphalt, wet spray, gravel crunch, mud level-3 squelch, snow/ice, grass)
 * - Aerodynamic wind rush scaled by real dragAreaCdA + crosswind gusts
 * - Suspension thump one-shots (65-110 Hz), curb/rough-road rumble, barrier scrape & impact
 * - Cockpit-only roof rain patter, droplet ticks, and rhythmic wiper blade swoosh
 */
export class VehicleAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private tiresBus: GainNode | null = null;
  private ambientBus: GainNode | null = null;

  private pinkBuffer: AudioBuffer | null = null;
  private texBuffer: AudioBuffer | null = null;

  // Noise loop sources
  private pinkSource: AudioBufferSourceNode | null = null;
  private texSource: AudioBufferSourceNode | null = null;

  // Engine graph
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

  // Front & Rear Dual-Bandpass Tire Graphs + Stereo Panners
  private frontBandA: BiquadFilterNode | null = null;
  private frontBandB: BiquadFilterNode | null = null;
  private frontGain: GainNode | null = null;
  private frontPan: StereoPannerNode | null = null;
  private frontWobbleOsc: OscillatorNode | null = null;
  private frontWobbleGain: GainNode | null = null;

  private rearBandA: BiquadFilterNode | null = null;
  private rearBandB: BiquadFilterNode | null = null;
  private rearGain: GainNode | null = null;
  private rearPan: StereoPannerNode | null = null;
  private rearWobbleOsc: OscillatorNode | null = null;
  private rearWobbleGain: GainNode | null = null;

  // 5-Surface Layers
  private sprayFilter: BiquadFilterNode | null = null;
  private sprayGain: GainNode | null = null;
  private gravelFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;
  private gravelLfo: OscillatorNode | null = null;
  private gravelLfoGain: GainNode | null = null;
  private mudFilter: BiquadFilterNode | null = null;
  private mudGain: GainNode | null = null;
  private mudLfo: OscillatorNode | null = null;
  private mudLfoGain: GainNode | null = null;
  private snowFilter: BiquadFilterNode | null = null;
  private snowGain: GainNode | null = null;
  private grassFilter: BiquadFilterNode | null = null;
  private grassGain: GainNode | null = null;

  // Curb & Rough Asphalt Rumble
  private rumbleFilter: BiquadFilterNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleModGain: GainNode | null = null;
  private rumbleLfo: OscillatorNode | null = null;
  private rumbleLfoGain: GainNode | null = null;

  // Aero Wind & Crosswind Gusts
  private windBodyFilter: BiquadFilterNode | null = null;
  private windBodyGain: GainNode | null = null;
  private windWhistleFilter: BiquadFilterNode | null = null;
  private windWhistleGain: GainNode | null = null;

  // Cockpit Rain Roof & Wiper Swoosh
  private rainRoofFilter: BiquadFilterNode | null = null;
  private rainRoofGain: GainNode | null = null;
  private wiperFilter: BiquadFilterNode | null = null;
  private wiperGain: GainNode | null = null;

  // Runtime state
  private mixer: AudioMixerSettings = { ...DEFAULT_AUDIO_MIXER_SETTINGS };
  private currentEngineType: EngineType = 'petrol';
  private prevBoostBar = 0;
  private lastBovTime = -10;
  private prevGear: number | null = null;
  private lastShiftTime = -10;
  private prevWheelCompression: Record<WheelId, number> = {
    FL: 0.3,
    FR: 0.3,
    RL: 0.3,
    RR: 0.3,
  };
  private lastWheelThumpTime: Record<WheelId, number> = {
    FL: -10,
    FR: -10,
    RL: -10,
    RR: -10,
  };
  private prevWheelSurfaceLabel: Record<WheelId, string> = {
    FL: '',
    FR: '',
    RL: '',
    RR: '',
  };
  private prevImpactCooldown = 0;
  private prevGLat = 0;
  private prevGLong = 0;
  private lastBarrierSoundTime = -10;
  private lastRainDropTime = -10;
  private initializedWheelState = false;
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
    this.applyMixerGains(0.04);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMixerSettings(settings: AudioMixerSettings): void {
    this.mixer = normalizeAudioMixerSettings(settings);
    this.applyMixerGains(0.035);
  }

  public getMixerSettings(): AudioMixerSettings {
    return { ...this.mixer };
  }

  private applyMixerGains(timeConstant: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.masterGain) {
      const target = this.muted ? 0 : this.mixer.master * 0.56;
      this.masterGain.gain.setTargetAtTime(target, t, timeConstant);
    }
    if (this.engineBus) {
      this.engineBus.gain.setTargetAtTime(this.mixer.engine, t, timeConstant);
    }
    if (this.tiresBus) {
      this.tiresBus.gain.setTargetAtTime(this.mixer.tires, t, timeConstant);
    }
    if (this.ambientBus) {
      this.ambientBus.gain.setTargetAtTime(this.mixer.ambient, t, timeConstant);
    }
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
    // Master limiter keeps overlapping impacts, tires, engine, and wind silky smooth
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -11;
    compressor.knee.value = 18;
    compressor.ratio.value = 4.2;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;
    compressor.connect(ctx.destination);
    this.compressor = compressor;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.mixer.master * 0.56;
    master.connect(compressor);
    this.masterGain = master;

    const engineBus = ctx.createGain();
    engineBus.gain.value = this.mixer.engine;
    engineBus.connect(master);
    this.engineBus = engineBus;

    const tiresBus = ctx.createGain();
    tiresBus.gain.value = this.mixer.tires;
    tiresBus.connect(master);
    this.tiresBus = tiresBus;

    const ambientBus = ctx.createGain();
    ambientBus.gain.value = this.mixer.ambient;
    ambientBus.connect(master);
    this.ambientBus = ambientBus;

    // Shared procedural noise buffers
    const pinkBuffer = createPinkNoiseBuffer(ctx, 3.2);
    const texBuffer = createTexturedNoiseBuffer(ctx, 2.5);
    this.pinkBuffer = pinkBuffer;
    this.texBuffer = texBuffer;

    const pinkSource = ctx.createBufferSource();
    pinkSource.buffer = pinkBuffer;
    pinkSource.loop = true;

    const texSource = ctx.createBufferSource();
    texSource.buffer = texBuffer;
    texSource.loop = true;

    // 1. Adaptive Engine Synth Graph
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
    engineGain.connect(engineBus);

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

    // Soft turbo intake rush & blow-off valve
    const turboAirFilter = ctx.createBiquadFilter();
    turboAirFilter.type = 'bandpass';
    turboAirFilter.frequency.value = 1650;
    turboAirFilter.Q.value = 1.25;
    const turboAirGain = ctx.createGain();
    turboAirGain.gain.value = 0;
    texSource.connect(turboAirFilter);
    turboAirFilter.connect(turboAirGain);
    turboAirGain.connect(engineBus);
    this.turboAirFilter = turboAirFilter;
    this.turboAirGain = turboAirGain;

    const bovFilter = ctx.createBiquadFilter();
    bovFilter.type = 'bandpass';
    bovFilter.frequency.value = 2400;
    bovFilter.Q.value = 1.65;
    const bovGain = ctx.createGain();
    bovGain.gain.value = 0;
    texSource.connect(bovFilter);
    bovFilter.connect(bovGain);
    bovGain.connect(engineBus);
    this.bovFilter = bovFilter;
    this.bovGain = bovGain;

    // 2. Tire Audio 2.0: Dual-Bandpass Front (understeer, darker) & Rear (oversteer, brighter) + Stereo Panners
    const createStereoPanner = () =>
      typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

    // Front axle chain (blended pink + subtle tex noise -> dual parallel bandpass -> panner)
    const frontMixA = ctx.createGain();
    frontMixA.gain.value = 0.65;
    const frontMixB = ctx.createGain();
    frontMixB.gain.value = 0.42;

    const frontBandA = ctx.createBiquadFilter();
    frontBandA.type = 'bandpass';
    frontBandA.frequency.value = 760;
    frontBandA.Q.value = 2.6;

    const frontBandB = ctx.createBiquadFilter();
    frontBandB.type = 'bandpass';
    frontBandB.frequency.value = 1420;
    frontBandB.Q.value = 3.8;

    const frontGain = ctx.createGain();
    frontGain.gain.value = 0;
    const frontPan = createStereoPanner();

    const frontWobbleOsc = ctx.createOscillator();
    frontWobbleOsc.type = 'sine';
    frontWobbleOsc.frequency.value = 7.2;
    const frontWobbleGain = ctx.createGain();
    frontWobbleGain.gain.value = 0;
    frontWobbleOsc.connect(frontWobbleGain);
    frontWobbleGain.connect(frontBandA.frequency);
    frontWobbleGain.connect(frontBandB.frequency);

    pinkSource.connect(frontBandA);
    texSource.connect(frontBandB);
    frontBandA.connect(frontMixA);
    frontBandB.connect(frontMixB);
    frontMixA.connect(frontGain);
    frontMixB.connect(frontGain);
    if (frontPan) {
      frontGain.connect(frontPan);
      frontPan.connect(tiresBus);
    } else {
      frontGain.connect(tiresBus);
    }

    // Rear axle chain (slightly tighter/brighter sing)
    const rearMixA = ctx.createGain();
    rearMixA.gain.value = 0.62;
    const rearMixB = ctx.createGain();
    rearMixB.gain.value = 0.48;

    const rearBandA = ctx.createBiquadFilter();
    rearBandA.type = 'bandpass';
    rearBandA.frequency.value = 1020;
    rearBandA.Q.value = 3.1;

    const rearBandB = ctx.createBiquadFilter();
    rearBandB.type = 'bandpass';
    rearBandB.frequency.value = 1880;
    rearBandB.Q.value = 4.4;

    const rearGain = ctx.createGain();
    rearGain.gain.value = 0;
    const rearPan = createStereoPanner();

    const rearWobbleOsc = ctx.createOscillator();
    rearWobbleOsc.type = 'sine';
    rearWobbleOsc.frequency.value = 8.4;
    const rearWobbleGain = ctx.createGain();
    rearWobbleGain.gain.value = 0;
    rearWobbleOsc.connect(rearWobbleGain);
    rearWobbleGain.connect(rearBandA.frequency);
    rearWobbleGain.connect(rearBandB.frequency);

    pinkSource.connect(rearBandA);
    texSource.connect(rearBandB);
    rearBandA.connect(rearMixA);
    rearBandB.connect(rearMixB);
    rearMixA.connect(rearGain);
    rearMixB.connect(rearGain);
    if (rearPan) {
      rearGain.connect(rearPan);
      rearPan.connect(tiresBus);
    } else {
      rearGain.connect(tiresBus);
    }

    // 3. Differentiated Surface Character Layers
    const sprayFilter = ctx.createBiquadFilter();
    sprayFilter.type = 'bandpass';
    sprayFilter.frequency.value = 1250;
    sprayFilter.Q.value = 0.85;
    const sprayGain = ctx.createGain();
    sprayGain.gain.value = 0;
    texSource.connect(sprayFilter);
    sprayFilter.connect(sprayGain);
    sprayGain.connect(tiresBus);

    const gravelFilter = ctx.createBiquadFilter();
    gravelFilter.type = 'bandpass';
    gravelFilter.frequency.value = 480;
    gravelFilter.Q.value = 1.85;
    const gravelGain = ctx.createGain();
    gravelGain.gain.value = 0;
    const gravelLfo = ctx.createOscillator();
    gravelLfo.type = 'triangle';
    gravelLfo.frequency.value = 26;
    const gravelLfoGain = ctx.createGain();
    gravelLfoGain.gain.value = 0;
    gravelLfo.connect(gravelLfoGain);
    gravelLfoGain.connect(gravelFilter.frequency);
    texSource.connect(gravelFilter);
    gravelFilter.connect(gravelGain);
    gravelGain.connect(tiresBus);

    const mudFilter = ctx.createBiquadFilter();
    mudFilter.type = 'bandpass';
    mudFilter.frequency.value = 210;
    mudFilter.Q.value = 2.6;
    const mudGain = ctx.createGain();
    mudGain.gain.value = 0;
    const mudLfo = ctx.createOscillator();
    mudLfo.type = 'sine';
    mudLfo.frequency.value = 9.5;
    const mudLfoGain = ctx.createGain();
    mudLfoGain.gain.value = 0;
    mudLfo.connect(mudLfoGain);
    mudLfoGain.connect(mudFilter.frequency);
    pinkSource.connect(mudFilter);
    mudFilter.connect(mudGain);
    mudGain.connect(tiresBus);

    const snowFilter = ctx.createBiquadFilter();
    snowFilter.type = 'bandpass';
    snowFilter.frequency.value = 2850;
    snowFilter.Q.value = 2.0;
    const snowGain = ctx.createGain();
    snowGain.gain.value = 0;
    texSource.connect(snowFilter);
    snowFilter.connect(snowGain);
    snowGain.connect(tiresBus);

    const grassFilter = ctx.createBiquadFilter();
    grassFilter.type = 'bandpass';
    grassFilter.frequency.value = 620;
    grassFilter.Q.value = 1.3;
    const grassGain = ctx.createGain();
    grassGain.gain.value = 0;
    pinkSource.connect(grassFilter);
    grassFilter.connect(grassGain);
    grassGain.connect(tiresBus);

    // 4. Rhythmic Curb & Rough Asphalt Rumble
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 140;
    rumbleFilter.Q.value = 1.2;
    const rumbleModGain = ctx.createGain();
    rumbleModGain.gain.value = 0.65;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    const rumbleLfo = ctx.createOscillator();
    rumbleLfo.type = 'sine';
    rumbleLfo.frequency.value = 22;
    const rumbleLfoGain = ctx.createGain();
    rumbleLfoGain.gain.value = 0.35;
    rumbleLfo.connect(rumbleLfoGain);
    rumbleLfoGain.connect(rumbleModGain.gain);
    pinkSource.connect(rumbleFilter);
    rumbleFilter.connect(rumbleModGain);
    rumbleModGain.connect(rumbleGain);
    rumbleGain.connect(tiresBus);

    // 5. Aerodynamic Wind Rush & Crosswind Gusts (Ambient Bus)
    const windBodyFilter = ctx.createBiquadFilter();
    windBodyFilter.type = 'lowpass';
    windBodyFilter.frequency.value = 260;
    windBodyFilter.Q.value = 0.85;
    const windBodyGain = ctx.createGain();
    windBodyGain.gain.value = 0;
    pinkSource.connect(windBodyFilter);
    windBodyFilter.connect(windBodyGain);
    windBodyGain.connect(ambientBus);

    const windWhistleFilter = ctx.createBiquadFilter();
    windWhistleFilter.type = 'bandpass';
    windWhistleFilter.frequency.value = 920;
    windWhistleFilter.Q.value = 1.35;
    const windWhistleGain = ctx.createGain();
    windWhistleGain.gain.value = 0;
    pinkSource.connect(windWhistleFilter);
    windWhistleFilter.connect(windWhistleGain);
    windWhistleGain.connect(ambientBus);

    // 6. Cockpit-Only Roof Rain & Wiper Swoosh (Ambient Bus)
    const rainRoofFilter = ctx.createBiquadFilter();
    rainRoofFilter.type = 'bandpass';
    rainRoofFilter.frequency.value = 980;
    rainRoofFilter.Q.value = 0.9;
    const rainRoofGain = ctx.createGain();
    rainRoofGain.gain.value = 0;
    pinkSource.connect(rainRoofFilter);
    rainRoofFilter.connect(rainRoofGain);
    rainRoofGain.connect(ambientBus);

    const wiperFilter = ctx.createBiquadFilter();
    wiperFilter.type = 'bandpass';
    wiperFilter.frequency.value = 640;
    wiperFilter.Q.value = 1.65;
    const wiperGain = ctx.createGain();
    wiperGain.gain.value = 0;
    pinkSource.connect(wiperFilter);
    wiperFilter.connect(wiperGain);
    wiperGain.connect(ambientBus);

    pinkSource.start();
    texSource.start();
    frontWobbleOsc.start();
    rearWobbleOsc.start();
    gravelLfo.start();
    mudLfo.start();
    rumbleLfo.start();

    this.pinkSource = pinkSource;
    this.texSource = texSource;
    this.frontBandA = frontBandA;
    this.frontBandB = frontBandB;
    this.frontGain = frontGain;
    this.frontPan = frontPan;
    this.frontWobbleOsc = frontWobbleOsc;
    this.frontWobbleGain = frontWobbleGain;
    this.rearBandA = rearBandA;
    this.rearBandB = rearBandB;
    this.rearGain = rearGain;
    this.rearPan = rearPan;
    this.rearWobbleOsc = rearWobbleOsc;
    this.rearWobbleGain = rearWobbleGain;
    this.sprayFilter = sprayFilter;
    this.sprayGain = sprayGain;
    this.gravelFilter = gravelFilter;
    this.gravelGain = gravelGain;
    this.gravelLfo = gravelLfo;
    this.gravelLfoGain = gravelLfoGain;
    this.mudFilter = mudFilter;
    this.mudGain = mudGain;
    this.mudLfo = mudLfo;
    this.mudLfoGain = mudLfoGain;
    this.snowFilter = snowFilter;
    this.snowGain = snowGain;
    this.grassFilter = grassFilter;
    this.grassGain = grassGain;
    this.rumbleFilter = rumbleFilter;
    this.rumbleGain = rumbleGain;
    this.rumbleModGain = rumbleModGain;
    this.rumbleLfo = rumbleLfo;
    this.rumbleLfoGain = rumbleLfoGain;
    this.windBodyFilter = windBodyFilter;
    this.windBodyGain = windBodyGain;
    this.windWhistleFilter = windWhistleFilter;
    this.windWhistleGain = windWhistleGain;
    this.rainRoofFilter = rainRoofFilter;
    this.rainRoofGain = rainRoofGain;
    this.wiperFilter = wiperFilter;
    this.wiperGain = wiperGain;
  }

  /**
   * Rich multi-layer damped mechanical impact when a wheel hits a manhole cover,
   * asphalt repair patch, pothole, or landing. Panned L/R with distinct front/rear voicing
   * ("tu-tum") plus a short cast-iron clack for metallic manholes.
   */
  private triggerSuspensionThump(
    strength: number,
    freqHz: number,
    panValue: number,
    kind: RoadDefectKind = 'bump',
    isFront: boolean = true
  ): void {
    if (!this.ctx || !this.tiresBus) return;
    const t = this.ctx.currentTime;
    const s = Math.max(0.15, Math.min(1, strength));
    // Front axle sounds slightly tighter/higher; rear axle ~11 Hz deeper -> classic "tu-tum"
    const axlePitch = isFront ? 1.06 : 0.87;
    const baseFreq = Math.max(46, freqHz * axlePitch);

    const outNode =
      typeof this.ctx.createStereoPanner === 'function' ? this.ctx.createStereoPanner() : null;
    const dest: AudioNode = outNode ? outNode : this.tiresBus;
    if (outNode) {
      outNode.pan.value = panValue;
      outNode.connect(this.tiresBus);
    }

    // 1. Deep rubber-tire & chassis body thump
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.38, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(36, baseFreq * 0.50), t + 0.105);

    const oscEnv = this.ctx.createGain();
    const punchPeak = (kind === 'manhole' ? 0.20 : kind === 'patch' ? 0.15 : 0.13) + s * 0.22;
    oscEnv.gain.setValueAtTime(0.001, t);
    oscEnv.gain.linearRampToValueAtTime(punchPeak, t + 0.006);
    oscEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.135);
    osc.connect(oscEnv);
    oscEnv.connect(dest);
    osc.start(t);
    osc.stop(t + 0.15);

    // 2. Mechanical suspension / tire-carcass knock burst (audible on all speakers!)
    if (this.texBuffer) {
      const knockSrc = this.ctx.createBufferSource();
      knockSrc.buffer = this.texBuffer;
      knockSrc.loop = false;

      const knockFilter = this.ctx.createBiquadFilter();
      knockFilter.type = 'bandpass';
      knockFilter.frequency.setValueAtTime((kind === 'manhole' ? 260 : 195) * axlePitch, t);
      knockFilter.Q.value = 1.45;

      const knockEnv = this.ctx.createGain();
      const knockPeak = (kind === 'manhole' ? 0.24 : kind === 'patch' ? 0.16 : 0.12) + s * 0.22;
      knockEnv.gain.setValueAtTime(0.001, t);
      knockEnv.gain.linearRampToValueAtTime(knockPeak, t + 0.005);
      knockEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.072);

      knockSrc.connect(knockFilter);
      knockFilter.connect(knockEnv);
      knockEnv.connect(dest);
      knockSrc.start(t, Math.random() * 0.8, 0.085);
    }

    // 3. Cast-iron metallic manhole rim clack
    if (kind === 'manhole') {
      const clack = this.ctx.createOscillator();
      clack.type = 'square';
      clack.frequency.setValueAtTime(isFront ? 540 : 460, t);
      clack.frequency.exponentialRampToValueAtTime(isFront ? 320 : 270, t + 0.042);

      const clackFilter = this.ctx.createBiquadFilter();
      clackFilter.type = 'bandpass';
      clackFilter.frequency.value = isFront ? 560 : 470;
      clackFilter.Q.value = 3.8;

      const clackEnv = this.ctx.createGain();
      clackEnv.gain.setValueAtTime(0.001, t);
      clackEnv.gain.linearRampToValueAtTime(0.075 + s * 0.095, t + 0.003);
      clackEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);

      clack.connect(clackFilter);
      clackFilter.connect(clackEnv);
      clackEnv.connect(dest);
      clack.start(t);
      clack.stop(t + 0.06);
    }

    if (outNode) {
      osc.onended = () => {
        try {
          outNode.disconnect();
        } catch {
          // Ignore already disconnected node
        }
      };
    }
  }

  /**
   * Metallic crunch + low body thud on guardrail scrape or barrier/obstacle impact.
   */
  private triggerBarrierImpact(strength: number, isHardHit: boolean): void {
    if (!this.ctx || !this.tiresBus || !this.texBuffer) return;
    const t = this.ctx.currentTime;

    // Metallic scrape/crunch burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.texBuffer;
    src.loop = false;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isHardHit ? 920 : 1480, t);
    filter.frequency.exponentialRampToValueAtTime(isHardHit ? 380 : 880, t + (isHardHit ? 0.24 : 0.16));
    filter.Q.value = isHardHit ? 1.15 : 2.1;

    const env = this.ctx.createGain();
    const dur = isHardHit ? 0.26 : 0.17;
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(
      Math.min(0.32, (isHardHit ? 0.18 : 0.09) + strength * 0.14),
      t + 0.01
    );
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.tiresBus);
    src.start(t, Math.random() * 1.2, dur + 0.02);

    // Body thud on harder hits
    if (isHardHit) {
      const thud = this.ctx.createOscillator();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(118, t);
      thud.frequency.exponentialRampToValueAtTime(42, t + 0.14);

      const thudGain = this.ctx.createGain();
      thudGain.gain.setValueAtTime(0.001, t);
      thudGain.gain.linearRampToValueAtTime(Math.min(0.30, 0.14 + strength * 0.16), t + 0.008);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      thud.connect(thudGain);
      thudGain.connect(this.tiresBus);
      thud.start(t);
      thud.stop(t + 0.18);
    }
  }

  /**
   * Subtle high-RPM petrol/turbo upshift exhaust pop.
   */
  private triggerShiftPop(strength: number): void {
    if (!this.ctx || !this.engineBus || !this.pinkBuffer) return;
    const t = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340 + strength * 160;
    filter.Q.value = 1.4;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(0.065 * strength, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.engineBus);
    src.start(t, Math.random() * 1.4, 0.095);
  }

  /**
   * Soft droplet tick on cabin roof during rain in cockpit view.
   */
  private triggerRainDrop(isStorm: boolean): void {
    if (!this.ctx || !this.ambientBus || !this.pinkBuffer) return;
    const t = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1550 + Math.random() * 1650;
    filter.Q.value = 3.6;

    const env = this.ctx.createGain();
    const peak = (isStorm ? 0.048 : 0.028) * (0.65 + Math.random() * 0.7);
    env.gain.setValueAtTime(0.0005, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.ambientBus);
    src.start(t, Math.random() * 1.8, 0.045);
  }

  private silenceTransientBuses(t: number): void {
    this.engineGain?.gain.setTargetAtTime(0.0001, t, 0.06);
    this.turboAirGain?.gain.setTargetAtTime(0, t, 0.04);
    this.frontGain?.gain.setTargetAtTime(0, t, 0.05);
    this.rearGain?.gain.setTargetAtTime(0, t, 0.05);
    this.sprayGain?.gain.setTargetAtTime(0, t, 0.05);
    this.gravelGain?.gain.setTargetAtTime(0, t, 0.05);
    this.mudGain?.gain.setTargetAtTime(0, t, 0.05);
    this.snowGain?.gain.setTargetAtTime(0, t, 0.05);
    this.grassGain?.gain.setTargetAtTime(0, t, 0.05);
    this.rumbleGain?.gain.setTargetAtTime(0, t, 0.05);
    this.windBodyGain?.gain.setTargetAtTime(0, t, 0.06);
    this.windWhistleGain?.gain.setTargetAtTime(0, t, 0.06);
    this.rainRoofGain?.gain.setTargetAtTime(0, t, 0.08);
    this.wiperGain?.gain.setTargetAtTime(0, t, 0.05);
  }

  public update(
    telemetry: VehicleTelemetry,
    simActive: boolean,
    audioCtx: VehicleAudioContext = DEFAULT_VEHICLE_AUDIO_CONTEXT
  ): void {
    if (this.disposed || !this.ctx || this.ctx.state !== 'running') return;
    if (
      !this.engineSubOsc ||
      !this.engineMainOsc ||
      !this.engineHarmOsc ||
      !this.engineFilter ||
      !this.engineGain
    ) {
      return;
    }

    if (telemetry.engineType !== this.currentEngineType) {
      this.applyEngineWaveforms(telemetry.engineType);
    }

    const t = this.ctx.currentTime;

    if (!simActive || this.muted) {
      this.silenceTransientBuses(t);
      this.initializedWheelState = false;
      this.prevGear = telemetry.gear;
      this.prevImpactCooldown = telemetry.damage.impactCooldownSec;
      return;
    }

    // --- Gear-Shift Cut Detection (thermal engines only, ~85ms dip) ---
    if (
      this.prevGear !== null &&
      telemetry.gear !== this.prevGear &&
      telemetry.gear > 0 &&
      this.prevGear > 0 &&
      telemetry.engineType !== 'electric' &&
      !telemetry.engineStalled
    ) {
      const isUpshift = telemetry.gear > this.prevGear;
      this.lastShiftTime = t;
      if (
        isUpshift &&
        (telemetry.engineType === 'petrol' || telemetry.engineType === 'petrol_turbo') &&
        telemetry.rpm > (telemetry.redlineRpm || 7500) * 0.62 &&
        telemetry.throttleApplied > 0.45
      ) {
        this.triggerShiftPop(telemetry.engineType === 'petrol_turbo' ? 1.0 : 0.6);
      }
    }
    this.prevGear = telemetry.gear;
    const shiftCutGain = computeShiftCutGain(t - this.lastShiftTime, telemetry.engineType);

    // --- Adaptive Engine Sound ---
    const load = telemetry.throttleApplied;
    const brakingDrop = telemetry.brakeApplied * 0.25;
    const cyl: CylinderCount = telemetry.cylinders ?? 4;

    if (telemetry.engineStalled) {
      this.engineGain.gain.setTargetAtTime(0.0001, t, 0.08);
      this.turboAirGain?.gain.setTargetAtTime(0, t, 0.05);
      this.prevBoostBar = 0;
    } else if (telemetry.engineType === 'petrol' || telemetry.engineType === 'petrol_turbo') {
      const maxRpm = telemetry.redlineRpm || 8200;
      const rpmClamped = Math.max(800, Math.min(maxRpm, telemetry.rpm));
      const rpmNorm = (rpmClamped - 800) / Math.max(1000, maxRpm - 800);
      const firingFreq = (rpmClamped / 60) * (cyl / 2);

      let subRatio = 0.5;
      let harmRatio = 2.0;
      let subLevel = 0.46;
      let mainLevel = 0.38;
      let harmLevel = 0.20;
      let cutoffBase = 230;
      let filterQ = 2.0;

      if (cyl === 2) {
        // Characteristic lively, raspy twin-cylinder (e.g. Fiat 500) pulse
        subRatio = 0.5;
        harmRatio = 3.0;
        subLevel = 0.54;
        mainLevel = 0.46;
        harmLevel = 0.30;
        cutoffBase = 260;
        filterQ = 3.2;
      } else if (cyl === 3) {
        harmRatio = 1.5;
        subLevel = 0.40;
        mainLevel = 0.44;
        harmLevel = 0.26;
        filterQ = 2.5;
      } else if (cyl === 6) {
        harmRatio = 1.5;
        subLevel = 0.48;
        mainLevel = 0.38;
        harmLevel = 0.22;
        cutoffBase = 215;
      } else if (cyl === 8) {
        subRatio = 0.25;
        harmRatio = 1.25;
        subLevel = 0.68;
        mainLevel = 0.34;
        harmLevel = 0.16;
        cutoffBase = 175;
        filterQ = 1.6;
      } else if (cyl === 12) {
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

      const cockpitDamp = audioCtx.isCockpit ? 0.78 : 1.0;
      const filterCutoff =
        (cutoffBase + rpmNorm * 950 + load * 660 - brakingDrop * 120) * cockpitDamp;
      this.engineFilter.frequency.setTargetAtTime(Math.max(140, filterCutoff), t, 0.045);
      this.engineFilter.Q.setTargetAtTime(filterQ, t, 0.05);

      const engineAmp =
        (0.072 + rpmNorm * 0.14 + load * 0.115 - brakingDrop * 0.025) * shiftCutGain;
      this.engineGain.gain.setTargetAtTime(
        Math.max(0.015, engineAmp),
        t,
        shiftCutGain < 0.99 ? 0.012 : 0.05
      );
    } else if (telemetry.engineType === 'diesel' || telemetry.engineType === 'diesel_na') {
      const rpmClamped = Math.max(680, Math.min(4600, telemetry.rpm));
      const rpmNorm = (rpmClamped - 680) / (4600 - 680);
      const firingFreq = (rpmClamped / 60) * (cyl / 2) * 0.72;

      this.engineSubOsc.frequency.setTargetAtTime(Math.max(14, firingFreq * 0.5), t, 0.045);
      this.engineMainOsc.frequency.setTargetAtTime(Math.max(22, firingFreq), t, 0.045);
      this.engineHarmOsc.frequency.setTargetAtTime(Math.max(32, firingFreq * 1.5), t, 0.045);

      const isTwinDiesel = cyl === 2;
      this.engineSubGain?.gain.setTargetAtTime(isTwinDiesel ? 0.64 : 0.58, t, 0.05);
      this.engineMainGain?.gain.setTargetAtTime(isTwinDiesel ? 0.42 : 0.36, t, 0.05);
      this.engineHarmGain?.gain.setTargetAtTime(isTwinDiesel ? 0.24 : 0.16, t, 0.05);

      const cockpitDamp = audioCtx.isCockpit ? 0.80 : 1.0;
      const filterCutoff = (130 + rpmNorm * 290 + load * 250 + (isTwinDiesel ? 45 : 0)) * cockpitDamp;
      this.engineFilter.frequency.setTargetAtTime(Math.max(100, filterCutoff), t, 0.05);
      this.engineFilter.Q.setTargetAtTime(isTwinDiesel ? 2.1 : 1.4, t, 0.05);

      const engineAmp = (0.095 + rpmNorm * 0.105 + load * 0.115) * shiftCutGain;
      this.engineGain.gain.setTargetAtTime(
        Math.max(0.018, engineAmp),
        t,
        shiftCutGain < 0.99 ? 0.014 : 0.05
      );
    } else {
      // Electric inverter whine + regen modulation (seamless, zero shift cut)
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
      const evAmp =
        telemetry.speedKmh < 1.0 && load < 0.05
          ? 0.008
          : 0.025 + speedNorm * 0.09 + activeEffort * 0.06;
      this.engineGain.gain.setTargetAtTime(evAmp, t, 0.05);
    }

    // --- Soft Turbo Intake Air Swoosh & Blow-Off 'Pssh' Valve ---
    if (!telemetry.engineStalled && telemetry.hasTurbo && this.turboAirFilter && this.turboAirGain) {
      const posBoost = Math.max(0, telemetry.boostBar);
      const boostNorm = Math.min(1, posBoost / Math.max(0.5, telemetry.maxBoostBar || 1.4));
      const highBoostFrac = boostNorm > 0.65 ? (boostNorm - 0.65) / 0.35 : 0;
      const airGain = highBoostFrac > 0 ? Math.pow(highBoostFrac, 1.35) * 0.018 : 0;
      this.turboAirFilter.frequency.setTargetAtTime(1450 + highBoostFrac * 820, t, 0.06);
      this.turboAirGain.gain.setTargetAtTime(airGain, t, 0.05);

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

    // --- Organic Dual-Bandpass Tire Audio 2.0 (Front vs Rear + Stereo Pan + 5 Surfaces) ---
    const tireMix = computeTireAcousticMix(telemetry);

    if (this.frontBandA && this.frontBandB && this.frontGain) {
      this.frontBandA.frequency.setTargetAtTime(tireMix.front.freqA, t, 0.045);
      this.frontBandA.Q.setTargetAtTime(tireMix.front.qA, t, 0.06);
      this.frontBandB.frequency.setTargetAtTime(tireMix.front.freqB, t, 0.045);
      this.frontBandB.Q.setTargetAtTime(tireMix.front.qB, t, 0.06);
      this.frontGain.gain.setTargetAtTime(tireMix.front.gain, t, 0.042);
      if (this.frontPan) {
        this.frontPan.pan.setTargetAtTime(tireMix.front.pan, t, 0.055);
      }
      this.frontWobbleOsc?.frequency.setTargetAtTime(tireMix.front.wobbleHz, t, 0.08);
      this.frontWobbleGain?.gain.setTargetAtTime(tireMix.front.wobbleDepthHz, t, 0.06);
    }

    if (this.rearBandA && this.rearBandB && this.rearGain) {
      this.rearBandA.frequency.setTargetAtTime(tireMix.rear.freqA, t, 0.045);
      this.rearBandA.Q.setTargetAtTime(tireMix.rear.qA, t, 0.06);
      this.rearBandB.frequency.setTargetAtTime(tireMix.rear.freqB, t, 0.045);
      this.rearBandB.Q.setTargetAtTime(tireMix.rear.qB, t, 0.06);
      this.rearGain.gain.setTargetAtTime(tireMix.rear.gain, t, 0.042);
      if (this.rearPan) {
        this.rearPan.pan.setTargetAtTime(tireMix.rear.pan, t, 0.055);
      }
      this.rearWobbleOsc?.frequency.setTargetAtTime(tireMix.rear.wobbleHz, t, 0.08);
      this.rearWobbleGain?.gain.setTargetAtTime(tireMix.rear.wobbleDepthHz, t, 0.06);
    }

    if (this.sprayFilter && this.sprayGain) {
      this.sprayFilter.frequency.setTargetAtTime(tireMix.wetSprayFreq, t, 0.06);
      this.sprayGain.gain.setTargetAtTime(tireMix.wetSprayGain, t, 0.05);
    }
    if (this.gravelFilter && this.gravelGain) {
      this.gravelFilter.frequency.setTargetAtTime(tireMix.gravelFreq, t, 0.05);
      this.gravelGain.gain.setTargetAtTime(tireMix.gravelGain, t, 0.045);
      this.gravelLfo?.frequency.setTargetAtTime(22 + Math.min(28, telemetry.speedKmh * 0.25), t, 0.08);
      this.gravelLfoGain?.gain.setTargetAtTime(tireMix.gravelGain > 0.01 ? 155 : 0, t, 0.06);
    }
    if (this.mudFilter && this.mudGain) {
      this.mudFilter.frequency.setTargetAtTime(tireMix.mudSquelchFreq, t, 0.06);
      this.mudGain.gain.setTargetAtTime(tireMix.mudSquelchGain, t, 0.055);
      this.mudLfo?.frequency.setTargetAtTime(7 + Math.min(11, telemetry.speedKmh * 0.14), t, 0.08);
      this.mudLfoGain?.gain.setTargetAtTime(tireMix.mudSquelchGain > 0.01 ? 65 : 0, t, 0.06);
    }
    if (this.snowFilter && this.snowGain) {
      this.snowFilter.frequency.setTargetAtTime(tireMix.snowScrapeFreq, t, 0.05);
      this.snowGain.gain.setTargetAtTime(tireMix.snowScrapeGain, t, 0.045);
    }
    if (this.grassFilter && this.grassGain) {
      this.grassFilter.frequency.setTargetAtTime(tireMix.grassFreq, t, 0.05);
      this.grassGain.gain.setTargetAtTime(tireMix.grassGain, t, 0.05);
    }

    // --- Suspension Thumps (stereo L/R, front-then-rear "tu-tum") + 240 Hz Latched Manhole / Patch Events ---
    const latchedByWheel = new Map<WheelId, { kind: RoadDefectKind; strength: number; isLeft: boolean; isFront: boolean }>();
    if (audioCtx.roadDefectEvents && audioCtx.roadDefectEvents.length > 0) {
      for (const ev of audioCtx.roadDefectEvents) {
        if (ev.wheelId === 'FL' || ev.wheelId === 'FR' || ev.wheelId === 'RL' || ev.wheelId === 'RR') {
          const prev = latchedByWheel.get(ev.wheelId);
          if (!prev || ev.kind === 'manhole' || ev.strength > prev.strength) {
            latchedByWheel.set(ev.wheelId, {
              kind: ev.kind,
              strength: ev.strength,
              isLeft: ev.isLeft,
              isFront: ev.isFront,
            });
          }
        } else {
          // 6/8-wheel extra axles map cleanly to L/R stereo side
          const slot: WheelId = ev.isFront ? (ev.isLeft ? 'FL' : 'FR') : ev.isLeft ? 'RL' : 'RR';
          const prev = latchedByWheel.get(slot);
          if (!prev || ev.strength > prev.strength) {
            latchedByWheel.set(slot, {
              kind: ev.kind,
              strength: ev.strength,
              isLeft: ev.isLeft,
              isFront: ev.isFront,
            });
          }
        }
      }
    }

    if (this.initializedWheelState) {
      for (const id of WHEEL_IDS) {
        const w = telemetry.wheels[id];
        const prevComp = this.prevWheelCompression[id];
        const prevLabel = this.prevWheelSurfaceLabel[id];
        const impact = computeSuspensionImpact(
          prevComp,
          w.suspensionCompression,
          audioCtx.dt,
          telemetry.speedKmh
        );
        const latched = latchedByWheel.get(id);
        const enteringManhole =
          (latched?.kind === 'manhole') ||
          (w.surfaceLabel === 'Tombino Ghisa' &&
            prevLabel !== 'Tombino Ghisa' &&
            telemetry.speedKmh > 6);
        const enteringPatch =
          (latched?.kind === 'patch') ||
          (w.surfaceLabel === 'Toppa Asfalto' &&
            prevLabel !== 'Toppa Asfalto' &&
            telemetry.speedKmh > 10);
        const latchedBump = latched?.kind === 'bump';

        if (
          (impact.triggered || enteringManhole || enteringPatch || latchedBump) &&
          t - this.lastWheelThumpTime[id] > 0.095
        ) {
          this.lastWheelThumpTime[id] = t;
          const speedScale = Math.min(1, Math.max(0.38, telemetry.speedKmh / 58));
          const panSide = w.isLeft ? -0.45 : 0.45;
          if (enteringManhole) {
            this.triggerSuspensionThump(
              Math.max(impact.strength, latched?.strength ?? 0, 0.72 * speedScale),
              96,
              panSide,
              'manhole',
              w.isFront
            );
          } else if (enteringPatch) {
            this.triggerSuspensionThump(
              Math.max(impact.strength, latched?.strength ?? 0, 0.48 * speedScale),
              78,
              panSide,
              'patch',
              w.isFront
            );
          } else {
            this.triggerSuspensionThump(
              Math.max(impact.strength, latched?.strength ?? 0),
              impact.freqHz,
              panSide,
              'bump',
              w.isFront
            );
          }
        }
        this.prevWheelCompression[id] = w.suspensionCompression;
        this.prevWheelSurfaceLabel[id] = w.surfaceLabel;
      }
    } else {
      for (const id of WHEEL_IDS) {
        this.prevWheelCompression[id] = telemetry.wheels[id].suspensionCompression;
        this.prevWheelSurfaceLabel[id] = telemetry.wheels[id].surfaceLabel;
      }
      this.initializedWheelState = true;
    }

    // --- Curb & Rough Road Rhythmic Rumble ---
    const rumble = computeSurfaceRumbleMix(
      telemetry,
      audioCtx.roadRoughnessPct,
      audioCtx.curbIntensity
    );
    if (this.rumbleFilter && this.rumbleGain && this.rumbleLfo && this.rumbleLfoGain && this.rumbleModGain) {
      this.rumbleFilter.frequency.setTargetAtTime(rumble.freqHz, t, 0.05);
      this.rumbleLfo.frequency.setTargetAtTime(rumble.modHz, t, 0.06);
      this.rumbleGain.gain.setTargetAtTime(rumble.gain, t, 0.045);
    }

    // --- Barrier / Guardrail Scrape & Hard Impact ---
    const impactJump = telemetry.damage.impactCooldownSec > this.prevImpactCooldown + 0.08;
    const gLatDelta = Math.abs(telemetry.gLateral - this.prevGLat);
    const gLongDelta = Math.abs(telemetry.gLongitudinal - this.prevGLong);
    const gSpike = Math.max(gLatDelta, gLongDelta);
    this.prevImpactCooldown = telemetry.damage.impactCooldownSec;
    this.prevGLat = telemetry.gLateral;
    this.prevGLong = telemetry.gLongitudinal;

    if (
      (impactJump || (gSpike > 2.35 && telemetry.speedKmh > 12)) &&
      t - this.lastBarrierSoundTime > 0.16
    ) {
      this.lastBarrierSoundTime = t;
      const strength = Math.min(1, Math.max(impactJump ? 0.65 : 0, (gSpike - 1.8) / 3.8));
      this.triggerBarrierImpact(strength, impactJump || gSpike > 3.1);
    }

    // --- Aerodynamic Wind Rush & Crosswind Gusts (scaled by dragAreaCdA) ---
    const wind = computeAeroWindMix(
      telemetry.speedKmh,
      audioCtx.dragAreaCdA,
      telemetry.windSpeedKmh,
      telemetry.crosswindForceN,
      t
    );
    if (this.windBodyFilter && this.windBodyGain && this.windWhistleFilter && this.windWhistleGain) {
      const cabinWindScale = audioCtx.isCockpit ? 0.72 : 1.0;
      this.windBodyFilter.frequency.setTargetAtTime(wind.bodyFreq, t, 0.08);
      this.windBodyGain.gain.setTargetAtTime(wind.bodyGain * cabinWindScale, t, 0.08);
      this.windWhistleFilter.frequency.setTargetAtTime(wind.whistleFreq, t, 0.08);
      this.windWhistleGain.gain.setTargetAtTime(wind.whistleGain * cabinWindScale, t, 0.08);
    }

    // --- Cockpit-Only Rain Patter & Wiper Swoosh ---
    const rainWiper = computeRainAndWiperMix(
      telemetry.weather,
      audioCtx.isCockpit,
      audioCtx.wiperMode,
      t
    );
    if (this.rainRoofFilter && this.rainRoofGain) {
      this.rainRoofFilter.frequency.setTargetAtTime(rainWiper.rainRoofFreq, t, 0.08);
      this.rainRoofGain.gain.setTargetAtTime(rainWiper.rainRoofGain, t, 0.10);
    }
    if (this.wiperFilter && this.wiperGain) {
      this.wiperFilter.frequency.setTargetAtTime(rainWiper.wiperFreq, t, 0.05);
      this.wiperGain.gain.setTargetAtTime(rainWiper.wiperGain, t, 0.035);
    }
    if (audioCtx.isCockpit && (telemetry.weather === 'light_rain' || telemetry.weather === 'storm')) {
      const isStorm = telemetry.weather === 'storm';
      const minGap = isStorm ? 0.055 : 0.14;
      if (t - this.lastRainDropTime > minGap && Math.random() < (isStorm ? 0.55 : 0.25)) {
        this.lastRainDropTime = t;
        this.triggerRainDrop(isStorm);
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    const stopSafe = (node: { stop: () => void } | null) => {
      try {
        node?.stop();
      } catch {
        // Ignore already stopped nodes
      }
    };
    stopSafe(this.engineSubOsc);
    stopSafe(this.engineMainOsc);
    stopSafe(this.engineHarmOsc);
    stopSafe(this.pinkSource);
    stopSafe(this.texSource);
    stopSafe(this.frontWobbleOsc);
    stopSafe(this.rearWobbleOsc);
    stopSafe(this.gravelLfo);
    stopSafe(this.mudLfo);
    stopSafe(this.rumbleLfo);
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.compressor = null;
  }
}
