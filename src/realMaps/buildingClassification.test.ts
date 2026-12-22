import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyExtractedBuildings,
  classifyPoiHint,
  classifyRealWorldBuilding,
  computeBuildingFootprintMetrics,
  ensureBuildingClassification,
} from './buildingClassification';
import { fetchOverpassLandmarkHints, type FetchLike } from './realMapExtractor';
import type { RealWorldBuildingPolygon } from './types';

function makeRectXZ(cx: number, cz: number, w: number, d: number, yawRad = 0) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return [
    { x: cx + -hw * c - -hd * s, z: cz + -hw * s + -hd * c },
    { x: cx + hw * c - -hd * s, z: cz + hw * s + -hd * c },
    { x: cx + hw * c - hd * s, z: cz + hw * s + hd * c },
    { x: cx + -hw * c - hd * s, z: cz + -hw * s + hd * c },
  ];
}

test('computeBuildingFootprintMetrics handles rotated rectangles accurately', () => {
  const poly = makeRectXZ(20, -10, 30, 12, 0.45);
  const m = computeBuildingFootprintMetrics(poly);
  assert.ok(Math.abs(m.areaM2 - 360) < 1.0, `area=${m.areaM2}`);
  assert.ok(Math.abs(m.majorLenM - 30) < 0.5, `major=${m.majorLenM}`);
  assert.ok(Math.abs(m.minorLenM - 12) < 0.5, `minor=${m.minorLenM}`);
  assert.ok(Math.abs(m.centerX - 20) < 0.2);
  assert.ok(Math.abs(m.centerZ + 10) < 0.2);
});

test('Torre del Mangia-style slim tall building classifies as historic_tower even without tags', () => {
  const poly = makeRectXZ(0, 0, 8, 8);
  const res = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 0,
    centroidZ: 0,
    heightM: 88,
    minHeightM: 0,
  });
  assert.equal(res.buildingCategory, 'historic_tower');
  assert.equal(res.roofStyle, 'spire_belfry');
  assert.equal(res.isChurchLike, false);
});

test('historic tower with Overpass tower tag classifies as historic_tower', () => {
  const poly = makeRectXZ(0, 0, 14, 14);
  const hint = classifyPoiHint({
    x: 2,
    z: -1,
    manMade: 'tower',
    historic: 'monument',
    name: 'Torre Civica',
  });
  assert.ok(hint && hint.isTower);
  const res = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 0,
    centroidZ: 0,
    heightM: 20,
    minHeightM: 0,
    poiHints: [hint!],
  });
  assert.equal(res.buildingCategory, 'historic_tower');
  assert.equal(res.roofStyle, 'spire_belfry');
});

test('church/cathedral classifies as historic_monument with dome roofStyle', () => {
  const poly = makeRectXZ(10, 10, 26, 18);
  const hint = classifyPoiHint({
    x: 11,
    z: 9,
    amenity: 'place_of_worship',
    buildingTag: 'cathedral',
    name: 'Duomo',
  });
  assert.ok(hint && hint.isChurchLike && hint.isHistoric);
  const res = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 10,
    centroidZ: 10,
    heightM: 18,
    minHeightM: 0,
    poiHints: [hint!],
  });
  assert.equal(res.buildingCategory, 'historic_monument');
  assert.equal(res.isChurchLike, true);
  assert.equal(res.roofStyle, 'dome');
});

test('castle/town_hall historic monument uses pitched historic roof', () => {
  const poly = makeRectXZ(0, 0, 32, 22);
  const hint = classifyPoiHint({
    x: 0,
    z: 0,
    historic: 'castle',
  });
  const res = classifyRealWorldBuilding({
    pointsXZ: poly,
    centroidX: 0,
    centroidZ: 0,
    heightM: 16,
    minHeightM: 0,
    poiHints: [hint!],
  });
  assert.equal(res.buildingCategory, 'historic_monument');
  assert.equal(res.isChurchLike, false);
  assert.equal(res.roofStyle, 'pitched');
});

test('factory classifies via industrial landuse, tag, or wide-low geometry', () => {
  const wideLow = makeRectXZ(0, 0, 42, 22); // 924 m², 9m
  const byGeom = classifyRealWorldBuilding({
    pointsXZ: wideLow,
    centroidX: 0,
    centroidZ: 0,
    heightM: 9,
    minHeightM: 0,
  });
  assert.equal(byGeom.buildingCategory, 'factory');
  assert.equal(byGeom.roofStyle, 'sawtooth');
  assert.equal(byGeom.chimneyCount, 1);

  const huge = makeRectXZ(0, 0, 50, 32); // 1600 m²
  const byLanduse = classifyRealWorldBuilding({
    pointsXZ: huge,
    centroidX: 0,
    centroidZ: 0,
    heightM: 11,
    minHeightM: 0,
    landuseZones: [
      { pointsXZ: makeRectXZ(0, 0, 200, 200), landuseClass: 'industrial' },
    ],
  });
  assert.equal(byLanduse.buildingCategory, 'factory');
  assert.equal(byLanduse.chimneyCount, 2);
});

test('house, skyscraper, and apartment classify cleanly', () => {
  const house = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 10, 9),
    centroidX: 0,
    centroidZ: 0,
    heightM: 7,
    minHeightM: 0,
  });
  assert.equal(house.buildingCategory, 'house');
  assert.equal(house.roofStyle, 'pitched');

  const skyscraper = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 24, 20), // 480 m²
    centroidX: 0,
    centroidZ: 0,
    heightM: 48,
    minHeightM: 0,
  });
  assert.equal(skyscraper.buildingCategory, 'skyscraper');
  assert.equal(skyscraper.roofStyle, 'penthouse');

  const apartment = classifyRealWorldBuilding({
    pointsXZ: makeRectXZ(0, 0, 20, 14), // 280 m²
    centroidX: 0,
    centroidZ: 0,
    heightM: 16,
    minHeightM: 0,
  });
  assert.equal(apartment.buildingCategory, 'apartment');
  assert.equal(apartment.roofStyle, 'parapet');
});

test('classifyExtractedBuildings keeps tall modern skyscraper crown parts as skyscraper', () => {
  const base: RealWorldBuildingPolygon = {
    id: 'base',
    pointsXZ: makeRectXZ(0, 0, 28, 22),
    pointsLatLon: [],
    centroidX: 0,
    centroidZ: 0,
    heightM: 36,
    minHeightM: 0,
    isPart: false,
  };
  const crown: RealWorldBuildingPolygon = {
    id: 'crown',
    pointsXZ: makeRectXZ(0, 0, 10, 10), // slim part on top
    pointsLatLon: [],
    centroidX: 0,
    centroidZ: 0,
    heightM: 52,
    minHeightM: 36,
    isPart: true,
  };
  classifyExtractedBuildings([base, crown], [], []);
  assert.equal(base.buildingCategory, 'skyscraper');
  assert.equal(crown.buildingCategory, 'skyscraper');
});

test('ensureBuildingClassification backfills legacy saved buildings without buildingCategory', () => {
  const legacy = ensureBuildingClassification({
    polygon: makeRectXZ(0, 0, 7, 7),
    centroidX: 0,
    centroidZ: 0,
    heightM: 56,
    minHeightM: 0,
  });
  assert.equal(legacy.buildingCategory, 'historic_tower');
  assert.equal(legacy.roofStyle, 'spire_belfry');
});

test('fetchOverpassLandmarkHints parses centers and falls back cleanly on errors', async () => {
  const routeCoords = [
    { lat: 43.3182, lon: 11.3314 },
    { lat: 43.3201, lon: 11.3332 },
  ];
  const okFetch: FetchLike = async () =>
    new Response(
      JSON.stringify({
        elements: [
          {
            center: { lat: 43.3184, lon: 11.3321 },
            tags: { man_made: 'tower', historic: 'yes', name: 'Torre del Mangia' },
          },
          {
            lat: 43.3177,
            lon: 11.3289,
            tags: { building: 'cathedral', amenity: 'place_of_worship' },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  const hints = await fetchOverpassLandmarkHints({
    routeCoords,
    originLat: 43.3182,
    originLon: 11.3314,
    fetchImpl: okFetch,
    timeoutMs: 1000,
  });
  assert.equal(hints.length, 2);
  assert.equal(hints[0].isTower, true);
  assert.equal(hints[1].isChurchLike, true);

  const failingFetch: FetchLike = async () => {
    throw new Error('network error');
  };
  const fallback = await fetchOverpassLandmarkHints({
    routeCoords,
    originLat: 43.3182,
    originLon: 11.3314,
    fetchImpl: failingFetch,
    timeoutMs: 500,
  });
  assert.deepEqual(fallback, []);

  const err500Fetch: FetchLike = async () => new Response('busy', { status: 504 });
  const fallback500 = await fetchOverpassLandmarkHints({
    routeCoords,
    originLat: 43.3182,
    originLon: 11.3314,
    fetchImpl: err500Fetch,
    timeoutMs: 500,
  });
  assert.deepEqual(fallback500, []);
});
