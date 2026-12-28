import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Bot,
  ClipboardPaste,
  FileJson,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { extractJsonObjectText } from '../utils/jsonTextExtractor';

export type JsonImportMode = 'vehicle' | 'track';

export interface JsonImportResult {
  ok: boolean;
  label?: string;
  error?: string;
}

interface JsonImportModalProps {
  open: boolean;
  mode: JsonImportMode;
  onClose: () => void;
  onImportText: (rawText: string) => JsonImportResult;
  onOpenAiPrompt?: () => void;
}

export function JsonImportModal({
  open,
  mode,
  onClose,
  onImportText,
  onOpenAiPrompt,
}: JsonImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isVehicle = mode === 'vehicle';

  useEffect(() => {
    if (!open) return;
    setError(null);
    setClipboardNotice(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  if (!open) return null;

  const canReadClipboard =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard) &&
    typeof navigator.clipboard.readText === 'function';

  const trimmedPreview = rawText.trim();
  const quickCheck =
    trimmedPreview.length > 0 ? extractJsonObjectText(trimmedPreview) : null;

  const runImport = (text: string) => {
    const res = onImportText(text);
    if (res.ok) {
      setRawText('');
      setError(null);
      setClipboardNotice(null);
      onClose();
    } else {
      setError(
        res.error ||
          (isVehicle
            ? 'Impossibile importare l’auto: controlla il formato JSON.'
            : 'Impossibile importare la pista: controlla il formato JSON.')
      );
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setClipboardNotice(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (!content.trim()) {
        setError('Il file selezionato è vuoto.');
        return;
      }
      setRawText(content);
      runImport(content);
    };
    reader.onerror = () => {
      setError('Impossibile leggere il file selezionato.');
    };
    reader.readAsText(file);
  };

  const handlePasteClipboard = async () => {
    setError(null);
    setClipboardNotice(null);
    if (!canReadClipboard) {
      setClipboardNotice('Usa Ctrl+V (o Cmd+V) direttamente nell’area di testo.');
      textareaRef.current?.focus();
      return;
    }
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        setClipboardNotice('Gli appunti sono vuoti.');
        return;
      }
      setRawText(clipText);
      const check = extractJsonObjectText(clipText);
      if (check.ok) {
        setClipboardNotice(
          check.hadNoise
            ? 'Testo incollato e pulito automaticamente (trovato JSON valido).'
            : 'JSON incollato dagli appunti.'
        );
      } else {
        setError(check.error);
      }
    } catch {
      setClipboardNotice('Permesso appunti negato dal browser: usa Ctrl+V nell’area di testo.');
      textareaRef.current?.focus();
    }
  };

  return (
    <div
      data-testid={isVehicle ? 'json-import-modal-vehicle' : 'json-import-modal-track'}
      role="dialog"
      aria-modal="true"
      aria-label={isVehicle ? 'Importa Auto da File o Testo' : 'Importa Pista da File o Testo'}
      className="fixed inset-0 z-[130] flex items-center justify-center bg-[#04070d]/88 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="w-full max-w-2xl max-h-[calc(100vh-28px)] rounded-2xl bg-[#0c1321] border border-emerald-400/45 shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Pinned Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-[#0f172a]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white leading-tight truncate">
                {isVehicle ? 'Importa Auto (.json o Testo AI)' : 'Importa Pista (.json o Testo AI)'}
              </h2>
              <p className="text-[11px] text-slate-400 leading-tight truncate">
                {isVehicle
                  ? 'Carica un file oppure incolla la risposta completa dell’AI: eventuali nomi duplicati diventano _1, _2'
                  : 'Carica un file oppure incolla la risposta completa dell’AI: eventuali nomi duplicati diventano _1, _2'}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="json-import-close-btn"
            onClick={onClose}
            aria-label="Chiudi finestra importazione"
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {/* Option 1: Classic File Upload */}
          <div className="rounded-xl bg-[#080d17] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileJson className="w-5 h-5 text-sky-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">Carica un file .json dal dispositivo</div>
                <div className="text-[11px] text-slate-400">
                  Formato esportato dal simulatore o salvato dalla risposta AI
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                data-testid="json-import-file-input"
                type="file"
                accept=".json,.txt,application/json,text/plain"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                data-testid="json-import-pick-file-btn"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/45 text-xs font-semibold text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span>Scegli File .json</span>
              </button>
            </div>
          </div>

          {/* Option 2: Direct Paste Text / AI Output */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="json-import-textarea"
                className="text-xs font-bold text-slate-100 flex items-center gap-1.5"
              >
                <ClipboardPaste className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Oppure incolla qui il testo/JSON generato dall&apos;AI</span>
              </label>

              <div className="flex items-center gap-1.5">
                {canReadClipboard && (
                  <button
                    type="button"
                    data-testid="json-import-paste-clipboard-btn"
                    onClick={handlePasteClipboard}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/70 text-[11px] font-semibold text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ClipboardPaste className="w-3 h-3 text-emerald-300" />
                    <span>Incolla dagli appunti</span>
                  </button>
                )}
                {rawText.length > 0 && (
                  <button
                    type="button"
                    data-testid="json-import-clear-btn"
                    onClick={() => {
                      setRawText('');
                      setError(null);
                      setClipboardNotice(null);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    Svuota
                  </button>
                )}
              </div>
            </div>

            <textarea
              ref={textareaRef}
              id="json-import-textarea"
              data-testid="json-import-textarea"
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (error) setError(null);
                if (clipboardNotice) setClipboardNotice(null);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && rawText.trim()) {
                  e.preventDefault();
                  runImport(rawText);
                }
              }}
              rows={9}
              spellCheck={false}
              placeholder={
                isVehicle
                  ? 'Incolla qui la risposta completa dell’AI (anche con ```json ... ``` o testo prima e dopo)...'
                  : 'Incolla qui la risposta completa dell’AI (anche con ```json ... ``` o testo prima e dopo)...'
              }
              className="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 py-2.5 text-[11.5px] leading-relaxed font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none resize-y min-h-[160px]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>
                  Pulizia automatica: estrae dalla prima <code className="text-slate-200">{'{'}</code> all&apos;ultima{' '}
                  <code className="text-slate-200">{'}'}</code> anche con blocchi markdown.
                </span>
              </span>
              {quickCheck && quickCheck.ok && (
                <span
                  data-testid="json-import-cleaned-badge"
                  className="text-emerald-300 font-semibold whitespace-nowrap"
                >
                  {quickCheck.hadNoise ? '✓ Blocco JSON individuato nel testo' : '✓ Struttura JSON pronta'}
                </span>
              )}
            </div>

            {clipboardNotice && (
              <div
                data-testid="json-import-clipboard-notice"
                className="rounded-lg bg-sky-500/12 border border-sky-400/40 px-3 py-2 text-[11.5px] text-sky-200"
              >
                {clipboardNotice}
              </div>
            )}

            {error && (
              <div
                data-testid="json-import-error"
                role="alert"
                className="rounded-xl bg-rose-500/14 border border-rose-400/50 px-3 py-2.5 text-xs text-rose-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-snug">{error}</span>
              </div>
            )}
          </div>
        </div>

        {/* Pinned Footer */}
        <footer className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-3 border-t border-slate-800 bg-[#0f172a]">
          <div>
            {onOpenAiPrompt ? (
              <button
                type="button"
                data-testid="json-import-open-ai-prompt-btn"
                onClick={() => {
                  onClose();
                  onOpenAiPrompt();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-500/18 hover:bg-violet-500/28 border border-violet-400/50 text-[11px] font-semibold text-violet-200 transition-colors cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5 text-violet-300" />
                <span>Genera prima con Prompt AI</span>
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">
                Nessuna sovrascrittura: i nomi già presenti diventano <code className="text-slate-200">_1</code>,{' '}
                <code className="text-slate-200">_2</code>.
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              Annulla
            </button>
            <button
              type="button"
              data-testid="json-import-submit-btn"
              disabled={!rawText.trim()}
              onClick={() => runImport(rawText)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold text-xs transition-colors cursor-pointer shadow"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importa da Testo</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
