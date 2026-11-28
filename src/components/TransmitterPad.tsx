import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  Bluetooth,
  EyeOff,
  Fingerprint,
  RotateCcw,
  Sparkles,
  Watch,
} from 'lucide-react';
import type { ActiveSessionState, GestureMappings, TransmitterAction } from '../types/magic.ts';
import { DEFAULT_GESTURE_MAPPINGS, getEffectById } from '../data/effects.ts';

interface TransmitterPadProps {
  sessionState: ActiveSessionState | null;
  onCommand: (command: string, payload?: Record<string, unknown>) => void;
  hapticEnabled: boolean;
}

const ACTION_LABELS: Record<TransmitterAction, string> = {
  next_effect: 'Next Effect',
  prev_effect: 'Previous Effect',
  trigger_reveal: 'Trigger Reveal',
  confirm_interaction: 'Confirm Interaction',
  reset_session: 'Reset Session',
  toggle_force: 'Toggle Force Mode',
  ping_haptic: 'Silent Haptic Ping',
};

export function TransmitterPad({ sessionState, onCommand, hapticEnabled }: TransmitterPadProps) {
  const [mappings, setMappings] = useState<GestureMappings>(DEFAULT_GESTURE_MAPPINGS);
  const [blackout, setBlackout] = useState(false);
  const [watchGlance, setWatchGlance] = useState(false);
  const [bluetoothEnabled, setBluetoothEnabled] = useState(true);
  const [notificationsGranted, setNotificationsGranted] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [lastGestureFeedback, setLastGestureFeedback] = useState<string>('Ready for gesture or key input');

  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastTapRef = useRef<number>(0);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTapCountRef = useRef(0);

  const vibrate = (pattern: number | number[]) => {
    if (hapticEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  };

  const executeAction = (action: TransmitterAction, sourceLabel: string) => {
    setLastGestureFeedback(`${sourceLabel} → ${ACTION_LABELS[action]}`);
    if (action === 'ping_haptic') {
      vibrate([35, 50, 35]);
      return;
    }
    if (action === 'trigger_reveal') {
      vibrate([60, 40, 120]);
    } else {
      vibrate(30);
    }
    onCommand(action, {});
  };

  // Optional Bluetooth Keyboard / Remote Clicker support
  useEffect(() => {
    if (!bluetoothEnabled || !sessionState) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'Escape' && blackout) {
        setBlackout(false);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        executeAction(mappings.swipeLeft, `Key ${e.key}`);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        executeAction(mappings.swipeRight, `Key ${e.key}`);
      } else if (e.key === 'ArrowUp' || e.key === 'Enter') {
        e.preventDefault();
        executeAction(mappings.swipeUp, `Key ${e.key}`);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        executeAction(mappings.swipeDown, `Key ${e.key}`);
      } else if (e.key === ' ') {
        e.preventDefault();
        executeAction(mappings.doubleTap, 'Key Space');
      } else if (e.key.toLowerCase() === 'b') {
        setBlackout((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [bluetoothEnabled, sessionState, mappings, blackout]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    touchStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    longPressTimerRef.current = setTimeout(() => {
      touchStartRef.current = null;
      executeAction(mappings.longPress, 'Long Press');
    }, 620);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (Math.max(absX, absY) >= 42) {
      if (absX > absY) {
        if (dx < 0) executeAction(mappings.swipeLeft, 'Swipe Left');
        else executeAction(mappings.swipeRight, 'Swipe Right');
      } else {
        if (dy < 0) executeAction(mappings.swipeUp, 'Swipe Up');
        else executeAction(mappings.swipeDown, 'Swipe Down');
      }
      return;
    }

    const now = Date.now();
    if (now - lastTapRef.current < 320) {
      lastTapRef.current = 0;
      executeAction(mappings.doubleTap, 'Double Tap');
    } else {
      lastTapRef.current = now;
    }
  };

  const enableWatchNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setLastGestureFeedback('Notifications not supported on this browser');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotificationsGranted(perm === 'granted');
    if (perm === 'granted') {
      new Notification('Magic Mind Transmitter Ready', {
        body: 'Spectator inputs will mirror directly to your phone and paired watch notifications.',
      });
    }
  };

  const latestSeat = sessionState?.spectators.slice().reverse().find((s) => s.latestInput);
  const currentEffect = getEffectById(sessionState?.activeEffectId || 'web-search');

  // Fullscreen Blackout Stealth Pad (looks like an off phone screen)
  if (blackout) {
    return (
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        style={{ touchAction: 'none' }}
        className="fixed inset-0 z-50 bg-black select-none flex flex-col justify-between p-6"
      >
        <div className="flex justify-between items-start">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              exitTapCountRef.current += 1;
              if (exitTapCountRef.current >= 2) {
                exitTapCountRef.current = 0;
                setBlackout(false);
              }
              setTimeout(() => {
                exitTapCountRef.current = 0;
              }, 800);
            }}
            className="text-[11px] text-amber-400/20 hover:text-amber-400/60 px-2 py-1"
          >
            Double-tap to exit stealth
          </button>
          <span className="text-[11px] font-mono-tabular text-slate-500/25">
            {currentEffect.shortTitle}
          </span>
        </div>

        <div className="text-center pointer-events-none">
          <p className="font-mono-tabular text-2xl text-amber-200/35 tracking-wide">
            {latestSeat?.latestInput || 'Waiting...'}
          </p>
          <p className="text-[11px] text-slate-600/30 mt-2">{lastGestureFeedback}</p>
        </div>

        <div className="flex justify-between text-[10px] text-slate-700/35 pointer-events-none">
          <span>↑ {ACTION_LABELS[mappings.swipeUp]}</span>
          <span>↓ {ACTION_LABELS[mappings.swipeDown]}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-slate-100">Stealth Transmitter</h2>
          <p className="text-sm text-slate-400">
            Control effects, reveals, and resets invisibly via touch gestures, Bluetooth clickers, or watch notifications.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWatchGlance((v) => !v)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
              watchGlance
                ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                : 'bg-[#0F1524] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Watch className="w-3.5 h-3.5" />
            Watch Glance
          </button>
          <button
            type="button"
            onClick={() => setBlackout(true)}
            disabled={!sessionState}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <EyeOff className="w-3.5 h-3.5" />
            Blackout Stealth Mode
          </button>
        </div>
      </div>

      {/* Optional Compact Smartwatch Glance Card */}
      {watchGlance && (
        <div className="max-w-[260px] bg-black border-2 border-amber-500/40 rounded-3xl p-5 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-amber-400/80">
            <span>WRIST GLANCE</span>
            <span className="font-mono-tabular">{sessionState?.sessionCode || 'OFFLINE'}</span>
          </div>
          <p className="text-lg font-bold text-white leading-snug break-words">
            {latestSeat?.latestInput || 'No input yet'}
          </p>
          <p className="text-xs text-slate-400">
            {latestSeat?.label || 'Awaiting spectator'} · {currentEffect.shortTitle}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Interactive Gesture Surface */}
        <div className="lg:col-span-7 flex flex-col">
          <div
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            style={{ touchAction: 'none' }}
            className="flex-1 min-h-[300px] bg-[#090D18] border border-amber-500/20 rounded-2xl p-6 flex flex-col justify-between select-none cursor-grab active:cursor-grabbing relative overflow-hidden"
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <ArrowUp className="w-3.5 h-3.5 text-amber-400" />
                {ACTION_LABELS[mappings.swipeUp]}
              </span>
              <span className="font-mono-tabular text-slate-500">
                {sessionState ? `Active: ${currentEffect.shortTitle}` : 'Start a session first'}
              </span>
            </div>

            <div className="my-8 text-center space-y-2 pointer-events-none">
              <Fingerprint className="w-10 h-10 text-amber-400/70 mx-auto" />
              <p className="text-sm font-medium text-slate-200">Swipe, Double-Tap, or Long-Press Here</p>
              <p className="text-xs font-mono-tabular text-blue-300">{lastGestureFeedback}</p>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="inline-flex items-center gap-1">
                <ArrowLeft className="w-3.5 h-3.5 text-blue-400" />
                {ACTION_LABELS[mappings.swipeLeft]}
              </span>
              <span className="inline-flex items-center gap-1">
                <ArrowDown className="w-3.5 h-3.5 text-slate-400" />
                {ACTION_LABELS[mappings.swipeDown]}
              </span>
              <span className="inline-flex items-center gap-1">
                {ACTION_LABELS[mappings.swipeRight]}
                <ArrowRight className="w-3.5 h-3.5 text-blue-400" />
              </span>
            </div>
          </div>

          {/* Quick Large Tactile Performance Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
            <button
              type="button"
              disabled={!sessionState}
              onClick={() => executeAction('prev_effect', 'Tap')}
              className="h-12 rounded-xl bg-[#0F1524] border border-slate-800 hover:border-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200"
            >
              Previous Effect
            </button>
            <button
              type="button"
              disabled={!sessionState}
              onClick={() => executeAction('next_effect', 'Tap')}
              className="h-12 rounded-xl bg-[#0F1524] border border-slate-800 hover:border-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200"
            >
              Next Effect
            </button>
            <button
              type="button"
              disabled={!sessionState}
              onClick={() => executeAction('trigger_reveal', 'Tap')}
              className="h-12 rounded-xl bg-amber-500/20 border border-amber-400/40 hover:bg-amber-500/30 disabled:opacity-40 text-xs font-semibold text-amber-200 inline-flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Trigger Reveal
            </button>
            <button
              type="button"
              disabled={!sessionState}
              onClick={() => executeAction('reset_session', 'Tap')}
              className="h-12 rounded-xl bg-[#0F1524] border border-slate-800 hover:border-red-500/40 disabled:opacity-40 text-xs font-medium text-slate-300 inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Configurable Gesture & Hardware Bindings */}
        <div className="lg:col-span-5 bg-[#0C111E] border border-slate-800/80 rounded-2xl p-5 space-y-5">
          <h3 className="text-sm font-semibold text-slate-100">Gesture & Hardware Mappings</h3>

          <div className="space-y-3">
            {(
              [
                ['swipeLeft', 'Swipe Left / Key →'],
                ['swipeRight', 'Swipe Right / Key ←'],
                ['swipeUp', 'Swipe Up / Key ↑ / Enter'],
                ['swipeDown', 'Swipe Down / Key ↓'],
                ['doubleTap', 'Double Tap / Space'],
                ['longPress', 'Long Press (0.6s)'],
              ] as Array<[keyof GestureMappings, string]>
            ).map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-400">{label}</span>
                <select
                  value={mappings[key]}
                  onChange={(e) =>
                    setMappings((prev) => ({ ...prev, [key]: e.target.value as TransmitterAction }))
                  }
                  className="bg-[#060911] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                >
                  {Object.entries(ACTION_LABELS).map(([actKey, actLabel]) => (
                    <option key={actKey} value={actKey}>
                      {actLabel}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="border-t border-slate-800 pt-4 space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-xs text-slate-300 inline-flex items-center gap-2">
                <Bluetooth className="w-4 h-4 text-blue-400" />
                Bluetooth Keyboard / Page Turner
              </span>
              <input
                type="checkbox"
                checked={bluetoothEnabled}
                onChange={(e) => setBluetoothEnabled(e.target.checked)}
                className="w-4 h-4 accent-blue-600"
              />
            </label>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-300 inline-flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" />
                Smartwatch Push Mirroring
              </span>
              <button
                type="button"
                onClick={enableWatchNotifications}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#131B2E] border border-slate-700 text-slate-200 hover:border-amber-400/50"
              >
                {notificationsGranted ? 'Enabled' : 'Enable Alerts'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
