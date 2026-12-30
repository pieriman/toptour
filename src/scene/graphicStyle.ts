export type GraphicStyle = 'motorsport_pro' | 'minimal_classic' | 'argilla';

/** Default primary visual style: Scandinavian Matte Pastel (Pastello). Minimal stays intact as backup. */
export const DEFAULT_GRAPHIC_STYLE: GraphicStyle = 'motorsport_pro';

export function isPastelloStyle(style: GraphicStyle): boolean {
  return style === 'motorsport_pro';
}

export function isArgillaStyle(style: GraphicStyle): boolean {
  return style === 'argilla';
}

export function getGraphicStyleLabel(style: GraphicStyle): string {
  if (style === 'argilla') return 'Argilla';
  return style === 'motorsport_pro' ? 'Pastello' : 'Minimal';
}

/**
 * Scandinavian Matte Pastel design tokens (zero pixelated noise, strong figure-ground contrast).
 * Shared across tracks, proving ground, real-world maps, foliage, buildings, and lighting.
 */
export const PASTELLO_PALETTE = {
  // Asphalt & road markings (clean medium slate gray, legible markings & tire marks)
  asphaltDryHex: 0x4b535f,
  asphaltDryCss: '#4b535f',
  asphaltWetHex: 0x2b394a,
  asphaltWetCss: '#2b394a',
  roadLineHex: 0xf4f2ec,
  curbCoralHex: '#df5e55',
  curbCoralNum: 0xdf5e55,
  curbWhiteHex: '#f4f2ec',
  barrierCoralHex: '#df5e55',
  barrierWhiteNum: 0xf4f2ec,
  shoulderSlateNum: 0x5c6674,

  // Terrain & grass (bright spring sage pastel green)
  grassSageHex: 0x86ab71,
  grassSageCss: '#86ab71',
  grassOliveHex: 0x90b379,
  grassApronHex: 0x7fa66b,
  grassAlpineHex: 0x92b07e,
  rockWarmHex: 0xa29e95,
  snowSoftHex: 0xf2f5f8,
  sandWarmHex: 0xdfd1b2,
  dirtWarmHex: 0xb79672,

  // Foliage (3 coordinated matte spring tones: sage, olive, soft pine)
  foliageTonesHex: [0x82a571, 0x729362, 0x537556] as readonly [number, number, number],
  foliageTrunkHex: 0x826a54,

  // Distant landscape & sea
  hillSageHex: 0x7fa16d,
  mountainMistHex: 0x8ea0b3,
  seaMutedHex: 0x629bb5,

  // Buildings (luminous cream, sand, linen & soft terracotta + warm stone plinth)
  buildingPlinthHeightM: 2.2,
  buildingPlinthHex: 0xb2a99b,
  buildingShadowBandHex: 0x45423d,
  buildingWallHouse: [
    0xf8f1e6, // luminous warm cream
    0xf1e4d0, // airy soft sand
    0xebcab2, // soft terracotta blush
    0xe4e2da, // bright linen gray
    0xeee4d6, // warm chalk
    0xe4ebe0, // pale spring sage plaster
  ] as readonly number[],
  buildingWallApartment: [
    0xf5efe4, // soft ivory linen
    0xebdec9, // pale sand stone
    0xe0ddd6, // warm light stone
    0xe8ceba, // soft sunlit terracotta
    0xe3e9e4, // quiet Nordic gray-green
    0xefe5d6, // luminous cream
  ] as readonly number[],
  roofTerracotta: [
    0xd97b5d, // bright matte coral terracotta
    0xd48768, // soft warm clay
    0xc77156, // sunlit brick
    0xcf8e6f, // soft ochre clay
  ] as readonly number[],
} as const;

/**
 * Argilla & Painted Wood design tokens (bright, sunny, tactile flat-shaded scale-model palette).
 * Warm earthy tones without gloomy contrast or glossy fake reflections.
 */
export const ARGILLA_PALETTE = {
  // Asphalt & road markings (warm medium granite, never black)
  asphaltDryHex: 0x52565b,
  asphaltDryCss: '#52565b',
  asphaltWetHex: 0x353c45,
  asphaltWetCss: '#353c45',
  roadLineHex: 0xf6f0e4,
  curbBrickHex: '#c65d48',
  curbBrickNum: 0xc65d48,
  curbCreamHex: '#f5eedf',
  barrierCreamNum: 0xebe0cd,
  shoulderStoneNum: 0x766e63,

  // Terrain & mountains (sunny meadow, light moss, warm ochre, sand/stone)
  grassMeadowHex: 0x7aa05b,
  grassMeadowCss: '#7aa05b',
  grassMossHex: 0x698c4e,
  ochreWarmHex: 0xc9aa6e,
  sandStoneHex: 0xceb796,
  snowCreamHex: 0xf4eee4,
  dirtClayHex: 0xb98c63,

  // Sculpted foliage (pine green, sage, muted autumn ochre/terracotta)
  foliageTonesHex: [0x4c6e50, 0x7c9967, 0xc78952] as readonly [number, number, number],
  foliageTrunkHex: 0x856649,

  // Distant landscape & sea
  hillMossHex: 0x6f9454,
  mountainOchreHex: 0xcab492,
  seaClayHex: 0x6a9ca8,

  // Buildings (light terracotta, limestone, luminous sand, light wood)
  buildingPlinthHeightM: 2.2,
  buildingPlinthHex: 0xb8a991,
  buildingShadowBandHex: 0x4c443c,
  buildingWallHouse: [
    0xcb8160, // light terracotta
    0xe3d7c1, // limestone
    0xd4bd9b, // luminous sand
    0xc9b08c, // light painted wood
    0xeadcc7, // warm chalk
    0xd9b392, // soft clay
  ] as readonly number[],
  roofTerracotta: [
    0xb9684a, // warm clay brick
    0xc67c5a, // sunlit terracotta
    0xa96045, // baked earth
    0xc99463, // warm ochre roof
  ] as readonly number[],
} as const;
