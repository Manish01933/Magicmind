import { useState } from 'react';
import { BookOpen, CheckCircle2, Play, RotateCcw, Search, ShieldAlert } from 'lucide-react';
import { EFFECT_LIBRARY } from '../data/effects.ts';
import type { EffectCategory, MagicEffectDefinition } from '../types/magic.ts';

interface EffectLibraryViewProps {
  activeEffectId: string;
  hasActiveSession: boolean;
  onActivateEffect: (effect: MagicEffectDefinition) => void;
}

const CATEGORIES: Array<'All' | EffectCategory> = [
  'All',
  'Search & Web',
  'Mind & Words',
  'Visual & Objects',
  'Psychological',
  'Custom',
];

export function EffectLibraryView({
  activeEffectId,
  hasActiveSession,
  onActivateEffect,
}: EffectLibraryViewProps) {
  const [category, setCategory] = useState<'All' | EffectCategory>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selected, setSelected] = useState<MagicEffectDefinition>(
    EFFECT_LIBRARY.find((e) => e.id === activeEffectId) || EFFECT_LIBRARY[0]
  );

  const filtered = EFFECT_LIBRARY.filter((ef) => {
    const matchCat = category === 'All' || ef.category === category;
    const q = searchTerm.trim().toLowerCase();
    const matchText =
      !q ||
      ef.title.toLowerCase().includes(q) ||
      ef.description.toLowerCase().includes(q) ||
      ef.category.toLowerCase().includes(q);
    return matchCat && matchText;
  });

  return (
    <div className="space-y-6">
      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#0C111E] border border-slate-800 rounded-xl overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                category === cat
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter 15 effects..."
            className="w-full h-10 pl-9 pr-3 bg-[#0C111E] border border-slate-800 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Two-Column Library + Detailed Performance Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-2 max-h-[680px] overflow-y-auto pr-1">
          {filtered.map((ef) => {
            const isSelected = selected.id === ef.id;
            const isLive = hasActiveSession && activeEffectId === ef.id;
            return (
              <button
                key={ef.id}
                type="button"
                onClick={() => setSelected(ef)}
                className={`w-full text-left p-4 rounded-xl border transition-colors ${
                  isSelected
                    ? 'bg-[#10182B] border-amber-400/45'
                    : 'bg-[#0C111E] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-100">
                    {String(ef.number).padStart(2, '0')}. {ef.title}
                  </span>
                  {isLive && (
                    <span className="text-[11px] font-medium text-amber-300 shrink-0">Active</span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1 line-clamp-2">{ef.description}</p>
                <div className="text-[11px] text-slate-500 mt-2 flex items-center gap-2">
                  <span>{ef.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{ef.difficulty}</span>
                  <span aria-hidden="true">·</span>
                  <span>{ef.duration}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Full Performance Dossier */}
        <div className="lg:col-span-7 bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
            <div className="space-y-1.5">
              <p className="text-xs text-amber-400/90">
                Effect {String(selected.number).padStart(2, '0')} · {selected.category} · {selected.difficulty}
              </p>
              <h2 className="font-display text-2xl text-slate-100">{selected.title}</h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">{selected.description}</p>
            </div>

            <button
              type="button"
              onClick={() => onActivateEffect(selected)}
              className="px-5 py-2.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              {hasActiveSession ? 'Push to Live Session' : 'Start Session with Effect'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-blue-400" />
                Setup Instructions
              </h3>
              <ol className="space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                {selected.setupInstructions.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-400" />
                Reveal Sequence
              </h3>
              <ol className="space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                {selected.revealSequence.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
            <h3 className="text-xs font-semibold text-amber-300">Magician Performance Script</h3>
            <div className="space-y-2.5">
              {selected.performanceScript.map((line, i) => (
                <p key={i} className="text-sm text-slate-200 italic leading-relaxed">
                  {line}
                </p>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-slate-200 flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                Reset Protocol
              </p>
              <p className="text-slate-400 leading-relaxed">{selected.resetSteps}</p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-slate-200 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-slate-400" />
                Error & Contingency Handling
              </p>
              <p className="text-slate-400 leading-relaxed">{selected.errorHandlingNotes}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
