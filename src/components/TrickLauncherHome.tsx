import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Calculator, Check, Copy, Globe, Settings, X } from 'lucide-react';
import {
  resolveActivePresetValue,
  type CalcConfig,
  type CalcHubPublicState,
} from '../server/calcTeleportHub.ts';
import { CalculatorForceSettings } from './CalculatorForceSettings.tsx';

interface TrickLauncherHomeProps {
  onSelectTrick: (trick: 'web' | 'calc') => void;
}

const DEFAULT_CALC_CONFIG: CalcConfig = {
  theme: 'ios',
  forceEnabled: true,
  activePreset: 'dob',
  dobValue: '14081998',
  todayFormat: 'DDMMYYYY',
  todayCustomOverride: '',
  customValue: '786042',
  liveTimeFormat: 'HHMM',
  liveTimeOffsetMin: 0,
  liveTimeCustomOverride: '',
  equalsPressTrigger: 2,
  forceValue: '14081998',
  forceMode: 'direct_equals',
  toxicStepTrigger: 2,
  spectatorIdleLook: 'calculator',
  shatterMode: 'auto_after_view',
  shatterDelaySec: 5,
  afterVanishAction: 'google_replace',
  spectatorVibration: 'strong',
};

const PRESET_LABEL: Record<CalcConfig['activePreset'], string> = {
  dob: 'Date of Birth',
  today: "Today's Date",
  custom: 'Custom',
  live_time: 'Live Time',
};

export function TrickLauncherHome({ onSelectTrick }: TrickLauncherHomeProps) {
  const [publicOrigin, setPublicOrigin] = useState<string>(() => window.location.origin);
  const [webSpectators, setWebSpectators] = useState(0);
  const [calcSpectators, setCalcSpectators] = useState(0);
  const [calcConfig, setCalcConfig] = useState<CalcConfig>(DEFAULT_CALC_CONFIG);
  const [calcSettingsOpen, setCalcSettingsOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<'web' | 'calc' | null>(null);
  const configSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPatchRef = useRef<Partial<CalcConfig> | null>(null);

  useEffect(() => {
    document.title = 'Select Routine';
  }, []);

  useEffect(() => {
    let active = true;

    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { publicUrl?: string | null } | null) => {
        if (!active || !data) return;
        const host = window.location.hostname;
        const isLocalOrPreview =
          host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app');
        if (data.publicUrl && isLocalOrPreview) {
          setPublicOrigin(data.publicUrl.replace(/\/+$/, ''));
        } else {
          setPublicOrigin(window.location.origin);
        }
      })
      .catch(() => {});

    const fetchStates = (includeConfig: boolean) => {
      fetch('/api/sync/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { spectatorCount?: number } | null) => {
          if (active && typeof d?.spectatorCount === 'number') {
            setWebSpectators(d.spectatorCount);
          }
        })
        .catch(() => {});

      fetch('/api/calc/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: CalcHubPublicState | null) => {
          if (!active || !d) return;
          if (typeof d.spectatorCount === 'number') setCalcSpectators(d.spectatorCount);
          if (includeConfig && d.config) {
            setCalcConfig((prev) => ({ ...prev, ...d.config }));
          }
        })
        .catch(() => {});
    };

    fetchStates(true);
    const timer = setInterval(() => fetchStates(false), 3000);
    return () => {
      active = false;
      clearInterval(timer);
      if (configSyncTimerRef.current) clearTimeout(configSyncTimerRef.current);
    };
  }, []);

  const flushPendingCalcConfig = useCallback(async () => {
    if (configSyncTimerRef.current) {
      clearTimeout(configSyncTimerRef.current);
      configSyncTimerRef.current = null;
    }
    const patch = pendingPatchRef.current;
    if (!patch) return;
    pendingPatchRef.current = null;
    try {
      const res = await fetch('/api/calc/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      });
      if (res.ok) {
        const d = (await res.json()) as CalcHubPublicState;
        if (d?.config) {
          setCalcConfig((prev) => ({ ...prev, ...d.config }));
        }
      }
    } catch {
      // ignore network error
    }
  }, []);

  const updateCalcConfig = useCallback(
    (patch: Partial<CalcConfig>) => {
      setCalcConfig((prev) => ({ ...prev, ...patch }));
      pendingPatchRef.current = { ...(pendingPatchRef.current ?? {}), ...patch };
      if (configSyncTimerRef.current) clearTimeout(configSyncTimerRef.current);
      configSyncTimerRef.current = setTimeout(() => {
        void flushPendingCalcConfig();
      }, 120);
    },
    [flushPendingCalcConfig]
  );

  const launchCalculatorFullscreen = () => {
    const el = document.documentElement;
    if (typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
      el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
        el.requestFullscreen().catch(() => {});
      });
    }
    void flushPendingCalcConfig().finally(() => {
      onSelectTrick('calc');
    });
  };

  const baseHost = useMemo(
    () => publicOrigin.replace(/\/+$/, '').replace(/^https?:\/\//i, ''),
    [publicOrigin]
  );

  const webLink = `${publicOrigin.replace(/\/+$/, '')}/s`;
  const calcLink = `${publicOrigin.replace(/\/+$/, '')}/c`;
  const resolvedPreview = resolveActivePresetValue(calcConfig);

  const copyLink = async (e: React.MouseEvent, id: 'web' | 'calc', url: string) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F7F8FA] text-[#111827] flex flex-col justify-center px-5 py-10 sm:px-8">
      <div className="w-full max-w-4xl mx-auto space-y-8">
        <header className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Choose Routine
          </h1>
          <p className="text-sm text-slate-500 max-w-xl">
            Select which illusion to launch on your phone. Open spectator links in an Incognito tab
            for zero Chrome history.
          </p>
        </header>

        <main className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
          {/* Trick 1: Web Prediction */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectTrick('web')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectTrick('web');
              }
            }}
            className="group bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left hover:border-slate-300 transition-all active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#1A73E8] flex items-center justify-center">
                  <Globe className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {webSpectators > 0 ? `${webSpectators} connected` : '01'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">Web Prediction</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Google Chrome search clone with 9 sites, Number Force, and instant face-down
                  spectator redirect.
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Link</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/s
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'web', webLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'web' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'web' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="w-full min-h-[46px] px-4 rounded-xl bg-slate-900 group-hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between transition-colors">
                <span>Open Web Prediction</span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>
          </div>

          {/* Trick 2: Magic Calculator Teleport (with Direct Settings right inside card!) */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl bg-[#FFF4E5] text-[#EA580C] flex items-center justify-center">
                  <Calculator className="w-6 h-6" />
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {calcSpectators > 0 ? `${calcSpectators} connected` : '02'}
                </span>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">Calculator Teleport</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Opens fullscreen with zero bars. Tap{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">%</span> 3 times
                  inside calculator to unlock Back &amp; Settings.
                </p>
                <p className="text-xs text-slate-500 pt-0.5">
                  {PRESET_LABEL[calcConfig.activePreset]} ·{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    {resolvedPreview}
                  </span>{' '}
                  · {calcConfig.equalsPressTrigger}= press
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Spectator Link</p>
                  <p className="font-mono-tabular text-xs font-semibold text-slate-800 truncate">
                    {baseHost}/c
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => void copyLink(e, 'calc', calcLink)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedId === 'calc' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'calc' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCalcSettingsOpen(true)}
                  className="min-h-[46px] px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>

                <button
                  type="button"
                  onClick={launchCalculatorFullscreen}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between transition-colors"
                >
                  <span>Open Calculator</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* Calculator Force Settings Sheet right on 19cart.shop */}
      {calcSettingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setCalcSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Calculator Force Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose 1 of 4 presets &amp; set how many &lsquo;=&rsquo; presses reveal it
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCalcSettingsOpen(false)}
                aria-label="Close calculator settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <CalculatorForceSettings config={calcConfig} onUpdate={updateCalcConfig} />

            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalcSettingsOpen(false)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalcSettingsOpen(false);
                  launchCalculatorFullscreen();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <span>Save &amp; Launch Fullscreen</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
