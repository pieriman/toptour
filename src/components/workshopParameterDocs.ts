export interface WorkshopParamDoc {
  title: string;
  what: string;
  effect: string;
  example: string;
}

export type WorkshopParamDocKey =
  | 'body_template'
  | 'body_variant'
  | 'body_archetype'
  | 'paint_color'
  | 'axle_count'
  | 'track_width'
  | 'wheelbase'
  | 'body_height'
  | 'ground_clearance'
  | 'body_sculpt'
  | 'hood_length'
  | 'cabin_height'
  | 'rear_length'
  | 'windshield_rake'
  | 'payload_kg'
  | 'tire_compound'
  | 'tire_width_mm'
  | 'tire_profile_pct'
  | 'wheel_diameter'
  | 'engine_type'
  | 'cylinders'
  | 'power_hp'
  | 'engine_position'
  | 'drivetrain'
  | 'differential'
  | 'shift_mode'
  | 'energy_capacity'
  | 'brake_type'
  | 'brake_disc_mm'
  | 'brake_auto_bias'
  | 'brake_bias'
  | 'engine_braking'
  | 'ride_height'
  | 'spring_stiffness'
  | 'dampers'
  | 'antiroll_bar'
  | 'aero_level'
  | 'aid_abs'
  | 'aid_tcs'
  | 'aid_esp';

export const PARAMETER_HELP: Record<WorkshopParamDocKey, WorkshopParamDoc> = {
  body_template: {
    title: 'Architettura Base Telaio',
    what: 'Imposta la famiglia strutturale del veicolo (telaio, CX base, sezione frontale e massa di partenza).',
    effect: '+ verso Camion: telaio più robusto, massa superiore e sezione frontale ampia. − verso Sportiva: baricentro basso e resistenza aerodinamica ridotta.',
    example: 'Utilitaria ~1.120 kg · Sportiva ~1.410 kg · Autocarro 6×2 6.500 kg.',
  },
  body_variant: {
    title: 'Silhouette & Scocca 3D',
    what: 'Definisce il design aerodinamico esterno e la massa della scocca (monoscocca Formula aperta, Prototipo LMP, Monovolume o Camper mansardato).',
    effect: 'Formula / Prototipo riducono drasticamente peso telaio e sezione frontale; Monovolume e Camper aumentano abitabilità e superficie laterale al vento.',
    example: 'Formula 1 GP usa monoscocca aperta; Multipla usa muso a doppio gradino.',
  },
  body_archetype: {
    title: 'Archetipo Carrozzeria (12 sagome scolpite)',
    what: 'Sceglie la forma 3D scolpita del veicolo usata dagli stili Plastica Opaca e Hot Wheels (da Bolla Classica e Microcar Pod fino a Camion Dakar, F1 Sigaro, F1/Formula E e Le Mans Hypercar).',
    effect: 'Pura estetica parametrica 3D: ogni sagoma si adatta automaticamente a passo, carreggiata, altezza, luce da terra, numero di assi, ruote e colore. "Auto" rileva la sagoma migliore dal preset.',
    example: 'Lo stile Minimal continua sempre a usare la scocca originale semplificata come backup.',
  },
  paint_color: {
    title: 'Colore Vernice Carrozzeria',
    what: 'Tinta della livrea applicata alla scocca 3D in Officina, nello Showroom Garage e in pista.',
    effect: 'Puro impatto visivo e personalizzazione estetica: non altera massa, Cx aerodinamico né firma meccanica del setup.',
    example: 'Rosso Corsa per F1/GT, Giallo Dakar o Bianco lavoro per furgoni e camper.',
  },
  axle_count: {
    title: 'Configurazione Assi (4 / 6 / 8 Ruote)',
    what: 'Numero di assi poggiati a terra: 2 assi (auto), 3 assi (tandem posteriore 6×2) o 4 assi 8×4 (doppio sterzo anteriore).',
    effect: '+ assi: migliore distribuzione del carico su asfalto e fango, minore sprofondamento e stabilità con carichi pesanti. − assi: agilità superiore e minore attrito.',
    example: 'Auto stradali 2 assi · Camion 6×2 3 assi · Camion cava 8×4 4 assi.',
  },
  track_width: {
    title: 'Carreggiata (Larghezza Assi)',
    what: 'Distanza laterale tra il centro della ruota sinistra e quello della ruota destra sullo stesso asse.',
    effect: '+ larga: aumenta il Static Stability Factor (SSF), riduce il rollio e previene il ribaltamento. − stretta: ingresso più stretto ma baricentro relativo più alto.',
    example: 'Minicar Ami 1.21 m · Berlina 1.56 m · Formula 1 GP 1.98 m · Dakar 2.15 m.',
  },
  wheelbase: {
    title: 'Passo (Interasse Ant–Post)',
    what: 'Distanza longitudinale tra il mozzo anteriore e l’asse posteriore.',
    effect: '+ lungo: grande stabilità direzionale ad alta velocità e meno beccheggio in frenata. − corto: inserimento fulmineo nello stretto ma reazioni più nervose.',
    example: 'Minicar EV 1.73 m · Utilitaria 2.57 m · Formula 1 3.60 m · Camion 4.40 m.',
  },
  body_height: {
    title: 'Altezza Carrozzeria',
    what: 'Scala verticale complessiva della scocca e del volume superiore sopra il pianale.',
    effect: '+ alta: innalza baricentro (CoG), aumenta l’area frontale (Cx·A) e l’effetto vela con vento laterale. − bassa: vettura incollata e aerodinamica.',
    example: 'Formula 1 0.72× · Berlina 1.00× · Camper 1.72× · Camion 1.86×.',
  },
  ground_clearance: {
    title: 'Luce da Terra (Altezza Fondo)',
    what: 'Distanza fisica minima tra il fondo piatto del veicolo e la superficie stradale.',
    effect: '+ alta: permette di superare cordoli alti, dossi e sterrati senza toccare il fondo, ma alza il CoG. − bassa: abbassa il baricentro e sigilla l’effetto suolo.',
    example: 'Formula 1 2 cm · Sportiva 10.5 cm · SUV 21 cm · Camion Dakar 45 cm.',
  },
  body_sculpt: {
    title: 'Scultura Volumi (Cofano / Cabina / Coda / Parabrezza)',
    what: 'Modella dal vivo le proporzioni 3D e i volumi di cofano, abitacolo, vano posteriore e inclinazione del vetro anteriore.',
    effect: 'Allungare o alzare i volumi aggiorna in tempo reale massa della carrozzeria, sezione frontale e sensibilità al vento trasversale.',
    example: 'Camion a muso piatto (cofano 0.0 m) vs GT V12 (cofano lungo 1.56 m).',
  },
  hood_length: {
    title: 'Lunghezza Cofano Anteriore (m)',
    what: 'Estensione del muso davanti al parabrezza (0.00 m equivale a muso piatto da camion/van avanzato).',
    effect: '+ lungo: sposta massa strutturale verso l’avantreno e allunga lo sbalzo anteriore. 0.00 m: elimina il cofano trasformando il frontale in cabina avanzata.',
    example: 'Camion 6×2: 0.00 m · Furgone Ducato: 0.36 m · GT/Ammiraglia: 1.58 m.',
  },
  cabin_height: {
    title: 'Altezza Cabina / Abitacolo (m)',
    what: 'Altezza del padiglione abitacolo sopra la linea di cintura della carrozzeria.',
    effect: '+ alta: aumenta visibilità, altezza totale, resistenza aerodinamica frontale e centro di gravità (CoG). − bassa: riduce drag Cx·A e rollio in curva.',
    example: 'Hypercar LMH: 0.42 m · Berlina: 0.60 m · Camper / Camion: 1.32–1.40 m.',
  },
  rear_length: {
    title: 'Lunghezza Coda / Vano Posteriore (m)',
    what: 'Estensione della sezione posteriore dietro ai montanti della cabina (baule sportivo o cassone cargo).',
    effect: '+ lunga: sposta peso verso il retrotreno, aumenta il volume laterale al vento e trasforma la silhouette da compatta a furgone o autocarro.',
    example: 'City Car / Ami: 0.30–0.44 m · Coupé: 0.96 m · Camion 6×2: 3.35 m.',
  },
  windshield_rake: {
    title: 'Inclinazione Parabrezza (%)',
    what: 'Angolo aerodinamico del montante anteriore: da 5% quasi verticale (bus/camion) a 100% molto inclinato (supercar).',
    effect: '+ inclinato: taglia meglio l’aria riducendo il coefficiente di penetrazione Cx e abbassando i consumi ad alta velocità. − inclinato: frontale a muro tipo furgone.',
    example: 'Camion 8% · Camper 24% · SUV 48% · GT/Hypercar 86–92%.',
  },
  payload_kg: {
    title: 'Carico Extra / Zavorra Posteriore',
    what: 'Massa aggiuntiva caricata nel vano posteriore o sul pianale (merci, passeggeri o zavorre di test).',
    effect: '+ kg: allunga gli spazi di frenata, sposta peso sul retrotreno e comprime le sospensioni posteriori. 0 kg: massima reattività e accelerazione.',
    example: 'Viaggio a pieno carico +350 kg · Autocarro carico +2.500 kg.',
  },
  tire_compound: {
    title: 'Mescola Pneumatici & Finestra Termica',
    what: 'Chimica della gomma e disegno del battistrada, ognuno ottimizzato per una specifica temperatura (°C) e superficie.',
    effect: 'Slick: grip estremo su asciutto caldo (65–100°C), scivolosa su bagnato/ghiaccio. Invernali: mescola morbida a freddo (-15..20°C) con lamelle da neve.',
    example: 'Slick F1 µ ≈ 1.48 su asciutto · Invernale quasi 2× grip di una estiva su ghiaccio.',
  },
  tire_width_mm: {
    title: 'Larghezza Impronta (mm)',
    what: 'Sezione nominale del battistrada a contatto con il suolo, da pneumatici stretti da citycar a posteriori Formula 1.',
    effect: '+ larga: più gomma a terra sull’asciutto e maggior trazione, ma anticipa l’aquaplaning su pozzanghere profonde e frena sul fango. − stretta: taglia meglio acqua e neve.',
    example: 'Ami 155 mm · Berlina 225 mm · Sportiva 275 mm · F1 ‘80–‘20 345–385 mm.',
  },
  tire_profile_pct: {
    title: 'Spalla / Profilo Pneumatico (%)',
    what: 'Rapporto percentuale tra l’altezza del fianco in gomma e la larghezza del battistrada (es. 245/40).',
    effect: '+ bassa (/25–/35): deriva minima e risposta sterzo immediata in pista. + alta (/60–/70): assorbe urti, cordoli e buche rendendo il limite più progressivo.',
    example: 'Formula 1 /26 · Berlina /45 · Furgone/Camper /65 · Dakar /62.',
  },
  wheel_diameter: {
    title: 'Diametro Totale Ruota (m)',
    what: 'Altezza esterna complessiva della ruota completa (cerchio + spalla), che influenza rapporto finale e impronta.',
    effect: '+ grande: supera meglio ostacoli, allunga il rapporto di trasmissione e riduce il rotolamento su sterrato. − piccola: accelera più rapidamente ed è più leggera.',
    example: 'Minicar Ami 0.48 m · Sportiva 0.68 m · Camion 0.94 m · Dakar 1.05 m.',
  },
  engine_type: {
    title: 'Tipologia Motore / Propulsione',
    what: 'Architettura termica o elettrica che determina curva di coppia, regime massimo, suono, ritardo turbo e consumi.',
    effect: 'Elettrico: coppia istantanea da 0 giri e frenata rigenerativa. Benzina Turbo: forte spinta ai medi dopo lo spool. Diesel: coppia enorme ai bassi regimi.',
    example: 'EV monomarcia 18.500 rpm vs Benzina aspirato vs Turbo F1.',
  },
  cylinders: {
    title: 'Frazionamento Cilindri (3 / 4 / 6 / 8 / 12)',
    what: 'Numero di cilindri nei motori termici: cambia massa sul gruppo motore, prontezza a salire di giri e consumi.',
    effect: '+ cilindri: massa superiore, suono più pieno e maggior fabbisogno di carburante. − cilindri: anteriore più leggero e risposta agile.',
    example: 'City Car 3 Cil. · Rally 4 Cil. · F1 Moderna V6 · F1 Storica V10/V12.',
  },
  power_hp: {
    title: 'Potenza Massima Motore (CV / kW)',
    what: 'Picco di potenza erogabile dal propulsore, da quadriciclo urbano 8 CV fino a Formula 1 oltre 1.020 CV.',
    effect: '+ CV: ripresa e velocità massima superiori (se le gomme riescono a scaricarli a terra). − CV: guida dolce e massima autonomia.',
    example: 'Ami 8 CV · Utilitaria 100 CV · GT3 560 CV · F1 1.020 CV.',
  },
  engine_position: {
    title: 'Posizione Gruppo Motore',
    what: 'Collocazione longitudinale della massa motore (Anteriore, Centrale dietro ai sedili, Posteriore a sbalzo).',
    effect: 'Anteriore (58/42): grande stabilità e direzionalità. Centrale (47/53): inerzia polare minima e agilità nei cambi direzione. Posteriore (39/61): super trazione in partenza ma attenzione al sovrasterzo in rilascio.',
    example: 'Berlina Anteriore · Formula 1 / LMH Centrale · F1 ’50 Anteriore.',
  },
  drivetrain: {
    title: 'Trazione (FWD / RWD / AWD)',
    what: 'Quali assi ricevono coppia dal cambio: Anteriore (FWD), Posteriore (RWD) o Integrale 4×4 (AWD).',
    effect: 'FWD: sicura e intuitiva su pioggia/neve, tende al sottosterzo al limite. RWD: sterzo pulito e guida sportiva, tende al sovrasterzo col gas. AWD: trazione massima su ogni fondo.',
    example: 'Utilitaria FWD · Formula 1 / Coupé RWD · LMH / FE Gen3 Evo / Dakar AWD.',
  },
  differential: {
    title: 'Differenziale (Aperto / LSD / Bloccato)',
    what: 'Gestisce la differenza di velocità e coppia tra ruota interna ed esterna sullo stesso asse in curva.',
    effect: 'Aperto: confortevole ma spreca potenza se una ruota slitta. LSD: trasferisce coppia alla ruota con più grip in uscita curva. Bloccato 100%: inarrestabile nel fango ma duro da far girare su asfalto.',
    example: 'Berlina Aperto · GT/F1 LSD Autobloccante · Dakar 4×4 Bloccato 100%.',
  },
  shift_mode: {
    title: 'Logica Cambio Automatico (Eco / Standard / Sport)',
    what: 'Regola la mappa di cambiata automatica: soglia di passaggio al rapporto superiore, sensibilità al gas e scalata.',
    effect: 'Eco: cambia presto (2.400–2.800 rpm benzina, 1.800–2.100 rpm diesel) riducendo consumi e rumorosità. Standard: progressione stradale fluida e scalata sotto ~1.750 rpm. Sport: allunga fino al ~92% del limitatore e scala prima per massima ripresa.',
    example: 'Utilitaria Standard passa 2ª→3ª attorno a 58–65 km/h; in Sport tira vicino alla zona rossa.',
  },
  energy_capacity: {
    title: 'Capacità Serbatoio / Batteria',
    what: 'Volume carburante (Litri) o energia accumulata (kWh): oltre all’autonomia, cambia la massa viva del veicolo.',
    effect: '+ litri/kWh: più autonomia ma maggior peso (carburante che cala guidando; batteria ~6.5 kg/kWh fissa). Infinito blocca il consumo per sessioni di test.',
    example: 'Ami 5.5 kWh · City Car 35 L · Formula E Gen3 47 kWh · Camion 220 L.',
  },
  brake_type: {
    title: 'Impianto Frenante & Mescola Pastiglie',
    what: 'Tecnologia di dischi e pinze: Acciaio stradale, Sportivi autoventilati, Carboceramici corsa o Pneumatici Heavy-Duty.',
    effect: 'Carboceramici: mordente immediato e massa non sospesa ridotta. Heavy-Duty: coppia enorme e risposta pneumatica progressiva per arrestare mezzi da 3–8 tonnellate.',
    example: 'Citycar Acciaio · F1/GT Carboceramici · Camion/Camper Heavy-Duty.',
  },
  brake_disc_mm: {
    title: 'Diametro Dischi Freno (mm)',
    what: 'Braccio di leva del disco freno su cui stringono le pastiglie.',
    effect: '+ mm: coppia frenante più alta e resistenza alla decelerazione alle alte velocità, ma richiede piede modulabile se disattivi l’ABS.',
    example: 'Ami 220 mm · Berlina 320 mm · Sportiva 380 mm · Camion 420 mm.',
  },
  brake_auto_bias: {
    title: 'Auto-Bias Frenata (Coerente coi Pesi)',
    what: 'Quando attivo, calcola automaticamente la ripartizione ideale Ant/Post in base a posizione motore, zavorra e passo.',
    effect: 'ON: evita bloccaggi prematuri del retrotreno se cambi zavorra o motore. OFF: sblocca lo slider manuale per spostare la frenata sull’anteriore o sul posteriore.',
    example: 'Consigliato ON in configurazioni stradali; OFF per regolazioni fino-corsa.',
  },
  brake_bias: {
    title: 'Ripartizione Frenata Ant / Post',
    what: 'Percentuale di pressione idraulica inviata all’asse anteriore rispetto al posteriore in frenata.',
    effect: '+ Ant (>64%): avantreno inchioda prima (sottosterzo in ingresso, staccata molto stabile). + Post (<52%): aiuta a ruotare l’auto ma può bloccare il retrotreno provocando testacoda.',
    example: 'Auto stradali 60–64% Ant · F1/GT 57–58% Ant.',
  },
  engine_braking: {
    title: 'Freno Motore / Frenata Rigenerativa',
    what: 'Coppia resistente applicata alle ruote motrici quando alzi il piede dall’acceleratore (pompaggio motore o recupero EV).',
    effect: '+ intenso: rallenta molto prima delle curve e ricarica più energia sugli EV; attenzione su ghiaccio o RWD senza controlli perché frena l’asse motore.',
    example: 'Formula E / EV 1.35× · F1 1.40× · Berlina dolce 0.90×.',
  },
  ride_height: {
    title: 'Escursione / Lunghezza Riposo Sospensioni',
    what: 'Corsa meccanica disponibile delle molle prima di arrivare a fine corsa (tampone/fondocorsa).',
    effect: '+ lunga: assorbe buche, salti e cordoli senza andare a pacco. − corta: limita i trasferimenti di carico in accelerazione, frenata e rollio.',
    example: 'Formula 1 24 cm · Berlina 45 cm · Camion Dakar 72 cm.',
  },
  spring_stiffness: {
    title: 'Rigidezza Molle',
    what: 'Costante elastica K delle sospensioni: quanta forza serve per comprimere la ruota di 1 metro.',
    effect: '+ rigide (1.8–2.5×): indispensabili con alto carico aerodinamico per non spanciare a 300 km/h e mantenere piattaforma piatta. − morbide: massima trazione su bagnato e sterrato.',
    example: 'Rally / Berlina 0.95× · Sportiva 1.54× · Formula 1 2.40×.',
  },
  dampers: {
    title: 'Ammortizzatori (Smorzamento)',
    what: 'Freno idraulico che controlla la velocità con cui le molle si comprimono ed estendono.',
    effect: '+ frenati: elimina i rimbalzi dopo un cordolo e rende immediati i cambi di direzione. Troppo morbidi causano ondeggiamenti continui.',
    example: 'Berlina 1.00× · GT 1.38× · Formula 1 2.20×.',
  },
  antiroll_bar: {
    title: 'Barre Antirollio (ARB)',
    what: 'Barra di torsione che collega ruota destra e sinistra limitando l’inclinazione laterale (rollio) in curva.',
    effect: '+ rigida: riduce il coricamento laterale su auto alte e stabilizza gli appoggi veloci. Troppo dura riduce l’aderenza su fondi sconnessi o bagnati.',
    example: 'Camper 0.78× · Sportiva 1.78× · Formula 1 2.45×.',
  },
  aero_level: {
    title: 'Livello Aerodinamico (Splitter, Fondo & Ali)',
    what: 'Pacchetto aerodinamico esterno: genera carico verticale (deportanza = più grip con la velocità²) al costo di resistenza (Cx).',
    effect: 'Da Nessuno (massima velocità pura con pochi CV) fino a Formula (oltre 2.000 kg di deportanza a 300 km/h per curve oltre 3.5g).',
    example: 'Nessuno: F1 ’50/Berlina · Alto: GT3 · Estremo: LMH · Formula: F1 ‘20.',
  },
  aid_abs: {
    title: 'ABS — Antibloccaggio Freni [1]',
    what: 'Monitora ciascuna ruota fino a 120 volte al secondo e rilascia leggermente la pinza se sta per bloccarsi.',
    effect: 'ON: permette di sterzare anche inchiodando a tavoletta sul bagnato. OFF: puoi bloccare completamente le ruote (fumo e perdita totale di direzionalità).',
    example: 'ON su auto stradali e GT3 · OFF su F1 Storiche, F1 ‘20 e prototipi.',
  },
  aid_tcs: {
    title: 'TCS — Controllo Trazione [2]',
    what: 'Taglia coppia motore quando le ruote motrici slittano più velocemente della velocità reale dell’auto.',
    effect: 'ON: evita pattinamenti e sbandate in partenza su fango, neve o con 1.000 CV. OFF: massima libertà per burnout e sovrasterzi di potenza.',
    example: 'ON su GT3/LMH e stradali · OFF per test drift o guida pura F1.',
  },
  aid_esp: {
    title: 'ESP — Controllo Stabilità [3]',
    what: 'Confronta l’imbardata richiesta dal volante con quella reale e pinza una singola ruota per correggere sbandate o sottosterzo.',
    effect: 'ON: salva l’auto nelle manovre d’emergenza (Test dell’Alce) e stabilizza le derapate. OFF: fisica pura senza rete di sicurezza.',
    example: 'Guida sicura stradale ON · GT3, Formula 1 e Drift OFF.',
  },
};

export const WORKSHOP_PARAM_DOCS = PARAMETER_HELP;
