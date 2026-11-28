import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Battery,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  Clock,
  Code2,
  Copy,
  Flashlight,
  Link2,
  Mic,
  MicOff,
  OctagonAlert,
  Play,
  Power,
  QrCode,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { useRemoteFlashController } from '../hooks/useRemoteFlashSession.ts';
import {
  BluetoothRemoteManager,
  type BluetoothRemoteStatus,
} from '../lib/bluetoothRemote.ts';
import { FlashlightController } from '../lib/flashlightController.ts';
import {
  SoundTriggerEngine,
  type SoundLevelTelemetry,
} from '../lib/soundTriggerEngine.ts';
import {
  DEFAULT_BUTTON_MAPPING,
  REMOTE_ACTION_LABELS,
  type ButtonMapping,
  type FlashPattern,
  type FlashlightLiveState,
  type RemoteActionType,
  type RemoteButtonKey,
  type RemotePerformanceMode,
} from '../types/remoteFlash.ts';
import { QRCodeBox } from './QRCodeBox.tsx';
import { RemoteFlashSpectator } from './RemoteFlashSpectator.tsx';

const MODE_CARDS: Array<{ id: RemotePerformanceMode; code: string; title: string; desc: string }> = [
  {
    id: 'bluetooth_remote',
    code: 'MODE A',
    title: 'Bluetooth Remote',
    desc: 'Pair BLE or HID remote (Buttons A / B / C / D)',
  },
  {
    id: 'sound_trigger',
    code: 'MODE B',
    title: 'Sound Trigger',
    desc: 'Foreground finger snap or clap fires chosen effect',
  },
  {
    id: 'qr_remote',
    code: 'MODE C',
    title: 'QR Remote',
    desc: '4-word link & QR code paired via real-time cloud backend',
  },
  {
    id: 'screen_illusion',
    code: 'MODE D',
    title: 'Screen Illusion',
    desc: 'Pure black spectator screen + controlled white flash',
  },
];

const MAPPABLE_ACTIONS: RemoteActionType[] = [
  'flashlight_on',
  'flashlight_off',
  'flashlight_once',
  'flashlight_twice',
  'flashlight_continuous',
  'screen_flash_once',
  'screen_flash_double',
  'screen_flash_pulse',
  'screen_black',
  'custom_reveal',
  'reset',
];

function formatCountdown(expiresAt: number, now: number): string {
  const diff = Math.max(0, expiresAt - now);
  const mins = Math.floor(diff / 60_000);
  const secs = Math.floor((diff % 60_000) / 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function RemoteFlashPanel() {
  // Session state
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [controlSecret, setControlSecret] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [selectedMode, setSelectedMode] = useState<RemotePerformanceMode>('qr_remote');
  const [expiryMinutes, setExpiryMinutes] = useState<number>(45);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Configurable domain (defaults to live verified origin; never assumes unregistered domain)
  const defaultOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const [customDomain, setCustomDomain] = useState<string>(defaultOrigin);
  const [wordInputs, setWordInputs] = useState<[string, string, string, string]>([
    'magic',
    'remote',
    'flash',
    'control',
  ]);
  const [copiedFlag, setCopiedFlag] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Local device hardware controllers (magician phone / native Android bridge)
  const localTorchRef = useRef<FlashlightController | null>(null);
  const btManagerRef = useRef<BluetoothRemoteManager | null>(null);
  const soundEngineRef = useRef<SoundTriggerEngine | null>(null);

  const [localTorchState, setLocalTorchState] = useState<FlashlightLiveState>('off');
  const [localTorchCap, setLocalTorchCap] = useState<'native_android' | 'browser_torch' | 'unsupported'>('unsupported');
  const [torchNotice, setTorchNotice] = useState<string | null>(null);

  const [btStatus, setBtStatus] = useState<BluetoothRemoteStatus>({
    mode: 'disconnected',
    connected: false,
    deviceName: null,
    batteryPct: null,
    webBluetoothSupported: false,
    nativeAndroidAvailable: false,
    compatibilityNote: 'Checking Bluetooth capabilities...',
  });
  const [btNotice, setBtNotice] = useState<string | null>(null);

  const [soundRunning, setSoundRunning] = useState(false);
  const [soundTelemetry, setSoundTelemetry] = useState<SoundLevelTelemetry>({
    levelPct: 0,
    noiseFloorPct: 0,
    thresholdPct: 0,
  });
  const [soundNotice, setSoundNotice] = useState<string | null>(null);

  // Live preview & native Kotlin guide drawer
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [androidGuideOpen, setAndroidGuideOpen] = useState(false);

  const { state, connectionStatus, errorMessage, sendCommand } = useRemoteFlashController({
    sessionId,
    controlSecret,
  });

  // Refs for latest callback closures (BLE / Sound triggers)
  const stateRef = useRef(state);
  stateRef.current = state;
  const sendCommandRef = useRef(sendCommand);
  sendCommandRef.current = sendCommand;

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (state?.pathWords) {
      setWordInputs([...state.pathWords] as [string, string, string, string]);
    }
  }, [state?.pathString]);

  // Execute action locally on magician device AND broadcast remotely to paired spectator devices
  const executeRemoteAction = useCallback(
    async (
      action: RemoteActionType,
      source: 'magician' | 'bluetooth' | 'sound',
      note?: string
    ) => {
      const current = stateRef.current;
      const flashCfg = current?.flashlight || {
        pulseMs: 220,
        doubleGapMs: 180,
        continuousDurationMs: 2500,
      };

      // Local hardware torch execution (when magician device itself is Android Native / Android Chrome)
      if (action === 'emergency_stop') {
        localTorchRef.current?.emergencyStop();
        soundEngineRef.current?.stop();
        if (current) {
          await sendCommandRef.current('emergency_stop', {});
        }
        return;
      }

      if (action === 'reset') {
        void localTorchRef.current?.turnOff();
        if (current) {
          await sendCommandRef.current('reset_session', {});
        }
        return;
      }

      if (action === 'flashlight_on') void localTorchRef.current?.turnOn();
      if (action === 'flashlight_off') void localTorchRef.current?.turnOff();
      if (action === 'flashlight_once') void localTorchRef.current?.flashOnce(flashCfg);
      if (action === 'flashlight_twice') void localTorchRef.current?.flashTwice(flashCfg);
      if (action === 'flashlight_continuous') void localTorchRef.current?.flashContinuous(flashCfg);

      if (current) {
        await sendCommandRef.current('trigger_action', { action, source, note });
      }
    },
    []
  );

  // Initialize local Torch & Bluetooth managers
  useEffect(() => {
    const torch = new FlashlightController({
      onStateChange: (s) => setLocalTorchState(s),
      onError: (msg) => setTorchNotice(msg),
    });
    localTorchRef.current = torch;
    setLocalTorchCap(torch.getCapability());
    setLocalTorchState(torch.getState());

    const bt = new BluetoothRemoteManager(
      (nextStatus) => setBtStatus(nextStatus),
      (button, rawLabel) => {
        const mapping = stateRef.current?.buttonMapping || DEFAULT_BUTTON_MAPPING;
        const mappedAction = mapping[button];
        setBtNotice(`Button ${button} pressed (${rawLabel}) -> ${REMOTE_ACTION_LABELS[mappedAction]}`);
        void executeRemoteAction(mappedAction, 'bluetooth', `Button ${button}`);
      }
    );
    btManagerRef.current = bt;
    setBtStatus(bt.getStatus());

    return () => {
      torch.emergencyStop();
      torch.releaseCamera();
      bt.dispose();
      soundEngineRef.current?.stop();
    };
  }, [executeRemoteAction]);

  // Keep Sound Trigger settings synchronized with engine
  useEffect(() => {
    if (soundEngineRef.current && state?.sound) {
      soundEngineRef.current.updateSettings(state.sound);
    }
  }, [state?.sound]);

  const handleCreateSession = async (useCustomWords = false) => {
    setCreating(true);
    try {
      const res = await fetch('/api/remote-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: selectedMode,
          expiryMinutes,
          pathWords: useCustomWords ? wordInputs : undefined,
        }),
      });
      if (!res.ok) throw new Error('Unable to create remote flash session.');
      const data = (await res.json()) as {
        sessionId: string;
        controlSecret: string;
        pathWords: [string, string, string, string];
      };
      setSessionId(data.sessionId);
      setControlSecret(data.controlSecret);
      setWordInputs(data.pathWords);
    } catch (err) {
      setShareFeedback(err instanceof Error ? err.message : 'Could not create session.');
    } finally {
      setCreating(false);
    }
  };

  const handleEndSession = async () => {
    localTorchRef.current?.emergencyStop();
    soundEngineRef.current?.stop();
    await sendCommand('end_session', {});
    setSessionId(null);
    setControlSecret(null);
    setSimulatorOpen(false);
  };

  const handleToggleSoundTrigger = async () => {
    setSoundNotice(null);
    if (soundRunning) {
      soundEngineRef.current?.stop();
      setSoundRunning(false);
      return;
    }

    const cfg = state?.sound || {
      sensitivity: 68,
      noiseFilter: 45,
      minIntervalMs: 850,
      targetAction: 'screen_flash_once' as RemoteActionType,
    };

    const engine = new SoundTriggerEngine(cfg, {
      onLevel: (t) => setSoundTelemetry(t),
      onStateChange: (running) => setSoundRunning(running),
      onError: (msg) => setSoundNotice(msg),
      onTrigger: (peakPct) => {
        const targetAction = stateRef.current?.sound.targetAction || 'screen_flash_once';
        setSoundNotice(
          `Snap/clap detected (${peakPct}%) -> ${REMOTE_ACTION_LABELS[targetAction]}`
        );
        void executeRemoteAction(targetAction, 'sound', `Peak ${peakPct}%`);
      },
    });
    soundEngineRef.current = engine;
    const result = await engine.start();
    setSoundNotice(result.message);
  };

  const cleanDomain = useMemo(() => {
    const trimmed = customDomain.trim().replace(/\/+$/, '');
    if (!trimmed) return defaultOrigin;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }, [customDomain, defaultOrigin]);

  const spectatorFourWordUrl = state ? `${cleanDomain}${state.pathString}` : '';
  const connectedDevices = state?.devices.filter((d) => d.connected) || [];
  const primaryDevice = connectedDevices[0] || state?.devices[0] || null;

  const handleCopyUrl = async () => {
    if (!spectatorFourWordUrl) return;
    try {
      await navigator.clipboard.writeText(spectatorFourWordUrl);
      setCopiedFlag(true);
      setTimeout(() => setCopiedFlag(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleShareUrl = async () => {
    if (!spectatorFourWordUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Interactive Stage Link',
          text: 'Open this link in your mobile browser:',
          url: spectatorFourWordUrl,
        });
        setShareFeedback('Shared via system share sheet.');
        return;
      } catch {
        // fallback to copy
      }
    }
    await handleCopyUrl();
    setShareFeedback('Link copied to clipboard (Web Share unavailable in this browser).');
  };

  const updateMapping = (btn: RemoteButtonKey, action: RemoteActionType) => {
    const next: ButtonMapping = {
      ...(state?.buttonMapping || DEFAULT_BUTTON_MAPPING),
      [btn]: action,
    };
    void sendCommand('update_settings', { buttonMapping: next });
  };

  return (
    <div className="space-y-6">
      {/* Top Emergency & Mode Header Bar */}
      <section className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-amber-400 font-medium">
              Advanced Remote Magic & Flash Control Module
            </p>
            <h1 className="font-display text-2xl text-slate-100">
              Remote Flash, Bluetooth, Sound Trigger & Screen Illusion
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setAndroidGuideOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#11192D] hover:bg-[#192643] border border-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Code2 className="w-3.5 h-3.5 text-amber-400" />
              Android Kotlin Module
            </button>

            {state && (
              <>
                <button
                  type="button"
                  onClick={() => void executeRemoteAction(state.selectedEffect, 'magician', 'Test button')}
                  className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  Test Selected Effect
                </button>

                <button
                  type="button"
                  onClick={() => void executeRemoteAction('emergency_stop', 'magician')}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <OctagonAlert className="w-4 h-4" />
                  Emergency Stop
                </button>

                <button
                  type="button"
                  onClick={() => void handleEndSession()}
                  className="px-3.5 py-2 rounded-xl bg-red-950/60 hover:bg-red-900/70 border border-red-500/40 text-red-200 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Power className="w-3.5 h-3.5" />
                  End Session
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4 Performance Modes Selector (Mode A, B, C, D) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {MODE_CARDS.map((m) => {
            const active = (state?.mode || selectedMode) === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedMode(m.id);
                  if (state) void sendCommand('set_mode', { mode: m.id });
                }}
                className={`p-4 text-left rounded-xl border transition-colors ${
                  active
                    ? 'bg-[#111B33] border-[#2563EB]'
                    : 'bg-[#070B14] border-slate-800 hover:border-slate-700'
                }`}
              >
                <p className="text-[11px] font-mono-tabular text-amber-300">{m.code}</p>
                <p className="text-sm font-semibold text-slate-100 mt-0.5">{m.title}</p>
                <p className="text-xs text-slate-400 mt-1">{m.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Launch bar when no Remote Flash session is active */}
        {!state && (
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-400">Session Expiry</label>
                <select
                  value={expiryMinutes}
                  onChange={(e) => setExpiryMinutes(Number(e.target.value))}
                  className="bg-[#060911] border border-slate-800 rounded-lg px-3 py-1.5 text-xs font-mono-tabular text-slate-200"
                >
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                  <option value={45}>45 min</option>
                  <option value={90}>90 min</option>
                  <option value={180}>3 hours</option>
                </select>
              </div>
              <p className="text-xs text-slate-400">
                Generates a unique 4-word spectator URL + QR code & secure pairing channel.
              </p>
            </div>

            <button
              type="button"
              disabled={creating}
              onClick={() => void handleCreateSession(false)}
              className="px-6 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {creating ? 'Creating Remote Session...' : 'Generate Remote Flash Session'}
            </button>
          </div>
        )}
      </section>

      {/* LIVE STATUS TELEMETRY BAR (Section 7 Requirements) */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3.5 rounded-xl bg-[#0C111E] border border-slate-800/80 space-y-1">
          <p className="text-[11px] text-slate-500">Connected Devices</p>
          <p className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-blue-400 shrink-0" />
            {connectedDevices.length} Paired
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#0C111E] border border-slate-800/80 space-y-1">
          <p className="text-[11px] text-slate-500">Bluetooth Remote</p>
          <p className="text-sm font-semibold text-slate-100 flex items-center gap-1.5 truncate">
            {btStatus.connected ? (
              <BluetoothConnected className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <BluetoothOff className="w-4 h-4 text-slate-500 shrink-0" />
            )}
            <span className="truncate">{btStatus.connected ? btStatus.deviceName || 'Paired' : 'Disconnected'}</span>
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#0C111E] border border-slate-800/80 space-y-1">
          <p className="text-[11px] text-slate-500">Receiver Channel</p>
          <p className="text-sm font-semibold text-slate-100 flex items-center gap-1.5 capitalize">
            <Wifi
              className={`w-4 h-4 shrink-0 ${
                connectionStatus === 'connected' ? 'text-emerald-400' : 'text-amber-400'
              }`}
            />
            {state ? connectionStatus : 'Standby'}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#0C111E] border border-slate-800/80 space-y-1">
          <p className="text-[11px] text-slate-500">Sound Detection</p>
          <p className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
            {soundRunning ? (
              <Mic className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <MicOff className="w-4 h-4 text-slate-500 shrink-0" />
            )}
            {soundRunning ? 'Listening' : 'Off'}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#0C111E] border border-slate-800/80 space-y-1">
          <p className="text-[11px] text-slate-500">Flashlight Status</p>
          <p className="text-sm font-semibold text-slate-100 flex items-center gap-1.5 uppercase">
            <Flashlight className="w-4 h-4 text-amber-400 shrink-0" />
            {primaryDevice?.flashlightState && primaryDevice.flashlightState !== 'unsupported'
              ? primaryDevice.flashlightState
              : localTorchState}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-[#0C111E] border border-slate-800/80 space-y-1">
          <p className="text-[11px] text-slate-500">Selected Effect</p>
          <p className="text-xs font-semibold text-amber-200 truncate pt-0.5">
            {REMOTE_ACTION_LABELS[state?.selectedEffect || 'screen_flash_once']}
          </p>
        </div>
      </section>

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200">
          {errorMessage}
        </div>
      )}

      {/* MAIN 12-COL WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT 7 COLS: FLASHLIGHT CONTROL, SCREEN FLASH ILLUSION, BLUETOOTH & SOUND ENGINE */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. FLASHLIGHT CONTROL DECK */}
          <section className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Flashlight className="w-4 h-4 text-amber-400" />
                  Hardware Flashlight Control
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Android Native CameraManager module + local Android Chrome torch where supported
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const res = await localTorchRef.current?.requestPermissionAndInit();
                  if (res) {
                    setLocalTorchCap(res.capability);
                    setTorchNotice(res.message);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-[#141F36] hover:bg-[#1E2E4F] text-xs font-medium text-slate-200"
              >
                Check / Request Torch Permission
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#070B14] border border-slate-800 text-[11px] text-slate-400 leading-relaxed">
              <strong className="text-slate-200">Hardware Compatibility:</strong>{' '}
              {localTorchCap === 'native_android'
                ? 'Native Android CameraManager bridge detected — direct hardware LED flash enabled.'
                : localTorchCap === 'browser_torch'
                ? 'Local Android Chrome torch capability detected (requires explicit Camera permission). Ordinary web browsers cannot universally control a separate phone’s LED torch without Android Native app or Screen Flash Illusion.'
                : 'This browser does not expose hardware LED torch APIs (normal on desktop & iOS Safari). Use the included Android Native Kotlin module for LED torch control, or use Screen Flash Illusion below on any phone.'}
            </div>

            {torchNotice && (
              <p className="text-xs text-amber-300 bg-amber-950/30 border border-amber-400/25 rounded-lg px-3 py-2">
                {torchNotice}
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {(
                [
                  ['flashlight_on', 'Torch ON'],
                  ['flashlight_off', 'Torch OFF'],
                  ['flashlight_once', 'Flash Once'],
                  ['flashlight_twice', 'Flash Twice'],
                  ['flashlight_continuous', 'Continuous'],
                ] as Array<[RemoteActionType, string]>
              ).map(([act, lbl]) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => {
                    if (state) void sendCommand('update_settings', { selectedEffect: act });
                    void executeRemoteAction(act, 'magician');
                  }}
                  className={`h-11 rounded-xl text-xs font-semibold border transition-colors ${
                    act === 'flashlight_on'
                      ? 'bg-amber-400 hover:bg-amber-300 border-amber-300 text-slate-950'
                      : act === 'flashlight_off'
                      ? 'bg-[#070B14] hover:bg-[#101829] border-slate-700 text-slate-300'
                      : 'bg-[#11192D] hover:bg-[#1A2744] border-slate-700 text-slate-100'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* Adjustable flash timing sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Pulse Timing</span>
                  <span className="font-mono-tabular text-amber-300">
                    {state?.flashlight.pulseMs ?? 220} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={1200}
                  step={20}
                  value={state?.flashlight.pulseMs ?? 220}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      flashlight: { pulseMs: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Double Flash Gap</span>
                  <span className="font-mono-tabular text-amber-300">
                    {state?.flashlight.doubleGapMs ?? 180} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={1000}
                  step={20}
                  value={state?.flashlight.doubleGapMs ?? 180}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      flashlight: { doubleGapMs: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Continuous Duration</span>
                  <span className="font-mono-tabular text-amber-300">
                    {((state?.flashlight.continuousDurationMs ?? 2500) / 1000).toFixed(1)} s
                  </span>
                </div>
                <input
                  type="range"
                  min={500}
                  max={10000}
                  step={250}
                  value={state?.flashlight.continuousDurationMs ?? 2500}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      flashlight: { continuousDurationMs: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </div>
            </div>
          </section>

          {/* 2. SCREEN FLASH ILLUSION DECK (Works independently of flashlight hardware) */}
          <section className="bg-[#0C111E] border border-amber-400/25 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  Screen Flash Illusion (Mode D — Universal)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Pure black screen + controlled white flash on any iPhone, Android, or tablet browser
                </p>
              </div>
              {state && (
                <button
                  type="button"
                  onClick={() => setSimulatorOpen((v) => !v)}
                  className="px-3 py-1.5 rounded-lg bg-[#141F36] hover:bg-[#1E2E4F] border border-blue-500/40 text-xs font-medium text-blue-200"
                >
                  {simulatorOpen ? 'Hide Live Screen Simulator' : 'Test Spectator Screen Live'}
                </button>
              )}
            </div>

            {/* Photosensitive safety banner */}
            <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-400/30 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-100/90 leading-relaxed">
                <strong>Photosensitivity Safety Warning:</strong> Avoid prolonged bright white flashes
                aimed at spectators’ eyes. Enable <strong>Reduced-Flash Safe Mode</strong> below for
                photosensitive audiences (caps luminance to 45% and enforces smooth transitions).
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {(
                [
                  ['screen_flash_once', 'White Flash'],
                  ['screen_flash_double', 'Double Flash'],
                  ['screen_flash_pulse', 'Run Pattern'],
                  ['custom_reveal', 'Reveal Text'],
                  ['screen_black', 'Black Reset'],
                ] as Array<[RemoteActionType, string]>
              ).map(([act, lbl]) => (
                <button
                  key={act}
                  type="button"
                  disabled={!state}
                  onClick={() => {
                    void sendCommand('update_settings', { selectedEffect: act });
                    void executeRemoteAction(act, 'magician');
                  }}
                  className={`h-11 rounded-xl text-xs font-semibold border disabled:opacity-40 transition-colors ${
                    act === 'screen_flash_once'
                      ? 'bg-white hover:bg-slate-200 border-white text-slate-950'
                      : act === 'screen_black'
                      ? 'bg-black hover:bg-slate-950 border-slate-700 text-slate-200'
                      : 'bg-[#11192D] hover:bg-[#1A2744] border-slate-700 text-slate-100'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Flash Duration</span>
                  <span className="font-mono-tabular text-amber-300">
                    {state?.screen.durationMs ?? 260} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={2000}
                  step={20}
                  value={state?.screen.durationMs ?? 260}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      screen: { durationMs: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-blue-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Screen Brightness</span>
                  <span className="font-mono-tabular text-amber-300">
                    {state?.screen.brightnessPct ?? 95}%
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={5}
                  value={state?.screen.brightnessPct ?? 95}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      screen: { brightnessPct: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">Flash Pattern</label>
                <select
                  value={state?.screen.pattern ?? 'instant'}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      screen: { pattern: e.target.value as FlashPattern },
                    })
                  }
                  className="w-full h-9 px-2.5 bg-[#060911] border border-slate-800 rounded-lg text-xs text-slate-200"
                >
                  <option value="instant">Instant Crisp Flash</option>
                  <option value="double_pulse">Double Pulse</option>
                  <option value="heartbeat">Heartbeat Rhythm</option>
                  <option value="fade_glow">Smooth Aura Fade</option>
                  <option value="strobe_safe">Safe Slow Pulse (&le;2.5 Hz)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#070B14] border border-slate-800 cursor-pointer">
                <span className="text-xs text-slate-200">Smooth Transitions</span>
                <input
                  type="checkbox"
                  checked={state?.screen.smoothTransition ?? true}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      screen: { smoothTransition: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-blue-500"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#070B14] border border-slate-800 cursor-pointer">
                <span className="text-xs text-slate-200">Reduced-Flash Safe</span>
                <input
                  type="checkbox"
                  checked={state?.screen.reducedFlashSafeMode ?? false}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      screen: { reducedFlashSafeMode: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-amber-400"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#070B14] border border-slate-800 cursor-pointer">
                <span className="text-xs text-slate-200">Spectator Touch Flash</span>
                <input
                  type="checkbox"
                  checked={state?.screen.touchTriggerEnabled ?? true}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      screen: { touchTriggerEnabled: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-blue-500"
                />
              </label>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Custom Reveal Animation Text</label>
              <input
                type="text"
                value={state?.screen.revealText ?? 'LOOK AT THE LIGHT'}
                onChange={(e) =>
                  void sendCommand('update_settings', {
                    screen: { revealText: e.target.value },
                  })
                }
                placeholder="Text shown when Reveal Animation triggers..."
                className="w-full h-9 px-3 bg-[#060911] border border-slate-800 rounded-lg text-xs text-slate-200"
              />
            </div>

            {/* Embedded Live Spectator Screen Illusion Simulator */}
            {simulatorOpen && state && (
              <div className="pt-2 space-y-2">
                <p className="text-xs font-medium text-blue-300">
                  Live Paired Spectator Screen Preview ({state.pathString})
                </p>
                <RemoteFlashSpectator
                  sessionId={state.sessionId}
                  pathString={state.pathString}
                  embedded
                  label="Dashboard Test Phone"
                />
              </div>
            )}
          </section>

          {/* 3. BLUETOOTH REMOTE CONTROL (Mode A) */}
          <section className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Bluetooth className="w-4 h-4 text-blue-400" />
                  Bluetooth Remote Control (Mode A — BLE & HID)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">{btStatus.compatibilityNote}</p>
              </div>

              <div className="flex items-center gap-2">
                {btStatus.batteryPct !== null && (
                  <span className="px-2.5 py-1 rounded-lg bg-[#070B14] border border-slate-800 text-xs font-mono-tabular text-emerald-300 inline-flex items-center gap-1">
                    <Battery className="w-3.5 h-3.5" />
                    {btStatus.batteryPct}%
                  </span>
                )}

                {!btStatus.connected ? (
                  <>
                    <button
                      type="button"
                      disabled={!btStatus.webBluetoothSupported && !btStatus.nativeAndroidAvailable}
                      onClick={async () => {
                        const res = await btManagerRef.current?.connectBle();
                        if (res) setBtNotice(res.message);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white text-xs font-semibold"
                    >
                      Connect BLE Remote
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = btManagerRef.current?.connectHidMode();
                        if (res) setBtNotice(res.message);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#141F36] hover:bg-[#1E2E4F] border border-slate-700 text-slate-200 text-xs font-medium"
                    >
                      Enable HID Remote Keys
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      btManagerRef.current?.disconnect();
                      setBtNotice('Bluetooth remote disconnected.');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-red-950/60 hover:bg-red-900/70 border border-red-500/40 text-red-200 text-xs font-semibold"
                  >
                    Disconnect Remote
                  </button>
                )}
              </div>
            </div>

            {btNotice && (
              <p className="text-xs text-blue-200 bg-blue-950/40 border border-blue-500/30 rounded-lg px-3 py-2">
                {btNotice}
              </p>
            )}

            {/* Custom Button Mapping A / B / C / D */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {(['A', 'B', 'C', 'D'] as RemoteButtonKey[]).map((btn) => {
                const currentAct = (state?.buttonMapping || DEFAULT_BUTTON_MAPPING)[btn];
                return (
                  <div
                    key={btn}
                    className="p-3 rounded-xl bg-[#070B14] border border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-amber-200 font-mono-tabular">
                        Button {btn}
                      </span>
                      <button
                        type="button"
                        onClick={() => void executeRemoteAction(currentAct, 'bluetooth', `Test Button ${btn}`)}
                        className="text-[11px] text-blue-400 hover:underline"
                      >
                        Simulate Press
                      </button>
                    </div>
                    <select
                      value={currentAct}
                      onChange={(e) => updateMapping(btn, e.target.value as RemoteActionType)}
                      className="w-full h-9 px-2.5 bg-[#05070B] border border-slate-800 rounded-lg text-xs text-slate-200"
                    >
                      {MAPPABLE_ACTIONS.map((a) => (
                        <option key={a} value={a}>
                          {REMOTE_ACTION_LABELS[a]}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. SOUND TRIGGER ENGINE (Mode B — Foreground Web Audio API) */}
          <section className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Mic className="w-4 h-4 text-amber-400" />
                  Sound Trigger Engine (Mode B — Snap / Clap)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Foreground-only microphone transient detection — never records or transmits audio
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleToggleSoundTrigger()}
                className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  soundRunning
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                }`}
              >
                {soundRunning ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {soundRunning ? 'Stop Sound Trigger' : 'Start Sound Trigger'}
              </button>
            </div>

            {/* Live foreground level meter & threshold bar */}
            <div className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                <span className="text-slate-400">
                  {soundRunning ? 'Live Foreground Mic Active' : 'Microphone Standby (Released)'}
                </span>
                <span className="text-amber-300">
                  Peak {soundTelemetry.levelPct}% · Floor {soundTelemetry.noiseFloorPct}% · Trigger &ge;{' '}
                  {soundTelemetry.thresholdPct}%
                </span>
              </div>
              <div className="relative h-3 w-full rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-amber-400 transition-all duration-75"
                  style={{ width: `${soundTelemetry.levelPct}%` }}
                />
                {soundRunning && soundTelemetry.thresholdPct > 0 && (
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-red-400"
                    style={{ left: `${Math.min(98, soundTelemetry.thresholdPct)}%` }}
                  />
                )}
              </div>
            </div>

            {soundNotice && (
              <p className="text-xs text-amber-200 bg-amber-950/30 border border-amber-400/25 rounded-lg px-3 py-2">
                {soundNotice}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Sensitivity</span>
                  <span className="font-mono-tabular text-amber-300">
                    {state?.sound.sensitivity ?? 68}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={state?.sound.sensitivity ?? 68}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      sound: { sensitivity: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Noise Filter</span>
                  <span className="font-mono-tabular text-amber-300">
                    {state?.sound.noiseFilter ?? 45}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={state?.sound.noiseFilter ?? 45}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      sound: { noiseFilter: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Min Interval</span>
                  <span className="font-mono-tabular text-amber-300">
                    {state?.sound.minIntervalMs ?? 850} ms
                  </span>
                </div>
                <input
                  type="range"
                  min={250}
                  max={3000}
                  step={50}
                  value={state?.sound.minIntervalMs ?? 850}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      sound: { minIntervalMs: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-amber-400"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">On Snap / Clap Trigger</label>
                <select
                  value={state?.sound.targetAction ?? 'screen_flash_once'}
                  onChange={(e) =>
                    void sendCommand('update_settings', {
                      sound: { targetAction: e.target.value as RemoteActionType },
                    })
                  }
                  className="w-full h-9 px-2.5 bg-[#060911] border border-slate-800 rounded-lg text-xs text-slate-200"
                >
                  <option value="screen_flash_once">Screen White Flash</option>
                  <option value="screen_flash_double">Screen Double Flash</option>
                  <option value="custom_reveal">Custom Reveal Animation</option>
                  <option value="flashlight_once">Flashlight Flash Once</option>
                  <option value="flashlight_twice">Flashlight Flash Twice</option>
                  <option value="flashlight_on">Flashlight ON</option>
                </select>
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT 5 COLS: QUICK REMOTE LINK GENERATOR (4 READABLE WORDS + QR) & TRIGGER HISTORY */}
        <div className="lg:col-span-5 space-y-6">
          {/* QUICK REMOTE LINK GENERATOR (Section 1) */}
          <section className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-amber-400" />
                  Quick Remote Link Generator
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Exactly 4 readable path words + automatic QR pairing
                </p>
              </div>
              {state && (
                <div className="text-right shrink-0">
                  <p className="text-xs font-mono-tabular text-amber-300 flex items-center gap-1 justify-end">
                    <Clock className="w-3.5 h-3.5" />
                    {formatCountdown(state.expiresAt, nowTick)}
                  </p>
                  <button
                    type="button"
                    onClick={() => void sendCommand('extend_expiry', { minutes: 30 })}
                    className="text-[11px] text-blue-400 hover:underline"
                  >
                    +30 min
                  </button>
                </div>
              )}
            </div>

            {/* Configurable Domain Input */}
            <div className="space-y-1.5">
              <label className="text-[11px] text-slate-400">
                Configurable Base Domain (defaults to active host)
              </label>
              <input
                type="text"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="https://your-verified-domain.com"
                className="w-full h-9 px-3 bg-[#060911] border border-slate-800 rounded-lg text-xs font-mono-tabular text-slate-200"
              />
            </div>

            {/* Exact 4 Readable Path Words Editor */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] text-slate-400">4 Readable Path Words</label>
                {state && (
                  <button
                    type="button"
                    onClick={() => void sendCommand('update_path_words', { pathWords: wordInputs })}
                    className="text-[11px] text-amber-300 hover:underline"
                  >
                    Apply 4 Words
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {wordInputs.map((word, idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={word}
                    onChange={(e) => {
                      const next = [...wordInputs] as [string, string, string, string];
                      next[idx] = e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
                      setWordInputs(next);
                    }}
                    className="h-9 px-2.5 bg-[#060911] border border-slate-800 rounded-lg text-xs font-mono-tabular text-amber-200 text-center"
                  />
                ))}
              </div>
            </div>

            {state ? (
              <>
                {/* QR + Link Box */}
                <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                  <QRCodeBox value={spectatorFourWordUrl} size={136} label={state.sessionId} />
                  <div className="flex-1 w-full space-y-2.5 min-w-0">
                    <div className="p-3 rounded-xl bg-[#05070B] border border-amber-400/30">
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        4-Word Spectator URL
                      </p>
                      <p className="font-mono-tabular text-xs text-amber-200 break-all mt-1">
                        {spectatorFourWordUrl}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl()}
                        className="h-9 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedFlag ? 'Copied' : 'Copy Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShareUrl()}
                        className="h-9 rounded-lg bg-[#141F36] hover:bg-[#1E2E4F] text-slate-100 text-xs font-medium inline-flex items-center justify-center gap-1.5"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Share Link
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void executeRemoteAction('reset', 'magician')}
                        className="h-9 rounded-lg bg-[#070B14] hover:bg-[#101829] border border-slate-700 text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        1-Click Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendCommand('update_path_words', {})}
                        className="h-9 rounded-lg bg-[#070B14] hover:bg-[#101829] border border-slate-700 text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        New 4 Words
                      </button>
                    </div>
                  </div>
                </div>

                {shareFeedback && <p className="text-[11px] text-blue-300">{shareFeedback}</p>}

                {/* Paired Devices Roster */}
                {state.devices.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-800/80">
                    <p className="text-xs font-medium text-slate-300">Paired Spectator Devices</p>
                    {state.devices.map((dev) => (
                      <div
                        key={dev.deviceId}
                        className="px-3 py-2 rounded-xl bg-[#070B14] border border-slate-800 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="text-slate-200 font-medium truncate">{dev.label}</p>
                          <p className="text-[11px] text-slate-500">
                            Torch: {dev.torchCapability} · Screen: {dev.screenState}
                            {dev.reducedFlashSafeMode ? ' · Safe Mode' : ''}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-mono-tabular shrink-0 ${
                            dev.connected ? 'text-emerald-400' : 'text-slate-500'
                          }`}
                        >
                          {dev.connected ? 'LIVE' : 'OFFLINE'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="p-5 rounded-xl bg-[#070B14] border border-slate-800 text-center space-y-3">
                <QrCode className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-xs text-slate-400">
                  Click below to generate a secure 4-word spectator URL and QR code.
                </p>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => void handleCreateSession(true)}
                  className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold"
                >
                  Generate With These 4 Words
                </button>
              </div>
            )}
          </section>

          {/* TRIGGER HISTORY LOG */}
          <section className="bg-[#0C111E] border border-slate-800/80 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                Trigger History
              </h2>
              <span className="text-xs font-mono-tabular text-slate-500">
                {state?.history.length || 0} triggers
              </span>
            </div>

            <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
              {(state?.history || []).length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No triggers logged yet. Generate a session and fire a test flash, BLE button, or snap.
                </p>
              ) : (
                state!.history.map((evt) => (
                  <div
                    key={evt.id}
                    className="px-3.5 py-2.5 rounded-xl bg-[#070B14] border border-slate-800/80 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-slate-200 break-words">{evt.summary}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 capitalize">
                        {evt.source} · {evt.action.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono-tabular text-slate-500 shrink-0">
                      {formatClock(evt.timestamp)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {/* ANDROID NATIVE KOTLIN MODULE MODAL */}
      {androidGuideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="max-w-2xl w-full max-h-[85vh] overflow-y-auto bg-[#0C111E] border border-amber-400/30 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                <h3 className="font-display text-lg text-amber-200">
                  Native Android Kotlin Module (Flashlight & BLE)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAndroidGuideOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              For universal hardware LED flashlight control (<code className="text-amber-200">CameraManager.setTorchMode</code>)
              and low-latency Android BLE GATT remote pairing with battery reporting, the complete
              production-ready Kotlin module is included in <code className="text-amber-200">/android-native/</code>:
            </p>

            <ul className="space-y-2 text-xs text-slate-300 bg-[#070B14] border border-slate-800 rounded-xl p-4">
              <li>
                <strong className="text-amber-200">MagicMindFlashlightController.kt</strong> — Hardware LED torch
                ON / OFF / Flash Once / Flash Twice / Continuous Duration + Emergency Stop + runtime permission checks.
              </li>
              <li>
                <strong className="text-amber-200">MagicMindBleManager.kt</strong> — Android 12+ BLE Scanner & GATT
                callback, Battery Service (<code className="text-blue-300">0x180F / 0x2A19</code>), HID button notifications,
                and auto-reconnect.
              </li>
              <li>
                <strong className="text-amber-200">MagicMindWebBridge.kt</strong> — Exposes{' '}
                <code className="text-blue-300">window.MagicMindAndroid</code> into WebView so this exact dashboard
                automatically activates native hardware capabilities.
              </li>
              <li>
                <strong className="text-amber-200">AndroidManifest.xml</strong> — Declares{' '}
                <code className="text-blue-300">CAMERA</code>, <code className="text-blue-300">BLUETOOTH_SCAN</code>,{' '}
                <code className="text-blue-300">BLUETOOTH_CONNECT</code>, and <code className="text-blue-300">RECORD_AUDIO</code>.
              </li>
            </ul>

            <button
              type="button"
              onClick={() => setAndroidGuideOpen(false)}
              className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
