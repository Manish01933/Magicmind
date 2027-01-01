import React from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import type { CalcTheme } from '../server/calcTeleportHub.ts';
import type {
  VoiceNotesAfterAction,
  VoiceNotesCaptureMode,
  VoiceNotesConfig,
  VoiceNotesLang,
  VoiceNotesRevealMode,
} from '../server/voiceNotesHub.ts';

interface VoiceNotesSettingsProps {
  config: VoiceNotesConfig;
  onUpdate: (patch: Partial<VoiceNotesConfig>) => void;
}

export function VoiceNotesSettings({ config, onUpdate }: VoiceNotesSettingsProps) {
  return (
    <div className="space-y-4">
      {/* Spectator Screen Mode (/n) */}
      <div className="space-y-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">Spectator Screen on /n</p>
          <p className="text-[11px] text-slate-500">
            Color Pencil Doodle whispers drawn shapes, colors &amp; written words into your headphones
          </p>
        </div>
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { id: 'doodle', label: 'Color Doodle Pad' },
              { id: 'notepad', label: 'Classic Notepad' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onUpdate({ spectatorMode: m.id })}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                (config.spectatorMode || 'doodle') === m.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Notepad Brand Style */}
      <div className="space-y-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">Notepad Brand Style</p>
          <p className="text-[11px] text-slate-500">
            Auto matches each phone (Samsung Notes, iPhone Notes, Xiaomi, OnePlus, Google Keep)
          </p>
        </div>
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { id: 'auto', label: 'Auto (Phone)' },
              { id: 'samsung', label: 'Samsung' },
              { id: 'ios', label: 'iPhone' },
              { id: 'xiaomi', label: 'Xiaomi' },
              { id: 'oneplus', label: 'OnePlus' },
              { id: 'android', label: 'Keep / Pixel' },
            ] as { id: CalcTheme; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onUpdate({ theme: t.id })}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-medium transition-colors truncate ${
                config.theme === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Speech Language & Capture Filter */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-900">Voice Recognition Language</p>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/70 rounded-xl">
            {(
              [
                { id: 'en-IN', label: 'Hinglish / IN' },
                { id: 'hi-IN', label: 'Hindi' },
                { id: 'en-US', label: 'English' },
              ] as { id: VoiceNotesLang; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ language: opt.id })}
                className={`min-h-[36px] px-2 rounded-lg text-xs font-medium truncate ${
                  config.language === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-900">What To Capture From Speech</p>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/70 rounded-xl">
            {(
              [
                { id: 'all_words', label: 'All Words' },
                { id: 'numbers_only', label: 'Numbers' },
                { id: 'short_lines', label: 'Short Lines' },
              ] as { id: VoiceNotesCaptureMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ captureMode: opt.id })}
                className={`min-h-[36px] px-2 rounded-lg text-xs font-medium truncate ${
                  config.captureMode === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-900">How It Appears On Spectator (/n)</p>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/70 rounded-xl">
            {(
              [
                { id: 'long_press_spectator', label: 'Long-Press /n' },
                { id: 'live_typewriter', label: 'Live Typing' },
                { id: 'reveal_on_stop', label: 'After Stop' },
              ] as { id: VoiceNotesRevealMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ revealMode: opt.id })}
                className={`min-h-[36px] px-1.5 rounded-lg text-[11px] font-medium truncate ${
                  config.revealMode === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">
            {config.revealMode === 'long_press_spectator'
              ? 'Spectator writes & erases on /notes while /n stays 100% blank face-up. Pick up /n and long-press to reveal everything!'
              : config.revealMode === 'live_typewriter'
              ? 'Words appear live as the spectator speaks out loud.'
              : 'Spectator sees blank note until you long-press again (or tap Reveal).'}
          </p>
        </div>
      </div>

      {/* Fake Prediction Note Title & Timestamp Illusion */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-800">Note Title</span>
            <input
              type="text"
              value={config.noteTitle}
              onChange={(e) => onUpdate({ noteTitle: e.target.value })}
              placeholder="Prediction"
              maxLength={60}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-slate-500"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold text-slate-800">Optional Header Line</span>
            <input
              type="text"
              value={config.predictionHeader}
              onChange={(e) => onUpdate({ predictionHeader: e.target.value })}
              placeholder="e.g. You will say:"
              maxLength={80}
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-slate-500"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-600">
            <span>Fake &ldquo;Saved earlier&rdquo; timestamp</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {config.backdateMinutes === 0 ? 'Current time' : `${config.backdateMinutes} mins ago`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={180}
            step={5}
            value={config.backdateMinutes}
            onChange={(e) => onUpdate({ backdateMinutes: Number(e.target.value) })}
            className="w-full accent-slate-900"
          />
        </label>
      </div>

      {/* Vibration & After Reveal Finale */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">Pocket Vibration Confirmation</p>
            <p className="text-[11px] text-slate-500">
              Strong buzz when mic starts, soft tick per captured line
            </p>
          </div>
          <button
            type="button"
            onClick={() => onUpdate({ vibrationEnabled: !config.vibrationEnabled })}
            className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold ${
              config.vibrationEnabled
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            {config.vibrationEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">After Prediction Reveals</p>
            <p className="text-[11px] text-slate-500">
              Keep note visible OR dissolve in smoke + sound to Google
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { id: 'stay', label: 'Keep Note' },
                { id: 'smoke_google', label: 'Smoke → Google' },
              ] as { id: VoiceNotesAfterAction; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ afterRevealAction: opt.id })}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  config.afterRevealAction === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {config.afterRevealAction === 'smoke_google' && (
          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-slate-600">
              <span>Seconds before smoke dissolve</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {config.vanishDelaySec}s
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={25}
              step={1}
              value={config.vanishDelaySec}
              onChange={(e) => onUpdate({ vanishDelaySec: Number(e.target.value) })}
              className="w-full accent-slate-900"
            />
          </label>
        )}
      </div>

      <TrickManualPanel trickId="notes" />
    </div>
  );
}
