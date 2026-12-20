import {
  getSurfaceSpec,
  type SurfaceLevel,
  type SurfaceType,
  type TerrainSample,
} from '../physics/surfaces';
import type { ControlInput, VehicleTelemetry } from '../physics/vehiclePhysics';
import type { WeatherCondition } from '../physics/environment';

export type AcademyLevelId = 1 | 2 | 3;

export type AcademyLessonId =
  | 'braking_abs'
  | 'corner_apex'
  | 'kamm_circle'
  | 'narrow_slalom'
  | 'slippery_hill_start'
  | 'moose_test'
  | 'mu_split'
  | 'aquaplaning'
  | 'cold_tires_ice'
  | 'understeer_recovery'
  | 'oversteer_kickplate'
  | 'circular_skidpad';

export type AcademyGrade = 'oro' | 'argento' | 'bronzo' | 'riprova';

export type AcademySessionPhase = 'brief' | 'ready' | 'active' | 'completed';

export interface AcademyConeDef {
  id: string;
  x: number;
  z: number;
  y?: number;
  role: 'boundary' | 'slalom' | 'obstacle' | 'apex';
}

export interface AcademyConeRuntimeState {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  tiltX: number;
  tiltZ: number;
  knocked: boolean;
  role: 'boundary' | 'slalom' | 'obstacle' | 'apex';
}

export interface AcademyGateDef {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  widthM: number;
  color: 'cyan' | 'amber' | 'emerald' | 'rose';
}

export interface AcademySignBoardDef {
  x: number;
  y: number;
  z: number;
  yawRad: number;
  text: string;
  subtext?: string;
  accent: string;
}

export interface AcademyVariantOption {
  id: string;
  label: string;
}

export interface AcademyLessonSpec {
  id: AcademyLessonId;
  order: number;
  level: AcademyLevelId;
  levelTitle: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  durationHint: string;
  techniqueSummary: string;
  practicalTip: string;
  recommendedSetupNote: string;
  objectiveHudHint: string;
  spawn: { x: number; y: number; z: number; yawRad: number };
  recommendedEnv: { weather: WeatherCondition; temperatureC: number };
  variants?: AcademyVariantOption[];
  defaultVariant: string;
  supportsDrivetrainQuickSwitch?: boolean;
  supportsTireQuickSwitch?: boolean;
  supportsAidsQuickToggle?: boolean;
  recommendedDrivetrain?: 'FWD' | 'RWD' | 'AWD';
  recommendedAids?: { abs: boolean; tcs: boolean; esp: boolean };
  recommendedTire?: 'slick' | 'street' | 'winter';
}

export interface AcademyDebriefMetric {
  label: string;
  value: string;
  highlight?: 'good' | 'warn' | 'bad' | 'neutral';
}

export interface AcademyDebrief {
  lessonId: AcademyLessonId;
  grade: AcademyGrade;
  passed: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
  headline: string;
  physicsExplanation: string;
  metrics: AcademyDebriefMetric[];
}

export const ACADEMY_LEVEL_META: Record<
  AcademyLevelId,
  { level: AcademyLevelId; title: string; subtitle: string; accentClass: string }
> = {
  1: {
    level: 1,
    title: 'Livello 1 — Fondamentali & Impostazione Curva',
    subtitle: 'Frenata, traiettoria di corda (Apex), Cerchio di Kamm, slalom e partenze in salita.',
    accentClass: 'text-sky-300 border-sky-400/40 bg-sky-500/12',
  },
  2: {
    level: 2,
    title: 'Livello 2 — Corso di Guida Sicura (Emergenze)',
    subtitle: 'Evitamento ostacolo (Test dell’Alce), μ-Split asimmetrico, aquaplaning e freddo a -4°C.',
    accentClass: 'text-amber-300 border-amber-400/40 bg-amber-500/12',
  },
  3: {
    level: 3,
    title: 'Livello 3 — Controllo al Limite & Sbandata Controllata',
    subtitle: 'Recupero del sottosterzo, controsterzo su piastra di sbandamento e skidpad circolare.',
    accentClass: 'text-emerald-300 border-emerald-400/40 bg-emerald-500/12',
  },
};

export const ACADEMY_LESSONS: AcademyLessonSpec[] = [
  // =========================================================================
  // LIVELLO 1 — Fondamentali & Impostazione Curva
  // =========================================================================
  {
    id: 'braking_abs',
    order: 1,
    level: 1,
    levelTitle: 'Livello 1 — Fondamentali',
    title: 'Spazio di Frenata & ABS',
    shortTitle: 'Frenata & ABS',
    subtitle: 'Rettilineo a 90 km/h su Asciutto, Bagnato o Ghiaccio con/senza ABS.',
    durationHint: '1 min',
    techniqueSummary:
      'Accelera fino a 90 km/h e applica la massima frenata al portale rosso. L’ABS modula la pressione idraulica evitando il bloccaggio (slip ~15–20%), preservando la direzionalità e riducendo lo spazio d’arresto sui fondi viscidi.',
    practicalTip:
      'Prova prima con ABS ON e poi con ABS OFF sul bagnato o sul ghiaccio: senza ABS le ruote bloccate scivolano perdendo sia aderenza frenante sia capacità di sterzata.',
    recommendedSetupNote: 'Qualsiasi veicolo · Usa il selettore fondo e ABS [1] per confrontare.',
    objectiveHudHint: 'Raggiungi ~90 km/h e frena al portale z = 0 fino all’arresto',
    spawn: { x: 0, y: 0, z: 145, yawRad: 0 },
    recommendedEnv: { weather: 'sunny', temperatureC: 20 },
    variants: [
      { id: 'wet', label: 'Asfalto Bagnato' },
      { id: 'dry', label: 'Asfalto Asciutto' },
      { id: 'ice', label: 'Neve / Ghiaccio' },
    ],
    defaultVariant: 'wet',
    supportsAidsQuickToggle: true,
  },
  {
    id: 'corner_apex',
    order: 2,
    level: 1,
    levelTitle: 'Livello 1 — Fondamentali',
    title: 'Impostazione Curva & Punto di Corda (Apex)',
    shortTitle: 'Curva & Apex',
    subtitle: 'Rettilineo con cartelli 150m/100m/50m verso curva a 90° con cordolo interno.',
    durationHint: '1-2 min',
    techniqueSummary:
      'Frena in rettilineo usando i cartelli di riferimento (150m, 100m, 50m) prima dell’inserimento, rilascia progressivamente i freni sterzando verso il cordolo interno (Apex) e riapri il gas non appena vedi l’uscita.',
    practicalTip:
      'Entrare troppo veloci ti fa allargare lontano dal cordolo (sottosterzo). Meglio sacrificare 5 km/h in ingresso per centrare l’Apex e uscire molto più forte sul rettilineo successivo.',
    recommendedSetupNote: 'Sportiva o Berlina su asfalto asciutto · Segui la fascia ideale verde.',
    objectiveHudHint: 'Frena ai cartelli 150/100/50m, centra l’Apex interno ed esci veloce',
    spawn: { x: 0, y: 0, z: 145, yawRad: 0 },
    recommendedEnv: { weather: 'sunny', temperatureC: 22 },
    defaultVariant: 'dry',
  },
  {
    id: 'kamm_circle',
    order: 3,
    level: 1,
    levelTitle: 'Livello 1 — Fondamentali',
    title: 'Frenata in Curva (Cerchio di Kamm)',
    shortTitle: 'Cerchio di Kamm',
    subtitle: 'Gestione del grip combinato longitudinale + laterale in un curvone veloce.',
    durationHint: '1-2 min',
    techniqueSummary:
      'Ogni gomma ha un budget totale finito di aderenza (il Cerchio di Kamm): la somma vettoriale tra forza di frenata e forza laterale di sterzata non può superare μ·N. Frenare a fondo a ruote sterzate satura il grip e manda l’auto dritta o in testacoda.',
    practicalTip:
      'Completa la frenata principale a ruote dritte prima della curva, oppure alleggerisci il pedale del freno man mano che aumenti l’angolo volante (trail braking dolce).',
    recommendedSetupNote: 'Entra oltre 70 km/h e tieni l’indicatore Kamm sotto il 95% durante la curva.',
    objectiveHudHint: 'Rallenta prima della curva evitando di frenare forte a volante sterzato',
    spawn: { x: 0, y: 0, z: 145, yawRad: 0 },
    recommendedEnv: { weather: 'sunny', temperatureC: 20 },
    defaultVariant: 'dry',
  },
  {
    id: 'narrow_slalom',
    order: 4,
    level: 1,
    levelTitle: 'Livello 1 — Fondamentali',
    title: 'Slalom Stretto & Ingombri',
    shortTitle: 'Slalom Stretto',
    subtitle: 'Corridoio delimitato con 7 coni sfalsati per padroneggiare passo e trasferimenti.',
    durationHint: '1 min',
    techniqueSummary:
      'Lo slalom allena la percezione degli ingombri reali (passo e carreggiata) e la fluidità nei trasferimenti di carico sinistra-destra. Sterzate brusche fanno oscillare la massa sospesa provocando sbandate in uscita.',
    practicalTip:
      'Guarda sempre un cono avanti rispetto al muso e usa movimenti dolci e anticipati di volante, mantenendo il passo costante intorno ai 40–55 km/h.',
    recommendedSetupNote: 'Prova anche Furgone o SUV in Officina [G] per sentire l’effetto del passo lungo!',
    objectiveHudHint: 'Attraversa tutti e 7 i coni a slalom senza abbatterne nessuno',
    spawn: { x: 0, y: 0, z: 112, yawRad: 0 },
    recommendedEnv: { weather: 'sunny', temperatureC: 20 },
    defaultVariant: 'dry',
  },
  {
    id: 'slippery_hill_start',
    order: 5,
    level: 1,
    levelTitle: 'Livello 1 — Fondamentali',
    title: 'Partenza e Controllo in Salita Scivolosa',
    shortTitle: 'Salita Scivolosa',
    subtitle: 'Partenza da fermo su rampa al 16,5% bagnata o fangosa (FWD vs RWD vs AWD).',
    durationHint: '1 min',
    techniqueSummary:
      'In salita ripida la componente peso m·g·sin(θ) spinge l’auto indietro e trasferisce carico statico sull’asse posteriore, alleggerendo l’avantreno. Su fondi scivolosi dosare l’acceleratore è cruciale per non far slittare le ruote perdendo trazione.',
    practicalTip:
      'Con la trazione anteriore (FWD) l’asse davanti è scarico e slitta facilmente se dai tutto gas; prova il selettore rapido FWD / RWD / AWD per confrontare la differenza fisica immediata!',
    recommendedSetupNote: 'Usa i tasti FWD / RWD / AWD e TCS [2] per confrontare la salita.',
    objectiveHudHint: 'Riparti da fermo sulla salita al 16,5% e raggiungi il portale in cima',
    spawn: { x: 0, y: 1.98, z: 8, yawRad: 0 },
    recommendedEnv: { weather: 'light_rain', temperatureC: 16 },
    variants: [
      { id: 'wet', label: 'Asfalto Bagnato' },
      { id: 'mud', label: 'Fango Umido' },
    ],
    defaultVariant: 'wet',
    supportsDrivetrainQuickSwitch: true,
    supportsAidsQuickToggle: true,
  },

  // =========================================================================
  // LIVELLO 2 — Corso di Guida Sicura (Emergenze)
  // =========================================================================
  {
    id: 'moose_test',
    order: 6,
    level: 2,
    levelTitle: 'Livello 2 — Guida Sicura',
    title: 'Test dell’Alce (Evitamento Ostacolo)',
    shortTitle: 'Test dell’Alce',
    subtitle: 'Doppio cambio di corsia rapido a ~75 km/h senza urtare coni né perdere stabilità.',
    durationHint: '1 min',
    techniqueSummary:
      'Simula l’apparizione improvvisa di un ostacolo a 75 km/h: devi scartare rapidamente nella corsia di sinistra e rientrare subito nella corsia destra. Il secondo colpo di sterzo amplifica il trasferimento di carico e può innescare un sovrasterzo pericoloso.',
    practicalTip:
      'Non frenare bruscamente durante la doppia sterzata e ricorda il valore salvavita dell’ESP [3]: prova prima con ESP ON e poi con ESP OFF!',
    recommendedSetupNote: 'Entra nel corridoio a circa 72–78 km/h e resta tra i coni.',
    objectiveHudHint: 'Entra a ~75 km/h, scarta a sinistra davanti alla barriera e rientra a destra',
    spawn: { x: 0, y: 0, z: 128, yawRad: 0 },
    recommendedEnv: { weather: 'sunny', temperatureC: 20 },
    defaultVariant: 'dry',
    supportsAidsQuickToggle: true,
  },
  {
    id: 'mu_split',
    order: 7,
    level: 2,
    levelTitle: 'Livello 2 — Guida Sicura',
    title: 'Aderenza Differenziata (μ-Split · 2 ruote fuori)',
    shortTitle: 'μ-Split 2 Ruote',
    subtitle: 'Ruote sinistre su asfalto asciutto e ruote destre su fango o ghiaccio.',
    durationHint: '1 min',
    techniqueSummary:
      'Quando due ruote mordono sull’asfalto (μ≈1.0) e le altre due scivolano su fango/ghiaccio (μ≈0.18), la frenata genera una coppia di imbardata asimmetrica che tira violentemente l’auto verso il lato con più aderenza (sinistra).',
    practicalTip:
      'Mantieni il volante fermo pronto a correggere verso il lato scivoloso, frena progressivamente senza strattoni e rientra con angolo dolce nella corsia asfaltata di sinistra.',
    recommendedSetupNote: 'Linea di mezzeria x = 0: sinistra Asfalto Asciutto, destra Fango/Ghiaccio.',
    objectiveHudHint: 'Viaggia a 75+ km/h a cavallo del bordo, frena controllato e rientra a sinistra',
    spawn: { x: 0.15, y: 0, z: 145, yawRad: 0 },
    recommendedEnv: { weather: 'sunny', temperatureC: 18 },
    variants: [
      { id: 'mud', label: 'Bordo Destro: Fango' },
      { id: 'ice', label: 'Bordo Destro: Ghiaccio' },
    ],
    defaultVariant: 'mud',
    supportsAidsQuickToggle: true,
  },
  {
    id: 'aquaplaning',
    order: 8,
    level: 2,
    levelTitle: 'Livello 2 — Guida Sicura',
    title: 'Gestione Aquaplaning',
    shortTitle: 'Aquaplaning',
    subtitle: 'Ingresso oltre 95 km/h su Asfalto Tanto Bagnato (Lv.3) sotto temporale.',
    durationHint: '1 min',
    techniqueSummary:
      'Oltre i 60–90 km/h sullo strato d’acqua alto, il battistrada non riesce a drenare l’acqua e un cuneo idrodinamico solleva la gomma dall’asfalto: l’aderenza crolla drasticamente e lo sterzo diventa leggero e inefficace.',
    practicalTip:
      'Quando senti il galleggiamento, NON sterzare di colpo e NON inchiodare: alza subito il piede dal gas lasciando rallentare l’auto in linea retta finché le gomme tornano a toccare l’asfalto.',
    recommendedSetupNote: 'Meteo Temporale attivo · Supera 95 km/h prima del tratto allagato.',
    objectiveHudHint: 'Supera 95 km/h poi rilascia il gas e mantieni il volante dritto nella pozza',
    spawn: { x: 0, y: 0, z: 150, yawRad: 0 },
    recommendedEnv: { weather: 'storm', temperatureC: 15 },
    defaultVariant: 'storm',
    supportsTireQuickSwitch: true,
  },
  {
    id: 'cold_tires_ice',
    order: 9,
    level: 2,
    levelTitle: 'Livello 2 — Guida Sicura',
    title: 'Gomme & Ghiaccio Nero (-4°C)',
    shortTitle: 'Gomme a -4°C',
    subtitle: 'Confronto diretto a -4°C tra Slick fredde (blu) e Invernali in temperatura (verdi).',
    durationHint: '1 min',
    techniqueSummary:
      'Le mescole lavorano solo nella propria finestra termica: a -4°C una gomma Slick (finestra 65–100°C) diventa dura come plastica perdendo oltre il 40% di aderenza, mentre una gomma Invernale (-15–20°C) resta elastica e sicura.',
    practicalTip:
      'Osserva sul cruscotto 3D o nell’HUD i quadratini gomma blu vs verdi: esegui una frenata a ~60 km/h con le Slick e poi riprova subito con le Invernali!',
    recommendedSetupNote: 'Temperatura -4°C · Usa i pulsanti rapidi Slick / Invernali.',
    objectiveHudHint: 'Raggiungi ~60 km/h e frena al portale z = 0 su pista fredda ghiacciata',
    spawn: { x: 0, y: 0, z: 125, yawRad: 0 },
    recommendedEnv: { weather: 'sunny', temperatureC: -4 },
    defaultVariant: 'ice',
    supportsTireQuickSwitch: true,
    recommendedTire: 'slick',
  },

  // =========================================================================
  // LIVELLO 3 — Controllo al Limite & Sbandata Controllata
  // =========================================================================
  {
    id: 'understeer_recovery',
    order: 10,
    level: 3,
    levelTitle: 'Livello 3 — Controllo al Limite',
    title: 'Recupero del Sottosterzo',
    shortTitle: 'Sottosterzo',
    subtitle: 'Curva scivolosa veloce in FWD: alleggerire gas e aprire leggermente lo sterzo.',
    durationHint: '1-2 min',
    techniqueSummary:
      'Quando entri troppo forte, le gomme anteriori superano l’angolo di deriva ottimale e l’auto allarga dritta verso l’esterno. Continuare a chiudere il volante e tenere il gas peggiora lo slittamento perché riduce ancora l’attrito laterale.',
    practicalTip:
      'Se l’auto scivola di muso, alza leggermente il gas (spostando peso sull’avantreno) e raddrizza di 15–20° il volante per far ritrovare presa alle gomme anteriori, poi richiudi la curva.',
    recommendedSetupNote: 'Consigliata Trazione Anteriore (FWD) su curva bagnata Lv.3.',
    objectiveHudHint: 'Entra veloce (>62 km/h): se il muso allarga, alza il gas e apri un filo lo sterzo',
    spawn: { x: 0, y: 0, z: 120, yawRad: 0 },
    recommendedEnv: { weather: 'light_rain', temperatureC: 16 },
    defaultVariant: 'wet',
    supportsDrivetrainQuickSwitch: true,
    recommendedDrivetrain: 'FWD',
  },
  {
    id: 'oversteer_kickplate',
    order: 11,
    level: 3,
    levelTitle: 'Livello 3 — Controllo al Limite',
    title: 'Sovrasterzo & Controsterzo (Piastra di Sbandamento)',
    shortTitle: 'Controsterzo',
    subtitle: 'Piastra idraulica che fa partire il retrotreno: controsterzo senza effetto pendolo.',
    durationHint: '1 min',
    techniqueSummary:
      'Passando sulla piastra scivolosa ad almeno 50 km/h, l’asse posteriore perde aderenza di colpo innescando un sovrasterzo. Devi sterzare subito nella direzione in cui scivola la coda (controsterzo) e riallineare dolcemente appena l’auto smette di ruotare.',
    practicalTip:
      'Il trucco per evitare l’effetto pendolo (frustata dal lato opposto) è NON tenere il controsterzo troppo a lungo: appena il muso si riallinea alla pista, riporta dritto il volante.',
    recommendedSetupNote: 'Consigliata RWD con ESP OFF [3] e TCS OFF [2].',
    objectiveHudHint: 'Attraversa la piastra a >= 50 km/h, controsterza e stabilizza al portale finale',
    spawn: { x: 0, y: 0, z: 96, yawRad: 0 },
    recommendedEnv: { weather: 'light_rain', temperatureC: 15 },
    defaultVariant: 'wet',
    supportsAidsQuickToggle: true,
    supportsDrivetrainQuickSwitch: true,
    recommendedDrivetrain: 'RWD',
    recommendedAids: { abs: true, tcs: false, esp: false },
  },
  {
    id: 'circular_skidpad',
    order: 12,
    level: 3,
    levelTitle: 'Livello 3 — Controllo al Limite',
    title: 'Sbandata Controllata Continua (Skidpad Circolare)',
    shortTitle: 'Skidpad Drift',
    subtitle: 'Piazzale circolare bagnato per mantenere una derapata continua con gas e controsterzo.',
    durationHint: '1-2 min',
    techniqueSummary:
      'In un cerchio costante a bassa aderenza, il bilancio tra coppia motrice al retrotreno e angolo di controsterzo permette di mantenere l’auto in equilibrio instabile attorno all’isola centrale.',
    practicalTip:
      'Avvia la rotazione verso sinistra attorno ai coni centrali, dai un colpo deciso di gas per rompere il grip posteriore, poi regola il raggio della traiettoria con micro-correzioni di acceleratore e controsterzo (almeno 4 secondi continui!).',
    recommendedSetupNote: 'Consigliata RWD con ESP OFF [3] e TCS OFF [2].',
    objectiveHudHint: 'Mantieni una sbandata controllata (>10° deriva) per almeno 4,0 secondi nel cerchio',
    spawn: { x: 22, y: 0, z: -45, yawRad: 0 },
    recommendedEnv: { weather: 'sunny', temperatureC: 18 },
    defaultVariant: 'wet',
    supportsAidsQuickToggle: true,
    supportsDrivetrainQuickSwitch: true,
    recommendedDrivetrain: 'RWD',
    recommendedAids: { abs: true, tcs: false, esp: false },
  },
];

export const ACADEMY_LESSON_MAP: Record<AcademyLessonId, AcademyLessonSpec> = ACADEMY_LESSONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AcademyLessonId, AcademyLessonSpec>
);

export function getLessonById(id: AcademyLessonId): AcademyLessonSpec {
  return ACADEMY_LESSON_MAP[id] ?? ACADEMY_LESSONS[0];
}

export function getNextAcademyLesson(currentId: AcademyLessonId): AcademyLessonSpec | null {
  const idx = ACADEMY_LESSONS.findIndex((l) => l.id === currentId);
  if (idx >= 0 && idx + 1 < ACADEMY_LESSONS.length) {
    return ACADEMY_LESSONS[idx + 1];
  }
  return null;
}

// ===========================================================================
// Pure Arena Geometry & Terrain Sampling (Zero Side-Effects on Proving Ground)
// ===========================================================================

export function getAcademyArenaCones(lessonId: AcademyLessonId): AcademyConeDef[] {
  const cones: AcademyConeDef[] = [];

  if (lessonId === 'braking_abs' || lessonId === 'cold_tires_ice') {
    for (let z = -10; z >= -95; z -= 17) {
      cones.push({ id: `l_${z}`, x: -4.2, z, role: 'boundary' });
      cones.push({ id: `r_${z}`, x: 4.2, z, role: 'boundary' });
    }
    return cones;
  }

  if (lessonId === 'corner_apex') {
    // Entry corridor cones before 90-deg right turn at (32, -25) R=32
    for (const z of [70, 35, 0]) {
      cones.push({ id: `in_l_${z}`, x: -6.2, z, role: 'boundary' });
      cones.push({ id: `in_r_${z}`, x: 6.2, z, role: 'boundary' });
    }
    // Highlighted Apex marker cone just inside curb at 45 deg
    cones.push({ id: 'apex_beacon', x: 14.3, z: -42.7, role: 'apex' });
    // Outer wall safety cones along the 90-deg arc (R = 39m)
    for (let i = 0; i <= 5; i++) {
      const ang = Math.PI - (i / 5) * (Math.PI * 0.5);
      cones.push({
        id: `arc_out_${i}`,
        x: 32 + 39.2 * Math.cos(ang),
        z: -25 - 39.2 * Math.sin(ang),
        role: 'boundary',
      });
    }
    return cones;
  }

  if (lessonId === 'kamm_circle') {
    // Sweeping curve centered at (44, -15) R=44 (inner R=37, outer R=51)
    for (let i = 0; i <= 7; i++) {
      const ang = Math.PI - (i / 7) * (Math.PI * 0.66);
      cones.push({
        id: `k_in_${i}`,
        x: 44 + 36.8 * Math.cos(ang),
        z: -15 - 36.8 * Math.sin(ang),
        role: 'boundary',
      });
      cones.push({
        id: `k_out_${i}`,
        x: 44 + 51.2 * Math.cos(ang),
        z: -15 - 51.2 * Math.sin(ang),
        role: 'boundary',
      });
    }
    cones.push({ id: 'kamm_apex', x: 44 + 38.0 * Math.cos(Math.PI * 0.65), z: -15 - 38.0 * Math.sin(Math.PI * 0.65), role: 'apex' });
    return cones;
  }

  if (lessonId === 'narrow_slalom') {
    // 7 staggered slalom cones every 20m along z = 60 .. -60
    const slalomZ = [60, 40, 20, 0, -20, -40, -60];
    slalomZ.forEach((z, idx) => {
      const offset = idx % 2 === 0 ? -0.65 : 0.65;
      cones.push({ id: `slalom_${idx}`, x: offset, z, role: 'slalom' });
    });
    // Narrow corridor edge cones (width 8.8m -> x = ±4.4m)
    for (let z = 75; z >= -75; z -= 15) {
      cones.push({ id: `cor_l_${z}`, x: -4.4, z, role: 'boundary' });
      cones.push({ id: `cor_r_${z}`, x: 4.4, z, role: 'boundary' });
    }
    return cones;
  }

  if (lessonId === 'slippery_hill_start') {
    for (const z of [14, -6, -26, -46]) {
      const y = (20 - z) * 0.165;
      cones.push({ id: `hill_l_${z}`, x: -5.4, y, z, role: 'boundary' });
      cones.push({ id: `hill_r_${z}`, x: 5.4, y, z, role: 'boundary' });
    }
    return cones;
  }

  if (lessonId === 'moose_test') {
    // Entry lane x = -2.2 .. +2.2 (z = 45 .. 14)
    for (const z of [42, 28, 16]) {
      cones.push({ id: `me_l_${z}`, x: -2.4, z, role: 'boundary' });
      cones.push({ id: `me_r_${z}`, x: 2.4, z, role: 'boundary' });
    }
    // Sudden obstacle wall blocking main lane at z = 8..10
    for (const x of [-1.8, -0.6, 0.6, 1.8]) {
      cones.push({ id: `obs_${x}`, x, z: 8, role: 'obstacle' });
    }
    // Left evasion lane x = -7.6 .. -2.8 (z = -4 .. -28)
    for (const z of [-4, -16, -28]) {
      cones.push({ id: `ml_l_${z}`, x: -7.8, z, role: 'boundary' });
      cones.push({ id: `ml_r_${z}`, x: -2.6, z, role: 'boundary' });
    }
    // Return lane x = -2.4 .. +2.4 (z = -42 .. -68)
    for (const z of [-42, -55, -68]) {
      cones.push({ id: `mx_l_${z}`, x: -2.4, z, role: 'boundary' });
      cones.push({ id: `mx_r_${z}`, x: 2.4, z, role: 'boundary' });
    }
    return cones;
  }

  if (lessonId === 'mu_split') {
    // Left dry lane boundary at x = -5.4, right off-road shoulder boundary at x = +4.4
    for (let z = 30; z >= -95; z -= 20) {
      cones.push({ id: `mu_l_${z}`, x: -5.4, z, role: 'boundary' });
      cones.push({ id: `mu_r_${z}`, x: 4.4, z, role: 'boundary' });
    }
    return cones;
  }

  if (lessonId === 'aquaplaning') {
    for (let z = 10; z >= -115; z -= 25) {
      cones.push({ id: `aq_l_${z}`, x: -5.0, z, role: 'boundary' });
      cones.push({ id: `aq_r_${z}`, x: 5.0, z, role: 'boundary' });
    }
    return cones;
  }

  if (lessonId === 'understeer_recovery') {
    // Sweeping right curve centered at (38, 10), R=38 (inner R=31, outer R=45)
    for (let i = 0; i <= 7; i++) {
      const ang = Math.PI - (i / 7) * (Math.PI * 0.58);
      cones.push({
        id: `us_in_${i}`,
        x: 38 + 30.8 * Math.cos(ang),
        z: 10 - 30.8 * Math.sin(ang),
        role: 'boundary',
      });
      cones.push({
        id: `us_out_${i}`,
        x: 38 + 45.2 * Math.cos(ang),
        z: 10 - 45.2 * Math.sin(ang),
        role: 'boundary',
      });
    }
    return cones;
  }

  if (lessonId === 'oversteer_kickplate') {
    // Approach chute + wide recovery apron boundaries
    for (const z of [40, 22]) {
      cones.push({ id: `kp_in_l_${z}`, x: -4.6, z, role: 'boundary' });
      cones.push({ id: `kp_in_r_${z}`, x: 4.6, z, role: 'boundary' });
    }
    for (let z = -12; z >= -75; z -= 21) {
      cones.push({ id: `kp_ap_l_${z}`, x: -16.0, z, role: 'boundary' });
      cones.push({ id: `kp_ap_r_${z}`, x: 16.0, z, role: 'boundary' });
    }
    return cones;
  }

  if (lessonId === 'circular_skidpad') {
    // Inner island ring R=12m and outer ring R=34m centered at (0, -45)
    const countIn = 14;
    for (let i = 0; i < countIn; i++) {
      const ang = (i / countIn) * Math.PI * 2;
      cones.push({
        id: `sk_in_${i}`,
        x: Math.cos(ang) * 12,
        z: -45 + Math.sin(ang) * 12,
        role: 'boundary',
      });
    }
    const countOut = 24;
    for (let i = 0; i < countOut; i++) {
      const ang = (i / countOut) * Math.PI * 2;
      cones.push({
        id: `sk_out_${i}`,
        x: Math.cos(ang) * 34,
        z: -45 + Math.sin(ang) * 34,
        role: 'boundary',
      });
    }
    return cones;
  }

  return cones;
}

export function getAcademySignBoards(lessonId: AcademyLessonId): AcademySignBoardDef[] {
  if (lessonId === 'braking_abs') {
    return [
      { x: -6.6, y: 0, z: 75, yawRad: 0, text: 'ACCELERA', subtext: 'Target 90 km/h', accent: '#38bdf8' },
      { x: -6.6, y: 0, z: 0, yawRad: 0, text: 'FRENA ORA!', subtext: 'Linea 0 m', accent: '#f43f5e' },
    ];
  }
  if (lessonId === 'corner_apex') {
    return [
      { x: -7.5, y: 0, z: 125, yawRad: 0, text: '150 m', subtext: 'Curva Destra 90°', accent: '#f59e0b' },
      { x: -7.5, y: 0, z: 75, yawRad: 0, text: '100 m', subtext: 'Prepara Frenata', accent: '#f59e0b' },
      { x: -7.5, y: 0, z: 25, yawRad: 0, text: '50 m', subtext: 'Frena & Scala', accent: '#f43f5e' },
      { x: 11.5, y: 0, z: -45.5, yawRad: -Math.PI * 0.25, text: 'APEX', subtext: 'Punto di Corda', accent: '#10b981' },
    ];
  }
  if (lessonId === 'kamm_circle') {
    return [
      { x: -7.8, y: 0, z: 55, yawRad: 0, text: '75 m', subtext: 'Frena a ruote dritte', accent: '#38bdf8' },
      { x: -7.8, y: 0, z: 5, yawRad: 0, text: 'RILASCIA', subtext: 'Cerchio di Kamm', accent: '#f59e0b' },
    ];
  }
  if (lessonId === 'slippery_hill_start') {
    return [
      { x: -7.4, y: 1.98, z: 8, yawRad: 0, text: '16,5% SALITA', subtext: 'Dosa il gas!', accent: '#38bdf8' },
    ];
  }
  if (lessonId === 'mu_split') {
    return [
      { x: -7.2, y: 0, z: 10, yawRad: 0, text: 'μ-SPLIT', subtext: 'Frena & rientra SX', accent: '#f59e0b' },
    ];
  }
  if (lessonId === 'aquaplaning') {
    return [
      { x: -7.2, y: 0, z: 40, yawRad: 0, text: '> 95 km/h', subtext: 'Prendi velocità', accent: '#38bdf8' },
      { x: -7.2, y: 0, z: 10, yawRad: 0, text: 'POZZA PROFONDA', subtext: 'Alza il gas, sterzo dritto', accent: '#06b6d4' },
    ];
  }
  if (lessonId === 'cold_tires_ice') {
    return [
      { x: -6.8, y: 0, z: 0, yawRad: 0, text: 'FRENA -4°C', subtext: 'Slick vs Invernali', accent: '#38bdf8' },
    ];
  }
  if (lessonId === 'oversteer_kickplate') {
    return [
      { x: -6.8, y: 0, z: 12, yawRad: 0, text: 'PIASTRA >= 50 km/h', subtext: 'Pronto al Controsterzo', accent: '#f59e0b' },
    ];
  }
  return [];
}

export function getAcademyGates(lessonId: AcademyLessonId): AcademyGateDef[] {
  switch (lessonId) {
    case 'braking_abs':
      return [
        { id: 'brake_line', label: 'FRENA (0m)', x: 0, y: 0, z: 0, yawRad: 0, widthM: 9, color: 'rose' },
      ];
    case 'corner_apex':
      return [
        { id: 'entry', label: 'INGRESSO', x: 0, y: 0, z: -25, yawRad: 0, widthM: 12.5, color: 'amber' },
        { id: 'finish', label: 'USCITA', x: 78, y: 0, z: -57, yawRad: -Math.PI * 0.5, widthM: 12.5, color: 'emerald' },
      ];
    case 'kamm_circle':
      return [
        { id: 'entry', label: 'INGRESSO CURVA', x: 0, y: 0, z: -15, yawRad: 0, widthM: 13.5, color: 'amber' },
        {
          id: 'finish',
          label: 'USCITA KAMM',
          x: 44 + 44 * Math.cos(Math.PI * 0.34),
          y: 0,
          z: -15 - 44 * Math.sin(Math.PI * 0.34),
          yawRad: -Math.PI * 0.66,
          widthM: 13.5,
          color: 'emerald',
        },
      ];
    case 'narrow_slalom':
      return [
        { id: 'start', label: 'INGRESSO SLALOM', x: 0, y: 0, z: 75, yawRad: 0, widthM: 8.8, color: 'cyan' },
        { id: 'finish', label: 'TRAGUARDO', x: 0, y: 0, z: -78, yawRad: 0, widthM: 8.8, color: 'emerald' },
      ];
    case 'slippery_hill_start':
      return [
        { id: 'finish', label: 'VETTA 16,5%', x: 0, y: 9.57, z: -38, yawRad: 0, widthM: 11, color: 'emerald' },
      ];
    case 'moose_test':
      return [
        { id: 'entry', label: '75 km/h', x: 0, y: 0, z: 24, yawRad: 0, widthM: 5, color: 'amber' },
        { id: 'finish', label: 'RIENTRO OK', x: 0, y: 0, z: -68, yawRad: 0, widthM: 5.2, color: 'emerald' },
      ];
    case 'mu_split':
      return [
        { id: 'brake_line', label: 'FRENA μ-SPLIT', x: 0, y: 0, z: 10, yawRad: 0, widthM: 10, color: 'amber' },
        { id: 'finish', label: 'RIENTRO ASCIUTTO', x: -2.8, y: 0, z: -75, yawRad: 0, widthM: 5.5, color: 'emerald' },
      ];
    case 'aquaplaning':
      return [
        { id: 'pool_start', label: 'ACQUA ALTA', x: 0, y: 0, z: 10, yawRad: 0, widthM: 10, color: 'cyan' },
        { id: 'finish', label: 'USCITA SICURA', x: 0, y: 0, z: -112, yawRad: 0, widthM: 10, color: 'emerald' },
      ];
    case 'cold_tires_ice':
      return [
        { id: 'brake_line', label: 'FRENA -4°C', x: 0, y: 0, z: 0, yawRad: 0, widthM: 9, color: 'cyan' },
      ];
    case 'understeer_recovery':
      return [
        { id: 'entry', label: 'INGRESSO VELOCE', x: 0, y: 0, z: 10, yawRad: 0, widthM: 13.5, color: 'amber' },
        {
          id: 'finish',
          label: 'CURVA COMPLETATA',
          x: 38 + 38 * Math.cos(Math.PI * 0.42),
          y: 0,
          z: 10 - 38 * Math.sin(Math.PI * 0.42),
          yawRad: -Math.PI * 0.58,
          widthM: 13.5,
          color: 'emerald',
        },
      ];
    case 'oversteer_kickplate':
      return [
        { id: 'kickplate', label: 'PIASTRA SBANDATA', x: 0, y: 0, z: 9, yawRad: 0, widthM: 9.2, color: 'amber' },
        { id: 'finish', label: 'CONTROLLO OK', x: 0, y: 0, z: -72, yawRad: 0, widthM: 18, color: 'emerald' },
      ];
    case 'circular_skidpad':
      return [];
  }
}

export function sampleAcademyTerrainAt(
  lessonId: AcademyLessonId,
  variant: string,
  x: number,
  z: number,
  speedMs: number = 0
): TerrainSample {
  let type: SurfaceType = 'dry_asphalt';
  let level: SurfaceLevel = 2;
  let height = 0;
  let normalX = 0;
  let normalY = 1;
  let normalZ = 0;
  let onRamp = false;

  switch (lessonId) {
    case 'braking_abs': {
      if (variant === 'ice') {
        type = 'snow_ice';
        level = 2;
      } else if (variant === 'dry') {
        type = 'dry_asphalt';
        level = 2;
      } else {
        type = 'wet_asphalt';
        level = 2;
      }
      break;
    }

    case 'corner_apex': {
      type = 'dry_asphalt';
      level = 2;
      // Subtle 6.5cm inner Apex curb along the 90-deg corner centered at (32, -25), R_inner = 25.5..26.8
      if (x >= 0 && z <= -25) {
        const r = Math.hypot(x - 32, z - -25);
        if (r >= 24.4 && r <= 26.2) {
          height = 0.065;
          onRamp = true;
        }
      }
      break;
    }

    case 'kamm_circle': {
      type = 'dry_asphalt';
      level = 1;
      break;
    }

    case 'narrow_slalom':
    case 'moose_test': {
      type = 'dry_asphalt';
      level = 2;
      break;
    }

    case 'slippery_hill_start': {
      const slope = 0.165;
      if (z <= 20 && z >= -65) {
        height = (20 - z) * slope;
        const inv = 1 / Math.sqrt(1 + slope * slope);
        normalX = 0;
        normalY = inv;
        normalZ = slope * inv;
        onRamp = true;
        if (variant === 'mud') {
          type = 'dirt_mud';
          level = 1;
        } else {
          type = 'wet_asphalt';
          level = 1;
        }
      } else if (z < -65) {
        height = 85 * slope;
        type = 'dry_asphalt';
        level = 2;
      } else {
        type = 'wet_asphalt';
        level = 1;
      }
      break;
    }

    case 'mu_split': {
      if (x > 0) {
        if (variant === 'ice') {
          type = 'snow_ice';
          level = 2;
        } else {
          type = 'dirt_mud';
          level = 3;
        }
      } else {
        type = 'dry_asphalt';
        level = 2;
      }
      break;
    }

    case 'aquaplaning': {
      if (z <= 10 && z >= -108) {
        type = 'wet_asphalt';
        level = 3;
      } else {
        type = 'wet_asphalt';
        level = 1;
      }
      break;
    }

    case 'cold_tires_ice': {
      type = 'snow_ice';
      level = z <= 0 && z >= -75 ? 2 : 1;
      break;
    }

    case 'understeer_recovery': {
      type = z <= 18 ? 'wet_asphalt' : 'dry_asphalt';
      level = z <= 18 ? 3 : 1;
      break;
    }

    case 'oversteer_kickplate': {
      if (z <= 10 && z >= -80) {
        type = 'wet_asphalt';
        level = 1;
      } else {
        type = 'dry_asphalt';
        level = 2;
      }
      break;
    }

    case 'circular_skidpad': {
      const r = Math.hypot(x, z + 45);
      if (r >= 11.5 && r <= 35) {
        type = 'wet_asphalt';
        level = 2;
      } else {
        type = 'dry_asphalt';
        level = 2;
      }
      break;
    }
  }

  const spec = getSurfaceSpec(type, level);
  const absSpeed = Math.abs(speedMs);
  const speedBlend = absSpeed <= 0.8 ? 0 : Math.min(1, (absSpeed - 0.8) / 3.7);
  const microBump =
    speedBlend *
    spec.roughnessAmplitude *
    (Math.sin(x * spec.roughnessFrequency) * Math.cos(z * spec.roughnessFrequency * 1.13) +
      0.5 * Math.sin((x + z) * spec.roughnessFrequency * 1.7));

  return {
    height: height + microBump,
    normalX,
    normalY,
    normalZ,
    surface: spec,
    onRamp,
  };
}

// ===========================================================================
// Live Lesson Evaluator, Cone Physics & Debrief Generator
// ===========================================================================

export interface AcademySessionRuntime {
  lessonId: AcademyLessonId;
  variant: string;
  phase: AcademySessionPhase;
  elapsedSec: number;
  maxSpeedKmh: number;
  entrySpeedKmh: number | null;
  exitSpeedKmh: number | null;
  minSpeedKmh: number;
  /** Braking line & stop tracking */
  brakeGateCrossed: boolean;
  brakeTriggerZ: number | null;
  brakingDistanceM: number | null;
  stoppedHoldSec: number;
  maxLateralDriftM: number;
  maxYawDeg: number;
  absTriggeredAny: boolean;
  /** Corner / Apex tracking */
  brakedBeforeEntry: boolean;
  entryGateCrossed: boolean;
  apexClosestDistM: number;
  apexSpeedKmh: number | null;
  offTrackSec: number;
  /** Kamm Circle */
  peakUtilizationPct: number;
  kammOverlapSec: number;
  peakSlipAngleDeg: number;
  peakSlipRatio: number;
  peakLateralG: number;
  /** Hill Start */
  hillClimbStarted: boolean;
  maxHillZ: number;
  minHillZ: number;
  maxHillRollbackM: number;
  /** Aquaplaning */
  peakAquaplaningLossPct: number;
  abruptHydroInputSec: number;
  enteredWaterFast: boolean;
  /** Understeer Recovery */
  understeerDetected: boolean;
  throttleLiftedOnUndersteer: boolean;
  steerOpenedOnUndersteer: boolean;
  understeerPeakSteerMag: number;
  /** Oversteer / Kickplate */
  kickplateCrossed: boolean;
  kickplateTriggered: boolean;
  countersteerDetected: boolean;
  countersteerDelaySec: number | null;
  timeSinceKickSec: number;
  pendulumSnapCount: number;
  lastHighYawSign: number;
  stabilizedAfterKickSec: number;
  /** Circular Skidpad */
  sustainedDriftSec: number;
  bestDriftStreakSec: number;
  spinOutCount: number;
  /** Cones */
  cones: AcademyConeRuntimeState[];
  conesHit: number;
  /** Live Guidance */
  liveStatusText: string;
  liveWarningText: string | null;
  kammBrakePct: number;
  kammLatPct: number;
  kammTotalPct: number;
  debrief: AcademyDebrief | null;
}

export function createAcademySessionRuntime(
  lessonId: AcademyLessonId,
  variant?: string,
  initialPhase: AcademySessionPhase = 'brief'
): AcademySessionRuntime {
  const spec = getLessonById(lessonId);
  const chosenVariant = variant || spec.defaultVariant;
  const coneDefs = getAcademyArenaCones(lessonId);

  return {
    lessonId,
    variant: chosenVariant,
    phase: initialPhase,
    elapsedSec: 0,
    maxSpeedKmh: 0,
    entrySpeedKmh: null,
    exitSpeedKmh: null,
    minSpeedKmh: 999,
    brakeGateCrossed: false,
    brakeTriggerZ: null,
    brakingDistanceM: null,
    stoppedHoldSec: 0,
    maxLateralDriftM: 0,
    maxYawDeg: 0,
    absTriggeredAny: false,
    brakedBeforeEntry: false,
    entryGateCrossed: false,
    apexClosestDistM: 99,
    apexSpeedKmh: null,
    offTrackSec: 0,
    peakUtilizationPct: 0,
    kammOverlapSec: 0,
    peakSlipAngleDeg: 0,
    peakSlipRatio: 0,
    peakLateralG: 0,
    hillClimbStarted: false,
    maxHillZ: spec.spawn.z,
    minHillZ: spec.spawn.z,
    maxHillRollbackM: 0,
    peakAquaplaningLossPct: 0,
    abruptHydroInputSec: 0,
    enteredWaterFast: false,
    understeerDetected: false,
    throttleLiftedOnUndersteer: false,
    steerOpenedOnUndersteer: false,
    understeerPeakSteerMag: 0,
    kickplateCrossed: false,
    kickplateTriggered: false,
    countersteerDetected: false,
    countersteerDelaySec: null,
    timeSinceKickSec: 0,
    pendulumSnapCount: 0,
    lastHighYawSign: 0,
    stabilizedAfterKickSec: 0,
    sustainedDriftSec: 0,
    bestDriftStreakSec: 0,
    spinOutCount: 0,
    cones: coneDefs.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y ?? 0,
      z: c.z,
      vx: 0,
      vy: 0,
      vz: 0,
      tiltX: 0,
      tiltZ: 0,
      knocked: false,
      role: c.role,
    })),
    conesHit: 0,
    liveStatusText: spec.objectiveHudHint,
    liveWarningText: null,
    kammBrakePct: 0,
    kammLatPct: 0,
    kammTotalPct: 0,
    debrief: null,
  };
}

function stepCones(
  rt: AcademySessionRuntime,
  telemetry: VehicleTelemetry,
  dt: number
): void {
  const carHalfW = Math.max(0.85, telemetry.trackWidthM * 0.5 + 0.14);
  const carHalfL = Math.max(1.85, telemetry.wheelbaseM * 0.5 + 0.72);
  const cosY = Math.cos(-telemetry.yawRad);
  const sinY = Math.sin(-telemetry.yawRad);

  for (const cone of rt.cones) {
    if (!cone.knocked) {
      const dx = cone.x - telemetry.posX;
      const dz = cone.z - telemetry.posZ;
      if (Math.abs(dx) < 3.5 && Math.abs(dz) < 3.5) {
        const localX = dx * cosY - dz * sinY;
        const localZ = dx * sinY + dz * cosY;
        if (Math.abs(localX) < carHalfW + 0.24 && Math.abs(localZ) < carHalfL + 0.24) {
          cone.knocked = true;
          rt.conesHit += 1;
          const speed = Math.max(4.5, telemetry.speedMs);
          const fwdX = -Math.sin(telemetry.yawRad);
          const fwdZ = -Math.cos(telemetry.yawRad);
          cone.vx = fwdX * speed * 1.15 + (localX >= 0 ? 1.8 : -1.8);
          cone.vz = fwdZ * speed * 1.15;
          cone.vy = 2.4 + Math.min(3.0, speed * 0.14);
        }
      }
    } else {
      cone.x += cone.vx * dt;
      cone.z += cone.vz * dt;
      cone.y += cone.vy * dt;
      cone.vy -= 9.81 * dt;
      const groundY =
        rt.lessonId === 'slippery_hill_start'
          ? cone.z <= 20 && cone.z >= -65
            ? (20 - cone.z) * 0.165
            : cone.z < -65
              ? 85 * 0.165
              : 0
          : 0;
      if (cone.y <= groundY) {
        cone.y = groundY;
        cone.vy = 0;
        cone.vx *= Math.exp(-5.5 * dt);
        cone.vz *= Math.exp(-5.5 * dt);
      }
      cone.tiltX = Math.min(Math.PI * 0.48, cone.tiltX + 8.5 * dt);
      cone.tiltZ = Math.min(Math.PI * 0.35, cone.tiltZ + 4.2 * dt);
    }
  }
}

function updateCommonMetrics(
  rt: AcademySessionRuntime,
  telemetry: VehicleTelemetry,
  input: ControlInput
): void {
  rt.maxSpeedKmh = Math.max(rt.maxSpeedKmh, telemetry.speedKmh);
  if (rt.elapsedSec > 0.4) {
    rt.minSpeedKmh = Math.min(rt.minSpeedKmh, telemetry.speedKmh);
  }
  rt.peakLateralG = Math.max(rt.peakLateralG, Math.abs(telemetry.gLateral));
  if (telemetry.absActive) rt.absTriggeredAny = true;

  let maxUtil = 0;
  let maxSlipDeg = 0;
  let maxSlipRatio = 0;
  let maxAqua = 0;
  for (const w of telemetry.allWheels) {
    maxUtil = Math.max(maxUtil, w.utilization);
    maxSlipDeg = Math.max(maxSlipDeg, Math.abs(w.slipAngleDeg));
    maxSlipRatio = Math.max(maxSlipRatio, Math.abs(w.slipRatio));
    maxAqua = Math.max(maxAqua, w.aquaplaningLoss);
  }
  rt.peakUtilizationPct = Math.max(rt.peakUtilizationPct, Math.round(maxUtil * 100));
  rt.peakSlipAngleDeg = Math.max(rt.peakSlipAngleDeg, maxSlipDeg);
  rt.peakSlipRatio = Math.max(rt.peakSlipRatio, maxSlipRatio);
  rt.peakAquaplaningLossPct = Math.max(rt.peakAquaplaningLossPct, Math.round(maxAqua * 100));

  const longDemand = Math.max(Math.abs(telemetry.gLongitudinal) / 1.15, input.brake * 0.9);
  const latDemand = Math.abs(telemetry.gLateral) / 1.15;
  rt.kammBrakePct = Math.min(100, Math.round(longDemand * 100));
  rt.kammLatPct = Math.min(100, Math.round(latDemand * 100));
  rt.kammTotalPct = Math.min(130, Math.round(Math.hypot(longDemand, latDemand) * 100));
}

export interface AcademyStepResult {
  triggerKickplate: boolean;
  justCompleted: boolean;
}

export function stepAcademyRuntime(
  rt: AcademySessionRuntime,
  telemetry: VehicleTelemetry,
  input: ControlInput,
  dt: number
): AcademyStepResult {
  let triggerKickplate = false;
  let justCompleted = false;

  if (rt.phase === 'brief' || rt.phase === 'completed') {
    return { triggerKickplate, justCompleted };
  }

  // Transition 'ready' -> 'active' as soon as driver applies input or car moves
  if (rt.phase === 'ready') {
    if (input.throttle > 0.05 || input.brake > 0.05 || telemetry.speedKmh > 1.5) {
      rt.phase = 'active';
    } else {
      return { triggerKickplate, justCompleted };
    }
  }

  rt.elapsedSec += dt;
  stepCones(rt, telemetry, dt);
  updateCommonMetrics(rt, telemetry, input);

  const yawDeg = Math.abs(((telemetry.yawRad * 180) / Math.PI) % 360);
  const normalizedYawDeg = yawDeg > 180 ? 360 - yawDeg : yawDeg;
  rt.maxYawDeg = Math.max(rt.maxYawDeg, normalizedYawDeg);

  const finalize = () => {
    rt.phase = 'completed';
    rt.debrief = evaluateAcademyDebrief(rt, telemetry);
    justCompleted = true;
  };

  switch (rt.lessonId) {
    case 'braking_abs':
    case 'cold_tires_ice': {
      const targetSpeed = rt.lessonId === 'cold_tires_ice' ? 50 : 75;
      rt.maxLateralDriftM = Math.max(rt.maxLateralDriftM, Math.abs(telemetry.posX));

      if (!rt.brakeGateCrossed && telemetry.posZ <= 2) {
        rt.brakeGateCrossed = true;
        rt.entrySpeedKmh = Math.round(telemetry.speedKmh);
        rt.brakeTriggerZ = telemetry.posZ;
        rt.liveStatusText = 'FRENA A FONDO FINO ALL’ARRESTO!';
      } else if (rt.brakeGateCrossed && input.brake > 0.2 && rt.brakeTriggerZ === null) {
        rt.brakeTriggerZ = telemetry.posZ;
      }

      if (!rt.brakeGateCrossed) {
        rt.liveStatusText =
          telemetry.speedKmh >= targetSpeed
            ? `Velocità OK (${Math.round(telemetry.speedKmh)} km/h) — Frena al portale z = 0`
            : `Accelera verso il portale (${Math.round(telemetry.speedKmh)} / ${targetSpeed + 15} km/h)`;
      } else if (telemetry.speedKmh < 1.3) {
        rt.stoppedHoldSec += dt;
        if (rt.stoppedHoldSec >= 0.25) {
          rt.brakingDistanceM = Number(
            Math.max(0.5, (rt.brakeTriggerZ ?? 0) - telemetry.posZ).toFixed(1)
          );
          finalize();
        }
      } else {
        rt.stoppedHoldSec = 0;
        if (telemetry.posZ < -165) {
          rt.brakingDistanceM = Number(
            Math.max(1, (rt.brakeTriggerZ ?? 0) - telemetry.posZ).toFixed(1)
          );
          finalize();
        }
      }
      break;
    }

    case 'corner_apex': {
      if (telemetry.posZ <= 85 && telemetry.posZ >= -18 && input.brake > 0.15) {
        rt.brakedBeforeEntry = true;
      }
      if (!rt.entryGateCrossed && telemetry.posZ <= -25) {
        rt.entryGateCrossed = true;
        rt.entrySpeedKmh = Math.round(telemetry.speedKmh);
      }
      // Track Apex distance to ideal inner apex (13.97, -43.03)
      const distToApex = Math.hypot(telemetry.posX - 13.97, telemetry.posZ - -43.03);
      if (distToApex < rt.apexClosestDistM) {
        rt.apexClosestDistM = Number(distToApex.toFixed(2));
        rt.apexSpeedKmh = Math.round(telemetry.speedKmh);
      }
      // Off-track check
      if (telemetry.posZ > -25) {
        if (Math.abs(telemetry.posX) > 6.5) rt.offTrackSec += dt;
      } else if (telemetry.posX <= 32) {
        const radErr = Math.abs(Math.hypot(telemetry.posX - 32, telemetry.posZ - -25) - 32);
        if (radErr > 6.8) rt.offTrackSec += dt;
      } else {
        if (Math.abs(telemetry.posZ - -57) > 6.5) rt.offTrackSec += dt;
      }

      rt.liveStatusText = !rt.entryGateCrossed
        ? 'Frena ai cartelli 150/100/50m prima della curva'
        : telemetry.posX < 28
          ? `Stringi verso il cordolo APEX (dist. ${rt.apexClosestDistM.toFixed(1)} m)`
          : 'Apri il gas verso il portale d’uscita!';

      if (telemetry.posX >= 78 && telemetry.posZ <= -44) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      } else if (rt.elapsedSec > 28) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }

    case 'kamm_circle': {
      if (telemetry.posZ <= 65 && telemetry.posZ >= -10 && input.brake > 0.15) {
        rt.brakedBeforeEntry = true;
      }
      if (!rt.entryGateCrossed && telemetry.posZ <= -15) {
        rt.entryGateCrossed = true;
        rt.entrySpeedKmh = Math.round(telemetry.speedKmh);
      }
      if (
        rt.entryGateCrossed &&
        input.brake > 0.35 &&
        Math.abs(input.steer) > 0.35 &&
        telemetry.speedKmh > 46
      ) {
        rt.kammOverlapSec += dt;
        rt.liveWarningText = 'ATTENZIONE: stai frenando forte a volante sterzato (Cerchio di Kamm saturo)!';
      } else {
        rt.liveWarningText = null;
      }

      if (telemetry.posZ <= -15) {
        const radErr = Math.abs(Math.hypot(telemetry.posX - 44, telemetry.posZ - -15) - 44);
        if (radErr > 7.4) rt.offTrackSec += dt;
      }

      const exitX = 44 + 44 * Math.cos(Math.PI * 0.34);
      const exitZ = -15 - 44 * Math.sin(Math.PI * 0.34);
      if (Math.hypot(telemetry.posX - exitX, telemetry.posZ - exitZ) < 10 && rt.entryGateCrossed) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      } else if (rt.elapsedSec > 28) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }

    case 'narrow_slalom': {
      rt.liveStatusText = `Slalom tra i 7 coni · Coni colpiti: ${rt.conesHit}`;
      if (telemetry.posZ <= -78) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      } else if (rt.elapsedSec > 32) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }

    case 'slippery_hill_start': {
      rt.maxHillZ = Math.max(rt.maxHillZ, telemetry.posZ);
      rt.minHillZ = Math.min(rt.minHillZ, telemetry.posZ);
      rt.maxHillRollbackM = Number(Math.max(0, rt.maxHillZ - 8.0).toFixed(2));
      const climbedM = Math.max(0, 8.0 - telemetry.posZ);
      rt.liveStatusText = `Salita 16,5%: ${climbedM.toFixed(1)} / 46,0 m · Arretramento ${rt.maxHillRollbackM.toFixed(1)} m`;
      if (telemetry.posZ <= -38) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      } else if (rt.elapsedSec > 30) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }

    case 'moose_test': {
      if (!rt.entryGateCrossed && telemetry.posZ <= 24) {
        rt.entryGateCrossed = true;
        rt.entrySpeedKmh = Math.round(telemetry.speedKmh);
      }
      if (telemetry.posZ <= -68) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      } else if (rt.elapsedSec > 22) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }

    case 'mu_split': {
      if (!rt.brakeGateCrossed && telemetry.posZ <= 10) {
        rt.brakeGateCrossed = true;
        rt.entrySpeedKmh = Math.round(telemetry.speedKmh);
        rt.brakeTriggerZ = telemetry.posZ;
        rt.liveStatusText = 'Frena dolce su μ-Split e rientra nella corsia sinistra!';
      }
      if (rt.brakeGateCrossed) {
        rt.maxLateralDriftM = Math.max(rt.maxLateralDriftM, Math.abs(telemetry.posX));
      }
      if (telemetry.posZ <= -75) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      } else if (rt.elapsedSec > 25) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }

    case 'aquaplaning': {
      if (!rt.entryGateCrossed && telemetry.posZ <= 10) {
        rt.entryGateCrossed = true;
        rt.entrySpeedKmh = Math.round(telemetry.speedKmh);
        rt.enteredWaterFast = telemetry.speedKmh >= 90;
      }
      if (telemetry.posZ <= 10 && telemetry.posZ >= -108) {
        if (Math.abs(input.steer) > 0.35 || input.brake > 0.55) {
          rt.abruptHydroInputSec += dt;
          rt.liveWarningText = 'Manovra brusca in aquaplaning! Rilascia gas e tieni dritto!';
        } else {
          rt.liveWarningText = null;
        }
      } else {
        rt.liveWarningText = null;
      }
      if (Math.abs(telemetry.posX) > 5.4) rt.offTrackSec += dt;
      if (telemetry.posZ <= -114) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      } else if (rt.elapsedSec > 24) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }

    case 'understeer_recovery': {
      if (!rt.entryGateCrossed && telemetry.posZ <= 10) {
        rt.entryGateCrossed = true;
        rt.entrySpeedKmh = Math.round(telemetry.speedKmh);
      }
      if (rt.entryGateCrossed) {
        const frontSlip = Math.max(
          Math.abs(telemetry.wheels.FL.slipAngleDeg),
          Math.abs(telemetry.wheels.FR.slipAngleDeg)
        );
        const steerMag = Math.abs(input.steer);
        if (frontSlip > 7.5 && steerMag > 0.38) {
          rt.understeerDetected = true;
          rt.understeerPeakSteerMag = Math.max(rt.understeerPeakSteerMag, steerMag);
        }
        if (rt.understeerDetected) {
          if (input.throttle < 0.25) rt.throttleLiftedOnUndersteer = true;
          if (steerMag < rt.understeerPeakSteerMag - 0.14) rt.steerOpenedOnUndersteer = true;
        }
        const radErr = Math.abs(Math.hypot(telemetry.posX - 38, telemetry.posZ - 10) - 38);
        if (radErr > 7.4) rt.offTrackSec += dt;
      }

      const exitX = 38 + 38 * Math.cos(Math.PI * 0.42);
      const exitZ = 10 - 38 * Math.sin(Math.PI * 0.42);
      if (rt.entryGateCrossed && Math.hypot(telemetry.posX - exitX, telemetry.posZ - exitZ) < 10) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      } else if (rt.elapsedSec > 26) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }

    case 'oversteer_kickplate': {
      if (!rt.kickplateCrossed && telemetry.posZ <= 9) {
        rt.kickplateCrossed = true;
        rt.entrySpeedKmh = Math.round(telemetry.speedKmh);
        if (telemetry.speedKmh >= 45) {
          rt.kickplateTriggered = true;
          triggerKickplate = true;
          rt.liveStatusText = 'SBANDATA INNESCATA! Controsterza e riallinea senza pendolo!';
        } else {
          rt.liveStatusText = 'Velocità sotto 45 km/h — riprova più veloce sulla piastra!';
        }
      }

      if (rt.kickplateTriggered) {
        rt.timeSinceKickSec += dt;
        // Detect timely countersteer in the direction of the tail slide (input.steer > 0 when yawRad > 0)
        if (
          !rt.countersteerDetected &&
          Math.abs(input.steer) > 0.2 &&
          Math.abs(telemetry.yawRad) > 0.05 &&
          input.steer * telemetry.yawRad > 0.01
        ) {
          rt.countersteerDetected = true;
          rt.countersteerDelaySec = Number(rt.timeSinceKickSec.toFixed(2));
        }
        // Detect pendulum oscillations (sign reversals around 0, ignoring +/-PI wrap)
        if (Math.abs(telemetry.yawRad) > 0.22 && Math.abs(telemetry.yawRad) < 2.6) {
          const sign = Math.sign(telemetry.yawRad);
          if (rt.lastHighYawSign !== 0 && sign !== rt.lastHighYawSign) {
            rt.pendulumSnapCount += 1;
          }
          rt.lastHighYawSign = sign;
        }
        if (Math.abs(telemetry.yawRad) < 0.12 && telemetry.posZ < -25) {
          rt.stabilizedAfterKickSec += dt;
        }
      }

      if (telemetry.posZ <= -72) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      } else if (rt.elapsedSec > 24) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }

    case 'circular_skidpad': {
      const r = Math.hypot(telemetry.posX, telemetry.posZ + 45);
      const inRing = r >= 11.5 && r <= 34.5;
      const rearSlipMag = Math.max(
        Math.abs(telemetry.wheels.RL.slipAngleDeg),
        Math.abs(telemetry.wheels.RR.slipAngleDeg)
      );
      const isDrifting =
        inRing && telemetry.speedKmh >= 22 && rearSlipMag >= 10 && rearSlipMag <= 75;

      if (rearSlipMag > 80) {
        rt.spinOutCount += 1;
        rt.liveWarningText = 'Testacoda! Modula meno gas o anticipa il controsterzo.';
      } else {
        rt.liveWarningText = null;
      }

      if (isDrifting) {
        rt.sustainedDriftSec += dt;
        rt.bestDriftStreakSec = Math.max(rt.bestDriftStreakSec, rt.sustainedDriftSec);
        rt.liveStatusText = `Derapata attiva! ${rt.bestDriftStreakSec.toFixed(1)} / 4,0 s (Raggio ${r.toFixed(1)}m)`;
      } else {
        rt.sustainedDriftSec = Math.max(0, rt.sustainedDriftSec - dt * 0.45);
        rt.liveStatusText = `Resta nel cerchio (12–34 m) in derapata · Record: ${rt.bestDriftStreakSec.toFixed(1)} / 4,0 s`;
      }

      if (rt.bestDriftStreakSec >= 6.5) {
        rt.exitSpeedKmh = Math.round(telemetry.speedKmh);
        finalize();
      }
      break;
    }
  }

  return { triggerKickplate, justCompleted };
}

export function evaluateAcademyDebrief(
  rt: AcademySessionRuntime,
  telemetry: VehicleTelemetry
): AcademyDebrief {
  const conesOk = rt.conesHit === 0;

  switch (rt.lessonId) {
    case 'braking_abs': {
      const entry = rt.entrySpeedKmh ?? Math.round(rt.maxSpeedKmh);
      const dist = rt.brakingDistanceM ?? 99;
      const targetMax = rt.variant === 'ice' ? 115 : rt.variant === 'wet' ? 54 : 38;
      const reachedSpeed = entry >= 78;
      const straight = conesOk && rt.maxLateralDriftM < 2.2;
      const passed = reachedSpeed && dist <= targetMax + 14 && straight;
      const score = !reachedSpeed
        ? 35
        : Math.max(
            20,
            Math.min(
              100,
              Math.round(
                100 -
                  Math.max(0, dist - targetMax * 0.78) * 1.4 -
                  rt.conesHit * 18 -
                  (rt.maxLateralDriftM > 1.8 ? 15 : 0)
              )
            )
          );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : score >= 85
          ? 'oro'
          : score >= 68
            ? 'argento'
            : 'bronzo';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: grade === 'oro' ? 3 : grade === 'argento' ? 2 : grade === 'bronzo' ? 1 : 0,
        score,
        headline: !reachedSpeed
          ? 'Velocità di ingresso troppo bassa (sotto 78 km/h)'
          : passed
            ? `Frenata completata in ${dist.toFixed(1)} m!`
            : `Spazio lungo (${dist.toFixed(1)} m) o perdita di direzionalità`,
        physicsExplanation: !reachedSpeed
          ? 'Raggiungi almeno 85–90 km/h prima del portale rosso per misurare un vero arresto d’emergenza.'
          : !telemetry.absEnabled
            ? `Hai frenato con ABS DISATTIVATO: senza modulazione idraulica le ruote possono bloccare (slip 100%), perdendo capacità sterzante e allungando la frenata sul bagnato/ghiaccio (${dist.toFixed(1)} m).`
            : straight
              ? `L’ABS ha modulato la frenata mantenendo lo scorrimento vicino al picco di attrito e preservando la direzionalità (scarto laterale max ${rt.maxLateralDriftM.toFixed(1)} m).`
              : `Hai deviato lateralmente di ${rt.maxLateralDriftM.toFixed(1)} m abbattendo ${rt.conesHit} coni: mantieni lo sterzo fermo durante la frenata d’emergenza.`,
        metrics: [
          { label: 'Spazio arresto', value: `${dist.toFixed(1)} m`, highlight: dist <= targetMax ? 'good' : 'warn' },
          { label: 'Velocità ingresso', value: `${entry} km/h`, highlight: reachedSpeed ? 'good' : 'bad' },
          { label: 'ABS attivo', value: telemetry.absEnabled ? (rt.absTriggeredAny ? 'ON (Intervenuto)' : 'ON') : 'OFF', highlight: telemetry.absEnabled ? 'good' : 'warn' },
          { label: 'Scarto laterale', value: `${rt.maxLateralDriftM.toFixed(1)} m`, highlight: rt.maxLateralDriftM < 1.8 ? 'good' : 'bad' },
          { label: 'Coni colpiti', value: `${rt.conesHit}`, highlight: conesOk ? 'good' : 'bad' },
        ],
      };
    }

    case 'corner_apex': {
      const entry = rt.entrySpeedKmh ?? Math.round(rt.maxSpeedKmh);
      const exit = rt.exitSpeedKmh ?? Math.round(telemetry.speedKmh);
      const apexDist = rt.apexClosestDistM;
      const passed = rt.brakedBeforeEntry && apexDist <= 4.8 && rt.offTrackSec < 0.8 && conesOk;
      const score = Math.max(
        15,
        Math.min(
          100,
          Math.round(
            (rt.brakedBeforeEntry ? 30 : 5) +
              Math.max(0, 35 - apexDist * 6) +
              Math.min(25, exit * 0.35) +
              (conesOk && rt.offTrackSec < 0.5 ? 10 : 0)
          )
        )
      );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : score >= 84
          ? 'oro'
          : score >= 68
            ? 'argento'
            : 'bronzo';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: grade === 'oro' ? 3 : grade === 'argento' ? 2 : grade === 'bronzo' ? 1 : 0,
        score,
        headline: passed
          ? `Curva impostata correttamente · Uscita a ${exit} km/h!`
          : 'Traiettoria larga o frenata tardiva in inserimento',
        physicsExplanation: !rt.brakedBeforeEntry
          ? 'Non hai frenato in rettilineo ai cartelli (150/100/50m) prima della curva: entrare troppo forte satura l’avantreno spingendo l’auto lontano dal cordolo.'
          : apexDist > 4.8
            ? `Sei passato a ${apexDist.toFixed(1)} m dal cordolo interno: anticipa leggermente l’inserimento per toccare l’Apex e allargare il raggio di uscita.`
            : `Ottima gestione dei trasferimenti di carico: frenata dritta ai cartelli, Apex centrato a ${apexDist.toFixed(1)} m a ${rt.apexSpeedKmh ?? '--'} km/h e accelerazione pulita in uscita (${exit} km/h).`,
        metrics: [
          { label: 'Frenata pre-curva', value: rt.brakedBeforeEntry ? 'Sì (ai cartelli)' : 'No / Tardiva', highlight: rt.brakedBeforeEntry ? 'good' : 'bad' },
          { label: 'Distanza Apex', value: `${apexDist.toFixed(1)} m`, highlight: apexDist <= 3.0 ? 'good' : apexDist <= 4.8 ? 'warn' : 'bad' },
          { label: 'Vel. Ingresso / Apex', value: `${entry} / ${rt.apexSpeedKmh ?? '--'} km/h`, highlight: 'neutral' },
          { label: 'Vel. Uscita', value: `${exit} km/h`, highlight: exit >= 55 ? 'good' : 'warn' },
          { label: 'Fuori pista', value: `${rt.offTrackSec.toFixed(1)} s`, highlight: rt.offTrackSec < 0.5 ? 'good' : 'bad' },
        ],
      };
    }

    case 'kamm_circle': {
      const entry = rt.entrySpeedKmh ?? Math.round(rt.maxSpeedKmh);
      const passed = entry >= 55 && rt.kammOverlapSec < 0.35 && rt.offTrackSec < 0.8 && conesOk;
      const score = Math.max(
        15,
        Math.min(
          100,
          Math.round(
            100 - rt.kammOverlapSec * 45 - rt.offTrackSec * 22 - rt.conesHit * 18 - (entry < 55 ? 25 : 0)
          )
        )
      );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : score >= 84
          ? 'oro'
          : score >= 68
            ? 'argento'
            : 'bronzo';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: grade === 'oro' ? 3 : grade === 'argento' ? 2 : grade === 'bronzo' ? 1 : 0,
        score,
        headline: passed
          ? 'Grip gestito dentro il Cerchio di Kamm!'
          : 'Saturazione del Cerchio di Kamm in curva',
        physicsExplanation:
          rt.kammOverlapSec >= 0.35
            ? `Hai frenato forte mentre sterzavi per ${rt.kammOverlapSec.toFixed(1)} s (picco utilizzo gomme ${rt.peakUtilizationPct}%): combinando forza longitudinale e laterale hai superato il limite μ·N perdendo direzionalità.`
            : 'Hai separato efficacemente la frenata a ruote dritte dalla fase di sterzata pura in curva, mantenendo le gomme dentro la zona di aderenza ottimale.',
        metrics: [
          { label: 'Sovrapp. Freno+Sterzo', value: `${rt.kammOverlapSec.toFixed(2)} s`, highlight: rt.kammOverlapSec < 0.25 ? 'good' : 'bad' },
          { label: 'Picco Grip Kamm', value: `${rt.peakUtilizationPct}%`, highlight: rt.peakUtilizationPct <= 95 ? 'good' : 'warn' },
          { label: 'Picco G Laterali', value: `${rt.peakLateralG.toFixed(2)} g`, highlight: 'neutral' },
          { label: 'Vel. Ingresso', value: `${entry} km/h`, highlight: entry >= 55 ? 'good' : 'warn' },
          { label: 'Coni / Fuori pista', value: `${rt.conesHit} / ${rt.offTrackSec.toFixed(1)} s`, highlight: conesOk && rt.offTrackSec < 0.5 ? 'good' : 'bad' },
        ],
      };
    }

    case 'narrow_slalom': {
      const avgKmh = Math.round(rt.maxSpeedKmh * 0.72);
      const passed = rt.conesHit <= 1 && rt.elapsedSec < 26;
      const score = Math.max(
        10,
        Math.min(100, Math.round(100 - rt.conesHit * 28 - Math.max(0, rt.elapsedSec - 13) * 2.5))
      );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : conesOk && score >= 85
          ? 'oro'
          : conesOk
            ? 'argento'
            : 'bronzo';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: grade === 'oro' ? 3 : grade === 'argento' ? 2 : grade === 'bronzo' ? 1 : 0,
        score,
        headline: conesOk
          ? `Slalom netto senza coni abbattuti (${rt.elapsedSec.toFixed(1)} s)!`
          : `Abbattuti ${rt.conesHit} coni durante lo slalom`,
        physicsExplanation: conesOk
          ? `Ottimo controllo degli ingombri laterali e del passo: trasferimenti di carico fluidi fino a ${rt.peakLateralG.toFixed(2)} g senza perdere la linea.`
          : `Hai toccato ${rt.conesHit} coni: nei cambi di direzione rapidi il retrotreno segue una traiettoria più stretta del muso (taglio di passo) e i trasferimenti di carico bruschi allargano la scia.`,
        metrics: [
          { label: 'Coni colpiti', value: `${rt.conesHit}`, highlight: conesOk ? 'good' : 'bad' },
          { label: 'Tempo percorso', value: `${rt.elapsedSec.toFixed(1)} s`, highlight: rt.elapsedSec < 16 ? 'good' : 'neutral' },
          { label: 'Picco velocità', value: `${Math.round(rt.maxSpeedKmh)} km/h`, highlight: avgKmh >= 30 ? 'good' : 'warn' },
          { label: 'Picco G Laterali', value: `${rt.peakLateralG.toFixed(2)} g`, highlight: 'neutral' },
        ],
      };
    }

    case 'slippery_hill_start': {
      const climbedOk = telemetry.posZ <= -37;
      const passed = climbedOk && rt.maxHillRollbackM <= 2.5;
      const slipPct = Math.round(rt.peakSlipRatio * 100);
      const score = !climbedOk
        ? 25
        : Math.max(30, Math.min(100, Math.round(100 - rt.maxHillRollbackM * 12 - Math.max(0, slipPct - 35) * 0.35 - Math.max(0, rt.elapsedSec - 8) * 2)));
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : score >= 82
          ? 'oro'
          : score >= 65
            ? 'argento'
            : 'bronzo';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: grade === 'oro' ? 3 : grade === 'argento' ? 2 : grade === 'bronzo' ? 1 : 0,
        score,
        headline: passed
          ? `Salita al 16,5% superata in ${rt.elapsedSec.toFixed(1)} s!`
          : 'Slittamento eccessivo o arretramento sulla salita',
        physicsExplanation: passed
          ? `Su pendenza 16,5% la gravità scarica l’avantreno e aumenta la componente resistente. Hai dosato la coppia rimanendo entro il limite di aderenza del fondo (slittamento max ${slipPct}%, arretramento ${rt.maxHillRollbackM.toFixed(1)} m).`
          : `Con troppa pressione sul gas le ruote motrici superano il picco di attrito dinamico (slip ${slipPct}%) perdendo capacità di spinta in salita. Prova anche a confrontare FWD, RWD e AWD!`,
        metrics: [
          { label: 'Arretramento max', value: `${rt.maxHillRollbackM.toFixed(1)} m`, highlight: rt.maxHillRollbackM < 0.8 ? 'good' : 'warn' },
          { label: 'Picco slittamento', value: `${slipPct}%`, highlight: slipPct < 45 ? 'good' : 'warn' },
          { label: 'Tempo salita', value: `${rt.elapsedSec.toFixed(1)} s`, highlight: climbedOk ? 'good' : 'bad' },
          { label: 'TCS', value: telemetry.tcsEnabled ? 'ON' : 'OFF', highlight: 'neutral' },
        ],
      };
    }

    case 'moose_test': {
      const entry = rt.entrySpeedKmh ?? Math.round(rt.maxSpeedKmh);
      const fastEnough = entry >= 64;
      const passed = fastEnough && conesOk && rt.maxYawDeg < 55;
      const score = Math.max(
        10,
        Math.min(100, Math.round(100 - rt.conesHit * 26 - (fastEnough ? 0 : 25) - Math.max(0, rt.maxYawDeg - 28) * 1.2))
      );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : entry >= 72 && conesOk
          ? 'oro'
          : 'argento';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: (grade as AcademyGrade) === 'oro' ? 3 : (grade as AcademyGrade) === 'argento' ? 2 : (grade as AcademyGrade) === 'bronzo' ? 1 : 0,
        score,
        headline: passed
          ? `Test dell’Alce superato a ${entry} km/h senza urtare ostacoli!`
          : !fastEnough
            ? `Ingresso troppo lento (${entry} km/h, target ~75 km/h)`
            : 'Ostacolo urtato o sbandata nel rientro',
        physicsExplanation: passed
          ? `Nel doppio cambio di corsia rapido hai trasferito il carico con precisione (${rt.peakLateralG.toFixed(2)} g) mantenendo l’assetto stabile al rientro.`
          : `Nel Test dell’Alce la seconda sterzata genera un violento pendolo sul retrotreno: se entri oltre 70 km/h con sterzate brusche (specie a ESP disattivato), le gomme posteriori saturano e colpisci i coni di rientro.`,
        metrics: [
          { label: 'Vel. Ingresso', value: `${entry} km/h`, highlight: fastEnough ? 'good' : 'warn' },
          { label: 'Coni colpiti', value: `${rt.conesHit}`, highlight: conesOk ? 'good' : 'bad' },
          { label: 'Imbardata max', value: `${Math.round(rt.maxYawDeg)}°`, highlight: rt.maxYawDeg < 35 ? 'good' : 'warn' },
          { label: 'ESP', value: telemetry.espEnabled ? 'ON' : 'OFF', highlight: telemetry.espEnabled ? 'good' : 'warn' },
        ],
      };
    }

    case 'mu_split': {
      const entry = rt.entrySpeedKmh ?? Math.round(rt.maxSpeedKmh);
      const rejoinedLeft = telemetry.posX <= -0.8;
      const passed = entry >= 60 && rejoinedLeft && conesOk && rt.maxYawDeg < 45;
      const score = Math.max(
        15,
        Math.min(100, Math.round(100 - rt.conesHit * 24 - (rejoinedLeft ? 0 : 25) - Math.max(0, rt.maxYawDeg - 18) * 1.4))
      );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : score >= 84
          ? 'oro'
          : score >= 66
            ? 'argento'
            : 'bronzo';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: grade === 'oro' ? 3 : grade === 'argento' ? 2 : grade === 'bronzo' ? 1 : 0,
        score,
        headline: passed
          ? 'Rientro stabile su μ-Split senza sbandata!'
          : 'Imbardata asimmetrica o mancato rientro su asfalto',
        physicsExplanation: passed
          ? `Frenando su asfalto a sinistra e fango/ghiaccio a destra la diversa forza frenante crea una coppia torcente verso sinistra: l’hai compensata con micro-correzioni di sterzo rientrando pulito.`
          : `L’asimmetria di attrito tra lato sinistro (μ alto) e lato destro (μ basso) fa ruotare l’auto verso il lato asciutto se freni di colpo o sterzi bruscamente per rientrare dal bordo scivoloso.`,
        metrics: [
          { label: 'Vel. Ingresso', value: `${entry} km/h`, highlight: entry >= 65 ? 'good' : 'warn' },
          { label: 'Rientro corsia SX', value: rejoinedLeft ? 'Completato' : 'Incompleto', highlight: rejoinedLeft ? 'good' : 'bad' },
          { label: 'Imbardata max', value: `${Math.round(rt.maxYawDeg)}°`, highlight: rt.maxYawDeg < 22 ? 'good' : 'warn' },
          { label: 'Coni colpiti', value: `${rt.conesHit}`, highlight: conesOk ? 'good' : 'bad' },
        ],
      };
    }

    case 'aquaplaning': {
      const entry = rt.entrySpeedKmh ?? Math.round(rt.maxSpeedKmh);
      const calm = rt.abruptHydroInputSec < 0.25;
      const passed = rt.enteredWaterFast && calm && conesOk && rt.offTrackSec < 0.6;
      const score = Math.max(
        15,
        Math.min(100, Math.round(100 - rt.abruptHydroInputSec * 45 - rt.conesHit * 25 - (rt.enteredWaterFast ? 0 : 30)))
      );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : score >= 85
          ? 'oro'
          : score >= 68
            ? 'argento'
            : 'bronzo';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: grade === 'oro' ? 3 : grade === 'argento' ? 2 : grade === 'bronzo' ? 1 : 0,
        score,
        headline: !rt.enteredWaterFast
          ? `Velocità insufficiente (${entry} km/h): entra oltre 95 km/h`
          : passed
            ? `Aquaplaning gestito con sangue freddo (perdita grip ${rt.peakAquaplaningLossPct}%)!`
            : 'Manovra brusca durante il galleggiamento idrodinamico',
        physicsExplanation: !rt.enteredWaterFast
          ? 'L’aquaplaning severo si innesca superando i 90–95 km/h sull’acqua alta: riprova entrando più veloce nella pozza.'
          : calm
            ? `Sopra 90 km/h hai perso fino al ${rt.peakAquaplaningLossPct}% di impronta a terra, ma alzando il gas senza sterzare di colpo hai recuperato aderenza progressivamente.`
            : `Sterzando o frenando bruscamente durante il galleggiamento (perdita ${rt.peakAquaplaningLossPct}%), appena le gomme ritrovano l’asfalto all’uscita provocano uno scarto violento.`,
        metrics: [
          { label: 'Vel. Ingresso acqua', value: `${entry} km/h`, highlight: rt.enteredWaterFast ? 'good' : 'bad' },
          { label: 'Perdita grip Aqua', value: `${rt.peakAquaplaningLossPct}%`, highlight: 'neutral' },
          { label: 'Manovre brusche', value: `${rt.abruptHydroInputSec.toFixed(1)} s`, highlight: calm ? 'good' : 'bad' },
          { label: 'Coni colpiti', value: `${rt.conesHit}`, highlight: conesOk ? 'good' : 'bad' },
        ],
      };
    }

    case 'cold_tires_ice': {
      const entry = rt.entrySpeedKmh ?? Math.round(rt.maxSpeedKmh);
      const dist = rt.brakingDistanceM ?? 99;
      const fl = telemetry.wheels.FL;
      const thermalLabel =
        fl.thermalState === 'cold'
          ? 'Blu / Fredde (fuori finestra)'
          : fl.thermalState === 'optimal'
            ? 'Verdi / Ottimali'
            : 'Calde';
      const reachedSpeed = entry >= 48;
      const passed = reachedSpeed && conesOk && dist <= 72;
      const score = !reachedSpeed
        ? 30
        : Math.max(20, Math.min(100, Math.round(100 - Math.max(0, dist - 28) * 1.15 - rt.conesHit * 20)));
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : dist <= 40 && conesOk
          ? 'oro'
          : dist <= 55
            ? 'argento'
            : 'bronzo';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: grade === 'oro' ? 3 : grade === 'argento' ? 2 : grade === 'bronzo' ? 1 : 0,
        score,
        headline: passed
          ? `Frenata a -4°C completata in ${dist.toFixed(1)} m!`
          : `Spazio molto lungo su pista gelata (${dist.toFixed(1)} m)`,
        physicsExplanation:
          fl.thermalState === 'cold'
            ? `A -4°C questa mescola (${fl.tireTempC}°C) è sotto la sua finestra termica: la gomma vetrificata offre un attrito effettivo μ=${fl.effectiveMu.toFixed(2)} allungando la frenata a ${dist.toFixed(1)} m. Confronta subito con le Gomme Invernali!`
            : `A -4°C le gomme in finestra operativa (μ=${fl.effectiveMu.toFixed(2)}) restano elastiche e fermano il veicolo in soli ${dist.toFixed(1)} m mantenendo la direzionalità.`,
        metrics: [
          { label: 'Spazio arresto', value: `${dist.toFixed(1)} m`, highlight: dist <= 45 ? 'good' : 'warn' },
          { label: 'Stato termico', value: thermalLabel, highlight: fl.thermalState === 'optimal' ? 'good' : 'warn' },
          { label: 'Grip effettivo μ', value: fl.effectiveMu.toFixed(2), highlight: fl.effectiveMu >= 0.2 ? 'good' : 'warn' },
          { label: 'Vel. Ingresso', value: `${entry} km/h`, highlight: reachedSpeed ? 'good' : 'bad' },
        ],
      };
    }

    case 'understeer_recovery': {
      const entry = rt.entrySpeedKmh ?? Math.round(rt.maxSpeedKmh);
      const recovered = rt.throttleLiftedOnUndersteer && rt.steerOpenedOnUndersteer;
      const stayedInside = rt.offTrackSec < 0.8 && conesOk;
      const passed = entry >= 54 && stayedInside && (!rt.understeerDetected || recovered);
      const score = Math.max(
        15,
        Math.min(
          100,
          Math.round(
            (recovered ? 45 : rt.understeerDetected ? 10 : 30) +
              (stayedInside ? 35 : 0) +
              (entry >= 58 ? 20 : 8) -
              rt.conesHit * 20
          )
        )
      );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : recovered && stayedInside && score >= 84
          ? 'oro'
          : 'argento';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: (grade as AcademyGrade) === 'oro' ? 3 : (grade as AcademyGrade) === 'argento' ? 2 : (grade as AcademyGrade) === 'bronzo' ? 1 : 0,
        score,
        headline: passed
          ? 'Sottosterzo recuperato riprendendo aderenza all’avantreno!'
          : 'Sottosterzo non corretto — muso allargato oltre il limite',
        physicsExplanation: recovered
          ? `Quando l’avantreno ha iniziato a scivolare (${Math.round(rt.peakSlipAngleDeg)}° di deriva), hai alleggerito il gas trasferendo peso sulle ruote anteriori e ridotto l’angolo di sterzo per riportarle nella zona di grip.`
          : `In sottosterzo mantenere il volante tutto girato e il gas premuto spinge le gomme anteriori ancora più oltre l’angolo di picco, riducendo l’attrito laterale e portando l’auto fuori curva.`,
        metrics: [
          { label: 'Rilascio gas', value: rt.throttleLiftedOnUndersteer ? 'Rilevato ✓' : 'No', highlight: rt.throttleLiftedOnUndersteer ? 'good' : 'warn' },
          { label: 'Apertura sterzo', value: rt.steerOpenedOnUndersteer ? 'Rilevata ✓' : 'No', highlight: rt.steerOpenedOnUndersteer ? 'good' : 'warn' },
          { label: 'Vel. Ingresso', value: `${entry} km/h`, highlight: entry >= 58 ? 'good' : 'warn' },
          { label: 'Coni / Fuori pista', value: `${rt.conesHit} / ${rt.offTrackSec.toFixed(1)} s`, highlight: stayedInside ? 'good' : 'bad' },
        ],
      };
    }

    case 'oversteer_kickplate': {
      const triggered = rt.kickplateTriggered;
      const noPendulum = rt.pendulumSnapCount <= 1;
      const passed = triggered && rt.countersteerDetected && conesOk && noPendulum && rt.maxYawDeg < 68;
      const score = !triggered
        ? 25
        : Math.max(
            15,
            Math.min(
              100,
              Math.round(
                (rt.countersteerDetected ? 50 : 10) +
                  (noPendulum ? 30 : 10) +
                  (conesOk ? 20 : 0) -
                  rt.pendulumSnapCount * 14
              )
            )
          );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : rt.pendulumSnapCount === 0 && score >= 85
          ? 'oro'
          : 'argento';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: (grade as AcademyGrade) === 'oro' ? 3 : (grade as AcademyGrade) === 'argento' ? 2 : (grade as AcademyGrade) === 'bronzo' ? 1 : 0,
        score,
        headline: !triggered
          ? 'Passa sulla piastra ad almeno 48 km/h per attivare la sbandata'
          : passed
            ? 'Controsterzo preciso e riallineamento senza effetto pendolo!'
            : 'Effetto pendolo o ritardo nel controsterzo',
        physicsExplanation: !triggered
          ? 'La piastra di sbandamento richiede almeno 45–50 km/h per generare lo scarto laterale sul retrotreno.'
          : passed
            ? `Hai reagito in ${rt.countersteerDelaySec?.toFixed(2) ?? '--'} s sterzando nella direzione della sbandata (${Math.round(rt.maxYawDeg)}° max) e hai riallineato prima dell’innesco del pendolo opposto.`
            : `Hai innescato ${rt.pendulumSnapCount} oscillazioni a pendolo o non hai riallineato in tempo: ricorda di raddrizzare il volante un istante prima che la coda torni dritta.`,
        metrics: [
          { label: 'Controsterzo', value: rt.countersteerDetected ? `Sì (${rt.countersteerDelaySec?.toFixed(2) ?? '--'} s)` : 'Tardivo / No', highlight: rt.countersteerDetected ? 'good' : 'bad' },
          { label: 'Effetti pendolo', value: `${rt.pendulumSnapCount}`, highlight: rt.pendulumSnapCount === 0 ? 'good' : 'bad' },
          { label: 'Angolo max', value: `${Math.round(rt.maxYawDeg)}°`, highlight: rt.maxYawDeg < 45 ? 'good' : 'warn' },
          { label: 'Coni colpiti', value: `${rt.conesHit}`, highlight: conesOk ? 'good' : 'bad' },
        ],
      };
    }

    case 'circular_skidpad': {
      const driftSec = Number(rt.bestDriftStreakSec.toFixed(1));
      const passed = driftSec >= 3.5 && conesOk && rt.spinOutCount === 0;
      const score = Math.max(
        10,
        Math.min(100, Math.round(driftSec * 15 + (conesOk ? 15 : 0) - rt.spinOutCount * 22))
      );
      const grade: AcademyGrade = !passed
        ? 'riprova'
        : driftSec >= 5.5 && conesOk
          ? 'oro'
          : driftSec >= 4.0
            ? 'argento'
            : 'bronzo';

      return {
        lessonId: rt.lessonId,
        grade,
        passed,
        stars: grade === 'oro' ? 3 : grade === 'argento' ? 2 : grade === 'bronzo' ? 1 : 0,
        score,
        headline: passed
          ? `Derapata controllata mantenuta per ${driftSec.toFixed(1)} s sullo Skidpad!`
          : `Derapata insufficiente (${driftSec.toFixed(1)} s) o testacoda`,
        physicsExplanation: passed
          ? `Equilibrio perfetto tra coppia motrice sul retrotreno e controsterzo continuo: hai sostenuto fino a ${Math.round(rt.peakSlipAngleDeg)}° di angolo di deriva mantenendo la traiettoria circolare.`
          : `Per sostenere una derapata continua sullo Skidpad usa marcia bassa (1ª/2ª) con ESP/TCS disattivati: appena il posteriore scivola, dosa il gas a metà invece di tenere il pedale inchiodato e guida il raggio col controsterzo.`,
        metrics: [
          { label: 'Derapata continua', value: `${driftSec.toFixed(1)} s`, highlight: driftSec >= 4.0 ? 'good' : 'warn' },
          { label: 'Deriva max', value: `${Math.round(rt.peakSlipAngleDeg)}°`, highlight: 'neutral' },
          { label: 'Testacoda', value: `${rt.spinOutCount}`, highlight: rt.spinOutCount === 0 ? 'good' : 'bad' },
          { label: 'Coni colpiti', value: `${rt.conesHit}`, highlight: conesOk ? 'good' : 'bad' },
        ],
      };
    }
  }
}
