import React from 'react';
import { Shuffle } from 'lucide-react';
import {
  ALL_CARD_RANKS,
  ALL_CARD_SUITS,
  cardDisplayLabel,
  cardSuitSymbol,
  type CardRank,
  type CardSuit,
  type DeckAfterVanish,
  type DeckConfig,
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
      {/* Selected Single Card Preview */}
      <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200/80 rounded-2xl p-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-[48px] aspect-[5/7] shrink-0 shadow-sm">
            <BicycleCardFace rank={config.forceRank} suit={config.forceSuit} compact />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">Selected Card</p>
            <p
              className={`text-xl font-bold tracking-tight ${
                red ? 'text-[#C8102E]' : 'text-slate-900'
              }`}
            >
              {cardDisplayLabel(config.forceRank, config.forceSuit)}
            </p>
            <p className="text-[11px] text-slate-500">
              Appears on touch &amp; teleports to /d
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

      {/* Quick Classic Picks */}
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

      {/* Rank Picker (A - K) */}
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

      {/* Spectator /d Behavior Controls */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">Vanish After Flip</p>
            <p className="text-[11px] text-slate-500">
              Card shatters into pieces after spectator flips
            </p>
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
