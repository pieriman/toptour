import { useMemo, useState } from 'react';
import { Bot, Check, Copy, Sparkles, X } from 'lucide-react';
import {
  TRACK_PROMPT_EXAMPLES,
  VEHICLE_PROMPT_EXAMPLES,
  buildTrackAiPrompt,
  buildVehicleAiPrompt,
} from '../ai/promptTemplates';

interface AiPromptModalProps {
  open: boolean;
  mode: 'vehicle' | 'track';
  onClose: () => void;
}

export function AiPromptModal({ open, mode, onClose }: AiPromptModalProps) {
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const isVehicle = mode === 'vehicle';
  const examples = isVehicle ? VEHICLE_PROMPT_EXAMPLES : TRACK_PROMPT_EXAMPLES;

  const promptText = useMemo(
    () => (isVehicle ? buildVehicleAiPrompt(query) : buildTrackAiPrompt(query)),
    [isVehicle, query]
  );

  if (!open) return null;

  const handleCopy = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(promptText);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = promptText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    }
  };

  return (
    <div
      data-testid={isVehicle ? 'ai-prompt-modal-vehicle' : 'ai-prompt-modal-track'}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-3 sm:p-5 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isVehicle ? 'Prompt AI Genera Auto' : 'Prompt AI Genera Pista'}
        className="w-full max-w-3xl max-h-[calc(100vh-28px)] flex flex-col overflow-hidden rounded-2xl bg-[#0b101b] border border-violet-400/45 shadow-2xl text-slate-100"
      >
        {/* Pinned Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-[#0f1625]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-violet-500/20 border border-violet-400/50 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-violet-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                {isVehicle
                  ? 'Prompt AI — Genera Auto Reale (.json)'
                  : 'Prompt AI — Genera Pista (.json)'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {isVehicle
                  ? 'Scrivi il modello reale, copia il prompt e importa il file JSON generato in Officina'
                  : 'Descrivi il circuito reale o inventato, copia il prompt e importalo nell’Editor Piste'}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="ai-prompt-close-btn"
            onClick={onClose}
            aria-label="Chiudi finestra Prompt AI"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-3.5">
          {/* Quick 3-step instructions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2">
              <span className="font-bold text-violet-300">1. Descrivi</span>
              <p className="text-slate-400 mt-0.5 leading-snug">
                {isVehicle
                  ? 'Scrivi marca, modello, anno e motorizzazione.'
                  : 'Scrivi il circuito reale o inventato che desideri.'}
              </p>
            </div>
            <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2">
              <span className="font-bold text-sky-300">2. Copia e incolla</span>
              <p className="text-slate-400 mt-0.5 leading-snug">
                Invia il prompt a un’AI esterna (es. Gemini, ChatGPT, Claude).
              </p>
            </div>
            <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2">
              <span className="font-bold text-emerald-300">3. Importa .json</span>
              <p className="text-slate-400 mt-0.5 leading-snug">
                Salva la risposta come file .json e premi Importa.
              </p>
            </div>
          </div>

          {/* Input Field */}
          <div className="space-y-2">
            <label
              htmlFor="ai-prompt-query-input"
              className="block text-xs font-bold text-slate-200"
            >
              {isVehicle
                ? 'Quale auto reale vuoi generare?'
                : 'Che pista o circuito vuoi progettare?'}
            </label>
            <input
              id="ai-prompt-query-input"
              data-testid="ai-prompt-query-input"
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCopied(false);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder={
                isVehicle
                  ? 'Es. Fiat Panda 4x4 1986 oppure Porsche 911 GT3 2022...'
                  : 'Es. Replica circuito di Monza F1 oppure pista di montagna...'
              }
              maxLength={140}
              autoFocus
              className="w-full rounded-xl bg-slate-950 border border-violet-400/50 focus:border-violet-300 px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-slate-500 focus:outline-none"
            />

            {/* Quick Example Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-0.5">
                <Sparkles className="w-3 h-3 text-violet-300" />
                Esempi:
              </span>
              {examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setQuery(ex);
                    setCopied(false);
                  }}
                  className="px-2 py-1 rounded-md bg-slate-900 hover:bg-violet-500/20 border border-slate-700 hover:border-violet-400/60 text-[10.5px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>

          {/* Generated Prompt Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold uppercase tracking-wider text-slate-300">
                Anteprima Prompt (Schema JSON esatto incluso)
              </span>
              <span className="font-mono-num text-slate-400">
                {promptText.length} caratteri
              </span>
            </div>
            <textarea
              data-testid="ai-prompt-preview-textarea"
              readOnly
              value={promptText}
              onKeyDown={(e) => e.stopPropagation()}
              rows={11}
              className="w-full rounded-xl bg-[#070a11] border border-slate-700/80 p-3 font-mono-num text-[11px] leading-relaxed text-slate-200 focus:outline-none focus:border-violet-400/60 resize-y"
            />
          </div>
        </div>

        {/* Pinned Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-800 bg-[#0f1625]">
          <span className="text-[11px] text-slate-400">
            {isVehicle
              ? 'Ogni importazione crea automaticamente una copia (_1, _2...) senza sovrascrivere.'
              : 'Lo schema vdl-track-v2 include bioma, altimetria, blocchi e scenografia.'}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              Chiudi
            </button>
            <button
              type="button"
              data-testid="ai-prompt-copy-btn"
              onClick={handleCopy}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer shadow-lg ${
                copied
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-violet-500 hover:bg-violet-400 text-white'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Prompt Copiato!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copia Prompt (1 click)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
