import type { SurfaceLevel, SurfaceType } from '../physics/surfaces';
import {
  autoCloseTrackLoop,
  computeSnappedPlacement,
  getBlockPorts,
  reconcileTrackPortConnections,
  type BlockType,
  type CustomTrack,
  type RoadWidthOption,
  type TrackBarrierMode,
  type TrackBiome,
  type TrackBlock,
  type TrackSceneryItem,
} from './trackModel';
import {
  PRESET_CONNECTED_TEST_TRACK,
  PRESET_TOP_GEAR_DUNSFOLD,
} from './specialTestTracks';

export { PRESET_CONNECTED_TEST_TRACK, PRESET_TOP_GEAR_DUNSFOLD };

interface ChainStep {
  id: string;
  type: BlockType;
  surfaceType: SurfaceType;
  surfaceLevel: SurfaceLevel;
  roadWidthM: RoadWidthOption;
  mirror?: boolean;
  hasCurbs?: boolean;
}

function buildChainedTrack(
  id: string,
  name: string,
  updatedAt: number,
  defaultWidth: RoadWidthOption,
  startX: number,
  startZ: number,
  startYawRad: number,
  steps: ChainStep[],
  biome: TrackBiome = 'green_plains',
  scenery: TrackSceneryItem[] = [],
  barrierMode: TrackBarrierMode = 'circuit'
): CustomTrack {
  const blocks: TrackBlock[] = [];

  for (let i = 0; i < steps.length; i++) {
    const st = steps[i];
    if (i === 0) {
      blocks.push({
        id: st.id,
        type: st.type,
        entryX: startX,
        entryY: 0,
        entryZ: startZ,
        entryYawRad: startYawRad,
        mirror: Boolean(st.mirror),
        roadWidthM: st.roadWidthM,
        entryWidthM: st.roadWidthM,
        surfaceType: st.surfaceType,
        surfaceLevel: st.surfaceLevel,
        hasCurbs: st.hasCurbs ?? false,
      });
    } else {
      const prevExit = getBlockPorts(blocks[blocks.length - 1]).exit;
      const snapped = computeSnappedPlacement(prevExit, {
        type: st.type,
        mirror: Boolean(st.mirror),
        roadWidthM: st.roadWidthM,
      });
      blocks.push({
        id: st.id,
        type: st.type,
        entryX: snapped.entryX,
        entryY: snapped.entryY,
        entryZ: snapped.entryZ,
        entryYawRad: snapped.entryYawRad,
        mirror: Boolean(st.mirror),
        roadWidthM: st.roadWidthM,
        entryWidthM: snapped.entryWidthM,
        surfaceType: st.surfaceType,
        surfaceLevel: st.surfaceLevel,
        hasCurbs: st.hasCurbs ?? true,
      });
    }
  }

  const closed = autoCloseTrackLoop(blocks);
  const finalBlocks = closed.ok ? [...blocks, ...closed.newBlocks] : blocks;

  return {
    id,
    name,
    updatedAt,
    roadWidthM: defaultWidth,
    biome,
    barrierMode,
    blocks: reconcileTrackPortConnections(finalBlocks),
    scenery,
  };
}

/**
 * Preset 1: Gran Premio Viadotto & Banking
 * Doppia salita ripida fino a +8m su ponte, curva ampia sopraelevata su piloni,
 * discesa veloce a 0m, curvone extra-largo R55m bagnato (18m), tratto stretto fangoso (8m),
 * curva 90° banking 12° (18m), dosso sospensioni e raccordo fluido di chiusura.
 */
export const PRESET_MIXED_CIRCUIT: CustomTrack = buildChainedTrack(
  'preset_mixed_circuit',
  'Gran Premio Viadotto & Banking',
  1730000001000,
  13,
  -40,
  55,
  0,
  [
    { id: 'gp_start', type: 'start', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
    { id: 'gp_s1', type: 'straight_long', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 13, hasCurbs: true },
    // Doppia salita ripida: 0m -> +4m -> +8m
    { id: 'gp_up1', type: 'ramp_steep', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
    { id: 'gp_up2', type: 'ramp_steep', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
    // Ponte alto +8m con curva ampia su piloni
    { id: 'gp_br1', type: 'straight_long', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
    { id: 'gp_br_turn', type: 'curve_wide', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
    // Discesa veloce +8m -> +2m -> 0m
    { id: 'gp_dn1', type: 'ramp_down_long', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 13, hasCurbs: true },
    { id: 'gp_dn2', type: 'ramp_down_gentle', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
    // Curvone extra-largo bagnato R55m (carreggiata Larga 18m con raccordo trapezoidale)
    { id: 'gp_mega_wet', type: 'curve_mega', surfaceType: 'wet_asphalt', surfaceLevel: 2, roadWidthM: 18, hasCurbs: true },
    // Tratto stretto fangoso 8m (raccordo fluido 18m -> 8m)
    { id: 'gp_chic_mud', type: 'chicane_s', surfaceType: 'dirt_mud', surfaceLevel: 2, roadWidthM: 8, mirror: true, hasCurbs: true },
    { id: 'gp_mud_st', type: 'straight_long', surfaceType: 'dirt_mud', surfaceLevel: 3, roadWidthM: 8, hasCurbs: true },
    // Curva 90° Sopraelevata 12° Banking (raccordo fluido 8m -> 18m)
    { id: 'gp_banked', type: 'curve_banked', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 18, hasCurbs: true },
    // Dosso test sospensioni & rientro sul rettilineo principale
    { id: 'gp_bump', type: 'bump', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
  ],
  'green_plains',
  [
    { id: 'gp_sc_pit', type: 'pit_garage', x: -57, z: 32, yawRad: Math.PI * 0.5, scale: 1.05 },
    { id: 'gp_sc_stand', type: 'grandstand', x: -57, z: 4, yawRad: Math.PI * 0.5, scale: 1.05 },
    { id: 'gp_sc_lamp1', type: 'streetlamp', x: -50, z: 45, yawRad: Math.PI * 0.5, scale: 1.0 },
    { id: 'gp_sc_lamp2', type: 'streetlamp', x: -50, z: 18, yawRad: Math.PI * 0.5, scale: 1.0 },
    { id: 'gp_sc_grove1', type: 'pine_grove', x: -85, z: -30, yawRad: 0.4, scale: 1.15 },
    { id: 'gp_sc_hill1', type: 'hill_gentle', x: -115, z: 50, yawRad: 0.3, scale: 1.2 },
    { id: 'gp_sc_pond1', type: 'lake_pond', x: -105, z: -115, yawRad: 0.25, scale: 1.1 },
    { id: 'gp_sc_rock1', type: 'rock_boulder', x: -78, z: -98, yawRad: 0.8, scale: 1.25 },
  ]
);

/**
 * Preset 2: Scalata Alpina +10m & Tornanti
 * Lunga salita (+6m) + salita ripida (+4m) fino a +10m, tornante alpino innevato,
 * curve 45°/30°, discesa fino a quota 0m e chiusura tecnica.
 */
export const PRESET_EXTREME_CLIMB: CustomTrack = buildChainedTrack(
  'preset_extreme_climb',
  'Scalata Alpina +10m & Tornanti',
  1730000002000,
  13,
  -30,
  75,
  0,
  [
    { id: 'al_start', type: 'start', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
    { id: 'al_up1', type: 'ramp_long', surfaceType: 'dirt_mud', surfaceLevel: 1, roadWidthM: 13, hasCurbs: true },
    { id: 'al_up2', type: 'ramp_steep', surfaceType: 'dirt_mud', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
    { id: 'al_top1', type: 'straight', surfaceType: 'snow_ice', surfaceLevel: 1, roadWidthM: 13, hasCurbs: true },
    { id: 'al_hairpin', type: 'hairpin', surfaceType: 'snow_ice', surfaceLevel: 1, roadWidthM: 13, hasCurbs: true },
    { id: 'al_c45', type: 'curve_45', surfaceType: 'dirt_mud', surfaceLevel: 1, roadWidthM: 13, mirror: true, hasCurbs: true },
    { id: 'al_dn1', type: 'ramp_down_steep', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
    { id: 'al_dn2', type: 'ramp_down_long', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 13, hasCurbs: true },
    { id: 'al_c30', type: 'curve_30', surfaceType: 'wet_asphalt', surfaceLevel: 1, roadWidthM: 13, mirror: true, hasCurbs: true },
    { id: 'al_tight', type: 'curve_tight', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 13, hasCurbs: true },
  ],
  'alpine_valley',
  [
    { id: 'al_sc_baita1', type: 'cottage', x: -50, z: 58, yawRad: Math.PI * 0.45, scale: 1.05 },
    { id: 'al_sc_grove1', type: 'pine_grove', x: -72, z: 42, yawRad: 0.7, scale: 1.15 },
    { id: 'al_sc_grove2', type: 'pine_grove', x: -85, z: -45, yawRad: 1.4, scale: 1.2 },
    { id: 'al_sc_mtn1', type: 'mountain_rock', x: -135, z: -20, yawRad: 0.5, scale: 1.25 },
    { id: 'al_sc_rock1', type: 'rock_boulder', x: -56, z: 10, yawRad: 1.1, scale: 1.3 },
    { id: 'al_sc_lamp1', type: 'streetlamp', x: -42, z: 62, yawRad: Math.PI * 0.5, scale: 1.0 },
  ],
  'road'
);

/**
 * Preset 3: Anello Alta Velocità & Banking
 * Circuito veloce Larga 18m con doppia parabolica 12° di banking separate da rettilineo, rettilinei da 40m e chicane S.
 */
export const PRESET_HIGH_SPEED_OVAL: CustomTrack = buildChainedTrack(
  'preset_high_speed_oval',
  'Anello Alta Velocità & Banking',
  1730000003000,
  18,
  -60,
  50,
  0,
  [
    { id: 'ov_start', type: 'start', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 18, hasCurbs: true },
    { id: 'ov_s1', type: 'straight_long', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 18, hasCurbs: true },
    { id: 'ov_b1', type: 'curve_banked', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 18, hasCurbs: true },
    { id: 'ov_top', type: 'straight', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 18, hasCurbs: true },
    { id: 'ov_b2', type: 'curve_banked', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 18, hasCurbs: true },
    { id: 'ov_s2', type: 'straight_long', surfaceType: 'dry_asphalt', surfaceLevel: 2, roadWidthM: 18, hasCurbs: true },
    { id: 'ov_chic', type: 'chicane_s', surfaceType: 'wet_asphalt', surfaceLevel: 2, roadWidthM: 13, mirror: true, hasCurbs: true },
    { id: 'ov_mega', type: 'curve_mega', surfaceType: 'dry_asphalt', surfaceLevel: 3, roadWidthM: 18, hasCurbs: true },
  ],
  'coastal_island',
  [
    { id: 'ov_sc_pit', type: 'pit_garage', x: -82, z: 32, yawRad: Math.PI * 0.5, scale: 1.1 },
    { id: 'ov_sc_stand1', type: 'grandstand', x: -82, z: 2, yawRad: Math.PI * 0.5, scale: 1.1 },
    { id: 'ov_sc_lamp1', type: 'streetlamp', x: -73, z: 42, yawRad: Math.PI * 0.5, scale: 1.0 },
    { id: 'ov_sc_lamp2', type: 'streetlamp', x: -73, z: 12, yawRad: Math.PI * 0.5, scale: 1.0 },
    { id: 'ov_sc_lamp3', type: 'streetlamp', x: -73, z: -18, yawRad: Math.PI * 0.5, scale: 1.0 },
    { id: 'ov_sc_grove1', type: 'pine_grove', x: -120, z: 75, yawRad: 0.2, scale: 1.1 },
    { id: 'ov_sc_hill1', type: 'hill_gentle', x: -145, z: -70, yawRad: 0.9, scale: 1.15 },
  ],
  'circuit'
);

export const BUILTIN_TRACKS: CustomTrack[] = [
  PRESET_MIXED_CIRCUIT,
  PRESET_EXTREME_CLIMB,
  PRESET_HIGH_SPEED_OVAL,
  PRESET_CONNECTED_TEST_TRACK,
  PRESET_TOP_GEAR_DUNSFOLD,
];

export function cloneTrack(track: CustomTrack): CustomTrack {
  return {
    id: track.id,
    name: track.name,
    updatedAt: track.updatedAt,
    roadWidthM: track.roadWidthM,
    biome: track.biome ?? 'green_plains',
    barrierMode: track.barrierMode ?? 'circuit',
    blocks: track.blocks.map((b) => ({
      ...b,
      connector: b.connector ? { ...b.connector } : undefined,
    })),
    scenery: (track.scenery ?? []).map((s) => ({ ...s })),
  };
}
