import React, { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import {
  TRICK_MANUALS,
  type ManualLang,
  type TrickManualId,
} from '../lib/trickManuals.ts';

const STORAGE_KEY = 'm01_manual_lang';
const SYNC_EVENT = 'm01:manual-lang-change';

function readInitialLang(): ManualLang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'hi') return saved;
  } catch {
    // ignore storage errors
  }
  return 'hi';
}

interface TrickManualPanelProps {
  trickId: TrickManualId;
  variant?: 'light' | 'dark';
  defaultOpen?: boolean;
}

export function TrickManualPanel({
  trickId,
  variant = 'light',
  defaultOpen = false,
}: TrickManualPanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [lang, setLang] = useState<ManualLang>(() => readInitialLang());

  useEffect(() => {
    const onSync = (e: Event) => {
      const custom = e as CustomEvent<ManualLang>;
      if (custom.detail === 'en' || custom.detail === 'hi') {
        setLang(custom.detail);
      }
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, []);

  const switchLang = (next: ManualLang) => {
    setLang(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent<ManualLang>(SYNC_EVENT, { detail: next }));
  };

  const manual = TRICK_MANUALS[trickId];
  const copy = lang === 'hi' ? manual.hi : manual.en;
  const isDark = variant === 'dark';

  const cardCls = isDark
    ? 'rounded-2xl border border-slate-700/80 bg-slate-950/70 text-slate-100'
    : 'rounded-2xl border border-slate-200 bg-slate-50/90 text-slate-900';
  const mutedCls = isDark ? 'text-slate-400' : 'text-slate-500';
  const bodyCls = isDark ? 'text-slate-200' : 'text-slate-700';
  const dividerCls = isDark ? 'border-slate-800' : 'border-slate-200/80';
  const toggleWrapCls = isDark ? 'bg-slate-900 border border-slate-700' : 'bg-white border border-slate-200';
  const activeBtnCls = isDark ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-white';
  const inactiveBtnCls = isDark
    ? 'text-slate-300 hover:text-white'
    : 'text-slate-600 hover:text-slate-900';

  return (
    <div className={`${cardCls} overflow-hidden transition-colors`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <BookOpen className={`w-4 h-4 shrink-0 ${isDark ? 'text-amber-400' : 'text-slate-700'}`} />
          <span className="min-w-0">
            <span className="block text-xs font-semibold truncate">
              {lang === 'hi'
                ? `${manual.code}. ${manual.hi.title} — पूरा गाइड (हिंदी / EN)`
                : `${manual.code}. ${manual.en.title} — Full Guide (EN / हिंदी)`}
            </span>
            <span className={`block text-[11px] truncate ${mutedCls}`}>
              {lang === 'hi'
                ? 'कैसे काम करती है, इफ़ेक्ट और यूज़ करने के स्टेप्स'
                : 'Effect, how it works, step-by-step usage & tips'}
            </span>
          </span>
        </span>
        {open ? (
          <ChevronUp className={`w-4 h-4 shrink-0 ${mutedCls}`} />
        ) : (
          <ChevronDown className={`w-4 h-4 shrink-0 ${mutedCls}`} />
        )}
      </button>

      {open && (
        <div className={`px-4 pb-4 pt-3 border-t ${dividerCls} space-y-4 text-xs leading-relaxed`}>
          {/* Language Switcher + Routes */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className={`inline-flex items-center p-0.5 rounded-xl ${toggleWrapCls}`}>
              <button
                type="button"
                onClick={() => switchLang('hi')}
                className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                  lang === 'hi' ? activeBtnCls : inactiveBtnCls
                }`}
              >
                हिंदी
              </button>
              <button
                type="button"
                onClick={() => switchLang('en')}
                className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                  lang === 'en' ? activeBtnCls : inactiveBtnCls
                }`}
              >
                English
              </button>
            </div>

            <span className={`text-[11px] font-mono ${mutedCls}`}>
              {manual.magicianPath} ↔ {manual.spectatorPath}
            </span>
          </div>

          {/* Effect */}
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide opacity-75">
              {lang === 'hi' ? 'इफ़ेक्ट (क्या दिखता है)' : 'Effect'}
            </p>
            <p className={bodyCls}>{copy.effect}</p>
          </div>

          {/* How It Works */}
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide opacity-75">
              {lang === 'hi' ? 'कैसे काम करती है' : 'How It Works'}
            </p>
            <p className={bodyCls}>{copy.howItWorks}</p>
          </div>

          {/* Step-by-Step */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide opacity-75">
              {lang === 'hi' ? 'कैसे इस्तेमाल करें (स्टेप-बाय-स्टेप)' : 'How To Use (Step by Step)'}
            </p>
            <ol className={`space-y-1.5 list-decimal list-inside ${bodyCls}`}>
              {copy.steps.map((step, i) => (
                <li key={i} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          </div>

          {/* Tips */}
          {copy.tips.length > 0 && (
            <div className={`pt-3 border-t ${dividerCls} space-y-1.5`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide opacity-75">
                {lang === 'hi' ? 'ज़रूरी टिप्स' : 'Pro Tips'}
              </p>
              <ul className={`space-y-1 list-disc list-inside ${mutedCls}`}>
                {copy.tips.map((tip, i) => (
                  <li key={i} className="leading-relaxed">
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
