import React, { useState } from 'react';
import { TrickManualPanel } from './TrickManualPanel.tsx';
import { Hash, Power, Smartphone, Sparkles } from 'lucide-react';
import type {
  AmazonRegion,
  BrowserTheme,
  NumberForceConfig,
  NumberForceTiming,
  SpectatorLookMode,
  SyncHubPublicState,
} from '../server/syncRevealHub.ts';
import { SyncSpectatorReceiver } from './SyncSpectatorReceiver.tsx';

interface WebForceSettingsProps {
  hubState: SyncHubPublicState;
  googleUsesImages: boolean;
  openOnMyPhone: boolean;
  onToggleGoogleImages: (val: boolean) => void;
  onToggleOpenOnMyPhone: (val: boolean) => void;
  onUpdateConfig: (patch: {
    armed?: boolean;
    aiSmartFix?: boolean;
    amazonRegion?: AmazonRegion;
    spectatorLook?: SpectatorLookMode;
    browserTheme?: BrowserTheme;
    numberForce?: Partial<NumberForceConfig>;
  }) => void;
}

export function WebForceSettings({
  hubState,
  googleUsesImages,
  openOnMyPhone,
  onToggleGoogleImages,
  onToggleOpenOnMyPhone,
  onUpdateConfig,
}: WebForceSettingsProps) {
  const [showSimulator, setShowSimulator] = useState(false);

  return (
    <div className="space-y-4">
      {/* Browser Style */}
      <div className="space-y-2">
        <div>
          <p className="text-xs font-semibold text-slate-800">Browser Style</p>
          <p className="text-[11px] text-slate-500">
            {hubState.browserTheme === 'auto'
              ? 'Auto matches each phone’s own browser (Safari, Samsung, Mi, OnePlus, Chrome)'
              : 'Forces this browser style on both Magician & Spectator phones'}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
          {(
            [
              { id: 'auto', label: 'Auto (Phone)' },
              { id: 'safari', label: 'iPhone Safari' },
              { id: 'samsung', label: 'Samsung' },
              { id: 'xiaomi', label: 'Xiaomi' },
              { id: 'oneplus', label: 'OnePlus' },
              { id: 'android', label: 'Chrome Android' },
            ] as { id: BrowserTheme; label: string }[]
          ).map((bt) => (
            <button
              key={bt.id}
              type="button"
              onClick={() => onUpdateConfig({ browserTheme: bt.id })}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-medium transition-colors truncate ${
                hubState.browserTheme === bt.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              {bt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Spectator Chrome Clone Look */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-800">Spectator Screen (/s)</p>
          <p className="text-[11px] text-slate-500">Choose Google layout on spectator phone</p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => onUpdateConfig({ spectatorLook: 'favorites' })}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              hubState.spectatorLook === 'favorites'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600'
            }`}
          >
            Google + Icons
          </button>
          <button
            type="button"
            onClick={() => onUpdateConfig({ spectatorLook: 'chrome_google' })}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              hubState.spectatorLook === 'chrome_google'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600'
            }`}
          >
            Minimal Google
          </button>
        </div>
      </div>

      {/* Google Search vs Google Images */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-800">Google Icon Opens</p>
          <p className="text-[11px] text-slate-500">Choose web search or Google Images</p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => onToggleGoogleImages(false)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              !googleUsesImages ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Search
          </button>
          <button
            type="button"
            onClick={() => onToggleGoogleImages(true)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              googleUsesImages ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Images
          </button>
        </div>
      </div>

      {/* After Search on My Phone */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-800">After Search on My Phone</p>
          <p className="text-[11px] text-slate-500">Open real page here too, or reset silently</p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => onToggleOpenOnMyPhone(true)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              openOnMyPhone ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Open Site
          </button>
          <button
            type="button"
            onClick={() => onToggleOpenOnMyPhone(false)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              !openOnMyPhone ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Stay Here
          </button>
        </div>
      </div>

      {/* Amazon Store */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-slate-800">Amazon Store</p>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['amazon.in', 'amazon.com', 'amazon.co.uk'] as AmazonRegion[]).map((reg) => (
            <button
              key={reg}
              type="button"
              onClick={() => onUpdateConfig({ amazonRegion: reg })}
              className={`px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors ${
                hubState.amazonRegion === reg
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              {reg.replace('amazon.', '')}
            </button>
          ))}
        </div>
      </div>

      {/* Armed + AI Fix */}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          onClick={() => onUpdateConfig({ armed: !hubState.armed })}
          className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
            hubState.armed
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-slate-50 border-slate-200 text-slate-500'
          }`}
        >
          <Power className="w-3.5 h-3.5" />
          <span>{hubState.armed ? 'Link Armed' : 'Disarmed'}</span>
        </button>

        <button
          type="button"
          onClick={() => onUpdateConfig({ aiSmartFix: !hubState.aiSmartFix })}
          className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
            hubState.aiSmartFix
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-slate-50 border-slate-200 text-slate-500'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{hubState.aiSmartFix ? 'AI Fix On' : 'AI Fix Off'}</span>
        </button>
      </div>

      {/* Covert Number Force */}
      <div className="space-y-3 pt-3 border-t border-slate-100">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-slate-700 shrink-0" />
              <p className="text-xs font-semibold text-slate-900">
                Number Force (PIN / Birthday)
              </p>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {hubState.numberForce.enabled
                ? `Active · Target: ${hubState.numberForce.targetNumber}`
                : 'Off · Normal Google search active'}
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateConfig({
                numberForce: {
                  enabled: !hubState.numberForce.enabled,
                  targetNumber: hubState.numberForce.targetNumber || '1408',
                },
              })
            }
            className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold shrink-0 transition-colors ${
              hubState.numberForce.enabled
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            {hubState.numberForce.enabled ? 'Force ON' : 'Force OFF'}
          </button>
        </div>

        <div className="space-y-2.5 bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80">
          <div className="space-y-1.5">
            <label
              htmlFor="home-number-force-target"
              className="block text-[11px] font-medium text-slate-600"
            >
              Secret Target PIN, Birthday, or Number
            </label>
            <input
              id="home-number-force-target"
              type="text"
              value={hubState.numberForce.targetNumber}
              onChange={(e) =>
                onUpdateConfig({
                  numberForce: { targetNumber: e.target.value.slice(0, 40) },
                })
              }
              placeholder="e.g. 1408 or 14/08/1998"
              autoComplete="off"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base font-mono-tabular font-semibold text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-semibold text-slate-700">Force Mode</span>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(
                [
                  { id: 'on_submit', label: 'Force on Submit' },
                  { id: 'keystroke_mask', label: 'Keystroke Mask' },
                ] as { id: NumberForceTiming; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateConfig({ numberForce: { forceTiming: opt.id } })}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    hubState.numberForce.forceTiming === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  numberForce: { autoDisarm: !hubState.numberForce.autoDisarm },
                })
              }
              className={`min-h-[44px] px-2.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                hubState.numberForce.autoDisarm
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              {hubState.numberForce.autoDisarm ? 'Auto-Off: ON' : 'Auto-Off: OFF'}
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateConfig({
                  numberForce: { singlePhoneForce: !hubState.numberForce.singlePhoneForce },
                })
              }
              className={`min-h-[44px] px-2.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                hubState.numberForce.singlePhoneForce
                  ? 'bg-blue-50 border-blue-200 text-blue-700'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              {hubState.numberForce.singlePhoneForce ? '1-Phone Force: ON' : '1-Phone Force: OFF'}
            </button>
          </div>
        </div>
      </div>

      {/* Test Spectator Phone */}
      <div className="pt-2 border-t border-slate-100 space-y-3">
        <button
          type="button"
          onClick={() => setShowSimulator((v) => !v)}
          className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          <Smartphone className="w-4 h-4" />
          <span>{showSimulator ? 'Hide Spectator Phone Preview' : 'Test Spectator Phone Here'}</span>
        </button>

        {showSimulator && (
          <div className="pt-1">
            <SyncSpectatorReceiver simulated />
          </div>
        )}
      </div>

      <TrickManualPanel trickId="web" />
    </div>
  );
}
