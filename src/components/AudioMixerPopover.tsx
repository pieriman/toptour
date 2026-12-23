import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  DEFAULT_AUDIO_MIXER_SETTINGS,
  type AudioMixerSettings,
} from '../audio/audioMixer';

interface AudioMixerSlidersProps {
  settings: AudioMixerSettings;
  onChange: (patch: Partial<AudioMixerSettings>) => void;
  onReset?: () => void;
  compact?: boolean;
  testIdPrefix?: string;
}

const SLIDER_ROWS: Array<{
  key: keyof AudioMixerSettings;
  label: string;
  accent: string;
}> = [
  { key: 'master', label: 'Master', accent: 'accent-emerald-400' },
  { key: 'engine', label: 'Motore', accent: 'accent-amber-400' },
  { key: 'tires', label: 'Gomme & Sospensioni', accent: 'accent-sky-400' },
  { key: 'ambient', label: 'Vento & Pioggia', accent: 'accent-cyan-300' },
];

export function AudioMixerSliders({
  settings,
  onChange,
  onReset,
  compact = false,
  testIdPrefix = 'audio-mixer',
}: AudioMixerSlidersProps) {
  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-emerald-300">
          <SlidersHorizontal className="w-3 h-3 shrink-0" />
          <span>Mixer Audio</span>
        </span>
        {onReset && (
          <button
            type="button"
            tabIndex={-1}
            data-testid={`${testIdPrefix}-reset`}
            onClick={(e) => {
              e.currentTarget.blur();
              onReset();
            }}
            title="Ripristina volumi predefiniti"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600/50 text-[10px] font-semibold text-slate-300 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {SLIDER_ROWS.map((row) => {
        const pct = Math.round(settings[row.key] * 100);
        return (
          <label key={row.key} className="block space-y-0.5">
            <div className="flex items-center justify-between text-[10.5px] text-slate-200">
              <span className="truncate">{row.label}</span>
              <span
                data-testid={`${testIdPrefix}-val-${row.key}`}
                className="font-mono-num font-bold text-white tabular-nums ml-2"
              >
                {pct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={settings[row.key]}
              data-testid={`${testIdPrefix}-slider-${row.key}`}
              onChange={(e) =>
                onChange({ [row.key]: Number(e.target.value) })
              }
              className={`w-full h-1.5 cursor-pointer ${row.accent}`}
            />
          </label>
        );
      })}
    </div>
  );
}

interface AudioMixerPopoverProps {
  settings: AudioMixerSettings;
  onChange: (patch: Partial<AudioMixerSettings>) => void;
  onReset?: () => void;
}

export function AudioMixerPopover({
  settings,
  onChange,
  onReset = () => onChange({ ...DEFAULT_AUDIO_MIXER_SETTINGS }),
}: AudioMixerPopoverProps) {
  return (
    <div
      data-testid="audio-mixer-popover"
      className="absolute right-0 top-full mt-1.5 w-56 rounded-xl bg-[#0b0f17]/96 border border-slate-500/40 p-3 shadow-2xl z-50 pointer-events-auto"
    >
      <AudioMixerSliders
        settings={settings}
        onChange={onChange}
        onReset={onReset}
        compact
        testIdPrefix="audio-mixer"
      />
    </div>
  );
}
