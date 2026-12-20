import type { RealMapPreset } from './types';

export const REAL_MAP_PRESETS: RealMapPreset[] = [
  {
    id: 'preset_monaco_gp',
    name: 'GP Cittadino Monaco',
    subtitle: 'Circuito urbano · Monte Carlo',
    scenario: 'circuit',
    topology: 'loop_gp',
    surfacePref: 'asphalt',
    widthMode: 'real_125',
    fixedWidthM: 12,
    center: { lat: 43.7368, lon: 7.4242, zoom: 15 },
    waypoints: [
      { lat: 43.7351, lon: 7.4209, label: 'Partenza / Sainte-Dévote' },
      { lat: 43.7375, lon: 7.4220, label: 'Ostende' },
      { lat: 43.7393, lon: 7.4258, label: 'Monte-Carlo' },
      { lat: 43.7405, lon: 7.4293, label: 'Portier / Tunnel' },
      { lat: 43.7361, lon: 7.4234, label: 'Piscine / Rascasse' },
    ],
  },
  {
    id: 'preset_stelvio_climb',
    name: 'Cronoscalata Passo dello Stelvio',
    subtitle: 'Tornanti alpini · ~6.5 km',
    scenario: 'track',
    topology: 'point_to_point',
    surfacePref: 'auto_osm',
    widthMode: 'real_125',
    fixedWidthM: 10,
    center: { lat: 46.5342, lon: 10.4680, zoom: 14 },
    waypoints: [
      { lat: 46.5391, lon: 10.4832, label: 'Start Tornanti Bassi' },
      { lat: 46.5286, lon: 10.4530, label: 'Arrivo Passo dello Stelvio' },
    ],
  },
  {
    id: 'preset_mugello_hills',
    name: 'Circuito Collinare (Mugello)',
    subtitle: 'Colline toscane · Scarperia',
    scenario: 'circuit',
    topology: 'loop_gp',
    surfacePref: 'auto_osm',
    widthMode: 'real_125',
    fixedWidthM: 11,
    center: { lat: 43.9935, lon: 11.3655, zoom: 14 },
    waypoints: [
      { lat: 43.9922, lon: 11.3568, label: 'Scarperia Start' },
      { lat: 43.9968, lon: 11.3635, label: 'Versante Nord' },
      { lat: 43.9958, lon: 11.3735, label: 'Poggio Est' },
      { lat: 43.9885, lon: 11.3682, label: 'Ritorno Sud' },
    ],
  },
];
