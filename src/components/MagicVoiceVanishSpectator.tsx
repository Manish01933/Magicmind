import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isValidCalcTheme, type ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import type {
  VoiceVanishConfig,
  VoiceVanishSession,
} from '../server/voiceVanishHub.ts';
import {
  CalculatorFace,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import { VoiceVanishSmokeCanvas } from './VoiceVanishSmokeCanvas.tsx';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
} from '../hooks/useRoutineScreenLock.ts';

interface MagicVoiceVanishSpectatorProps {
  simulated?: boolean;
}

type SpectatorStage = 'standby' | 'revealing' | 'breaking' | 'smoking' | 'vanished';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function ShatteringNumberChip({
  value,
  isBroken,
}: {
  value: string;
  isBroken: boolean;
}) {
  // Deterministic shard scatter directions for crisp glass/ash break illusion
  const shards = ['−18px,-16px', '20px,-14px', '−10px,18px', '22px,14px', '2px,-24px', '−26px,4px'];
  return (
    <span className="relative inline-flex items-center justify-center">
      <span
        className={`inline-block font-mono-tabular font-semibold transition-all duration-500 ${
          isBroken
            ? 'opacity-0 scale-125 blur-[2px] -translate-y-2'
            : 'opacity-100 scale-100'
        }`}
      >
        {value}
      </span>
      {isBroken &&
        shards.map((offset, idx) => {
          const [tx, ty] = offset.split(',');
          return (
            <span
              key={idx}
              aria-hidden="true"
              className="pointer-events-none absolute w-2 h-2 rounded-sm bg-white/80"
              style={{
                transform: `translate(${tx.replace('−', '-')}, ${ty.replace('−', '-')}) rotate(${idx * 42}deg) scale(0.1)`,
                opacity: 0,
                transition: 'transform 560ms ease-out, opacity 560ms ease-out',
              }}
            />
          );
        })}
    </span>
  );
}

export function MagicVoiceVanishSpectator({
  simulated = false,
}: MagicVoiceVanishSpectatorProps) {
  const [config, setConfig] = useState<VoiceVanishConfig>({
    theme: 'auto',
    firstRevealDelaySec: 4,
    perNumberIntervalSec: 3,
    longVibDelaySec: 10,
    holdBeforeBreakSec: 5,
    breakIntervalSec: 1.2,
    smokeDurationSec: 2.6,
    vibrationEnabled: true,
    afterVanishAction: 'google_replace',
  });
  const [detectedTheme, setDetectedTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );
  const effectiveTheme: ResolvedCalcTheme =
    config.theme === 'auto' ? detectedTheme : config.theme;

  const [routineLocked, setRoutineLocked] = useState(true);
  const [stage, setStage] = useState<SpectatorStage>('standby');
  const [session, setSession] = useState<VoiceVanishSession | null>(null);
  const [visibleCount, setVisibleCount] = useState(0);
  const [brokenCount, setBrokenCount] = useState(0);

  // Genuine local calculator while standing by
  const [displayValue, setDisplayValue] = useState('0');
  const [localAcc, setLocalAcc] = useState<number | null>(null);
  const [localOp, setLocalOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [localFresh, setLocalFresh] = useState(true);

  const joinedAtRef = useRef<number>(Date.now());
  const handledEventIdRef = useRef<string | null>(null);
  const vanishExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRevealedRef = useRef<number>(0);
  const hapticsPrimedRef = useRef<boolean>(false);
  const stageRef = useRef<SpectatorStage>('standby');
  stageRef.current = stage;

  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((t) => {
      if (active) setDetectedTheme(t);
    });
    return () => {
      active = false;
    };
  }, []);

  // Zero-save Incognito-friendly behavior
  useEffect(() => {
    if (simulated || typeof window === 'undefined') return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    }
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => {});
    }
  }, [simulated]);

  useEffect(() => {
    if (simulated || typeof document === 'undefined') return;
    const prev = document.title;
    const prevBg = document.body.style.backgroundColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = themeMeta?.getAttribute('content') || '#FFFFFF';
    document.title = 'Calculator';
    document.body.style.backgroundColor = '#000000';
    themeMeta?.setAttribute('content', '#000000');
    return () => {
      document.title = prev;
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, [simulated]);

  const isTrickRunning = stage === 'revealing' || stage === 'breaking' || stage === 'smoking';
  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !simulated && (routineLocked || isTrickRunning),
    historyKey: 'voiceVanishSpecLocked',
  });

  const primeSpectatorHaptics = useCallback(() => {
    if (simulated || hapticsPrimedRef.current) return;
    hapticsPrimedRef.current = true;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(1);
      } catch {
        // ignore
      }
    }
  }, [simulated]);

  const handleIncomingSession = useCallback((nextSession: VoiceVanishSession) => {
    if (!nextSession?.eventId || handledEventIdRef.current === nextSession.eventId) return;
    handledEventIdRef.current = nextSession.eventId;
    lastRevealedRef.current = 0;
    if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
    setConfig((prev) => ({ ...prev, ...nextSession.config }));
    setSession(nextSession);
    setVisibleCount(0);
    setBrokenCount(0);
    setStage('revealing');
  }, []);

  // Deterministic clock loop driving: reveal one-by-one -> hold 5s -> break one-by-one -> smoke -> Google exit
  useEffect(() => {
    if (!session || stage === 'standby' || stage === 'smoking' || stage === 'vanished') return;

    const cfg = session.config;
    const count = session.numbers.length;
    const firstMs = Math.max(500, cfg.firstRevealDelaySec * 1000);
    const stepMs = Math.max(500, cfg.perNumberIntervalSec * 1000);
    const holdBreakMs = Math.max(500, cfg.holdBeforeBreakSec * 1000);
    const breakStepMs = Math.max(400, cfg.breakIntervalSec * 1000);
    const allShownMs = firstMs + Math.max(0, count - 1) * stepMs;
    const breakStartMs = allShownMs + holdBreakMs;
    const smokeStartMs = breakStartMs + count * breakStepMs;

    const tick = () => {
      const elapsed = Math.max(0, Date.now() - session.startedAt);
      if (elapsed >= smokeStartMs) {
        setVisibleCount(count);
        setBrokenCount(count);
        setStage('smoking');
        return;
      }

      if (elapsed >= breakStartMs) {
        setVisibleCount(count);
        const nextBroken = Math.min(count, Math.floor((elapsed - breakStartMs) / breakStepMs) + 1);
        setBrokenCount(nextBroken);
        setStage('breaking');
        return;
      }

      if (elapsed >= firstMs) {
        const nextVis = Math.min(count, Math.floor((elapsed - firstMs) / stepMs) + 1);
        if (nextVis > lastRevealedRef.current) {
          lastRevealedRef.current = nextVis;
          if (!simulated && cfg.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
            try {
              navigator.vibrate(25);
            } catch {
              // ignore
            }
          }
        }
        setVisibleCount(nextVis);
      }
      setStage('revealing');
    };

    tick();
    const timer = setInterval(tick, 120);
    return () => clearInterval(timer);
  }, [session, simulated, stage]);

  // WebSocket + HTTP poll sync
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'voice:join', role: 'spectator' }));
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            joinedAt?: number;
            routineLocked?: boolean;
            config?: Partial<VoiceVanishConfig>;
            session?: VoiceVanishSession | null;
          };
          if (msg.type === 'voice:ready' || msg.type === 'voice:config_sync') {
            if (typeof msg.joinedAt === 'number') joinedAtRef.current = msg.joinedAt;
            if (typeof msg.routineLocked === 'boolean') {
              setRoutineLocked(msg.routineLocked);
              const active =
                stageRef.current === 'revealing' ||
                stageRef.current === 'breaking' ||
                stageRef.current === 'smoking';
              if (!msg.routineLocked && !active && !simulated) exitEdgeFullscreen();
            }
            if (msg.config) {
              setConfig((prev) => ({
                ...prev,
                ...msg.config,
                theme: isValidCalcTheme(msg.config?.theme) ? msg.config.theme : prev.theme,
              }));
            }
            if (msg.session && msg.session.startedAt >= joinedAtRef.current - 2000) {
              handleIncomingSession(msg.session);
            }
          } else if (msg.type === 'voice:start' && msg.session) {
            setRoutineLocked(true);
            handleIncomingSession(msg.session);
          } else if (msg.type === 'voice:lock_state' && typeof msg.routineLocked === 'boolean') {
            setRoutineLocked(msg.routineLocked);
            const active =
              stageRef.current === 'revealing' ||
              stageRef.current === 'breaking' ||
              stageRef.current === 'smoking';
            if (!msg.routineLocked && !active && !simulated) exitEdgeFullscreen();
          } else if (msg.type === 'voice:reset') {
            setRoutineLocked(true);
            handledEventIdRef.current = null;
            lastRevealedRef.current = 0;
            if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
            setSession(null);
            setVisibleCount(0);
            setBrokenCount(0);
            setDisplayValue('0');
            setStage('standby');
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 1200);
      };
      ws.onerror = () => ws?.close();
    };

    connect();

    pollTimer = setInterval(async () => {
      if (cancelled) return;
      try {
        const res = await fetch(`/api/voice/poll?since=${joinedAtRef.current}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          routineLocked?: boolean;
          config?: VoiceVanishConfig;
          session?: VoiceVanishSession;
        };
        if (typeof data.routineLocked === 'boolean') {
          setRoutineLocked(data.routineLocked);
          const active =
            stageRef.current === 'revealing' ||
            stageRef.current === 'breaking' ||
            stageRef.current === 'smoking';
          if (!data.routineLocked && !active && !simulated) exitEdgeFullscreen();
        }
        if (data.config) setConfig((prev) => ({ ...prev, ...data.config }));
        if (data.session && handledEventIdRef.current !== data.session.eventId) {
          handleIncomingSession(data.session);
        }
      } catch {
        // retry
      }
    }, 1500);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
      ws?.close();
    };
  }, [handleIncomingSession, simulated]);

  const handleSmokeComplete = useCallback(() => {
    setStage('vanished');
    if (!simulated) {
      fetch('/api/voice/vanished', { method: 'POST' }).catch(() => {});
      if (config.afterVanishAction === 'google_replace') {
        vanishExitTimerRef.current = setTimeout(() => {
          exitEdgeFullscreen();
          window.location.replace('https://www.google.com');
        }, 600);
      }
    }
  }, [config.afterVanishAction, simulated]);

  const handleStandbyKey = (k: CalcKey) => {
    if (stage !== 'standby') return;
    if (k === 'AC') {
      setDisplayValue('0');
      setLocalAcc(null);
      setLocalOp(null);
      setLocalFresh(true);
      return;
    }
    if (k === 'BKSP') {
      setDisplayValue((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
      return;
    }
    if (k === 'DIV' || k === 'MUL' || k === 'SUB' || k === 'ADD') {
      setLocalAcc(parseFloat(displayValue) || 0);
      setLocalOp(k);
      setLocalFresh(true);
      return;
    }
    if (k === 'EQ') {
      if (localAcc !== null && localOp) {
        const curr = parseFloat(displayValue) || 0;
        let out = curr;
        if (localOp === 'ADD') out = localAcc + curr;
        else if (localOp === 'SUB') out = localAcc - curr;
        else if (localOp === 'MUL') out = localAcc * curr;
        else if (localOp === 'DIV') out = curr === 0 ? 0 : localAcc / curr;
        setDisplayValue(String(Number(out.toPrecision(10))));
        setLocalAcc(null);
        setLocalOp(null);
        setLocalFresh(true);
      }
      return;
    }
    if (k === 'DOT') {
      if (localFresh) {
        setDisplayValue('0.');
        setLocalFresh(false);
      } else if (!displayValue.includes('.')) {
        setDisplayValue(`${displayValue}.`);
      }
      return;
    }
    if (k === 'NEG') {
      setDisplayValue((prev) => (prev === '0' ? '0' : prev.startsWith('-') ? prev.slice(1) : `-${prev}`));
      return;
    }
    if (k === 'PCT') {
      const n = parseFloat(displayValue);
      if (Number.isFinite(n)) setDisplayValue(String(Number((n / 100).toPrecision(10))));
      return;
    }
    if (localFresh || displayValue === '0') {
      setDisplayValue(k);
      setLocalFresh(false);
    } else if (displayValue.length < 12) {
      setDisplayValue(`${displayValue}${k}`);
    }
  };

  const containerClass = simulated
    ? 'relative w-full h-[460px] rounded-2xl overflow-hidden bg-black border border-slate-800 select-none touch-none'
    : 'fixed inset-0 w-full h-[100dvh] overflow-hidden bg-black select-none touch-none';

  const containerStyle: React.CSSProperties = simulated
    ? { WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }
    : {
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
        overscrollBehavior: 'none',
      };

  if (stage === 'vanished') {
    return (
      <div className={containerClass}>
        {simulated && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center space-y-3">
            <p className="text-xs text-slate-400">
              Calculator dissolved into smoke &amp; vanished.
              {config.afterVanishAction === 'google_replace' ? ' (Live phone exits to Google)' : ''}
            </p>
            <button
              type="button"
              onClick={() => {
                handledEventIdRef.current = null;
                setSession(null);
                setVisibleCount(0);
                setBrokenCount(0);
                setDisplayValue('0');
                setStage('standby');
              }}
              className="px-4 py-2 rounded-lg bg-white/10 text-white text-xs font-medium"
            >
              Reset Preview
            </button>
          </div>
        )}
      </div>
    );
  }

  if (stage === 'smoking') {
    return (
      <div className={containerClass}>
        <VoiceVanishSmokeCanvas
          theme={effectiveTheme}
          durationSec={config.smokeDurationSec}
          onComplete={handleSmokeComplete}
        />
      </div>
    );
  }

  const shownNumbers =
    session && (stage === 'revealing' || stage === 'breaking')
      ? session.numbers.slice(0, visibleCount)
      : [];

  const displayCoverClass =
    effectiveTheme === 'android'
      ? 'bg-[#1E1F25] rounded-b-[28px]'
      : effectiveTheme === 'oneplus'
      ? 'bg-[#13151B] rounded-b-[24px]'
      : effectiveTheme === 'xiaomi'
      ? 'bg-[#0A0A0C] border-b border-[#1E1E22]'
      : effectiveTheme === 'samsung'
      ? 'bg-[#000000] border-b border-[#232323]'
      : 'bg-[#000000]';

  return (
    <div
      className={containerClass}
      style={containerStyle}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={() => {
        primeSpectatorHaptics();
        if (!simulated) enforceLockGesture();
      }}
      onPointerUp={() => {
        if (!simulated) enforceLockGesture();
      }}
    >
      <CalculatorFace
        theme={effectiveTheme}
        displayValue={stage === 'standby' ? displayValue : ''}
        expression=""
        activeOperator={stage === 'standby' ? localOp : null}
        clearLabel={displayValue !== '0' ? 'C' : 'AC'}
        onKeyPress={handleStandbyKey}
        compact={simulated}
      />

      {/* Opaque readout cover hides default '0' while revealing & breaking captured numbers */}
      {(stage === 'revealing' || stage === 'breaking') && (
        <div
          className={`pointer-events-none absolute top-0 left-0 right-0 flex flex-col items-end justify-end px-6 ${displayCoverClass} ${
            simulated ? 'h-[36%] pb-3' : 'h-[38%] pb-5'
          }`}
        >
          {shownNumbers.length > 0 && (
            <div className="w-full max-w-md mx-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
              {shownNumbers.map((num, idx) => (
                <div
                  key={`${session?.eventId}_${idx}`}
                  className={`${
                    simulated ? 'text-[26px]' : 'text-[38px] sm:text-[44px]'
                  } text-white leading-tight drop-shadow-[0_2px_10px_rgba(255,255,255,0.28)]`}
                >
                  <ShatteringNumberChip value={num} isBroken={idx < brokenCount} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
