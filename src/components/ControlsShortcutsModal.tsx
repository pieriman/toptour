import { useEffect } from 'react';
import { Gamepad2, Keyboard, Sliders, Smartphone, X } from 'lucide-react';

interface ControlsShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  keys: string;
  action: string;
}

const KEYBOARD_SHORTCUTS: ShortcutRow[] = [
  { keys: 'W / ↑ · S / ↓', action: 'Acceleratore / Freno e retromarcia' },
  { keys: 'A / ← · D / →', action: 'Sterzo sinistra / destra' },
  { keys: 'Shift', action: 'Gas e freno dosati al 50%' },
  { keys: 'Spazio', action: 'Freno a mano' },
  { keys: 'E / Q', action: 'Marcia su / giù (modalità Manuale)' },
  { keys: 'C', action: 'Cambia visuale (Abitacolo / Esterna)' },
  { keys: 'H', action: 'Cicla HUD (Esteso / Snello / Essenziale)' },
  { keys: 'G', action: 'Apri / chiudi Officina Tecnica' },
  { keys: 'M', action: 'Apri / chiudi Ambiente e Meteo' },
  { keys: 'L', action: 'Accendi / spegni Fari' },
  { keys: 'T', action: 'Cicla Tergicristalli (OFF / 1 / 2)' },
  { keys: 'V', action: 'Audio ON / Muto' },
  { keys: 'R', action: 'Riparti / Reset veicolo (o strada vicina)' },
  { keys: 'K', action: 'Raddrizza veicolo ribaltato' },
  { keys: 'P', action: 'Pausa rapida fisica' },
  { keys: 'N', action: 'Espandi GPS (in Guida Libera)' },
  { keys: 'Esc', action: 'Apri / chiudi Menu Pausa' },
];

const GAMEPAD_SHORTCUTS: ShortcutRow[] = [
  { keys: 'RT / R2 · LT / L2', action: 'Acceleratore / Freno analogici' },
  { keys: 'Stick sinistro', action: 'Sterzo progressivo' },
  { keys: 'A / ✕', action: 'Freno a mano' },
  { keys: 'Y / △', action: 'Cambia visuale' },
  { keys: 'B / ○', action: 'Raddrizza veicolo' },
  { keys: 'X / □', action: 'Reset sessione' },
  { keys: 'RB / R1 · LB / L1', action: 'Fari / Tergicristalli' },
  { keys: 'D-Pad Su / Giù', action: 'Cicla HUD / Marcia' },
  { keys: 'Menu / Options', action: 'Apri Menu Pausa' },
];

const WHEEL_SHORTCUTS: ShortcutRow[] = [
  { keys: 'Sterzo USB 1:1', action: 'Rotazione lineare diretta (270°–1080°)' },
  { keys: 'Pedali Gas / Freno', action: 'Assi calibrati (anche combinati)' },
  { keys: 'Palette / Pulsanti', action: 'Cambio manuale su/giù e freno a mano' },
  { keys: 'Wizard Calibrazione', action: 'Accessibile da Home o Menu Pausa' },
];

const MOBILE_SHORTCUTS: ShortcutRow[] = [
  { keys: 'Pedali Touch', action: 'Gas e Freno proporzionali a destra' },
  { keys: 'Giroscopio / Frecce', action: 'Sterzo inclinazione o pulsanti sinistra' },
  { keys: 'Centra Giro', action: 'Ricalibra subito lo zero dello sterzo' },
  { keys: 'Orientamento', action: 'Consigliata modalità orizzontale' },
];

function ShortcutSection({
  title,
  icon,
  rows,
  note,
}: {
  title: string;
  icon: React.ReactNode;
  rows: ShortcutRow[];
  note?: string;
}) {
  return (
    <section className="rounded-xl bg-[#0d1422] border border-slate-700/60 p-3.5 space-y-2">
      <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
        {icon}
        <span>{title}</span>
      </h3>
      <div className="divide-y divide-slate-800/80">
        {rows.map((row) => (
          <div
            key={row.keys}
            className="py-1.5 flex items-baseline justify-between gap-3 text-xs"
          >
            <span className="font-mono text-[11px] font-semibold text-sky-300 whitespace-nowrap shrink-0">
              {row.keys}
            </span>
            <span className="text-slate-300 text-right">{row.action}</span>
          </div>
        ))}
      </div>
      {note && <p className="text-[11px] text-slate-400 pt-1 leading-snug">{note}</p>}
    </section>
  );
}

export function ControlsShortcutsModal({ open, onClose }: ControlsShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      data-testid="controls-shortcuts-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#06090f]/86 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[calc(100vh-32px)] flex flex-col rounded-2xl bg-[#090f19] border border-sky-400/40 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 pt-4 pb-3 shrink-0">
          <div>
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <Keyboard className="w-5 h-5 text-sky-400" />
              <span>Comandi &amp; Shortcut</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Riepilogo rapido per tastiera PC, controller Xbox/PS, volante USB e smartphone.
            </p>
          </div>
          <button
            type="button"
            data-testid="shortcuts-modal-close"
            onClick={onClose}
            aria-label="Chiudi riepilogo comandi"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <ShortcutSection
              title="Tastiera PC"
              icon={<Keyboard className="w-4 h-4 text-sky-400" />}
              rows={KEYBOARD_SHORTCUTS}
            />
            <div className="space-y-3.5">
              <ShortcutSection
                title="Controller Xbox / PlayStation"
                icon={<Gamepad2 className="w-4 h-4 text-emerald-400" />}
                rows={GAMEPAD_SHORTCUTS}
                note='Su Xbox Edge attiva Menu ☰ → "Usa controlli di gioco" per disattivare il cursore browser.'
              />
              <ShortcutSection
                title="Volante & Pedaliera USB"
                icon={<Sliders className="w-4 h-4 text-amber-400" />}
                rows={WHEEL_SHORTCUTS}
              />
              <ShortcutSection
                title="Smartphone / Touch"
                icon={<Smartphone className="w-4 h-4 text-cyan-400" />}
                rows={MOBILE_SHORTCUTS}
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end px-5 py-3 border-t border-slate-800 bg-[#070c15] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs cursor-pointer"
          >
            Chiudi [Esc]
          </button>
        </div>
      </div>
    </div>
  );
}
