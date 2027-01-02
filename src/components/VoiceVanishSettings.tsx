import React, { useEffect, useRef, useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type { CalcTheme } from '../server/calcTeleportHub.ts';
import type { VoiceVanishAfterAction, VoiceVanishConfig } from '../server/voiceVanishHub.ts';

interface VoiceVanishSettingsProps {
  config: VoiceVanishConfig;
  onUpdate: (patch: Partial<VoiceVanishConfig>) => void;
}

export function VoiceVanishSettings({ config, onUpdate }: VoiceVanishSettingsProps) {
  const [triggerKey, setTriggerKey] = useState('');
  const [triggerFixedByEnv, setTriggerFixedByEnv] = useState(false);
  const [triggerError, setTriggerError] = useState(false);
  const [triggerCopied, setTriggerCopied] = useState(false);
  const [triggerRotating, setTriggerRotating] = useState(false);
  const [testStatus, setTestStatus] = useState<string | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const isDevPreviewHost =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

  useEffect(() => {
    let active = true;
    setTriggerError(false);
    fetch('/api/voice/trigger-info', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP'))))
      .then((info: { triggerKey?: string; fixedByEnv?: boolean }) => {
        if (!active || !info?.triggerKey) return;
        setTriggerKey(info.triggerKey);
        setTriggerFixedByEnv(Boolean(info.fixedByEnv));
      })
      .catch(() => {
        if (active) setTriggerError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const remoteTriggerUrl =
    triggerKey && typeof window !== 'undefined'
      ? `${window.location.origin}/api/voice/trigger?key=${encodeURIComponent(triggerKey)}`
      : '';

  const handleCopyTriggerUrl = async () => {
    if (!remoteTriggerUrl) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(remoteTriggerUrl);
      ok = true;
    } catch {
      try {
        urlInputRef.current?.select();
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setTriggerCopied(true);
      setTimeout(() => setTriggerCopied(false), 1800);
    }
  };

  const handleTestTrigger = async () => {
    if (!remoteTriggerUrl) return;
    setTestStatus('Testing...');
    try {
      const res = await fetch(remoteTriggerUrl, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { deliveredCount?: number };
        setTestStatus(`OK · Sent to ${data.deliveredCount ?? 0} spectator`);
      } else {
        setTestStatus(`Failed (HTTP ${res.status})`);
      }
    } catch {
      setTestStatus('Network error');
    }
  };

  const handleRotateTriggerKey = async () => {
    if (triggerRotating || triggerFixedByEnv) return;
    setTriggerRotating(true);
    try {
      const res = await fetch('/api/voice/trigger-rotate', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { triggerKey?: string; fixedByEnv?: boolean };
        if (data.triggerKey) setTriggerKey(data.triggerKey);
        setTriggerFixedByEnv(Boolean(data.fixedByEnv));
      }
    } catch {
      // ignore
    } finally {
      setTriggerRotating(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Locked-Screen Volume Down Trigger URL (MacroDroid / Tasker / iOS Shortcut) */}
      <div className="rounded-2xl bg-slate-900 text-white p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-white">
              Locked-Screen Volume Down Trigger URL
            </p>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Copy this secret URL into MacroDroid so Volume Down triggers the trick even while locked
            </p>
          </div>
          {!triggerFixedByEnv && triggerKey && (
            <button
              type="button"
              onClick={() => void handleRotateTriggerKey()}
              disabled={triggerRotating}
              title="Generate a new secret key"
              className="min-h-[32px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white inline-flex items-center gap-1 shrink-0"
            >
              <RefreshCw className={`w-3 h-3 ${triggerRotating ? 'animate-spin' : ''}`} />
              <span>New Key</span>
            </button>
          )}
        </div>

        {isDevPreviewHost && (
          <div className="rounded-xl bg-amber-500/20 border border-amber-400/40 px-3 py-2 text-[11px] text-amber-100 leading-relaxed">
            <span className="font-semibold text-amber-200">Important:</span> Yeh{' '}
            <span className="font-mono-tabular">ais-dev</span> link MacroDroid ko block karta hai (login redirect). Pehle app ko{' '}
            <span className="font-semibold text-white">Publish / Share</span> karo, phir{' '}
            <span className="font-mono-tabular">ais-pre-...</span> (ya apne live domain) se yeh URL copy karo!
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            ref={urlInputRef}
            type="text"
            readOnly
            value={
              remoteTriggerUrl ||
              (triggerError ? 'Could not load URL — refresh page' : 'Loading trigger URL...')
            }
            onFocus={(e) => e.currentTarget.select()}
            aria-label="MacroDroid secret trigger URL"
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-white/10 border border-white/15 text-[11px] font-mono-tabular text-white focus:outline-none focus:border-white/40 min-w-0"
          />
          <button
            type="button"
            onClick={() => void handleCopyTriggerUrl()}
            disabled={!remoteTriggerUrl}
            className="min-h-[40px] px-3.5 rounded-xl bg-white text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            {triggerCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{triggerCopied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-[11px] text-slate-300 leading-relaxed flex-1 min-w-[180px]">
            <span className="font-semibold text-white">MacroDroid:</span> Volume Down (Long Press) → HTTP GET → Vibrate.
            {triggerFixedByEnv ? ' Key is fixed by server settings.' : ''}
          </p>
          <button
            type="button"
            onClick={() => void handleTestTrigger()}
            disabled={!remoteTriggerUrl}
            className="min-h-[30px] px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium text-white shrink-0 disabled:opacity-50"
          >
            {testStatus || 'Test URL'}
          </button>
        </div>
      </div>
      {/* Calculator Theme */}
      <div className="space-y-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">Calculator Style</p>
          <p className="text-[11px] text-slate-500">
            Auto matches each phone&apos;s own brand (iPhone, Samsung, Xiaomi, OnePlus, Pixel)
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
              { id: 'android', label: 'Pixel' },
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

      {/* Exact Timeline Sliders */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-slate-900">Sequence Timing (After Erase / Trigger)</p>
          <p className="text-[11px] text-slate-500 font-mono-tabular leading-relaxed">
            Erase → buzz {config.longVibDelaySec}s → #1 at{' '}
            {(config.longVibDelaySec + config.firstRevealDelaySec).toFixed(1).replace(/\.0$/, '')}s
            → #2 at{' '}
            {(
              config.longVibDelaySec +
              config.firstRevealDelaySec +
              config.perNumberIntervalSec
            )
              .toFixed(1)
              .replace(/\.0$/, '')}
            s → +{config.holdBeforeBreakSec}s → Break + Smoke + Black
          </p>
        </div>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-600">
            <span>Vibration delay after full erase</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {config.longVibDelaySec.toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={2}
            max={25}
            step={0.5}
            value={config.longVibDelaySec}
            onChange={(e) => onUpdate({ longVibDelaySec: Number(e.target.value) })}
            className="w-full accent-slate-900"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-600">
            <span>1st digit appears after vibration</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {config.firstRevealDelaySec.toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={15}
            step={0.5}
            value={config.firstRevealDelaySec}
            onChange={(e) => onUpdate({ firstRevealDelaySec: Number(e.target.value) })}
            className="w-full accent-slate-900"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-600">
            <span>Gap after short buzz for each next number</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {config.perNumberIntervalSec.toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={8}
            step={0.5}
            value={config.perNumberIntervalSec}
            onChange={(e) => onUpdate({ perNumberIntervalSec: Number(e.target.value) })}
            className="w-full accent-slate-900"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-600">
            <span>Wait after all numbers visible</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {config.holdBeforeBreakSec.toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={15}
            step={0.5}
            value={config.holdBeforeBreakSec}
            onChange={(e) => onUpdate({ holdBeforeBreakSec: Number(e.target.value) })}
            className="w-full accent-slate-900"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-600">
            <span>Gap between breaking each number</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {config.breakIntervalSec.toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={3.5}
            step={0.1}
            value={config.breakIntervalSec}
            onChange={(e) => onUpdate({ breakIntervalSec: Number(e.target.value) })}
            className="w-full accent-slate-900"
          />
        </label>

        <label className="block space-y-1">
          <div className="flex justify-between text-[11px] text-slate-600">
            <span>Calculator smoke dissolve duration</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {config.smokeDurationSec.toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={1.2}
            max={5}
            step={0.2}
            value={config.smokeDurationSec}
            onChange={(e) => onUpdate({ smokeDurationSec: Number(e.target.value) })}
            className="w-full accent-slate-900"
          />
        </label>
      </div>

      {/* Auto-Erase Trigger, Vibration & After Vanish */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">Auto-Start on Full Erase</p>
            <p className="text-[11px] text-slate-500">
              Starts silently when spectator erases their number (AC/C or Backspace to 0)
            </p>
          </div>
          <button
            type="button"
            onClick={() => onUpdate({ eraseAutoTrigger: !config.eraseAutoTrigger })}
            className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold transition-colors ${
              config.eraseAutoTrigger
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            {config.eraseAutoTrigger ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-800">Pocket Vibration Cues</p>
            <p className="text-[11px] text-slate-500">
              Strong buzz at {config.longVibDelaySec}s + short buzz {config.perNumberIntervalSec}s before each next digit
            </p>
          </div>
          <button
            type="button"
            onClick={() => onUpdate({ vibrationEnabled: !config.vibrationEnabled })}
            className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold transition-colors ${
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
            <p className="text-xs font-semibold text-slate-800">After Smoke Vanishes</p>
            <p className="text-[11px] text-slate-500">
              Pure black screen reopens after 3 taps anywhere
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { id: 'blank', label: 'Black (3-Tap)' },
                { id: 'google_replace', label: 'Exit Google' },
              ] as { id: VoiceVanishAfterAction; label: string }[]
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

      <TrickManualPanel trickId="voice" />
    </div>
  );
}
