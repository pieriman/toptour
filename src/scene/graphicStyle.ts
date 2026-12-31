export type GraphicStyle = 'motorsport_pro' | 'minimal_classic' | 'hot_wheels';

/** Default primary visual style: Tactile Satin ABS Plastic (Plastica Opaca). Minimal stays intact as backup. */
export const DEFAULT_GRAPHIC_STYLE: GraphicStyle = 'motorsport_pro';

export function isPlasticaOpacaStyle(style: GraphicStyle): boolean {
  return style === 'motorsport_pro';
}

/** Alias kept for backwards compatibility with existing checks */
export function isPastelloStyle(style: GraphicStyle): boolean {
  return style === 'motorsport_pro';
}

export function isHotWheelsStyle(style: GraphicStyle): boolean {
  return style === 'hot_wheels';
}

export function getGraphicStyleLabel(style: GraphicStyle): string {
  if (style === 'hot_wheels') return 'Hot Wheels';
  return style === 'motorsport_pro' ? 'Plastica Opaca' : 'Minimal';
}

/**
 * Plastica Opaca design tokens (molded satin ABS / vinyl scale-model palette, zero mirror glare).
 * Full, bright, clean pastel colors with tactile matte feel across all 24 hours.
 */
export const PASTELLO_PALETTE = {
  // Asphalt & road markings (clean medium mineral slate gray, zero gloss)
  asphaltDryHex: 0x505966,
  asphaltDryCss: '#505966',
  asphaltWetHex: 0x354252,
  asphaltWetCss: '#354252',
  roadLineHex: 0xf6f4ee,
  curbCoralHex: '#e2564a',
  curbCoralNum: 0xe2564a,
  curbWhiteHex: '#f5f2ea',
  barrierCoralHex: '#e2564a',
  barrierWhiteNum: 0xf5f2ea,
  shoulderSlateNum: 0x677280,

  // Terrain & grass (full vibrant modeling-felt spring green)
  grassSageHex: 0x7eb06a,
  grassSageCss: '#7eb06a',
  grassOliveHex: 0x8cb876,
  grassApronHex: 0x76a862,
  grassAlpineHex: 0x82ab70,
  rockWarmHex: 0xa49f96,
  snowSoftHex: 0xf4f6f9,
  sandWarmHex: 0xe2d3b2,
  dirtWarmHex: 0xb9946d,

  // Foliage (3 coordinated flocked-sponge modeling tones: spring green, meadow, soft pine)
  foliageTonesHex: [0x6fa15e, 0x5e8e52, 0x48764b] as readonly [number, number, number],
  foliageTrunkHex: 0x846850,

  // Distant landscape & sea
  hillSageHex: 0x6e985d,
  mountainMistHex: 0x8ea1b5,
  seaMutedHex: 0x5b9bb8,

  // Buildings (clean matte ABS cream, sand, terracotta blush + solid warm stone plinth)
  buildingPlinthHeightM: 2.2,
  buildingPlinthHex: 0xb3a99a,
  buildingShadowBandHex: 0x423e39,
  buildingWallHouse: [
    0xf8f0e2, // warm cream ABS
    0xf2e3cc, // luminous sand
    0xedc6ab, // coral terracotta blush
    0xe5e3db, // clean linen
    0xf0e4d2, // warm chalk
    0xe1ebdc, // spring sage plaster
  ] as readonly number[],
  buildingWallApartment: [
    0xf5eee2, // soft ivory
    0xecddc6, // pale sandstone
    0xe1ded7, // warm light stone
    0xeacbb4, // sunlit terracotta
    0xe0e9e3, // quiet Nordic sage-gray
    0xf0e5d5, // luminous cream
  ] as readonly number[],
  roofTerracotta: [
    0xde6f54, // molded coral terracotta
    0xd87f5f, // warm matte clay
    0xcc694f, // sunlit brick
    0xd48b69, // soft ochre clay
  ] as readonly number[],
} as const;

/**
 * Hot Wheels die-cast design tokens (vivid glossy metallic showroom & high-contrast toy track).
 * Dark velvety satin asphalt, bright racing red/white curbs, lush green, and sky-reflective glass.
 */
export const HOT_WHEELS_PALETTE = {
  // Asphalt & road markings (velvety satin track gray: richer than Plastica Opaca without turning black)
  asphaltDryHex: 0x3b4350,
  asphaltDryCss: '#3b4350',
  asphaltWetHex: 0x242e3c,
  asphaltWetCss: '#242e3c',
  roadLineHex: 0xffffff,
  curbRedHex: '#e62a31',
  curbRedNum: 0xe62a31,
  curbWhiteHex: '#ffffff',
  barrierWhiteNum: 0xf9fafb,
  shoulderDarkNum: 0x4d5664,

  // Terrain & grass (bright lush diorama turf green)
  grassLushHex: 0x5f9b52,
  grassLushCss: '#5f9b52',
  grassDeepHex: 0x508845,
  ochreTrackHex: 0xc29760,
  snowCrispHex: 0xf8fbff,
  dirtRichHex: 0xa6794e,

  // Sculpted flocked diorama trees (vivid emerald, pine, sunny chartreuse)
  foliageTonesHex: [0x478c49, 0x5fa454, 0x3a734a] as readonly [number, number, number],
  foliageTrunkHex: 0x76573f,

  // Distant landscape & sea
  hillLushHex: 0x58904c,
  mountainSlateHex: 0x6d8299,
  seaVividHex: 0x2f88b8,

  // Buildings (crisp high-contrast painted facades + sky-reflective windows)
  buildingPlinthHeightM: 2.2,
  buildingPlinthHex: 0x9c968d,
  buildingShadowBandHex: 0x262930,
  buildingWallHouse: [
    0xf5efe6,
    0xeadcc7,
    0xe4896c,
    0xdce2e8,
    0xefe6d8,
    0xd4e2d8,
  ] as readonly number[],
  roofTerracotta: [
    0xc94235,
    0xd45d42,
    0xb8382d,
    0xcf6e3a,
  ] as readonly number[],
} as const;
