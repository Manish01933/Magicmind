import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Flashlight,
  Mic,
  MicOff,
  ShieldAlert,
  Sparkles,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useRemoteFlashSpectator } from '../hooks/useRemoteFlashSession.ts';
import { FlashlightController } from '../lib/flashlightController.ts';
import { SoundTriggerEngine } from '../lib/soundTriggerEngine.ts';
import type {
  ActiveFlashCommand,
  FlashlightLiveState,
  ScreenFlashSettings,
} from '../types/remoteFlash.ts';

interface RemoteFlashSpectatorProps {
  sessionId: string;
  pathString?: string;
  embedded?: boolean;
  label?: string;
}

export function RemoteFlashSpectator({
  sessionId,
  pathString,
  embedded = false,
  label,
}: RemoteFlashSpectatorProps) {
  const torchRef = useRef<FlashlightController | null>(null);
  const soundRef = useRef<SoundTriggerEngine | null>(null);
  const flashTimersRef = useRef<number[]>([]);
  const lastHandledSeqRef = useRef<number>(0);

  const [torchCap, setTorchCap] = useState<'native_android' | 'browser_torch' | 'unsupported'>(() =>
    new FlashlightController().detectStaticCapability()
  );
  const [torchState, setTorchState] = useState<FlashlightLiveState>('off');
  const [torchMessage, setTorchMessage] = useState<string | null>(null);

  // Photosensitive safety & full-screen black stage consent
  const [safetyAccepted, setSafetyAccepted] = useState<boolean>(embedded);
  const [localReducedFlash, setLocalReducedFlash] = useState<boolean>(false);
  const [localSoundActive, setLocalSoundActive] = useState<boolean>(false);
  const [localSoundError, setLocalSoundError] = useState<string | null>(null);

  // Screen flash visual engine state
  const [flashOpacity, setFlashOpacity] = useState<number>(0);
  const [flashSmooth, setFlashSmooth] = useState<boolean>(true);
  const [revealText, setRevealText] = useState<string | null>(null);
  const [emergencyBanner, setEmergencyBanner] = useState<boolean>(false);
  const [hudVisible, setHudVisible] = useState<boolean>(embedded);

  const { view, connectionStatus, errorMessage, reportDeviceStatus, reportTouchTrigger } =
    useRemoteFlashSpectator({
      sessionId,
      label,
      torchCapability: torchCap,
    });

  // Initialize hardware flashlight controller
  useEffect(() => {
    const ctrl = new FlashlightController({
      onStateChange: (next) => {
        setTorchState(next);
        reportDeviceStatus({ flashlightState: next });
      },
      onError: (msg) => setTorchMessage(msg),
    });
    torchRef.current = ctrl;
    setTorchCap(ctrl.getCapability());
    setTorchState(ctrl.getState());

    return () => {
      ctrl.emergencyStop();
      ctrl.releaseCamera();
    };
  }, [reportDeviceStatus]);

  // Keep Screen Wake Lock active when in black performance stage (non-embedded)
  useEffect(() => {
    if (embedded || !safetyAccepted) return;
    let wakeLock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock?.request) {
      nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          wakeLock = sentinel;
        })
        .catch(() => undefined);
    }
    return () => {
      if (wakeLock) void wakeLock.release().catch(() => undefined);
    };
  }, [embedded, safetyAccepted]);

  const clearFlashTimers = useCallback(() => {
    for (const id of flashTimersRef.current) {
      window.clearTimeout(id);
    }
    flashTimersRef.current = [];
  }, []);

  const executeScreenSequence = useCallback(
    (
      action: ActiveFlashCommand['action'],
      screenCfg: ScreenFlashSettings
    ) => {
      clearFlashTimers();
      setEmergencyBanner(false);

      const safeMode = localReducedFlash || screenCfg.reducedFlashSafeMode;
      // Reduced-flash photosensitive safety caps peak luminance at 45% and enforces smooth fade
      const peakOpacity = safeMode
        ? Math.min(0.45, screenCfg.brightnessPct / 100)
        : Math.max(0.15, Math.min(1, screenCfg.brightnessPct / 100));
      const useSmooth = safeMode ? true : screenCfg.smoothTransition;
      const dur = safeMode ? Math.max(260, screenCfg.durationMs) : screenCfg.durationMs;

      setFlashSmooth(useSmooth);

      if (action === 'screen_black' || action === 'reset') {
        setFlashOpacity(0);
        setRevealText(null);
        reportDeviceStatus({ screenState: 'black' });
        return;
      }

      if (action === 'custom_reveal') {
        setFlashOpacity(peakOpacity * 0.25);
        setRevealText(screenCfg.revealText || 'LOOK AT THE LIGHT');
        reportDeviceStatus({ screenState: 'reveal' });
        flashTimersRef.current.push(
          window.setTimeout(() => {
            setFlashOpacity(0);
          }, Math.min(500, dur))
        );
        return;
      }

      setRevealText(null);
      reportDeviceStatus({ screenState: 'flashing' });

      const schedulePulse = (startMs: number, lengthMs: number, intensity: number) => {
        flashTimersRef.current.push(
          window.setTimeout(() => setFlashOpacity(intensity), startMs)
        );
        flashTimersRef.current.push(
          window.setTimeout(() => setFlashOpacity(0), startMs + lengthMs)
        );
      };

      if (action === 'screen_flash_double' || screenCfg.pattern === 'double_pulse') {
        const gap = safeMode ? 320 : 180;
        schedulePulse(0, dur, peakOpacity);
        schedulePulse(dur + gap, dur, peakOpacity);
        flashTimersRef.current.push(
          window.setTimeout(() => reportDeviceStatus({ screenState: 'black' }), dur * 2 + gap + 60)
        );
        return;
      }

      if (action === 'screen_flash_pulse') {
        if (screenCfg.pattern === 'heartbeat') {
          schedulePulse(0, Math.round(dur * 0.65), peakOpacity * 0.85);
          schedulePulse(Math.round(dur * 0.9), Math.round(dur * 0.95), peakOpacity);
          flashTimersRef.current.push(
            window.setTimeout(() => reportDeviceStatus({ screenState: 'black' }), dur * 2.2)
          );
          return;
        }
        if (screenCfg.pattern === 'fade_glow') {
          setFlashSmooth(true);
          schedulePulse(0, Math.max(450, dur * 1.8), peakOpacity * 0.85);
          flashTimersRef.current.push(
            window.setTimeout(() => reportDeviceStatus({ screenState: 'black' }), Math.max(550, dur * 2))
          );
          return;
        }
        if (screenCfg.pattern === 'strobe_safe') {
          // Capped at <= 2.5 Hz (420ms cycle) to stay below photosensitive flicker thresholds
          const safePulse = safeMode ? 240 : 160;
          const safeGap = safeMode ? 360 : 280;
          const count = safeMode ? 2 : 3;
          for (let i = 0; i < count; i++) {
            schedulePulse(i * (safePulse + safeGap), safePulse, peakOpacity);
          }
          flashTimersRef.current.push(
            window.setTimeout(
              () => reportDeviceStatus({ screenState: 'black' }),
              count * (safePulse + safeGap) + 80
            )
          );
          return;
        }
      }

      // Default: instant controlled white flash
      schedulePulse(0, dur, peakOpacity);
      flashTimersRef.current.push(
        window.setTimeout(() => reportDeviceStatus({ screenState: 'black' }), dur + 60)
      );
    },
    [clearFlashTimers, localReducedFlash, reportDeviceStatus]
  );

  // Execute incoming magician/remote commands in real time
  useEffect(() => {
    const cmd = view?.lastCommand;
    if (!cmd || cmd.seq === lastHandledSeqRef.current) return;
    lastHandledSeqRef.current = cmd.seq;

    if (cmd.action === 'emergency_stop') {
      clearFlashTimers();
      setFlashOpacity(0);
      setRevealText(null);
      setEmergencyBanner(true);
      torchRef.current?.emergencyStop();
      soundRef.current?.stop();
      setLocalSoundActive(false);
      reportDeviceStatus({ screenState: 'black', flashlightState: torchCap === 'unsupported' ? 'unsupported' : 'off' });
      return;
    }

    if (cmd.action === 'reset') {
      clearFlashTimers();
      setFlashOpacity(0);
      setRevealText(null);
      setEmergencyBanner(false);
      void torchRef.current?.turnOff();
      reportDeviceStatus({ screenState: 'black' });
      return;
    }

    if (cmd.action === 'flashlight_on') {
      void torchRef.current?.turnOn();
      return;
    }
    if (cmd.action === 'flashlight_off') {
      void torchRef.current?.turnOff();
      return;
    }
    if (cmd.action === 'flashlight_once') {
      void torchRef.current?.flashOnce(cmd.flashlight);
      return;
    }
    if (cmd.action === 'flashlight_twice') {
      void torchRef.current?.flashTwice(cmd.flashlight);
      return;
    }
    if (cmd.action === 'flashlight_continuous') {
      void torchRef.current?.flashContinuous(cmd.flashlight);
      return;
    }

    if (
      cmd.action === 'screen_flash_once' ||
      cmd.action === 'screen_flash_double' ||
      cmd.action === 'screen_flash_pulse' ||
      cmd.action === 'screen_black' ||
      cmd.action === 'custom_reveal'
    ) {
      executeScreenSequence(cmd.action, cmd.screen);
    }
  }, [view?.lastCommand, clearFlashTimers, executeScreenSequence, reportDeviceStatus, torchCap]);

  // Cleanup timers and sound on unmount
  useEffect(() => {
    return () => {
      clearFlashTimers();
      soundRef.current?.stop();
    };
  }, [clearFlashTimers]);

  const handleEnableTorch = async () => {
    if (!torchRef.current) return;
    const res = await torchRef.current.requestPermissionAndInit();
    setTorchCap(res.capability);
    setTorchMessage(res.message);
    reportDeviceStatus({
      torchCapability: res.capability,
      flashlightState: res.supported ? 'off' : 'unsupported',
    });
  };

  const handleToggleLocalSound = async () => {
    setLocalSoundError(null);
    if (localSoundActive) {
      soundRef.current?.stop();
      setLocalSoundActive(false);
      return;
    }
    const engine = new SoundTriggerEngine(
      {
        sensitivity: 68,
        noiseFilter: 45,
        minIntervalMs: 850,
        targetAction: 'screen_flash_once',
      },
      {
        onStateChange: (running) => setLocalSoundActive(running),
        onError: (msg) => setLocalSoundError(msg),
        onTrigger: () => {
          if (view?.screen) {
            executeScreenSequence('screen_flash_once', view.screen);
          } else {
            executeScreenSequence('screen_flash_once', {
              durationMs: 260,
              brightnessPct: 90,
              pattern: 'instant',
              smoothTransition: true,
              reducedFlashSafeMode: localReducedFlash,
              touchTriggerEnabled: true,
              revealText: '',
            });
          }
        },
      }
    );
    soundRef.current = engine;
    const res = await engine.start();
    if (!res.ok) setLocalSoundError(res.message);
  };

  const handleStageTap = () => {
    if (!view || view.emergencyStopped || view.status !== 'active') return;
    if (!view.screen.touchTriggerEnabled) return;
    executeScreenSequence('screen_flash_once', view.screen);
    reportTouchTrigger('screen_flash_once');
  };

  // Expired / Ended / Error view
  if (errorMessage || view?.status === 'expired' || view?.status === 'ended') {
    return (
      <div
        className={`${
          embedded ? 'min-h-[420px] rounded-2xl border border-slate-800' : 'min-h-screen'
        } bg-[#05070B] text-slate-200 flex items-center justify-center p-6`}
      >
        <div className="max-w-sm w-full bg-[#0C111E] border border-slate-800 rounded-2xl p-6 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
          <h2 className="font-display text-lg text-slate-100">
            {view?.status === 'expired'
              ? 'Session Expired'
              : view?.status === 'ended'
              ? 'Performance Ended'
              : 'Session Unavailable'}
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            {errorMessage || 'This remote session is no longer active. Ask the performer for a fresh link.'}
          </p>
        </div>
      </div>
    );
  }

  // Photosensitive Safety Warning Gate (required before full-screen flash mode)
  if (!safetyAccepted) {
    return (
      <div className="min-h-screen bg-[#05070B] text-slate-100 flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-[#0C111E] border border-amber-400/30 rounded-3xl p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <p className="text-xs text-amber-300 font-medium">Interactive Visual Effect</p>
              <h1 className="font-display text-lg text-slate-100">Photosensitivity & Device Notice</h1>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            This live magic illusion displays a pure black screen followed by controlled white screen
            flashes. Avoid staring directly at bright flashes for prolonged periods. If you are
            sensitive to bright light or flashing imagery, enable{' '}
            <strong className="text-amber-200">Reduced-Flash Safe Mode</strong> below.
          </p>

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#070B14] border border-slate-800 cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-slate-100">Reduced-Flash Safe Mode</p>
              <p className="text-[11px] text-slate-400">
                Caps brightness to soft 45% glow and enforces gentle fade transitions
              </p>
            </div>
            <input
              type="checkbox"
              checked={localReducedFlash}
              onChange={(e) => {
                setLocalReducedFlash(e.target.checked);
                reportDeviceStatus({ reducedFlashSafeMode: e.target.checked });
              }}
              className="w-4 h-4 accent-amber-400 shrink-0"
            />
          </label>

          {/* Optional explicit hardware torch authorization (Android Chrome / Native only) */}
          <div className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
                <Flashlight className="w-3.5 h-3.5 text-amber-400" />
                Hardware Flashlight (Optional)
              </span>
              <span className="text-[11px] font-mono-tabular text-slate-400">
                {torchCap === 'native_android'
                  ? 'Android Native Ready'
                  : torchCap === 'browser_torch'
                  ? 'Android Chrome Torch'
                  : 'Screen Illusion Mode'}
              </span>
            </div>
            {torchCap !== 'unsupported' ? (
              <button
                type="button"
                onClick={() => void handleEnableTorch()}
                className="w-full py-2 rounded-lg bg-[#141F36] hover:bg-[#1E2E4F] text-slate-200 text-xs font-medium transition-colors"
              >
                Authorize Local Flashlight Permission
              </button>
            ) : (
              <p className="text-[11px] text-slate-500">
                Ordinary browsers on iPhone/desktop cannot control the rear LED flash. Full-Screen
                Flash Illusion runs independently and works smoothly on every phone.
              </p>
            )}
            {torchMessage && <p className="text-[11px] text-amber-300">{torchMessage}</p>}
          </div>

          <button
            type="button"
            onClick={() => {
              setSafetyAccepted(true);
              reportDeviceStatus({
                screenState: 'black',
                reducedFlashSafeMode: localReducedFlash,
              });
            }}
            className="w-full h-12 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors"
          >
            Enter Full-Screen Performance Stage
          </button>

          {pathString && (
            <p className="text-center text-[11px] font-mono-tabular text-slate-500">
              Paired Channel: {pathString}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Full-Screen Pure Black Screen + Controlled White Flash Illusion Stage
  return (
    <div
      className={`${
        embedded ? 'min-h-[420px] rounded-2xl border border-slate-800' : 'min-h-screen'
      } relative bg-black text-white select-none overflow-hidden flex flex-col justify-between`}
      onClick={handleStageTap}
    >
      {/* Controlled White Flash Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-white z-20"
        style={{
          opacity: flashOpacity,
          transition: flashSmooth ? 'opacity 140ms ease-out' : 'none',
        }}
      />

      {/* Custom Reveal Text Overlay */}
      {revealText && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-8 text-center">
          <div className="space-y-3 animate-pulse">
            <Sparkles className="w-7 h-7 text-amber-400 mx-auto" />
            <p className="font-display text-3xl sm:text-5xl text-amber-200 tracking-wider">
              {revealText}
            </p>
          </div>
        </div>
      )}

      {/* Subtle top-left toggle to show/hide spectator utility HUD without ruining the black illusion */}
      <div
        className="relative z-40 p-3 flex items-center justify-between"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setHudVisible((v) => !v)}
          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] text-slate-500 hover:text-slate-200 transition-colors"
        >
          {hudVisible ? 'Hide Controls' : 'Stage'}
        </button>

        {hudVisible && (
          <div className="flex items-center gap-2 text-[11px] font-mono-tabular">
            <span className="inline-flex items-center gap-1 text-slate-400">
              {connectionStatus === 'connected' ? (
                <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-400" />
              )}
              {connectionStatus}
            </span>
            {torchState !== 'unsupported' && (
              <span className="px-2 py-0.5 rounded bg-white/10 text-amber-300">
                Torch: {torchState.toUpperCase()}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Emergency Stop notice (only visible if magician triggered emergency stop) */}
      {emergencyBanner && (
        <div className="relative z-30 mx-auto px-4 py-2 rounded-xl bg-red-950/70 border border-red-500/40 text-xs text-red-200">
          Emergency Stop Active — All flashes halted.
        </div>
      )}

      {/* Optional compact bottom controls when HUD is visible */}
      <div
        className="relative z-40 p-3 flex flex-wrap items-center justify-between gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        {hudVisible ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !localReducedFlash;
                  setLocalReducedFlash(next);
                  reportDeviceStatus({ reducedFlashSafeMode: next });
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                  localReducedFlash || view?.screen.reducedFlashSafeMode
                    ? 'bg-amber-400/20 border-amber-400/50 text-amber-200'
                    : 'bg-white/5 border-white/15 text-slate-300'
                }`}
              >
                {localReducedFlash || view?.screen.reducedFlashSafeMode
                  ? 'Reduced-Flash Safe: ON'
                  : 'Reduced-Flash: OFF'}
              </button>

              <button
                type="button"
                onClick={() => void handleToggleLocalSound()}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border inline-flex items-center gap-1 transition-colors ${
                  localSoundActive
                    ? 'bg-blue-600/30 border-blue-400 text-blue-100'
                    : 'bg-white/5 border-white/15 text-slate-300'
                }`}
              >
                {localSoundActive ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                {localSoundActive ? 'Snap Mic: ON' : 'Snap Mic'}
              </button>

              {torchCap !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void handleEnableTorch()}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/5 border border-white/15 text-slate-300 inline-flex items-center gap-1"
                >
                  <Flashlight className="w-3 h-3 text-amber-400" />
                  Torch Permission
                </button>
              )}
            </div>

            {embedded && (
              <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                <Zap className="w-3 h-3 text-amber-400" />
                Tap black stage to test touch flash
              </span>
            )}
            {localSoundError && <p className="w-full text-[11px] text-red-300">{localSoundError}</p>}
          </>
        ) : (
          <div className="h-4" />
        )}
      </div>
    </div>
  );
}
