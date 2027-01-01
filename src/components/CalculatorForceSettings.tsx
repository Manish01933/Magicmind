import React, { useEffect, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import { Calendar, Clock, Hash, Minus, Plus, Sliders, Sparkles } from 'lucide-react';
import {
  resolveActivePresetValue,
  type CalcAfterVanish,
  type CalcConfig,
  type CalcIdleLook,
  type CalcLiveTimeFormat,
  type CalcPresetId,
  type CalcShatterMode,
  type CalcSpectatorVibration,
  type CalcTheme,
  type CalcTodayFormat,
} from '../server/calcTeleportHub.ts';

interface CalculatorForceSettingsProps {
  config: CalcConfig;
  onUpdate: (patch: Partial<CalcConfig>) => void;
}

function ordinalLabel(n: number): string {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function CalculatorForceSettings({
  config,
  onUpdate,
}: CalculatorForceSettingsProps) {
  const [tickNow, setTickNow] = useState(() => new Date());

  // Keep Live Time preview ticking every 15 seconds while settings are open
  useEffect(() => {
    const timer = setInterval(() => setTickNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const dobPreview = resolveActivePresetValue({ ...config, activePreset: 'dob' }, tickNow);
  const todayPreview = resolveActivePresetValue({ ...config, activePreset: 'today' }, tickNow);
  const customPreview = resolveActivePresetValue({ ...config, activePreset: 'custom' }, tickNow);
  const liveTimePreview = resolveActivePresetValue(
    { ...config, activePreset: 'live_time' },
    tickNow
  );
  const activeResolvedValue = resolveActivePresetValue(config, tickNow);

  const presets: {
    id: CalcPresetId;
    num: string;
    title: string;
    preview: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'dob',
      num: '01',
      title: 'Date of Birth',
      preview: dobPreview,
      icon: <Calendar className="w-4 h-4" />,
    },
    {
      id: 'today',
      num: '02',
      title: "Today's Date",
      preview: todayPreview,
      icon: <Calendar className="w-4 h-4" />,
    },
    {
      id: 'custom',
      num: '03',
      title: 'Custom Value',
      preview: customPreview,
      icon: <Sliders className="w-4 h-4" />,
    },
    {
      id: 'live_time',
      num: '04',
      title: 'Live Time',
      preview: liveTimePreview,
      icon: <Clock className="w-4 h-4" />,
    },
    {
      id: 'spectator_wish',
      num: '05',
      title: "Spectator's Wish (Mirror → Msg)",
      preview: config.wishRevealMessage || 'THIS IS REAL MENTALISM BY MANISH',
      icon: <Sparkles className="w-4 h-4" />,
    },
  ];

  const isWishMode = config.activePreset === 'spectator_wish';

  return (
    <div className="space-y-4">
      {/* Force Master Toggle + Live Preview */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-900">Force Prediction Presets</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Active mode:{' '}
            <span className="font-mono-tabular font-semibold text-slate-800">
              {isWishMode ? 'Live Mirror → Message' : activeResolvedValue}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => onUpdate({ forceEnabled: !config.forceEnabled })}
          className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold transition-colors ${
            config.forceEnabled
              ? 'bg-slate-900 border-slate-900 text-white'
              : 'bg-slate-50 border-slate-200 text-slate-600'
          }`}
        >
          {config.forceEnabled ? 'Force ON' : 'Force OFF'}
        </button>
      </div>

      {/* 5 Customizable Preset Cards (2x2 Grid + Full-Width Spectator Wish) */}
      <div className="grid grid-cols-2 gap-2">
        {presets.map((p) => {
          const isActive = config.activePreset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onUpdate({ activePreset: p.id, forceEnabled: true })}
              className={`${
                p.id === 'spectator_wish' ? 'col-span-2 min-h-[68px]' : 'min-h-[76px]'
              } p-3 rounded-2xl border text-left flex flex-col justify-between transition-all ${
                isActive
                  ? 'bg-slate-900 border-slate-900 text-white shadow-xs'
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className={isActive ? 'text-amber-400' : 'text-slate-500'}>{p.icon}</span>
                <span
                  className={`text-[10px] font-mono-tabular ${
                    isActive ? 'text-slate-400' : 'text-slate-400'
                  }`}
                >
                  {p.num}
                </span>
              </div>
              <div className="mt-1.5 min-w-0">
                <p className="text-xs font-semibold truncate">{p.title}</p>
                <p
                  className={`text-[11px] font-mono-tabular truncate ${
                    isActive ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {p.preview}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Preset Customization Area */}
      <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 space-y-3">
        {config.activePreset === 'dob' && (
          <div className="space-y-2">
            <label htmlFor="preset-dob-input" className="block text-xs font-semibold text-slate-800">
              1. Date of Birth Value (Customizable)
            </label>
            <input
              id="preset-dob-input"
              type="text"
              inputMode="numeric"
              value={config.dobValue}
              onChange={(e) =>
                onUpdate({ dobValue: e.target.value.replace(/[^0-9.\-]/g, '').slice(0, 14) })
              }
              placeholder="e.g. 14081998 (DDMMYYYY)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base font-mono-tabular font-semibold text-slate-900 focus:outline-none focus:border-slate-400"
            />
            <p className="text-[11px] text-slate-500">
              Enter spectator’s birthday in DDMMYYYY or DDMM format (e.g. 14081998).
            </p>
          </div>
        )}

        {config.activePreset === 'today' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                2. Today’s Date Format
              </span>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {(['DDMMYYYY', 'DDMMYY', 'YYYYMMDD'] as CalcTodayFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onUpdate({ todayFormat: fmt, todayCustomOverride: '' })}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors ${
                      config.todayFormat === fmt && !config.todayCustomOverride
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <label
                htmlFor="preset-today-override"
                className="block text-[11px] font-medium text-slate-600"
              >
                Optional Custom Override (leave empty for auto live date: {todayPreview})
              </label>
              <input
                id="preset-today-override"
                type="text"
                inputMode="numeric"
                value={config.todayCustomOverride}
                onChange={(e) =>
                  onUpdate({
                    todayCustomOverride: e.target.value.replace(/[^0-9.\-]/g, '').slice(0, 14),
                  })
                }
                placeholder={`Auto: ${todayPreview}`}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base font-mono-tabular font-semibold text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>
          </div>
        )}

        {config.activePreset === 'custom' && (
          <div className="space-y-2">
            <label
              htmlFor="preset-custom-input"
              className="block text-xs font-semibold text-slate-800"
            >
              3. Custom Force Number
            </label>
            <input
              id="preset-custom-input"
              type="text"
              inputMode="decimal"
              value={config.customValue}
              onChange={(e) =>
                onUpdate({ customValue: e.target.value.replace(/[^0-9.\-]/g, '').slice(0, 14) })
              }
              placeholder="e.g. 786042 or any PIN"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base font-mono-tabular font-semibold text-slate-900 focus:outline-none focus:border-slate-400"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdate({ customValue: String(Math.floor(1000 + Math.random() * 9000)) })
                }
                className="min-h-[40px] px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                Random 4-Digit PIN
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdate({ customValue: String(Math.floor(100000 + Math.random() * 900000)) })
                }
                className="min-h-[40px] px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                Random 6-Digit
              </button>
            </div>
          </div>
        )}

        {config.activePreset === 'live_time' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">4. Live Time Format</span>
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {(
                  [
                    { id: 'HHMM', label: '24h' },
                    { id: 'hhmm', label: '12h' },
                    { id: 'DDMMHHMM', label: 'Date+Time' },
                  ] as { id: CalcLiveTimeFormat; label: string }[]
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => onUpdate({ liveTimeFormat: fmt.id, liveTimeCustomOverride: '' })}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      config.liveTimeFormat === fmt.id && !config.liveTimeCustomOverride
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-600">Minute Offset</span>
              <div className="flex items-center gap-1">
                {[0, 1, 2, 3, 5].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => onUpdate({ liveTimeOffsetMin: mins, liveTimeCustomOverride: '' })}
                    className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold ${
                      config.liveTimeOffsetMin === mins && !config.liveTimeCustomOverride
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {mins === 0 ? 'Now' : `+${mins}m`}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="preset-time-override"
                className="block text-[11px] font-medium text-slate-600"
              >
                Optional Custom Time Override (leave empty for auto live clock: {liveTimePreview})
              </label>
              <input
                id="preset-time-override"
                type="text"
                inputMode="numeric"
                value={config.liveTimeCustomOverride}
                onChange={(e) =>
                  onUpdate({
                    liveTimeCustomOverride: e.target.value.replace(/[^0-9.\-]/g, '').slice(0, 14),
                  })
                }
                placeholder={`Live: ${liveTimePreview}`}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base font-mono-tabular font-semibold text-slate-900 focus:outline-none focus:border-slate-400"
              />
            </div>
          </div>
        )}

        {config.activePreset === 'spectator_wish' && (
          <div className="space-y-2.5">
            <label
              htmlFor="preset-wish-msg-input"
              className="block text-xs font-semibold text-slate-800"
            >
              5. Reveal Message (Shown on Spectator’s Calculator)
            </label>
            <input
              id="preset-wish-msg-input"
              type="text"
              value={config.wishRevealMessage ?? 'THIS IS REAL MENTALISM BY MANISH'}
              onChange={(e) =>
                onUpdate({ wishRevealMessage: e.target.value.slice(0, 120) })
              }
              placeholder="THIS IS REAL MENTALISM BY MANISH"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:border-slate-400"
            />
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Spectator types or adds <span className="font-semibold text-slate-700">any numbers freely</span> —
              they mirror live onto their face-down <span className="font-mono-tabular">/c</span> calculator.
              When you <span className="font-semibold text-slate-700">long-press &amp; throw</span>, your
              calculator stays put and their screen changes into the message above!
            </p>
          </div>
        )}

        {/* How many times '=' press reveals the forced value (hidden in Spectator Wish mode) */}
        {!isWishMode && (
        <div className="pt-2.5 border-t border-slate-200/80 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-slate-700" />
              <span className="text-xs font-semibold text-slate-800">
                Reveal on which &lsquo;=&rsquo; press?
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Decrease equals count"
                onClick={() =>
                  onUpdate({ equalsPressTrigger: Math.max(1, config.equalsPressTrigger - 1) })
                }
                className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-7 text-center font-mono-tabular text-sm font-bold text-slate-900">
                {config.equalsPressTrigger}
              </span>
              <button
                type="button"
                aria-label="Increase equals count"
                onClick={() =>
                  onUpdate({ equalsPressTrigger: Math.min(10, config.equalsPressTrigger + 1) })
                }
                className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => onUpdate({ equalsPressTrigger: count })}
                className={`min-h-[40px] rounded-lg border text-xs font-semibold font-mono-tabular transition-colors ${
                  config.equalsPressTrigger === count
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {count}=
              </button>
            ))}
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            {config.equalsPressTrigger === 1
              ? `1st press of '=' immediately reveals ${activeResolvedValue}.`
              : `First ${config.equalsPressTrigger - 1} '=' ${
                  config.equalsPressTrigger - 1 === 1 ? 'press shows' : 'presses show'
                } real math · ${ordinalLabel(
                  config.equalsPressTrigger
                )} '=' reveals ${activeResolvedValue}.`}
          </p>
        </div>
        )}
      </div>

      {/* Calculator Look & Spectator Behavior */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="space-y-2">
          <div>
            <p className="text-xs font-semibold text-slate-800">Calculator Style</p>
            <p className="text-[11px] text-slate-500">
              {config.theme === 'auto'
                ? 'Auto matches each phone’s own OS & brand (iPhone, Samsung, Xiaomi, OnePlus, Android)'
                : 'Forces this calculator look on both Magician & Spectator phones'}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'auto', label: 'Auto (Phone)' },
                { id: 'ios', label: 'iPhone' },
                { id: 'samsung', label: 'Samsung' },
                { id: 'xiaomi', label: 'Xiaomi' },
                { id: 'oneplus', label: 'OnePlus' },
                { id: 'android', label: 'Pixel / Android' },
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

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-800">Spectator Before Throw</p>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'calculator', label: 'Calculator' },
                { id: 'blank', label: 'Blank' },
              ] as { id: CalcIdleLook; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ spectatorIdleLook: opt.id })}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium ${
                  config.spectatorIdleLook === opt.id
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
            <p className="text-xs font-semibold text-slate-800">Shatter &amp; Dissolve</p>
            <p className="text-[11px] text-slate-500">When pieces crumble on /c</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'auto_after_view', label: 'Auto' },
                { id: 'manual_remote', label: 'Remote Tap' },
              ] as { id: CalcShatterMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ shatterMode: opt.id })}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  config.shatterMode === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {config.shatterMode === 'auto_after_view' && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-slate-800">Delay Before Crumble</p>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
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
        )}

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">After Vanish</p>
            <p className="text-[11px] text-slate-500">Clears Back stack (open /c in Incognito for 0 history)</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'google_replace', label: 'Exit Google' },
                { id: 'blank', label: 'Stay Blank' },
              ] as { id: CalcAfterVanish; label: string }[]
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

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">Teleport Vibration</p>
            <p className="text-[11px] text-slate-500">
              Buzzes spectator&apos;s Android phone on arrival (tap /c once before placing face-down)
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { id: 'strong', label: 'Strong' },
                { id: 'subtle', label: 'Subtle' },
                { id: 'off', label: 'Off' },
              ] as { id: CalcSpectatorVibration; label: string }[]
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
      </div>

      <TrickManualPanel trickId="calc" />
    </div>
  );
}
