import type { AcademyLessonId } from '../academy/academyModel';
import type { RealWorldTrackData } from '../realMaps/types';
import type { AppMode } from '../scene/SimulationCanvas';
import type { CustomTrack } from '../tracks/trackModel';

export type DriveDestinationId =
  | 'proving_ground'
  | 'test_track'
  | 'academy'
  | 'choose_track'
  | 'free_roam';

export interface DriveDestinationMeta {
  id: DriveDestinationId;
  title: string;
  subtitle: string;
  ctaLabel: string;
}

export const DRIVE_DESTINATION_CATALOG: ReadonlyArray<DriveDestinationMeta> = [
  {
    id: 'proving_ground',
    title: 'Piazzale di Prova',
    subtitle: 'Area multi-superficie con asfalto asciutto, bagnato, fango, neve e rampe.',
    ctaLabel: 'Apri Piazzale',
  },
  {
    id: 'test_track',
    title: 'Pista Test',
    subtitle: 'Circuito tecnico rapido già pronto per provare assetto, freni e gomme.',
    ctaLabel: 'Apri Pista Test',
  },
  {
    id: 'academy',
    title: 'Scuola Guida (Accademia)',
    subtitle: '3 livelli e 12 lezioni pratiche con coni, sensori e medaglie.',
    ctaLabel: 'Scegli Lezione',
  },
  {
    id: 'choose_track',
    title: 'Scegli Pista',
    subtitle: 'Time Attack, piste preset (inclusa Top Gear), salvate e reali.',
    ctaLabel: 'Elenco Piste',
  },
  {
    id: 'free_roam',
    title: 'Mondo Reale',
    subtitle: 'Guida libera continua su strade reali OpenFreeMap con GPS Heading-Up.',
    ctaLabel: 'Scegli Località',
  },
];

export type PendingDriveRequest =
  | { kind: 'proving_ground'; label: string }
  | { kind: 'test_track'; label: string }
  | { kind: 'free_roam'; label: string }
  | { kind: 'academy_lesson'; lessonId: AcademyLessonId; label: string }
  | { kind: 'custom_track'; track: CustomTrack; mode: 'drive' | 'time_attack'; label: string }
  | { kind: 'real_track'; track: RealWorldTrackData; mode: 'drive' | 'time_attack'; label: string };

/**
 * Generates a unique custom vehicle name without overwriting existing entries.
 * If "Mia Auto" already exists, appends "_1", "_2", ... progressively (case-insensitive).
 */
export function buildProgressiveVehicleName(
  rawName: string,
  existingNames: ReadonlyArray<string>
): string {
  const clean = rawName.trim() || 'Veicolo Personalizzato';
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  if (!taken.has(clean.toLowerCase())) {
    return clean;
  }
  let idx = 1;
  while (taken.has(`${clean}_${idx}`.toLowerCase())) {
    idx += 1;
  }
  return `${clean}_${idx}`;
}

/**
 * Returns false on dedicated track / real-world / free-roam / academy modes
 * so the redundant "Piazzale" button stays hidden from the driving top bar.
 */
export function shouldShowProvingGroundShortcut(appMode: AppMode): boolean {
  return (
    appMode !== 'track_drive' &&
    appMode !== 'real_world_drive' &&
    appMode !== 'time_attack' &&
    appMode !== 'free_roam' &&
    appMode !== 'academy'
  );
}
