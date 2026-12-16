import React from 'react';
import { Minus, Plus, Shuffle } from 'lucide-react';
import {
  ALL_CARD_RANKS,
  ALL_CARD_SUITS,
  cardDisplayLabel,
  cardSuitSymbol,
  type CardRank,
  type CardSuit,
  type DeckAfterVanish,
  type DeckConfig,
  type DeckForceMode,
  type DeckVibrationMode,
} from '../server/deckTeleportHub.ts';
import { BicycleCardFace, isRedSuit } from './BicycleCardArt.tsx';

interface DeckForceSettingsProps {
  config: DeckConfig;
  onUpdate: (patch: Partial<DeckConfig>) => void;
}

const SUIT_META: { id: CardSuit; name: string; symbol: string; red: boolean }[] = [
  { id: 'spades', name: 'Spades', symbol: '♠', red: false },
  { id: 'hearts', name: 'Hearts', symbol: '♥', red: true },
  { id: 'diamonds', name: 'Diamonds', symbol: '♦', red: true },
  { id: 'clubs', name: 'Clubs', symbol: '♣', red: false },
];

export function DeckForceSettings({ config, onUpdate }: DeckForceSettingsProps) {
  const red = isRedSuit(config.forceSuit);

  const pickRandomCard = () => {
    const r = ALL_CARD_RANKS[Math.floor(Math.random() * ALL_CARD_RANKS.length)];
    const s = ALL_CARD_SUITS[Math.floor(Math.random() * ALL_CARD_SUITS.length)];
    onUpdate({ forceRank: r, forceSuit: s });
  };

  return (
    <div className="space-y-4">
      {/* Armed Force Card Preview Header */}
      <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200/80 rounded-2xl p-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-[48px] h-[75px] shrink-0 shadow-sm">
            <BicycleCardFace rank={config.forceRank} suit={config.forceSuit} compact />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">Forced Playing Card</p>
            <p
              className={`text-xl font-bold tracking-tight ${
                red ? 'text-[#C8102E]' : 'text-slate-900'
              }`}
            >
              {cardDisplayLabel(config.forceRank, config.forceSuit)}
            </p>
            <p className="text-[11px] text-slate-500">
              Reveals on both /deck &amp; spectator /d
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={pickRandomCard}
          className="min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          <Shuffle className="w-3.5 h-3.5" />
          <span>Random</span>
        </button>
      </div>

      {/* Quick Classic Mentalism Forces */}
      <div className="grid grid-cols-4 gap-1.5">
        {(
          [
            { rank: 'A', suit: 'spades' },
            { rank: 'Q', suit: 'hearts' },
            { rank: '7', suit: 'diamonds' },
            { rank: 'K', suit: 'clubs' },
          ] as { rank: CardRank; suit: CardSuit }[]
        ).map((preset) => {
          const active =
            config.forceRank === preset.rank && config.forceSuit === preset.suit;
          const isRed = isRedSuit(preset.suit);
          return (
            <button
              key={`${preset.rank}-${preset.suit}`}
              type="button"
              onClick={() => onUpdate({ forceRank: preset.rank, forceSuit: preset.suit })}
              className={`min-h-[40px] rounded-xl border text-xs font-bold transition-colors ${
                active
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : `bg-slate-50 border-slate-200 hover:bg-slate-100 ${
                      isRed ? 'text-[#C8102E]' : 'text-slate-900'
                    }`
              }`}
            >
              {preset.rank}
              {cardSuitSymbol(preset.suit)}
            </button>
          );
        })}
      </div>

      {/* Suit Picker */}
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-slate-800">Select Suit</p>
        <div className="grid grid-cols-4 gap-2">
          {SUIT_META.map((s) => {
            const active = config.forceSuit === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onUpdate({ forceSuit: s.id })}
                className={`min-h-[46px] rounded-xl border flex flex-col items-center justify-center transition-colors ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                }`}
              >
                <span
                  className={`text-lg leading-none ${
                    active ? (s.red ? 'text-rose-400' : 'text-white') : s.red ? 'text-[#C8102E]' : 'text-slate-900'
                  }`}
                >
                  {s.symbol}
                </span>
                <span className="text-[10px] font-medium mt-0.5">{s.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Rank Picker (All 13 Ranks) */}
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-slate-800">Select Card Value (A – K)</p>
        <div className="grid grid-cols-7 gap-1.5">
          {ALL_CARD_RANKS.map((r) => {
            const active = config.forceRank === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => onUpdate({ forceRank: r })}
                className={`min-h-[42px] rounded-xl border text-sm font-bold transition-colors ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                }`}
              >
                {r}
              </button>
            );
          })}
        </div>
      </div>

      {/* Force Reveal Mode (ACAAN 1-52 vs Fixed Position) + Invisible Clock Practice Guide */}
      <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-800">Reveal Mode</p>
            <p className="text-[11px] text-slate-500">
              {config.forceMode === 'fixed_position'
                ? 'Reveals at exact card position below'
                : 'Deal downward 1–52, tap to flip reveals forced card'}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg shrink-0">
            {(
              [
                { id: 'acaan', label: 'Any # (1–52)' },
                { id: 'fixed_position', label: 'Fixed #' },
              ] as { id: DeckForceMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdate({ forceMode: m.id })}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                  (config.forceMode || 'acaan') === m.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {config.forceMode === 'fixed_position' && (
          <div className="space-y-2 pt-2 border-t border-slate-200/70">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800">Fixed Card Position</p>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label="Decrease card position"
                  onClick={() =>
                    onUpdate({ forcePosition: Math.max(1, (config.forcePosition || 3) - 1) })
                  }
                  className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-7 text-center font-mono-tabular text-sm font-bold text-slate-900">
                  #{config.forcePosition || 3}
                </span>
                <button
                  type="button"
                  aria-label="Increase card position"
                  onClick={() =>
                    onUpdate({ forcePosition: Math.min(10, (config.forcePosition || 3) + 1) })
                  }
                  className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => onUpdate({ forcePosition: pos })}
                  className={`min-h-[38px] rounded-lg border text-xs font-semibold font-mono-tabular transition-colors ${
                    (config.forcePosition || 3) === pos
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  #{pos}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Hidden Clock Quick Guide & Practice Overlay Toggle */}
        <div className="pt-2.5 border-t border-slate-200/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-800">Clock Practice Overlay</p>
              <p className="text-[11px] text-slate-500">
                Keep OFF during shows (100% hidden live)
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdate({ showClockPracticeGuide: !config.showClockPracticeGuide })
              }
              className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                config.showClockPracticeGuide
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              {config.showClockPracticeGuide ? 'Visible' : 'Hidden'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            <span className="font-semibold text-slate-700">Card-Slide Clock:</span> Lift Card #1 →
            slide into Suit corner (
            <span className="text-[#C8102E] font-semibold">Top-Left ♦</span>,{' '}
            <span className="text-[#C8102E] font-semibold">Top-Right ♥</span>,{' '}
            <span className="text-slate-900 font-semibold">Bottom-Left ♣</span>,{' '}
            <span className="text-slate-900 font-semibold">Bottom-Right ♠</span>) → glide to Clock{' '}
            <span className="font-mono-tabular">1=A, 2–10, 11=J, 12=Q (hold 12=K)</span> &amp;
            release. Deal down to any # &amp; tap to flip!
          </p>
        </div>
      </div>

      {/* Spectator /d Behavior Controls */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">Vanish After Flip</p>
            <p className="text-[11px] text-slate-500">Card shatters into pieces after spectator flips</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {[3, 5, 8].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onUpdate({ shatterDelaySec: sec })}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium ${
                  config.shatterDelaySec === sec
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">Bright Light Arrival</p>
            <p className="text-[11px] text-slate-500">Luminous flash when card lands on /d</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { val: true, label: 'Bright Flash' },
                { val: false, label: 'Soft Glow' },
              ] as { val: boolean; label: string }[]
            ).map((opt) => (
              <button
                key={String(opt.val)}
                type="button"
                onClick={() => onUpdate({ brightLightFlash: opt.val })}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  config.brightLightFlash === opt.val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">Teleport Vibration (/d)</p>
            <p className="text-[11px] text-slate-500">
              Buzzes Android spectator phone on card arrival
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { id: 'strong', label: 'Strong' },
                { id: 'subtle', label: 'Subtle' },
                { id: 'off', label: 'Off' },
              ] as { id: DeckVibrationMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ spectatorVibration: opt.id })}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  config.spectatorVibration === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">After Vanish</p>
            <p className="text-[11px] text-slate-500">
              Open /d in Incognito for 0 Chrome history
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { id: 'black_locked', label: 'Locked Black' },
                { id: 'google_replace', label: 'Exit Google' },
              ] as { id: DeckAfterVanish; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ afterVanishAction: opt.id })}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  config.afterVanishAction === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
