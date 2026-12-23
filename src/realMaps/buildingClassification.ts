import type {
  RealWorldBuildingCategory,
  RealWorldBuildingPolygon,
  RealWorldBuildingRoofStyle,
} from './types';

export interface BuildingFootprintMetrics {
  areaM2: number;
  centerX: number;
  centerZ: number;
  majorLenM: number;
  minorLenM: number;
  yawRad: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BuildingPoiHint {
  x: number;
  z: number;
  kind: string;
  isTower?: boolean;
  isChurchLike?: boolean;
  isHistoric?: boolean;
  isIndustrial?: boolean;
}

export interface BuildingLanduseZone {
  pointsXZ: Array<{ x: number; z: number }>;
  landuseClass: string;
  minX?: number;
  maxX?: number;
  minZ?: number;
  maxZ?: number;
}

export interface BuildingClassificationResult {
  buildingCategory: RealWorldBuildingCategory;
  roofStyle: RealWorldBuildingRoofStyle;
  isChurchLike: boolean;
  chimneyCount: number;
  osmKind?: string;
}

/**
 * Computes signed shoelace polygon area (absolute m²), bounding box, and oriented
 * bounding box (aligned to the building's dominant wall direction) in local XZ meters.
 */
export function computeBuildingFootprintMetrics(
  pointsXZ: ReadonlyArray<{ x: number; z: number }>
): BuildingFootprintMetrics {
  const n = pointsXZ.length;
  if (n === 0) {
    return {
      areaM2: 0,
      centerX: 0,
      centerZ: 0,
      majorLenM: 4,
      minorLenM: 4,
      yawRad: 0,
      minX: 0,
      maxX: 0,
      minZ: 0,
      maxZ: 0,
    };
  }

  let area2 = 0;
  let sumX = 0;
  let sumZ = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  // Weight edge directions (modulo 90° -> angle*4) by squared length to find dominant wall axis
  let sumCos4 = 0;
  let sumSin4 = 0;

  for (let i = 0; i < n; i++) {
    const a = pointsXZ[i];
    const b = pointsXZ[(i + 1) % n];
    area2 += a.x * b.z - b.x * a.z;
    sumX += a.x;
    sumZ += a.z;
    if (a.x < minX) minX = a.x;
    if (a.x > maxX) maxX = a.x;
    if (a.z < minZ) minZ = a.z;
    if (a.z > maxZ) maxZ = a.z;

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    if (lenSq > 0.25) {
      const ang = Math.atan2(dz, dx);
      sumCos4 += lenSq * Math.cos(4 * ang);
      sumSin4 += lenSq * Math.sin(4 * ang);
    }
  }

  const areaM2 = Math.abs(area2) * 0.5;
  const cx = sumX / n;
  const cz = sumZ / n;

  // Dominant orthogonal frame angle
  let baseYaw = Math.atan2(sumSin4, sumCos4) * 0.25;
  let cosY = Math.cos(baseYaw);
  let sinY = Math.sin(baseYaw);

  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  for (let i = 0; i < n; i++) {
    const dx = pointsXZ[i].x - cx;
    const dz = pointsXZ[i].z - cz;
    const u = dx * cosY + dz * sinY;
    const v = -dx * sinY + dz * cosY;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }

  let uSpan = Math.max(0.5, uMax - uMin);
  let vSpan = Math.max(0.5, vMax - vMin);
  let centerU = (uMin + uMax) * 0.5;
  let centerV = (vMin + vMax) * 0.5;

  // Guarantee majorLenM >= minorLenM along yawRad axis
  let majorLenM = uSpan;
  let minorLenM = vSpan;
  if (vSpan > uSpan) {
    baseYaw += Math.PI * 0.5;
    majorLenM = vSpan;
    minorLenM = uSpan;
    cosY = Math.cos(baseYaw);
    sinY = Math.sin(baseYaw);
    let rUMin = Infinity;
    let rUMax = -Infinity;
    let rVMin = Infinity;
    let rVMax = -Infinity;
    for (let i = 0; i < n; i++) {
      const dx = pointsXZ[i].x - cx;
      const dz = pointsXZ[i].z - cz;
      const u = dx * cosY + dz * sinY;
      const v = -dx * sinY + dz * cosY;
      if (u < rUMin) rUMin = u;
      if (u > rUMax) rUMax = u;
      if (v < rVMin) rVMin = v;
      if (v > rVMax) rVMax = v;
    }
    centerU = (rUMin + rUMax) * 0.5;
    centerV = (rVMin + rVMax) * 0.5;
  }

  const centerX = cx + centerU * cosY - centerV * sinY;
  const centerZ = cz + centerU * sinY + centerV * cosY;

  return {
    areaM2,
    centerX,
    centerZ,
    majorLenM,
    minorLenM,
    yawRad: baseYaw,
    minX,
    maxX,
    minZ,
    maxZ,
  };
}

export function isPointInPolygonXZ(
  x: number,
  z: number,
  poly: ReadonlyArray<{ x: number; z: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

const HISTORIC_POI_CLASSES = new Set([
  'monument',
  'memorial',
  'castle',
  'fort',
  'ruins',
  'place_of_worship',
  'church',
  'cathedral',
  'chapel',
  'basilica',
  'abbey',
  'monastery',
  'town_hall',
  'townhall',
  'museum',
  'attraction',
  'historic',
  'heritage',
]);

const CHURCH_POI_CLASSES = new Set([
  'place_of_worship',
  'church',
  'cathedral',
  'chapel',
  'basilica',
  'abbey',
  'monastery',
  'duomo',
]);

export function classifyPoiHint(raw: {
  x: number;
  z: number;
  className?: string;
  subclass?: string;
  historic?: string;
  manMade?: string;
  amenity?: string;
  buildingTag?: string;
  name?: string;
}): BuildingPoiHint | null {
  const cls = (raw.className ?? '').toLowerCase();
  const sub = (raw.subclass ?? '').toLowerCase();
  const hist = (raw.historic ?? '').toLowerCase();
  const manMade = (raw.manMade ?? '').toLowerCase();
  const amenity = (raw.amenity ?? '').toLowerCase();
  const bldg = (raw.buildingTag ?? '').toLowerCase();
  const nameLower = (raw.name ?? '').toLowerCase();

  const isTower =
    manMade === 'tower' ||
    manMade === 'bell_tower' ||
    bldg === 'tower' ||
    bldg === 'bell_tower' ||
    hist === 'tower' ||
    cls === 'tower' ||
    sub === 'tower' ||
    sub === 'bell_tower' ||
    sub === 'campanile' ||
    nameLower.includes('torre ') ||
    nameLower.includes('campanile');

  const isChurchLike =
    CHURCH_POI_CLASSES.has(cls) ||
    CHURCH_POI_CLASSES.has(sub) ||
    CHURCH_POI_CLASSES.has(bldg) ||
    amenity === 'place_of_worship' ||
    nameLower.includes('duomo') ||
    nameLower.includes('cattedrale') ||
    nameLower.includes('chiesa ') ||
    nameLower.includes('basilica');

  const isIndustrial =
    bldg === 'industrial' ||
    bldg === 'warehouse' ||
    bldg === 'factory' ||
    bldg === 'manufacture' ||
    cls === 'industrial' ||
    sub === 'industrial';

  const isHistoric =
    isTower ||
    isChurchLike ||
    Boolean(hist) ||
    HISTORIC_POI_CLASSES.has(cls) ||
    HISTORIC_POI_CLASSES.has(sub) ||
    bldg === 'castle' ||
    bldg === 'historic' ||
    amenity === 'townhall' ||
    cls === 'town_hall';

  if (!isTower && !isChurchLike && !isIndustrial && !isHistoric) {
    return null;
  }

  const kind = isTower
    ? 'tower'
    : isChurchLike
      ? bldg === 'cathedral' || nameLower.includes('duomo')
        ? 'cathedral'
        : 'church'
      : isIndustrial
        ? 'industrial'
        : hist || bldg || sub || cls || 'historic';

  return {
    x: raw.x,
    z: raw.z,
    kind,
    isTower,
    isChurchLike,
    isHistoric,
    isIndustrial,
  };
}

/**
 * Classifies a single building into one of 6 distinct Art of Rally categories using
 * real POI/Overpass/landuse hints combined with robust geometric heuristics.
 */
export function classifyRealWorldBuilding(input: {
  pointsXZ: ReadonlyArray<{ x: number; z: number }>;
  centroidX: number;
  centroidZ: number;
  heightM: number;
  minHeightM: number;
  isPart?: boolean;
  poiHints?: ReadonlyArray<BuildingPoiHint>;
  landuseZones?: ReadonlyArray<BuildingLanduseZone>;
  metrics?: BuildingFootprintMetrics;
}): BuildingClassificationResult {
  const m = input.metrics ?? computeBuildingFootprintMetrics(input.pointsXZ);
  const { heightM } = input;
  const minSpan = Math.max(2.0, m.minorLenM);
  const aspectRatio = heightM / minSpan;

  let hasTowerTag = false;
  let hasHistoricTag = false;
  let hasChurchTag = false;
  let hasIndustrialTag = false;
  let matchedKind: string | undefined;

  if (input.poiHints && input.poiHints.length > 0) {
    const pad = Math.min(22, Math.max(12, m.majorLenM * 0.45));
    const maxCenterDist = Math.max(24, m.majorLenM * 0.6 + 12);
    const maxCenterDistSq = maxCenterDist * maxCenterDist;

    for (let i = 0; i < input.poiHints.length; i++) {
      const h = input.poiHints[i];
      const inPaddedBox =
        h.x >= m.minX - pad &&
        h.x <= m.maxX + pad &&
        h.z >= m.minZ - pad &&
        h.z <= m.maxZ + pad;
      if (!inPaddedBox) continue;

      const dx = h.x - input.centroidX;
      const dz = h.z - input.centroidZ;
      const inside = isPointInPolygonXZ(h.x, h.z, input.pointsXZ);
      if (!inside && dx * dx + dz * dz > maxCenterDistSq) continue;

      if (h.isTower) {
        // Guard against matching a huge low neighboring palazzo to a nearby tower point:
        // prefer taller/slender structures unless the point is actually inside the footprint.
        if (inside || (heightM >= 14 && (aspectRatio > 1.45 || m.areaM2 < 420))) {
          hasTowerTag = true;
          matchedKind = h.kind;
        }
      }
      if (h.isChurchLike) {
        hasChurchTag = true;
        hasHistoricTag = true;
        if (!matchedKind) matchedKind = h.kind;
      } else if (h.isHistoric) {
        hasHistoricTag = true;
        if (!matchedKind) matchedKind = h.kind;
      }
      if (h.isIndustrial) {
        hasIndustrialTag = true;
        if (!matchedKind) matchedKind = h.kind;
      }
    }
  }

  let inIndustrialLanduse = false;
  let inResidentialLanduse = false;
  let inCommercialLanduse = false;
  if (input.landuseZones && input.landuseZones.length > 0) {
    for (let i = 0; i < input.landuseZones.length; i++) {
      const lz = input.landuseZones[i];
      if (
        lz.landuseClass !== 'industrial' &&
        lz.landuseClass !== 'residential' &&
        lz.landuseClass !== 'commercial'
      ) {
        continue;
      }
      if (
        lz.minX !== undefined &&
        (input.centroidX < lz.minX ||
          input.centroidX > (lz.maxX ?? Infinity) ||
          input.centroidZ < (lz.minZ ?? -Infinity) ||
          input.centroidZ > (lz.maxZ ?? Infinity))
      ) {
        continue;
      }
      if (isPointInPolygonXZ(input.centroidX, input.centroidZ, lz.pointsXZ)) {
        if (lz.landuseClass === 'industrial') inIndustrialLanduse = true;
        else if (lz.landuseClass === 'residential') inResidentialLanduse = true;
        else if (lz.landuseClass === 'commercial') inCommercialLanduse = true;
      }
    }
  }

  const rectangularity = m.areaM2 / Math.max(1, m.majorLenM * m.minorLenM);

  // 1. Historic Tower / Campanile (e.g., Torre del Mangia: NEVER a modern glass skyscraper!)
  // Wide modern towers (e.g. 24x20m, 48m tall = 480 m²) stay skyscrapers unless tagged as tower.
  const isSlenderTallTower =
    heightM >= 22 && (m.areaM2 < 260 || (aspectRatio > 2.6 && m.areaM2 < 340));
  if ((hasTowerTag && heightM >= 10) || isSlenderTallTower) {
    return {
      buildingCategory: 'historic_tower',
      roofStyle: 'spire_belfry',
      isChurchLike: false,
      chimneyCount: 0,
      osmKind: matchedKind ?? 'tower_geometric',
    };
  }

  // 2. Historic Monument / Church / Palazzo Storico / Castle
  if (hasChurchTag || hasHistoricTag) {
    const useDome = hasChurchTag && m.areaM2 >= 120 && heightM >= 8;
    return {
      buildingCategory: 'historic_monument',
      roofStyle: useDome ? 'dome' : 'pitched',
      isChurchLike: hasChurchTag,
      chimneyCount: 0,
      osmKind: matchedKind ?? 'historic',
    };
  }

  // 3. Factory / Industrial Warehouse
  // Only classify as factory when explicitly tagged/zoned industrial OR unmistakably
  // huge, low, rectangular, and strictly outside residential/commercial neighborhoods.
  // Italian terraced rowhouses and L-shaped courtyard blocks must stay residential!
  const isStandaloneWarehouse =
    !inResidentialLanduse &&
    !inCommercialLanduse &&
    m.areaM2 > 2200 &&
    heightM <= 11 &&
    rectangularity >= 0.72;
  if (inIndustrialLanduse || hasIndustrialTag || isStandaloneWarehouse) {
    return {
      buildingCategory: 'factory',
      roofStyle: 'sawtooth',
      isChurchLike: false,
      chimneyCount: m.areaM2 > 1400 ? 2 : 1,
      osmKind: matchedKind ?? (inIndustrialLanduse ? 'landuse_industrial' : 'warehouse_geometric'),
    };
  }

  // 4. House / Villetta (also low Italian terraced blocks under 10.5m in residential zones)
  if ((heightM < 9 && m.areaM2 < 260) || (inResidentialLanduse && heightM <= 10.5 && m.areaM2 < 900)) {
    return {
      buildingCategory: 'house',
      roofStyle: 'pitched',
      isChurchLike: false,
      chimneyCount: 0,
    };
  }

  // 5. Modern Skyscraper / Wide Office Tower
  // Inside residential areas, keep mid-high blocks up to 36m as warm Art of Rally apartments
  // rather than blue glass skyscrapers (classic Italian hill-town neighborhoods like Siena).
  const isSkyscraperHeight = inCommercialLanduse
    ? heightM >= 24
    : inResidentialLanduse
      ? heightM >= 38
      : heightM >= 28;
  if (isSkyscraperHeight && m.areaM2 >= 260) {
    return {
      buildingCategory: 'skyscraper',
      roofStyle: 'penthouse',
      isChurchLike: false,
      chimneyCount: 0,
    };
  }

  // 6. Medium Residential Apartment Block
  return {
    buildingCategory: 'apartment',
    roofStyle: 'parapet',
    isChurchLike: false,
    chimneyCount: 0,
  };
}

/**
 * Batch-classifies extracted buildings and harmonizes upper `building:part` sub-volumes
 * that sit directly on top of a wide modern skyscraper base.
 */
export function classifyExtractedBuildings(
  buildings: RealWorldBuildingPolygon[],
  poiHints: ReadonlyArray<BuildingPoiHint>,
  landuseZones: ReadonlyArray<BuildingLanduseZone>
): RealWorldBuildingPolygon[] {
  const metricsByIdx: BuildingFootprintMetrics[] = new Array(buildings.length);

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const m = computeBuildingFootprintMetrics(b.pointsXZ);
    metricsByIdx[i] = m;
    const res = classifyRealWorldBuilding({
      pointsXZ: b.pointsXZ,
      centroidX: b.centroidX,
      centroidZ: b.centroidZ,
      heightM: b.heightM,
      minHeightM: b.minHeightM,
      isPart: b.isPart,
      poiHints,
      landuseZones,
      metrics: m,
    });
    b.buildingCategory = res.buildingCategory;
    b.roofStyle = res.roofStyle;
    b.isChurchLike = res.isChurchLike;
    b.chimneyCount = res.chimneyCount;
    if (res.osmKind) b.osmKind = res.osmKind;
  }

  // Second pass: if a tall slender `isPart` crown sits directly on a wide modern skyscraper
  // base with NO explicit historic/tower tag, treat it as part of the skyscraper rather than a brick campanile.
  const skyscraperBases: Array<{ x: number; z: number; minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  for (let i = 0; i < buildings.length; i++) {
    if (buildings[i].buildingCategory === 'skyscraper') {
      const m = metricsByIdx[i];
      skyscraperBases.push({
        x: m.centerX,
        z: m.centerZ,
        minX: m.minX - 6,
        maxX: m.maxX + 6,
        minZ: m.minZ - 6,
        maxZ: m.maxZ + 6,
      });
    }
  }

  if (skyscraperBases.length > 0) {
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (
        !b.isPart ||
        b.buildingCategory !== 'historic_tower' ||
        (b.osmKind && b.osmKind !== 'tower_geometric')
      ) {
        continue;
      }
      for (let k = 0; k < skyscraperBases.length; k++) {
        const s = skyscraperBases[k];
        if (
          b.centroidX >= s.minX &&
          b.centroidX <= s.maxX &&
          b.centroidZ >= s.minZ &&
          b.centroidZ <= s.maxZ
        ) {
          b.buildingCategory = 'skyscraper';
          b.roofStyle = 'penthouse';
          b.osmKind = 'skyscraper_part';
          break;
        }
      }
    }
  }

  return buildings;
}

/**
 * Fallback classifier for older saved tracks in IndexedDB lacking `buildingCategory`.
 */
export function ensureBuildingClassification(input: {
  polygon: ReadonlyArray<{ x: number; z: number }>;
  centroidX: number;
  centroidZ: number;
  heightM: number;
  minHeightM: number;
  isPart?: boolean;
  buildingCategory?: RealWorldBuildingCategory;
  roofStyle?: RealWorldBuildingRoofStyle;
  isChurchLike?: boolean;
  chimneyCount?: number;
}): BuildingClassificationResult & { metrics: BuildingFootprintMetrics } {
  const metrics = computeBuildingFootprintMetrics(input.polygon);
  if (input.buildingCategory) {
    const defaultRoof: Record<RealWorldBuildingCategory, RealWorldBuildingRoofStyle> = {
      house: 'pitched',
      apartment: 'parapet',
      skyscraper: 'penthouse',
      historic_tower: 'spire_belfry',
      historic_monument: input.isChurchLike ? 'dome' : 'pitched',
      factory: 'sawtooth',
    };
    return {
      buildingCategory: input.buildingCategory,
      roofStyle: input.roofStyle ?? defaultRoof[input.buildingCategory],
      isChurchLike: Boolean(input.isChurchLike),
      chimneyCount:
        input.chimneyCount ??
        (input.buildingCategory === 'factory' ? (metrics.areaM2 > 1400 ? 2 : 1) : 0),
      metrics,
    };
  }
  const classified = classifyRealWorldBuilding({
    pointsXZ: input.polygon,
    centroidX: input.centroidX,
    centroidZ: input.centroidZ,
    heightM: input.heightM,
    minHeightM: input.minHeightM,
    isPart: input.isPart,
    metrics,
  });
  return { ...classified, metrics };
}
