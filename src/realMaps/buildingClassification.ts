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
  isExplicitMonument?: boolean;
  isNamedAttraction?: boolean;
  isIndustrial?: boolean;
  name?: string;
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
  isTrueMonument?: boolean;
  chimneyCount: number;
  osmKind?: string;
  name?: string;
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

const EXPLICIT_HISTORIC_MONUMENTS = new Set([
  'monument',
  'castle',
  'archaeological_site',
  'ruins',
]);

const EXPLICIT_MONUMENT_BUILDINGS = new Set([
  'cathedral',
  'basilica',
  'temple',
]);

const EXPLICIT_TOWER_MAN_MADE = new Set([
  'tower',
  'bell_tower',
  'obelisk',
]);

const RESIDENTIAL_BUILDING_TAGS = new Set([
  'apartments',
  'apartment',
  'residential',
  'house',
  'detached',
  'semidetached_house',
  'terrace',
  'bungalow',
  'dormitory',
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
  'temple',
]);

export function classifyPoiHint(raw: {
  x: number;
  z: number;
  className?: string;
  subclass?: string;
  historic?: string;
  tourism?: string;
  manMade?: string;
  amenity?: string;
  buildingTag?: string;
  name?: string;
}): BuildingPoiHint | null {
  const cls = (raw.className ?? '').toLowerCase().trim();
  const sub = (raw.subclass ?? '').toLowerCase().trim();
  const hist = (raw.historic ?? '').toLowerCase().trim();
  const tourism = (raw.tourism ?? '').toLowerCase().trim();
  const manMade = (raw.manMade ?? '').toLowerCase().trim();
  const amenity = (raw.amenity ?? '').toLowerCase().trim();
  const bldg = (raw.buildingTag ?? '').toLowerCase().trim();
  const cleanName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const nameLower = cleanName.toLowerCase();

  const isTower =
    EXPLICIT_TOWER_MAN_MADE.has(manMade) ||
    bldg === 'tower' ||
    bldg === 'bell_tower' ||
    bldg === 'obelisk' ||
    hist === 'tower' ||
    sub === 'tower' ||
    sub === 'bell_tower' ||
    sub === 'campanile' ||
    sub === 'obelisk' ||
    cls === 'tower';

  const isExplicitMonumentBuilding = EXPLICIT_MONUMENT_BUILDINGS.has(bldg);
  const isExplicitHistoricMonument =
    EXPLICIT_HISTORIC_MONUMENTS.has(hist) ||
    EXPLICIT_HISTORIC_MONUMENTS.has(sub) ||
    bldg === 'castle';

  const isChurchLike =
    isExplicitMonumentBuilding ||
    CHURCH_POI_CLASSES.has(cls) ||
    CHURCH_POI_CLASSES.has(sub) ||
    CHURCH_POI_CLASSES.has(bldg) ||
    amenity === 'place_of_worship' ||
    nameLower.includes('duomo') ||
    nameLower.includes('cattedrale') ||
    nameLower.includes('basilica');

  const isMonumentalChurch =
    isExplicitMonumentBuilding ||
    sub === 'cathedral' ||
    sub === 'basilica' ||
    sub === 'temple' ||
    nameLower.includes('duomo') ||
    nameLower.includes('cattedrale') ||
    nameLower.includes('basilica');

  const isExplicitMonument = isExplicitHistoricMonument || isMonumentalChurch;

  // Named famous attractions (tourism=attraction or OpenFreeMap poi monument/attraction WITH a name)
  // — filtered by monumental scale (>=22m tall OR >=800m²) inside classifyRealWorldBuilding!
  const isNamedAttraction =
    cleanName.length >= 2 &&
    (tourism === 'attraction' ||
      tourism === 'monument' ||
      sub === 'attraction' ||
      cls === 'attraction' ||
      sub === 'monument' ||
      cls === 'monument' ||
      sub === 'castle' ||
      hist === 'monument' ||
      hist === 'castle');

  const isIndustrial =
    bldg === 'industrial' ||
    bldg === 'warehouse' ||
    bldg === 'factory' ||
    bldg === 'manufacture' ||
    cls === 'industrial' ||
    sub === 'industrial';

  const isHistoric = isExplicitMonument || isNamedAttraction || isTower || isChurchLike;

  if (!isTower && !isExplicitMonument && !isNamedAttraction && !isIndustrial && !isChurchLike) {
    return null;
  }

  const kind = isTower
    ? manMade === 'obelisk' || bldg === 'obelisk' || sub === 'obelisk'
      ? 'obelisk'
      : 'tower'
    : isExplicitHistoricMonument
      ? hist || bldg || sub || 'monument'
      : isMonumentalChurch
        ? bldg === 'basilica' || nameLower.includes('basilica')
          ? 'basilica'
          : bldg === 'temple'
            ? 'temple'
            : 'cathedral'
        : isIndustrial
          ? 'industrial'
          : isNamedAttraction
            ? tourism || sub || hist || 'attraction'
            : 'church';

  return {
    x: raw.x,
    z: raw.z,
    kind,
    isTower,
    isChurchLike,
    isHistoric,
    isExplicitMonument,
    isNamedAttraction,
    isIndustrial,
    ...(cleanName ? { name: cleanName } : {}),
  };
}

/**
 * Classifies a single building into one of 6 distinct Art of Rally categories using the
 * strict universal real-world monument filter so normal residential/historic city blocks
 * are NEVER mislabeled as monuments.
 */
export function classifyRealWorldBuilding(input: {
  pointsXZ: ReadonlyArray<{ x: number; z: number }>;
  centroidX: number;
  centroidZ: number;
  heightM: number;
  minHeightM: number;
  isPart?: boolean;
  osmKind?: string;
  poiHints?: ReadonlyArray<BuildingPoiHint>;
  landuseZones?: ReadonlyArray<BuildingLanduseZone>;
  metrics?: BuildingFootprintMetrics;
}): BuildingClassificationResult {
  const m = input.metrics ?? computeBuildingFootprintMetrics(input.pointsXZ);
  const { heightM } = input;
  const majorSpan = Math.max(2.0, m.majorLenM);
  const heightToMaxSideRatio = heightM / majorSpan;
  const rawOsmKind = (input.osmKind ?? '').toLowerCase().trim();
  const isExplicitResidentialBuilding = RESIDENTIAL_BUILDING_TAGS.has(rawOsmKind);

  let hasTowerTag = false;
  let hasExplicitMonumentTag = false;
  let hasNamedAttractionTag = false;
  let hasChurchTag = false;
  let hasIndustrialTag = false;
  let matchedKind: string | undefined;
  let matchedName: string | undefined;

  if (input.poiHints && input.poiHints.length > 0 && !isExplicitResidentialBuilding) {
    // Tight spatial matching: POI must lie inside footprint OR within 8m so adjacent normal
    // Siena palazzi never inherit a neighbor's historic tag!
    const pad = 8.0;

    for (let i = 0; i < input.poiHints.length; i++) {
      const h = input.poiHints[i];
      const inPaddedBox =
        h.x >= m.minX - pad &&
        h.x <= m.maxX + pad &&
        h.z >= m.minZ - pad &&
        h.z <= m.maxZ + pad;
      if (!inPaddedBox) continue;

      const inside = isPointInPolygonXZ(h.x, h.z, input.pointsXZ);
      if (!inside) {
        // Compute tight distance from POI to bounding box; reject if > 7.5m away from wall
        const clampedX = Math.max(m.minX, Math.min(m.maxX, h.x));
        const clampedZ = Math.max(m.minZ, Math.min(m.maxZ, h.z));
        const edgeDistSq = (h.x - clampedX) ** 2 + (h.z - clampedZ) ** 2;
        if (edgeDistSq > 7.5 * 7.5) continue;
      }

      if (h.isTower && heightM >= 18) {
        // Explicit man_made=tower|obelisk (height >= 18m), avoid stamping low wide neighbors
        if (inside || m.areaM2 <= 500 || heightToMaxSideRatio >= 1.2) {
          hasTowerTag = true;
          matchedKind = h.kind;
          if (h.name) matchedName = h.name;
        }
      }
      if (h.isExplicitMonument) {
        hasExplicitMonumentTag = true;
        if (h.isChurchLike) hasChurchTag = true;
        if (!matchedKind) matchedKind = h.kind;
        if (h.name && !matchedName) matchedName = h.name;
      }
      if (h.isNamedAttraction && h.name) {
        hasNamedAttractionTag = true;
        if (h.isChurchLike) hasChurchTag = true;
        if (!matchedKind) matchedKind = h.kind;
        if (!matchedName) matchedName = h.name;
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

  // UNIVERSAL TRUE MONUMENT FILTER (always excludes explicit residential/apartment/house tags):
  if (!isExplicitResidentialBuilding) {
    // Rule 2: Slender real tower geometry (heightM >= 26m, area <= 380m², height / maxSide >= 1.8)
    const isSlenderRealTower =
      heightM >= 26 && m.areaM2 <= 380 && heightToMaxSideRatio >= 1.8;

    // Rule 1a: Explicit man_made=tower|obelisk (height >= 18m) or slender real tower
    if ((hasTowerTag && heightM >= 18) || isSlenderRealTower) {
      return {
        buildingCategory: 'historic_tower',
        roofStyle: 'spire_belfry',
        isChurchLike: false,
        isTrueMonument: true,
        chimneyCount: 0,
        osmKind: matchedKind ?? 'tower_geometric',
        ...(matchedName ? { name: matchedName } : {}),
      };
    }

    // Rule 1b: Explicit monument tag (historic=monument|castle|archaeological_site|ruins, building=cathedral|basilica|temple)
    // Rule 3: Named attraction (tourism=attraction or poi monument/attraction WITH name) ONLY if monumental scale (>=22m OR >=800m²)
    const isMonumentalAttraction =
      hasNamedAttractionTag && (heightM >= 22 || m.areaM2 >= 800);

    if (hasExplicitMonumentTag || isMonumentalAttraction) {
      const useDome = hasChurchTag && m.areaM2 >= 120 && heightM >= 8;
      return {
        buildingCategory: 'historic_monument',
        roofStyle: useDome ? 'dome' : 'pitched',
        isChurchLike: hasChurchTag,
        isTrueMonument: true,
        chimneyCount: 0,
        osmKind: matchedKind ?? 'monument',
        ...(matchedName ? { name: matchedName } : {}),
      };
    }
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

function boxesOverlapPadded(
  a: BuildingFootprintMetrics,
  b: BuildingFootprintMetrics,
  padM: number
): boolean {
  return (
    a.minX - padM <= b.maxX &&
    a.maxX + padM >= b.minX &&
    a.minZ - padM <= b.maxZ &&
    a.maxZ + padM >= b.minZ
  );
}

/**
 * Batch-classifies extracted buildings, harmonizes upper `building:part` sub-volumes
 * that sit directly on top of a wide modern skyscraper base, AND propagates `true_monument`
 * classification across all `building:part` volumes belonging to the same monument structure.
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
      osmKind: b.osmKind,
      poiHints,
      landuseZones,
      metrics: m,
    });
    b.buildingCategory = res.buildingCategory;
    b.roofStyle = res.roofStyle;
    b.isChurchLike = res.isChurchLike;
    b.isTrueMonument = Boolean(res.isTrueMonument);
    b.chimneyCount = res.chimneyCount;
    if (res.osmKind) b.osmKind = res.osmKind;
    if (res.name) b.name = res.name;
  }

  // Second pass: if a tall slender `isPart` crown sits directly on a wide modern skyscraper
  // base with NO explicit historic/tower tag, treat it as part of the skyscraper rather than a monument tower.
  const skyscraperBases: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  for (let i = 0; i < buildings.length; i++) {
    if (buildings[i].buildingCategory === 'skyscraper') {
      const m = metricsByIdx[i];
      skyscraperBases.push({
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
          b.isTrueMonument = false;
          b.osmKind = 'skyscraper_part';
          break;
        }
      }
    }
  }

  // Third pass: propagate true_monument across stacked/overlapping `building:part` volumes
  // belonging to the exact same structure (e.g., Colosseum tiers, Eiffel legs/platforms, Duomo wings).
  // Never propagates to unrelated normal non-part residential buildings!
  const queue: number[] = [];
  for (let i = 0; i < buildings.length; i++) {
    if (buildings[i].isTrueMonument) {
      queue.push(i);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const srcIdx = queue[head++];
    const src = buildings[srcIdx];
    const srcM = metricsByIdx[srcIdx];

    for (let j = 0; j < buildings.length; j++) {
      if (j === srcIdx) continue;
      const dst = buildings[j];
      if (dst.isTrueMonument) continue;
      // Only propagate onto explicit sub-parts (`isPart === true`), never neighboring normal houses
      if (!dst.isPart) continue;
      if (dst.osmKind && RESIDENTIAL_BUILDING_TAGS.has(dst.osmKind.toLowerCase())) continue;

      const dstM = metricsByIdx[j];
      if (!boxesOverlapPadded(srcM, dstM, 1.8)) continue;

      const dstCenterInside = isPointInPolygonXZ(dst.centroidX, dst.centroidZ, src.pointsXZ);
      const srcCenterInside = isPointInPolygonXZ(src.centroidX, src.centroidZ, dst.pointsXZ);
      const touchesVertically =
        dst.minHeightM <= src.heightM + 2.0 && dst.heightM >= src.minHeightM - 2.0;
      if ((dstCenterInside || srcCenterInside || boxesOverlapPadded(srcM, dstM, 0.2)) && touchesVertically) {
        dst.buildingCategory = src.buildingCategory;
        dst.isTrueMonument = true;
        dst.isChurchLike = src.isChurchLike;
        dst.roofStyle = src.buildingCategory === 'historic_tower' ? 'spire_belfry' : dst.heightM > src.heightM ? 'pitched' : src.roofStyle;
        if (!dst.osmKind) dst.osmKind = src.osmKind ?? 'monument_part';
        if (!dst.name && src.name) dst.name = src.name;
        queue.push(j);
      }
    }
  }

  return buildings;
}

/**
 * Fallback classifier & strict sanitizer for older saved tracks in IndexedDB.
 * Even previously saved Siena tracks drop false-positive normal palazzi back into warm Art of Rally buildings.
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
  isTrueMonument?: boolean;
  chimneyCount?: number;
  osmKind?: string;
  name?: string;
}): BuildingClassificationResult & { metrics: BuildingFootprintMetrics } {
  const metrics = computeBuildingFootprintMetrics(input.polygon);
  const rawOsmKind = (input.osmKind ?? '').toLowerCase().trim();
  const isRes = RESIDENTIAL_BUILDING_TAGS.has(rawOsmKind);

  if (input.buildingCategory) {
    const isSavedMonument =
      input.buildingCategory === 'historic_monument' || input.buildingCategory === 'historic_tower';

    // Validate legacy saved tracks that lack explicit `isTrueMonument` against the universal filter
    if (isSavedMonument && input.isTrueMonument !== true) {
      const majorSpan = Math.max(2.0, metrics.majorLenM);
      const isSlenderTower =
        !isRes && input.heightM >= 26 && metrics.areaM2 <= 380 && input.heightM / majorSpan >= 1.8;
      const isExplicitTag =
        !isRes &&
        (EXPLICIT_HISTORIC_MONUMENTS.has(rawOsmKind) ||
          EXPLICIT_MONUMENT_BUILDINGS.has(rawOsmKind) ||
          rawOsmKind === 'duomo' ||
          ((rawOsmKind === 'tower' || rawOsmKind === 'obelisk') && input.heightM >= 18));
      const isMonumentalNamed =
        !isRes &&
        Boolean(input.name && input.name.trim().length >= 2) &&
        (input.heightM >= 22 || metrics.areaM2 >= 800);

      if (!isSlenderTower && !isExplicitTag && !isMonumentalNamed) {
        const demotedCategory: RealWorldBuildingCategory =
          input.heightM < 9 && metrics.areaM2 < 260
            ? 'house'
            : input.heightM >= 28 && metrics.areaM2 >= 260
              ? 'skyscraper'
              : 'apartment';
        return {
          buildingCategory: demotedCategory,
          roofStyle:
            demotedCategory === 'house'
              ? 'pitched'
              : demotedCategory === 'skyscraper'
                ? 'penthouse'
                : 'parapet',
          isChurchLike: false,
          isTrueMonument: false,
          chimneyCount: 0,
          ...(input.osmKind ? { osmKind: input.osmKind } : {}),
          ...(input.name ? { name: input.name } : {}),
          metrics,
        };
      }
    }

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
      isTrueMonument: isSavedMonument ? true : Boolean(input.isTrueMonument),
      chimneyCount:
        input.chimneyCount ??
        (input.buildingCategory === 'factory' ? (metrics.areaM2 > 1400 ? 2 : 1) : 0),
      ...(input.osmKind ? { osmKind: input.osmKind } : {}),
      ...(input.name ? { name: input.name } : {}),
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
    osmKind: input.osmKind,
    metrics,
  });
  return { ...classified, metrics };
}
