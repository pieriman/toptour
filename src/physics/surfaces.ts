export type SurfaceType =
  | 'dry_asphalt'
  | 'wet_asphalt'
  | 'dirt_mud'
  | 'gravel'
  | 'snow_ice'
  | 'grass';

export type SurfaceLevel = 1 | 2 | 3;

export interface SurfaceSpec {
  type: SurfaceType;
  level: SurfaceLevel;
  label: string;
  levelLabel: string;
  shortLabel: string;
  description: string;
  /** Peak lateral/longitudinal friction coefficient (mu) */
  peakGripMu: number;
  /** Lateral grip multiplier relative to peakGripMu (dirt/mud has lower lateral grip) */
  lateralGripRatio: number;
  /** Optimal slip ratio/angle factor (higher = more progressive/forgiving breakaway) */
  slipPeakFactor: number;
  /** Rolling resistance coefficient Crr (higher = slows car faster when coasting) */
  rollingResistanceCoeff: number;
  /** Speed (km/h) above which aquaplaning begins to lift tire contact patch */
  aquaplaningStartKmh: number;
  /** Maximum grip loss fraction due to aquaplaning at high speed (0..0.85) */
  aquaplaningSeverity: number;
  /** Suspension micro-vibration vertical amplitude (meters) */
  roughnessAmplitude: number;
  /** Spatial frequency (rad/m) of surface micro-vibrations */
  roughnessFrequency: number;
  /** Visual styling hints for 3D textures and UI indicators */
  visual: {
    baseColor: string;
    accentColor: string;
    roughness: number;
    metalness: number;
    clearcoat: number;
  };
}

export interface SurfaceCategoryInfo {
  type: SurfaceType;
  label: string;
  zoneTag: string;
  accentHex: string;
  levels: Record<SurfaceLevel, SurfaceSpec>;
}

export const SURFACE_CATALOG: Record<SurfaceType, SurfaceCategoryInfo> = {
  dry_asphalt: {
    type: 'dry_asphalt',
    label: 'Asfalto Asciutto',
    zoneTag: 'ZONA 1 · ASFALTO ASCIUTTO',
    accentHex: '#94a3b8',
    levels: {
      1: {
        type: 'dry_asphalt',
        level: 1,
        label: 'Asfalto Asciutto',
        levelLabel: '1. Liscio',
        shortLabel: 'Asf. Asciutto Lv.1',
        description: 'Superficie levigata a grip medio-alto e bassissima resistenza al rotolamento.',
        peakGripMu: 0.98,
        lateralGripRatio: 1.0,
        slipPeakFactor: 1.0,
        rollingResistanceCoeff: 0.012,
        aquaplaningStartKmh: 999,
        aquaplaningSeverity: 0,
        roughnessAmplitude: 0.001,
        roughnessFrequency: 3.0,
        visual: {
          baseColor: '#2c313a',
          accentColor: '#3b424d',
          roughness: 0.72,
          metalness: 0.05,
          clearcoat: 0.0,
        },
      },
      2: {
        type: 'dry_asphalt',
        level: 2,
        label: 'Asfalto Asciutto',
        levelLabel: '2. Medio',
        shortLabel: 'Asf. Asciutto Lv.2',
        description: 'Asfalto stradale standard equilibrato con risposta progressiva al limite.',
        peakGripMu: 1.08,
        lateralGripRatio: 1.0,
        slipPeakFactor: 0.95,
        rollingResistanceCoeff: 0.015,
        aquaplaningStartKmh: 999,
        aquaplaningSeverity: 0,
        roughnessAmplitude: 0.0025,
        roughnessFrequency: 5.0,
        visual: {
          baseColor: '#242830',
          accentColor: '#363c47',
          roughness: 0.85,
          metalness: 0.03,
          clearcoat: 0.0,
        },
      },
      3: {
        type: 'dry_asphalt',
        level: 3,
        label: 'Asfalto Asciutto',
        levelLabel: '3. Rugoso',
        shortLabel: 'Asf. Asciutto Lv.3',
        description: 'Asfalto drenante ad alta macro-rugosità: massimo grip + micro-vibrazioni alle sospensioni.',
        peakGripMu: 1.18,
        lateralGripRatio: 1.0,
        slipPeakFactor: 0.90,
        rollingResistanceCoeff: 0.020,
        aquaplaningStartKmh: 999,
        aquaplaningSeverity: 0,
        roughnessAmplitude: 0.0075,
        roughnessFrequency: 11.5,
        visual: {
          baseColor: '#1d2027',
          accentColor: '#474f5c',
          roughness: 0.96,
          metalness: 0.02,
          clearcoat: 0.0,
        },
      },
    },
  },
  wet_asphalt: {
    type: 'wet_asphalt',
    label: 'Asfalto Bagnato',
    zoneTag: 'ZONA 2 · ASFALTO BAGNATO',
    accentHex: '#38bdf8',
    levels: {
      1: {
        type: 'wet_asphalt',
        level: 1,
        label: 'Asfalto Bagnato',
        levelLabel: '1. Poco bagnato / Umido',
        shortLabel: 'Asf. Bagnato Lv.1',
        description: 'Sottile velo umido: grip ridotto, lieve aquaplaning solo oltre gli 85 km/h.',
        peakGripMu: 0.76,
        lateralGripRatio: 0.96,
        slipPeakFactor: 1.1,
        rollingResistanceCoeff: 0.018,
        aquaplaningStartKmh: 85,
        aquaplaningSeverity: 0.25,
        roughnessAmplitude: 0.002,
        roughnessFrequency: 4.5,
        visual: {
          baseColor: '#1f2836',
          accentColor: '#2d3c52',
          roughness: 0.35,
          metalness: 0.12,
          clearcoat: 0.45,
        },
      },
      2: {
        type: 'wet_asphalt',
        level: 2,
        label: 'Asfalto Bagnato',
        levelLabel: '2. Medio bagnato',
        shortLabel: 'Asf. Bagnato Lv.2',
        description: 'Superficie bagnata con pozzanghere diffuse: perdita progressiva di carico oltre 70 km/h.',
        peakGripMu: 0.62,
        lateralGripRatio: 0.92,
        slipPeakFactor: 1.2,
        rollingResistanceCoeff: 0.024,
        aquaplaningStartKmh: 70,
        aquaplaningSeverity: 0.48,
        roughnessAmplitude: 0.0025,
        roughnessFrequency: 4.0,
        visual: {
          baseColor: '#172230',
          accentColor: '#274261',
          roughness: 0.22,
          metalness: 0.18,
          clearcoat: 0.72,
        },
      },
      3: {
        type: 'wet_asphalt',
        level: 3,
        label: 'Asfalto Bagnato',
        levelLabel: '3. Tanto bagnato',
        shortLabel: 'Asf. Bagnato Lv.3',
        description: 'Strato d’acqua alto: basso grip e forte effetto aquaplaning sopra i 60 km/h.',
        peakGripMu: 0.46,
        lateralGripRatio: 0.88,
        slipPeakFactor: 1.35,
        rollingResistanceCoeff: 0.036,
        aquaplaningStartKmh: 60,
        aquaplaningSeverity: 0.76,
        roughnessAmplitude: 0.003,
        roughnessFrequency: 3.5,
        visual: {
          baseColor: '#111d2c',
          accentColor: '#1d446e',
          roughness: 0.12,
          metalness: 0.24,
          clearcoat: 0.95,
        },
      },
    },
  },
  dirt_mud: {
    type: 'dirt_mud',
    label: 'Terra / Fango',
    zoneTag: 'ZONA 3 · TERRA / FANGO',
    accentHex: '#d97706',
    levels: {
      1: {
        type: 'dirt_mud',
        level: 1,
        label: 'Terra / Fango',
        levelLabel: '1. Fango secco / Terra asciutta',
        shortLabel: 'Terra/Fango Lv.1',
        description: 'Fondo compatto polveroso: discreta trazione longitudinale e rotolamento medio.',
        peakGripMu: 0.68,
        lateralGripRatio: 0.90,
        slipPeakFactor: 1.35,
        rollingResistanceCoeff: 0.042,
        aquaplaningStartKmh: 999,
        aquaplaningSeverity: 0,
        roughnessAmplitude: 0.009,
        roughnessFrequency: 4.2,
        visual: {
          baseColor: '#7a5e42',
          accentColor: '#917252',
          roughness: 0.96,
          metalness: 0.0,
          clearcoat: 0.0,
        },
      },
      2: {
        type: 'dirt_mud',
        level: 2,
        label: 'Terra / Fango',
        levelLabel: '2. Fango umido',
        shortLabel: 'Terra/Fango Lv.2',
        description: 'Fondo cedevole e scivoloso con resistenza al rotolamento media.',
        peakGripMu: 0.48,
        lateralGripRatio: 0.80,
        slipPeakFactor: 1.5,
        rollingResistanceCoeff: 0.085,
        aquaplaningStartKmh: 78,
        aquaplaningSeverity: 0.20,
        roughnessAmplitude: 0.012,
        roughnessFrequency: 3.4,
        visual: {
          baseColor: '#4c3420',
          accentColor: '#61442c',
          roughness: 0.92,
          metalness: 0.0,
          clearcoat: 0.02,
        },
      },
      3: {
        type: 'dirt_mud',
        level: 3,
        label: 'Terra / Fango',
        levelLabel: '3. Fango molto bagnato',
        shortLabel: 'Terra/Fango Lv.3',
        description: 'Fango profondo: scarso grip laterale e altissima resistenza che frena l’auto in rilascio.',
        peakGripMu: 0.32,
        lateralGripRatio: 0.66,
        slipPeakFactor: 1.7,
        rollingResistanceCoeff: 0.185,
        aquaplaningStartKmh: 65,
        aquaplaningSeverity: 0.30,
        roughnessAmplitude: 0.016,
        roughnessFrequency: 2.8,
        visual: {
          baseColor: '#2a1b10',
          accentColor: '#3a2617',
          roughness: 0.86,
          metalness: 0.0,
          clearcoat: 0.05,
        },
      },
    },
  },
  gravel: {
    type: 'gravel',
    label: 'Sterrato / Ghiaia',
    zoneTag: 'ZONA 6 · STERRATO / GHIAIA',
    accentHex: '#d6c7a9',
    levels: {
      1: {
        type: 'gravel',
        level: 1,
        label: 'Sterrato / Ghiaia',
        levelLabel: '1. Ghiaia Compatta / Strada Bianca',
        shortLabel: 'Ghiaia Lv.1',
        description: 'Strada bianca compatta: aderenza moderata e prevedibile, rotolamento contenuto e polvere leggera.',
        peakGripMu: 0.74,
        lateralGripRatio: 0.91,
        slipPeakFactor: 1.32,
        rollingResistanceCoeff: 0.032,
        aquaplaningStartKmh: 999,
        aquaplaningSeverity: 0,
        roughnessAmplitude: 0.008,
        roughnessFrequency: 6.5,
        visual: {
          baseColor: '#c2b59b',
          accentColor: '#d4c9b2',
          roughness: 0.95,
          metalness: 0.0,
          clearcoat: 0.0,
        },
      },
      2: {
        type: 'gravel',
        level: 2,
        label: 'Sterrato / Ghiaia',
        levelLabel: '2. Ghiaia Fine / Smuovibile',
        shortLabel: 'Ghiaia Lv.2',
        description: 'Fondo fine scorrevole: meno grip laterale, frenate più lunghe, sbandata progressiva e polvere evidente.',
        peakGripMu: 0.60,
        lateralGripRatio: 0.81,
        slipPeakFactor: 1.54,
        rollingResistanceCoeff: 0.058,
        aquaplaningStartKmh: 999,
        aquaplaningSeverity: 0,
        roughnessAmplitude: 0.013,
        roughnessFrequency: 8.5,
        visual: {
          baseColor: '#a89b84',
          accentColor: '#bdb19a',
          roughness: 0.96,
          metalness: 0.0,
          clearcoat: 0.0,
        },
      },
      3: {
        type: 'gravel',
        level: 3,
        label: 'Sterrato / Ghiaia',
        levelLabel: '3. Ghiaia Grossa / Smossa',
        shortLabel: 'Ghiaia Lv.3',
        description: 'Ghiaia profonda e smossa: alta resistenza al rotolamento, micro-vibrazioni marcate e pietrisco sollevato.',
        peakGripMu: 0.49,
        lateralGripRatio: 0.74,
        slipPeakFactor: 1.66,
        rollingResistanceCoeff: 0.115,
        aquaplaningStartKmh: 999,
        aquaplaningSeverity: 0,
        roughnessAmplitude: 0.022,
        roughnessFrequency: 11.0,
        visual: {
          baseColor: '#877d6e',
          accentColor: '#9e9485',
          roughness: 0.98,
          metalness: 0.0,
          clearcoat: 0.0,
        },
      },
    },
  },
  snow_ice: {
    type: 'snow_ice',
    label: 'Neve / Ghiaccio',
    zoneTag: 'ZONA 4 · NEVE / GHIACCIO',
    accentHex: '#bae6fd',
    levels: {
      1: {
        type: 'snow_ice',
        level: 1,
        label: 'Neve / Ghiaccio',
        levelLabel: '1. Neve compatta',
        shortLabel: 'Neve/Ghiaccio Lv.1',
        description: 'Manto nevoso pressato: grip basso ma progressivo, resistenza al rotolamento media.',
        peakGripMu: 0.34,
        lateralGripRatio: 0.90,
        slipPeakFactor: 1.45,
        rollingResistanceCoeff: 0.055,
        aquaplaningStartKmh: 999,
        aquaplaningSeverity: 0,
        roughnessAmplitude: 0.008,
        roughnessFrequency: 3.2,
        visual: {
          baseColor: '#dce7f2',
          accentColor: '#c3d5e8',
          roughness: 0.88,
          metalness: 0.0,
          clearcoat: 0.05,
        },
      },
      2: {
        type: 'snow_ice',
        level: 2,
        label: 'Neve / Ghiaccio',
        levelLabel: '2. Ghiaccio standard',
        shortLabel: 'Neve/Ghiaccio Lv.2',
        description: 'Lastra ghiacciata opaca: grip molto basso e resistenza al rotolamento minima.',
        peakGripMu: 0.18,
        lateralGripRatio: 0.88,
        slipPeakFactor: 1.25,
        rollingResistanceCoeff: 0.010,
        aquaplaningStartKmh: 90,
        aquaplaningSeverity: 0.15,
        roughnessAmplitude: 0.0025,
        roughnessFrequency: 4.0,
        visual: {
          baseColor: '#b7d4ea',
          accentColor: '#97c0de',
          roughness: 0.25,
          metalness: 0.10,
          clearcoat: 0.65,
        },
      },
      3: {
        type: 'snow_ice',
        level: 3,
        label: 'Neve / Ghiaccio',
        levelLabel: '3. Ghiaccio vivo / nero',
        shortLabel: 'Neve/Ghiaccio Lv.3',
        description: 'Ghiaccio trasparente specchiato: aderenza quasi nulla, scivolamento lunghissimo.',
        peakGripMu: 0.09,
        lateralGripRatio: 0.84,
        slipPeakFactor: 1.15,
        rollingResistanceCoeff: 0.005,
        aquaplaningStartKmh: 65,
        aquaplaningSeverity: 0.28,
        roughnessAmplitude: 0.001,
        roughnessFrequency: 3.0,
        visual: {
          baseColor: '#7ea6c4',
          accentColor: '#5b85a8',
          roughness: 0.08,
          metalness: 0.18,
          clearcoat: 0.95,
        },
      },
    },
  },
  grass: {
    type: 'grass',
    label: 'Erba',
    zoneTag: 'ZONA 5 · ERBA',
    accentHex: '#4ade80',
    levels: {
      1: {
        type: 'grass',
        level: 1,
        label: 'Erba',
        levelLabel: '1. Erba asciutta',
        shortLabel: 'Erba Lv.1',
        description: 'Prato compatto asciutto: perdita di aderenza controllabile e resistenza moderata.',
        peakGripMu: 0.76,
        lateralGripRatio: 0.96,
        slipPeakFactor: 1.48,
        rollingResistanceCoeff: 0.038,
        aquaplaningStartKmh: 999,
        aquaplaningSeverity: 0,
        roughnessAmplitude: 0.009,
        roughnessFrequency: 3.6,
        visual: {
          baseColor: '#486e33',
          accentColor: '#5c8742',
          roughness: 0.92,
          metalness: 0.0,
          clearcoat: 0.0,
        },
      },
      2: {
        type: 'grass',
        level: 2,
        label: 'Erba',
        levelLabel: '2. Erba umida',
        shortLabel: 'Erba Lv.2',
        description: 'Prato con rugiada/umidità: perdita progressiva di tenuta laterale in appoggio.',
        peakGripMu: 0.56,
        lateralGripRatio: 0.90,
        slipPeakFactor: 1.55,
        rollingResistanceCoeff: 0.044,
        aquaplaningStartKmh: 80,
        aquaplaningSeverity: 0.20,
        roughnessAmplitude: 0.010,
        roughnessFrequency: 3.4,
        visual: {
          baseColor: '#375928',
          accentColor: '#487036',
          roughness: 0.68,
          metalness: 0.04,
          clearcoat: 0.25,
        },
      },
      3: {
        type: 'grass',
        level: 3,
        label: 'Erba',
        levelLabel: '3. Erba fradicia',
        shortLabel: 'Erba Lv.3',
        description: 'Prato saturo d’acqua: grip ridotto con resistenza al rotolamento elevata.',
        peakGripMu: 0.42,
        lateralGripRatio: 0.82,
        slipPeakFactor: 1.68,
        rollingResistanceCoeff: 0.072,
        aquaplaningStartKmh: 62,
        aquaplaningSeverity: 0.40,
        roughnessAmplitude: 0.012,
        roughnessFrequency: 3.0,
        visual: {
          baseColor: '#2b4420',
          accentColor: '#3a572d',
          roughness: 0.45,
          metalness: 0.08,
          clearcoat: 0.50,
        },
      },
    },
  },
};

export const SURFACE_ORDER: SurfaceType[] = [
  'dry_asphalt',
  'wet_asphalt',
  'dirt_mud',
  'gravel',
  'snow_ice',
  'grass',
];

export type SurfaceLevelMap = Record<SurfaceType, SurfaceLevel>;

export const DEFAULT_SURFACE_LEVELS: SurfaceLevelMap = {
  dry_asphalt: 2,
  wet_asphalt: 2,
  dirt_mud: 2,
  gravel: 1,
  snow_ice: 1,
  grass: 1,
};

export interface ProvingGroundZone {
  type: SurfaceType;
  label: string;
  zoneTag: string;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  centerX: number;
  signZ: number;
}

export const PROVING_GROUND_HALF_SIZE = 180;

/**
 * 6 parallel test lanes along the Z axis (total 360m x 360m) with dry_asphalt
 * centered at x = 0 so spawns and suspension ramps remain centered.
 */
export const PROVING_GROUND_ZONES: ProvingGroundZone[] = [
  {
    type: 'dirt_mud',
    label: 'Terra / Fango',
    zoneTag: 'ZONA 3 · TERRA / FANGO',
    xMin: -180,
    xMax: -130,
    zMin: -180,
    zMax: 180,
    centerX: -155,
    signZ: -5,
  },
  {
    type: 'gravel',
    label: 'Sterrato / Ghiaia',
    zoneTag: 'ZONA 6 · STERRATO / GHIAIA',
    xMin: -130,
    xMax: -80,
    zMin: -180,
    zMax: 180,
    centerX: -105,
    signZ: -5,
  },
  {
    type: 'wet_asphalt',
    label: 'Asfalto Bagnato',
    zoneTag: 'ZONA 2 · ASFALTO BAGNATO',
    xMin: -80,
    xMax: -30,
    zMin: -180,
    zMax: 180,
    centerX: -55,
    signZ: -5,
  },
  {
    type: 'dry_asphalt',
    label: 'Asfalto Asciutto',
    zoneTag: 'ZONA 1 · ASFALTO ASCIUTTO',
    xMin: -30,
    xMax: 30,
    zMin: -180,
    zMax: 180,
    centerX: 0,
    signZ: -5,
  },
  {
    type: 'snow_ice',
    label: 'Neve / Ghiaccio',
    zoneTag: 'ZONA 4 · NEVE / GHIACCIO',
    xMin: 30,
    xMax: 105,
    zMin: -180,
    zMax: 180,
    centerX: 67.5,
    signZ: -5,
  },
  {
    type: 'grass',
    label: 'Erba',
    zoneTag: 'ZONA 5 · ERBA',
    xMin: 105,
    xMax: 180,
    zMin: -180,
    zMax: 180,
    centerX: 142.5,
    signZ: -5,
  },
];

export interface RampSpec {
  id: string;
  label: string;
  xCenter: number;
  halfWidth: number;
  zCenter: number;
  halfLength: number;
  peakHeight: number;
  /** 'double' adds a secondary undulation crest */
  profile: 'single' | 'double';
}

export const SUSPENSION_RAMPS: RampSpec[] = [
  {
    id: 'ramp_smooth_crest',
    label: 'Dosso Test Sospensioni A',
    xCenter: 0,
    halfWidth: 10,
    zCenter: -12,
    halfLength: 7.5,
    peakHeight: 0.36,
    profile: 'single',
  },
  {
    id: 'ramp_double_wave',
    label: 'Dosso Ondulato B',
    xCenter: 0,
    halfWidth: 10,
    zCenter: -62,
    halfLength: 10,
    peakHeight: 0.28,
    profile: 'double',
  },
];

export interface ProvingGroundConfig {
  levels: SurfaceLevelMap;
  globalOverride: SurfaceType | null;
}

export interface TerrainSample {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  surface: SurfaceSpec;
  onRamp: boolean;
}

export function getSurfaceSpec(type: SurfaceType, level: SurfaceLevel): SurfaceSpec {
  return SURFACE_CATALOG[type].levels[level];
}

export function getZoneSurfaceTypeAt(x: number, globalOverride: SurfaceType | null): SurfaceType {
  if (globalOverride !== null) {
    return globalOverride;
  }
  if (x < -130) return 'dirt_mud';
  if (x < -80) return 'gravel';
  if (x < -30) return 'wet_asphalt';
  if (x <= 30) return 'dry_asphalt';
  if (x <= 105) return 'snow_ice';
  return 'grass';
}

function evaluateRampHeight(x: number, z: number, ramp: RampSpec): number {
  const dx = Math.abs(x - ramp.xCenter);
  const dz = Math.abs(z - ramp.zCenter);
  if (dx > ramp.halfWidth || dz > ramp.halfLength) {
    return 0;
  }

  // Smooth lateral taper on the outer 1.2m edge
  const edgeWidth = 1.2;
  let latFactor = 1;
  if (dx > ramp.halfWidth - edgeWidth) {
    const t = (ramp.halfWidth - dx) / edgeWidth;
    latFactor = t * t * (3 - 2 * t);
  }

  const u = (z - ramp.zCenter) / ramp.halfLength; // [-1, 1]
  if (ramp.profile === 'single') {
    // Raised cosine bell: smooth C1 ramp crest
    const h = 0.5 * (1 + Math.cos(Math.PI * u));
    return ramp.peakHeight * h * latFactor;
  }

  // Double wave undulation with smooth C1 envelope
  const env = 0.5 * (1 + Math.cos(Math.PI * u));
  const wave = 0.5 * (1 - Math.cos(3 * Math.PI * (u + 1) * 0.5));
  return ramp.peakHeight * env * (0.45 + 0.55 * wave) * latFactor;
}

export function getRampHeightAt(x: number, z: number): { height: number; onRamp: boolean } {
  let maxH = 0;
  for (let i = 0; i < SUSPENSION_RAMPS.length; i++) {
    const h = evaluateRampHeight(x, z, SUSPENSION_RAMPS[i]);
    if (h > maxH) maxH = h;
  }
  return { height: maxH, onRamp: maxH > 0.002 };
}

export function getTerrainSampleAt(
  x: number,
  z: number,
  config: ProvingGroundConfig,
  speedMs: number = 0
): TerrainSample {
  const surfaceType = getZoneSurfaceTypeAt(x, config.globalOverride);
  const level = config.levels[surfaceType];
  const spec = getSurfaceSpec(surfaceType, level);

  const rampInfo = getRampHeightAt(x, z);

  // Micro-vibrations ramp smoothly only above ~3 km/h (0.8 m/s) so parked or creeping wheels stay rock-solid
  const absSpeed = Math.abs(speedMs);
  const speedBlend = absSpeed <= 0.8 ? 0 : Math.min(1, (absSpeed - 0.8) / 3.7);
  const microBump =
    speedBlend *
    spec.roughnessAmplitude *
    (Math.sin(x * spec.roughnessFrequency) * Math.cos(z * spec.roughnessFrequency * 1.13) +
      0.5 * Math.sin((x + z) * spec.roughnessFrequency * 1.7));

  const height = rampInfo.height + microBump;

  // Finite-difference slope normal from ramp macro geometry
  let nx = 0;
  let ny = 1;
  let nz = 0;
  if (rampInfo.onRamp) {
    const eps = 0.12;
    const hx = getRampHeightAt(x + eps, z).height - getRampHeightAt(x - eps, z).height;
    const hz = getRampHeightAt(x, z + eps).height - getRampHeightAt(x, z - eps).height;
    const sx = -hx / (2 * eps);
    const sz = -hz / (2 * eps);
    const invLen = 1 / Math.sqrt(sx * sx + 1 + sz * sz);
    nx = sx * invLen;
    ny = invLen;
    nz = sz * invLen;
  }

  return {
    height,
    normalX: nx,
    normalY: ny,
    normalZ: nz,
    surface: spec,
    onRamp: rampInfo.onRamp,
  };
}
