import { CUSTOM_VEHICLE_JSON_SCHEMA } from '../physics/customVehicleStorage';

export const VEHICLE_AI_EXAMPLE_JSON = JSON.stringify(
  {
    schema: CUSTOM_VEHICLE_JSON_SCHEMA,
    name: 'Fiat Panda 4x4 1986',
    exportedAt: 1700000000000,
    setup: {
      presetId: 'custom',
      bodyType: 'utilitaria',
      customName: 'Fiat Panda 4x4 1986',
      axleCount: 2,
      engineType: 'petrol',
      cylinders: 4,
      gearCount: 5,
      powerHp: 50,
      enginePosition: 'front',
      drivetrain: 'AWD',
      differentialType: 'locked',
      tankCapacityL: 35,
      batteryCapacityKwh: 40,
      infiniteFuel: false,
      tireCompound: 'offroad',
      tireWidth: 'narrow',
      massKg: 790,
      payloadKg: 0,
      chassisMassOffsetKg: -340,
      finalDriveMult: 1.25,
      shiftMode: 'standard',
      aeroLevel: 'none',
      dimensions: {
        trackWidthM: 1.26,
        bodyHeightScale: 1.06,
        wheelbaseM: 2.16,
        groundClearanceM: 0.19,
        wheelDiameterM: 0.56,
        tireProfilePct: 70,
        tireSectionWidthMm: 145,
      },
      bodyShape: {
        bodyVariant: 'standard',
        hoodWidthRatio: 0.94,
        hoodHeightM: 0.28,
        hoodLengthM: 0.86,
        cabinWidthRatio: 0.96,
        cabinHeightM: 0.72,
        cabinLengthM: 1.62,
        rearWidthRatio: 0.96,
        rearHeightM: 0.64,
        rearLengthM: 0.44,
        windshieldRake: 0.35,
        paintColor: '#2f6b4f',
      },
      suspension: {
        rideHeightM: 0.46,
        springStiffnessMult: 0.78,
        damperMult: 0.82,
        antiRollBarMult: 0.62,
      },
      brakes: {
        brakeType: 'steel',
        discDiameterMm: 227,
        brakeBiasFront: 0.68,
        autoBias: true,
        engineBrakingMult: 1.15,
      },
      aids: {
        abs: 'off',
        tcs: 'off',
        esp: 'off',
      },
    },
  },
  null,
  2
);

export const TRACK_AI_EXAMPLE_JSON = JSON.stringify(
  {
    schema: 'vdl-track-v2',
    id: 'ai_track_esempio',
    name: 'Ovale Collinare Veloce',
    updatedAt: 1700000000000,
    roadWidthM: 13,
    biome: 'green_plains',
    terrainProfile: 'rolling_hills',
    terrainSeed: 7,
    barrierMode: 'circuit',
    blocks: [
      {
        id: 'b1',
        type: 'start',
        entryX: 0,
        entryY: 0,
        entryZ: 0,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: false,
        isStart: true,
      },
      {
        id: 'b2',
        type: 'straight_long',
        entryX: 0,
        entryY: 0,
        entryZ: -20,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: false,
      },
      {
        id: 'b3',
        type: 'curve_wide',
        entryX: 0,
        entryY: 0,
        entryZ: -60,
        entryYawRad: 0,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
      {
        id: 'b4',
        type: 'curve_wide',
        entryX: 32,
        entryY: 0,
        entryZ: -92,
        entryYawRad: -1.570796,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
      {
        id: 'b5',
        type: 'straight_long',
        entryX: 64,
        entryY: 0,
        entryZ: -60,
        entryYawRad: 3.141593,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: false,
      },
      {
        id: 'b6',
        type: 'straight',
        entryX: 64,
        entryY: 0,
        entryZ: -20,
        entryYawRad: 3.141593,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: false,
      },
      {
        id: 'b7',
        type: 'curve_wide',
        entryX: 64,
        entryY: 0,
        entryZ: 0,
        entryYawRad: 3.141593,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
      {
        id: 'b8',
        type: 'curve_wide',
        entryX: 32,
        entryY: 0,
        entryZ: 32,
        entryYawRad: 1.570796,
        mirror: false,
        roadWidthM: 13,
        entryWidthM: 13,
        surfaceType: 'dry_asphalt',
        surfaceLevel: 2,
        hasCurbs: true,
      },
    ],
    scenery: [
      {
        id: 'sc1',
        type: 'grandstand',
        x: -22,
        z: -10,
        yawRad: 1.570796,
        scale: 1.1,
      },
      {
        id: 'sc2',
        type: 'pine_grove',
        x: 32,
        z: -30,
        yawRad: 0.4,
        scale: 1.2,
      },
    ],
  },
  null,
  2
);

export const VEHICLE_PROMPT_EXAMPLES = [
  'Fiat Panda 4x4 1986',
  'Porsche 911 GT3 (992) 2022',
  'Lancia Delta HF Integrale Evoluzione 1992',
  'Tesla Model 3 Performance 2024',
  'Ferrari F40 1987',
];

export const TRACK_PROMPT_EXAMPLES = [
  'Replica semplificata circuito di Monza F1',
  'Pista inventata di montagna con saliscendi e tornanti',
  'Circuito costiero veloce con curvone sopraelevato',
  'Prova speciale rally sterrata tra i boschi alpini',
];

export function buildVehicleAiPrompt(modelQuery: string): string {
  const target = modelQuery.trim() || '[SCRIVI QUI MARCA, MODELLO, ANNO E MOTORE]';
  return `Sei un ingegnere automobilistico esperto di dinamica dei veicoli.
Voglio importare nel mio simulatore 3D "Laboratorio Dinamica Veicolo" il veicolo reale:

>>> ${target} <<<

COMPITO:
1. Fai una ricerca tecnica accurata dei dati reali di questo modello (potenza massima in CV, tipo di motore e cilindri, limitatore giri, trazione, differenziale, massa a vuoto in kg, passo, carreggiata, luce a terra, misura gomme reale, proporzioni carrozzeria cofano/abitacolo/coda, impianto frenante, tipo di sospensioni, carico aerodinamico, aiuti elettronici ABS/TCS/ESP effettivi dell'epoca).
2. Calibra i parametri affinché nel simulatore il veicolo rispecchi fedelmente peso, dimensioni, accelerazione, velocità massima e comportamento dinamico reali.
3. Restituisci ESCLUSIVAMENTE un oggetto JSON valido (pronto da salvare come file .json e importare direttamente nell'Officina), senza testo extra prima o dopo il JSON.

REGOLE RIGIDE DI SCHEMA E INTERVALLI (NON USARE ALTRI VALORI!):
- schema: sempre "${CUSTOM_VEHICLE_JSON_SCHEMA}"
- name: stringa max 60 caratteri (es. "Porsche 911 GT3 2022")
- setup.presetId: sempre "custom"
- setup.bodyType: "sportiva" | "utilitaria" | "suv" | "furgone" | "camion"
- setup.axleCount: 2 | 3 | 4
- setup.engineType: "petrol" | "petrol_turbo" | "diesel" | "diesel_na" | "electric"
- setup.cylinders: 2 | 3 | 4 | 6 | 8 | 12
- setup.gearCount: 1 (obbligatorio se elettrico) | 4 | 5 | 6 | 7 | 8 (motori termici)
- setup.powerHp: numero 6..1150
- setup.enginePosition: "front" | "mid" | "rear"
- setup.drivetrain: "FWD" | "RWD" | "AWD"
- setup.differentialType: "open" | "lsd" | "locked"
- setup.tankCapacityL: numero 12..250 (litri serbatoio termico)
- setup.batteryCapacityKwh: numero 4..130 (kWh se elettrico)
- setup.infiniteFuel: boolean (false)
- setup.tireCompound: "slick" | "street" | "offroad" | "winter"
- setup.tireWidth: "narrow" (<=200mm) | "medium" (201..254mm) | "wide" (>=255mm)
- setup.payloadKg: numero 0..3500
- setup.chassisMassOffsetKg: numero -900..3000 (offset massa telaio per avvicinare la massa totale calcolata alla massa reale a vuoto)
- setup.finalDriveMult: opzionale numero 0.45..2.2 (>1 rapporti più corti, <1 più lunghi)
- setup.redlineRpmOverride: opzionale numero 3000..22000 (solo se diverso dallo standard)
- setup.topSpeedCapKmh: opzionale numero 15..450 (solo se autolimitata)
- setup.turboLagMult: opzionale numero 0.5..3.0 (solo turbo)
- setup.shiftMode: "eco" | "standard" | "sport" | "manual"
- setup.aeroLevel: "none" | "medium" | "high" | "extreme" | "formula"
- setup.dimensions:
  - trackWidthM: 1.12..2.25
  - bodyHeightScale: 0.65..1.95
  - wheelbaseM: 1.65..5.20
  - groundClearanceM: 0.015..0.50
  - wheelDiameterM: 0.38..1.15 (diametro totale ruota gomma compresa!)
  - tireProfilePct: 22..75
  - tireSectionWidthMm: 125..425
- setup.bodyShape:
  - bodyVariant: "standard" | "formula" | "prototype" | "monovolume" | "camper_van"
  - bodyArchetype: opzionale (se omesso viene rilevato automaticamente) — uno tra "bubble_classic" | "hatchback" | "sedan_fastback" | "suv_crossover" | "multipla_mpv" | "coupe_gt" | "micro_pod" | "van_camper" | "truck_cab" | "formula_cigar" | "formula_wing" | "lemans_prototype"
  - hoodWidthRatio: 0.35..1.08
  - hoodHeightM: 0.00..0.95 (0 per frontale piatto furgone/camion)
  - hoodLengthM: 0.00..1.85
  - cabinWidthRatio: 0.38..1.08
  - cabinHeightM: 0.32..1.45
  - cabinLengthM: 1.00..3.60
  - rearWidthRatio: 0.38..1.08
  - rearHeightM: 0.14..1.45
  - rearLengthM: 0.15..3.60
  - windshieldRake: 0.05..1.00 (0.1 piatto, 0.9 molto inclinato sportivo)
  - paintColor: colore esadecimale "#RRGGBB"
- setup.suspension:
  - rideHeightM: 0.22..0.78
  - springStiffnessMult: 0.55..2.60
  - damperMult: 0.55..2.40
  - antiRollBarMult: 0.30..2.60
  - antiRollBarFrontMult: opzionale 0.30..2.60 (più alta = più sottosterzo)
  - antiRollBarRearMult: opzionale 0.30..2.60 (più alta = più inserimento/sovrasterzo)
- setup.brakes:
  - brakeType: "steel" | "vented_sport" | "carbon_ceramic" | "air_heavy"
  - discDiameterMm: 220..440
  - brakeBiasFront: 0.46..0.78
  - autoBias: boolean
  - engineBrakingMult: 0.5..1.6
- setup.aids (accetta anche booleani legacy true="full", false="off"):
  - abs: "off" | "sport" | "full"
  - tcs: "off" | "sport" | "full"
  - esp: "off" | "sport" | "full"

ESEMPIO ESATTO VALIDO DA SEGUIRE COME STRUTTURA:
${VEHICLE_AI_EXAMPLE_JSON}`;
}

export function buildTrackAiPrompt(trackQuery: string): string {
  const target = trackQuery.trim() || '[DESCRIVI QUI LA PISTA O IL CIRCUITO DESIDERATO]';
  return `Sei un progettista di circuiti esperto di geometria stradale 3D.
Voglio creare una pista per il mio simulatore 3D "Laboratorio Dinamica Veicolo" partendo da questa richiesta:

>>> ${target} <<<

COMPITO:
1. Scegli il bioma, il profilo del terreno (pianura, colline, vallate o montagne), la larghezza strada e lo stile di barriere più adatti.
2. Costruisci una sequenza continua e geometricamente coerente di blocchi pista che parta da (entryX: 0, entryY: 0, entryZ: 0, entryYawRad: 0) con un blocco "start" (isStart: true).
3. Se la pista è un circuito chiuso, calcola attentamente le coordinate finali (entryX, entryY, entryZ, entryYawRad) di ogni blocco successivo affinché i pezzi si tocchino perfettamente senza buchi o salti.
   Convenzione assi 3D (sistema destrogiro):
   - yawRad = 0 punta a Nord (-Z). Avanti = (-sin(yaw), -cos(yaw)). Destra = (cos(yaw), -sin(yaw)).
   - Per una curva con mirror=false (gira a DESTRA): exitYaw = entryYaw - angoloRad.
   - Per una curva con mirror=true (gira a SINISTRA): exitYaw = entryYaw + angoloRad.
   - Centro arco curva a raggio R:
     - DESTRA: ex = x + R*cos(yaw) - R*cos(yaw-a), ez = z - R*sin(yaw) + R*sin(yaw-a)
     - SINISTRA: ex = x - R*cos(yaw) + R*cos(yaw+a), ez = z + R*sin(yaw) - R*sin(yaw+a)
   - Puoi anche usare blocchi "connector" (Hermite spline fluida) per chiudere l'anello o creare tratti sinuosi.
4. Aggiungi oggetti scenografici fuori dalla carreggiata (alberi, tribune, box, laghi, montagne) evitando di sovrapporli alla strada.
5. Restituisci ESCLUSIVAMENTE un oggetto JSON valido (pronto da salvare come file .json e importare direttamente nell'Editor Piste), senza testo extra prima o dopo il JSON.

REGOLE RIGIDE DI SCHEMA E VALORI AMMESSI:
- schema: sempre "vdl-track-v2"
- id: stringa univoca (es. "ai_monza_v1")
- name: stringa max 48 caratteri
- roadWidthM: 8 | 13 | 18
- biome: "green_plains" | "alpine_valley" | "lake_river" | "coastal_island"
- terrainProfile: "flat" | "rolling_hills" | "valleys_bumps" | "mountainous"
- terrainSeed: intero 1..100
- barrierMode: "circuit" (cordoli + muretto continuo) | "road" (guardrail solo curve/rampe)
- blocks[].type (USA SOLO QUESTI NOMI):
  - Rettilinei: "start" (20m), "straight_short" (10m), "straight" (20m), "straight_long" (40m)
  - Curve (mirror: false=DX, true=SX):
    "curve_30" (30°, R=36m), "curve_45" (45°, R=28m), "curve_tight" (90°, R=16m),
    "curve_wide" (90°, R=32m), "curve_mega" (90°, R=55m), "curve_banked" (90°, R=32m, 12° banking),
    "hairpin" (180°, R=14m), "chicane_s" (avanti 36m, shift ±11m)
  - Altimetria / Saliscendi:
    "ramp_gentle" (+2m/20m), "ramp_steep" (+4m/20m), "ramp_long" (+6m/40m),
    "ramp_down_gentle" (-2m/20m), "ramp_down_steep" (-4m/20m), "ramp_down_long" (-6m/40m), "bump" (20m)
  - Spline libera: "connector" (richiede connector: { endLocalX, endLocalY, endLocalZ, endYawDeltaRad, handleInM, handleOutM })
- blocks[].entryY: numero tra -32 e 84 (quota metri)
- blocks[].roadWidthM e entryWidthM: 8 | 13 | 18
- blocks[].surfaceType: "dry_asphalt" | "wet_asphalt" | "dirt_mud" | "gravel" | "snow_ice" | "grass"
- blocks[].surfaceLevel: 1 | 2 | 3 (1=grip basso/scivoloso, 2=standard, 3=alto/perfetto)
- blocks[].hasCurbs: boolean
- blocks[].isStart: true sul primo blocco di partenza
- blocks[].barrierOverride (opzionale): "auto" | "circuit" | "road" | "on" | "off"
- blocks[].streetName (opzionale): nome curva/settore
- scenery[].type (USA SOLO QUESTI NOMI):
  "tree_single", "pine_grove", "rock_boulder", "cottage", "pit_garage", "grandstand",
  "streetlamp", "hill_gentle", "mountain_rock", "lake_pond", "river_segment", "city_building"
- scenery[].scale: numero (alberi/edifici ~0.8..1.8, colline/montagne 1.0..5.0)

ESEMPIO ESATTO VALIDO (ANELLO CHIUSO CON QUOTE PERFETTE):
${TRACK_AI_EXAMPLE_JSON}`;
}
