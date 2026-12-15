import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Calculator, Check, Copy, Globe } from 'lucide-react';

interface TrickLauncherHomeProps {
  onSelectTrick: (trick: 'web' | 'calc') => void;
}

export function TrickLauncherHome({ onSelectTrick }: TrickLauncherHomeProps) {
  const [publicOrigin, setPublicOrigin] = useState<string>(() => window.location.origin);
  const [webSpectators, setWebSpectators] = useState(0);
  const [calcSpectators, setCalcSpectators] = useState(0);
  const [copiedId, setCopiedId] = useState<'web' | 'calc' | null>(null);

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

    const fetchCounts = () => {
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
        .then((d: { spectatorCount?: number } | null) => {
          if (active && typeof d?.spectatorCount === 'number') {
            setCalcSpectators(d.spectatorCount);
          }
        })
        .catch(() => {});
    };

    fetchCounts();
    const timer = setInterval(fetchCounts, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const baseHost = useMemo(
    () => publicOrigin.replace(/\/+$/, '').replace(/^https?:\/\//i, ''),
    [publicOrigin]
  );

  const webLink = `${publicOrigin.replace(/\/+$/, '')}/s`;
  const calcLink = `${publicOrigin.replace(/\/+$/, '')}/c`;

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
            Select which illusion to launch on your phone. Each routine has its own remote spectator
            link.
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

          {/* Trick 2: Magic Calculator Teleport */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              const el = document.documentElement;
              if (typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
                el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
              }
              onSelectTrick('calc');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                const el = document.documentElement;
                if (typeof el.requestFullscreen === 'function' && !document.fullscreenElement) {
                  el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
                }
                onSelectTrick('calc');
              }
            }}
            className="group bg-white rounded-3xl border border-slate-200/90 p-6 flex flex-col justify-between gap-6 text-left hover:border-slate-300 transition-all active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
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
                  Opens fullscreen with zero bars. Tap <span className="font-mono-tabular font-semibold text-slate-800">%</span> 3
                  times to unlock Back &amp; Settings. Long-press to float &amp; throw to{' '}
                  <span className="font-mono-tabular text-slate-800">/c</span>.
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

              <div className="w-full min-h-[46px] px-4 rounded-xl bg-slate-900 group-hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-between transition-colors">
                <span>Open Magic Calculator</span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
