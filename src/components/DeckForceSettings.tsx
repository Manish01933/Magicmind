import React, { useEffect, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import { Check, Shuffle } from 'lucide-react';
import {
  ALL_CARD_RANKS,
  ALL_CARD_SUITS,
  DEFAULT_FOUR_CARDS,
  cardDisplayLabel,
  cardSuitSymbol,
  type CardRank,
  type CardSlot,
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

const ZONE_META: { index: 0 | 1 | 2 | 3; title: string; partLabel: string }[] = [
  { index: 0, title: 'Upper Left', partLabel: 'Part 1 · Top Left' },
  { index: 1, title: 'Upper Right', partLabel: 'Part 2 · Top Right' },
  { index: 2, title: 'Bottom Left', partLabel: 'Part 3 · Bottom Left' },
  { index: 3, title: 'Bottom Right', partLabel: 'Part 4 · Bottom Right' },
];

function normalizeFourCards(cards?: CardSlot[]): CardSlot[] {
  if (Array.isArray(cards) && cards.length === 4) {
    return cards.map((c) => ({ rank: c.rank, suit: c.suit }));
  }
  return DEFAULT_FOUR_CARDS.map((c) => ({ ...c }));
}

export function DeckForceSettings({ config, onUpdate }: DeckForceSettingsProps) {
  const red = isRedSuit(config.forceSuit);
  const [activeZone, setActiveZone] = useState<0 | 1 | 2 | 3>(0);
  const [draftZones, setDraftZones] = useState<CardSlot[]>(() =>
    normalizeFourCards(config.fourCards)
  );
  const [zonesSaved, setZonesSaved] = useState(false);

  useEffect(() => {
    setDraftZones(normalizeFourCards(config.fourCards));
  }, [config.fourCards]);

  const pickRandomSingleCard = () => {
    const r = ALL_CARD_RANKS[Math.floor(Math.random() * ALL_CARD_RANKS.length)];
    const s = ALL_CARD_SUITS[Math.floor(Math.random() * ALL_CARD_SUITS.length)];
    onUpdate({ forceRank: r, forceSuit: s });
  };

  const updateZoneSlot = (patch: Partial<CardSlot>) => {
    setZonesSaved(false);
    setDraftZones((prev) =>
      prev.map((slot, idx) => (idx === activeZone ? { ...slot, ...patch } : slot))
    );
  };

  const saveFourZoneCards = () => {
    onUpdate({ fourCards: draftZones.map((c) => ({ ...c })) });
    setZonesSaved(true);
    setTimeout(() => setZonesSaved(false), 1800);
  };

  const activeSlot = draftZones[activeZone] || DEFAULT_FOUR_CARDS[0];

  return (
    <div className="space-y-5">
      {/* SECTION 1: SINGLE CARD (Current Trick Default) */}
      <div className="space-y-3 bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-[46px] aspect-[5/7] shrink-0 shadow-sm">
              <BicycleCardFace rank={config.forceRank} suit={config.forceSuit} compact />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900">Single Card</p>
              <p
                className={`text-xl font-bold tracking-tight leading-tight ${
                  red ? 'text-[#C8102E]' : 'text-slate-900'
                }`}
              >
                {cardDisplayLabel(config.forceRank, config.forceSuit)}
              </p>
              <p className="text-[11px] text-slate-500">
                Appears on screen touch &amp; double-tap flip
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={pickRandomSingleCard}
            className="min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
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
                className={`min-h-[38px] rounded-xl border text-xs font-bold transition-colors ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : `bg-white border-slate-200 hover:bg-slate-100 ${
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

        {/* Suit Picker for Single Card */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-700">Single Card Suit</p>
          <div className="grid grid-cols-4 gap-2">
            {SUIT_META.map((s) => {
              const active = config.forceSuit === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onUpdate({ forceSuit: s.id })}
                  className={`min-h-[42px] rounded-xl border flex flex-col items-center justify-center transition-colors ${
                    active
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <span
                    className={`text-base leading-none ${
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

        {/* Rank Picker for Single Card */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-700">Single Card Value (A – K)</p>
          <div className="grid grid-cols-7 gap-1.5">
            {ALL_CARD_RANKS.map((r) => {
              const active = config.forceRank === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => onUpdate({ forceRank: r })}
                  className={`min-h-[38px] rounded-xl border text-xs font-bold transition-colors ${
                    active
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  {r}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* SECTION 2: 4-PART TOUCH PAD FORCE CARDS (Separate 2s Long-Press Setting) */}
      <div className="space-y-3 bg-slate-50/80 border border-slate-200/80 rounded-2xl p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-slate-900">
              4-Part Touch Pad (2s Long Press)
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Hold any part on screen for 2s during magic to switch force card silently with vibration
            </p>
          </div>
        </div>

        {/* 2x2 Touch Pad Map matching Physical Screen Quadrants */}
        <div className="grid grid-cols-2 gap-2">
          {ZONE_META.map((zone) => {
            const slot = draftZones[zone.index] || DEFAULT_FOUR_CARDS[zone.index];
            const isSelected = activeZone === zone.index;
            const slotRed = isRedSuit(slot.suit);
            return (
              <button
                key={zone.index}
                type="button"
                onClick={() => setActiveZone(zone.index)}
                className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                  isSelected
                    ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                    : 'bg-white border-slate-200 hover:bg-slate-100 text-slate-900'
                }`}
              >
                <div className="w-[34px] aspect-[5/7] shrink-0 shadow-xs">
                  <BicycleCardFace rank={slot.rank} suit={slot.suit} compact />
                </div>
                <div className="min-w-0">
                  <p
                    className={`text-[10px] font-semibold uppercase tracking-wide ${
                      isSelected ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {zone.title}
                  </p>
                  <p
                    className={`text-base font-bold leading-tight mt-0.5 ${
                      isSelected
                        ? slotRed
                          ? 'text-rose-300'
                          : 'text-white'
                        : slotRed
                        ? 'text-[#C8102E]'
                        : 'text-slate-900'
                    }`}
                  >
                    {cardDisplayLabel(slot.rank, slot.suit)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Edit Selected Zone Card */}
        <div className="bg-white border border-slate-200/90 rounded-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-700">
              Editing {ZONE_META[activeZone].title} ({ZONE_META[activeZone].partLabel})
            </span>
            <span
              className={`text-xs font-bold ${
                isRedSuit(activeSlot.suit) ? 'text-[#C8102E]' : 'text-slate-900'
              }`}
            >
              {cardDisplayLabel(activeSlot.rank, activeSlot.suit)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {SUIT_META.map((s) => {
              const active = activeSlot.suit === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => updateZoneSlot({ suit: s.id })}
                  className={`min-h-[36px] rounded-lg border text-sm font-bold flex items-center justify-center gap-1 transition-colors ${
                    active
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <span
                    className={
                      active ? (s.red ? 'text-rose-400' : 'text-white') : s.red ? 'text-[#C8102E]' : 'text-slate-900'
                    }
                  >
                    {s.symbol}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {ALL_CARD_RANKS.map((r) => {
              const active = activeSlot.rank === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => updateZoneSlot({ rank: r })}
                  className={`min-h-[34px] rounded-lg border text-xs font-bold transition-colors ${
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

        {/* Save 4-Part Touch Pad Button */}
        <button
          type="button"
          onClick={saveFourZoneCards}
          className="w-full min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          {zonesSaved ? (
            <>
              <Check className="w-4 h-4 text-emerald-400" />
              <span>Saved 4 Touch Pad Cards</span>
            </>
          ) : (
            <span>Save 4 Touch Pad Cards</span>
          )}
        </button>
      </div>

      {/* SECTION 3: Spectator /d Behavior Controls */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">Vanish After Flip</p>
            <p className="text-[11px] text-slate-500">
              Card shatters into pieces &amp; plays dragon.mp3 on /d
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

      <TrickManualPanel trickId="deck" />
    </div>
  );
}
