import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isValidCalcTheme, type ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import {
  computeVoiceVanishTimeline,
  type VoiceVanishConfig,
  type VoiceVanishSession,
} from '../server/voiceVanishHub.ts';
import {
  CalculatorFace,
  CalculatorShatterCanvas,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import { VoiceVanishSmokeCanvas } from './VoiceVanishSmokeCanvas.tsx';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
} from '../hooks/useRoutineScreenLock.ts';
import {
  playVanishSound,
  primeVanishSound,
  stopVanishSound,
} from '../lib/vanishSound.ts';

interface MagicVoiceVanishSpectatorProps {
  simulated?: boolean;
}

type SpectatorStage = 'standby' | 'revealing' | 'breaking' | 'smoking' | 'vanished';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

const SHARD_VECTORS = [
  { x: -34, y: -28, r: -140, s: 1.0 },
  { x: 32, y: -24, r: 120, s: 0.9 },
  { x: -18, y: 30, r: -95, s: 0.85 },
  { x: 36, y: 24, r: 165, s: 1.1 },
  { x: 4, y: -38, r: 75, s: 0.8 },
  { x: -42, y: 6, r: -180, s: 0.95 },
  { x: 18, y: 34, r: 130, s: 0.75 },
  { x: -24, y: -10, r: -65, s: 0.7 },
  { x: 26, y: -4, r: 90, s: 0.7 },
  { x: 0, y: 24, r: 45, s: 0.85 },
];

function ShatteringNumberChip({
  value,
  isBroken,
}: {
  value: string;
  isBroken: boolean;
}) {
  const [entered, setEntered] = useState(false);
  const [breakPhase, setBreakPhase] = useState<'intact' | 'crack' | 'burst'>('intact');

  // Smooth one-by-one pop-in animation when this number materializes
  useEffect(() => {
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // Two-phase break animation: quick violent crack/flash -> shards fly outward and fade
  useEffect(() => {
    if (!isBroken) {
      setBreakPhase('intact');
      return;
    }
    setBreakPhase('crack');
    let rafId = 0;
    const t = setTimeout(() => {
      rafId = requestAnimationFrame(() => setBreakPhase('burst'));
    }, 180);
    return () => {
      clearTimeout(t);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isBroken]);

  return (
    <span className="relative inline-flex items-center justify-center px-1">
      <span
        className={`inline-block font-light tabular-nums transition-all ${
          breakPhase === 'burst'
            ? 'duration-500 ease-out opacity-0 scale-125 blur-[3px] -translate-y-2'
            : breakPhase === 'crack'
            ? 'duration-150 opacity-100 scale-110 text-amber-100 -rotate-2'
            : entered
            ? 'duration-500 ease-out opacity-100 scale-100 translate-y-0'
            : 'duration-500 ease-out opacity-0 scale-75 translate-y-3'
        }`}
      >
        {value}
      </span>

      {/* Glowing crack slash during the instant before shattering */}
      {breakPhase === 'crack' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[-4px] top-1/2 h-[2px] -rotate-12 bg-white shadow-[0_0_12px_rgba(255,255,255,0.95)]"
        />
      )}

      {/* Outward flying glass/ash shard particles */}
      {breakPhase !== 'intact' &&
        SHARD_VECTORS.map((vec, idx) => (
          <span
            key={idx}
            aria-hidden="true"
            className="pointer-events-none absolute rounded-[2px] bg-white/90 shadow-[0_0_6px_rgba(255,255,255,0.65)]"
            style={{
              width: idx % 2 === 0 ? 7 : 5,
              height: idx % 3 === 0 ? 7 : 4,
              transform:
                breakPhase === 'burst'
                  ? `translate(${vec.x}px, ${vec.y}px) rotate(${vec.r}deg) scale(${vec.s * 0.25})`
                  : 'translate(0px, 0px) rotate(0deg) scale(1)',
              opacity: breakPhase === 'burst' ? 0 : 0.95,
              transition:
                'transform 650ms cubic-bezier(0.16, 1, 0.3, 1), opacity 650ms ease-out',
            }}
          />
        ))}
    </span>
  );
}

export function MagicVoiceVanishSpectator({
  simulated = false,
}: MagicVoiceVanishSpectatorProps) {
  const [config, setConfig] = useState<VoiceVanishConfig>({
    theme: 'auto',
    firstRevealDelaySec: 1,
    perNumberIntervalSec: 2,
    longVibDelaySec: 10,
    holdBeforeBreakSec: 5,
    breakIntervalSec: 1.0,
    smokeDurationSec: 2.8,
    vibrationEnabled: true,
    eraseAutoTrigger: true,
    afterVanishAction: 'blank',
  });
  const [detectedTheme, setDetectedTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );
  const effectiveTheme: ResolvedCalcTheme =
    config.theme === 'auto' ? detectedTheme : config.theme;

  const [stage, setStage] = useState<SpectatorStage>('standby');
  const [session, setSession] = useState<VoiceVanishSession | null>(null);
  const [visibleCount, setVisibleCount] = useState(0);
  const [brokenCount, setBrokenCount] = useState(0);

  // Genuine local calculator while standing by
  const [displayValue, setDisplayValue] = useState('0');
  const [localAcc, setLocalAcc] = useState<number | null>(null);
  const [localOp, setLocalOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [localFresh, setLocalFresh] = useState(true);

  const joinedAtRef = useRef<number>(0);
  const handledEventIdRef = useRef<string | null>(null);
  const vanishExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRevealedRef = useRef<number>(0);
  const clockAnchorRef = useRef<{ localMs: number; serverElapsedMs: number }>({
    localMs: Date.now(),
    serverElapsedMs: 0,
  });
  const hapticsPrimedRef = useRef<boolean>(false);
  const shatterSoundPlayedRef = useRef<boolean>(false);
  const blackTapRef = useRef<{ count: number; lastTs: number }>({ count: 0, lastTs: 0 });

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

    // Attach fullscreen manifest only on /v so home screen launch has zero domain/address bar
    const prevManifest = document.querySelector('link[rel="manifest"]');
    const createdManifest = document.createElement('link');
    createdManifest.rel = 'manifest';
    createdManifest.href = '/v-manifest.webmanifest';
    if (!prevManifest) {
      document.head.appendChild(createdManifest);
    }

    return () => {
      document.title = prev;
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
      if (!prevManifest && createdManifest.parentNode) {
        createdManifest.parentNode.removeChild(createdManifest);
      }
    };
  }, [simulated]);

  // Keep spectator phone strictly locked fullscreen from page load through smoke vanish & black screen
  // (reopens cleanly to normal calculator after 3 taps on the black screen).
  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !simulated && !(stage === 'vanished' && config.afterVanishAction === 'google_replace'),
    historyKey: 'voiceVanishSpecLocked',
  });

  const primeSpectatorHaptics = useCallback(() => {
    if (simulated) return;
    if (!hapticsPrimedRef.current) {
      hapticsPrimedRef.current = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(1);
        } catch {
          // ignore
        }
      }
    }
    primeVanishSound();
  }, [simulated]);

  const handleIncomingSession = useCallback(
    (nextSession: VoiceVanishSession, serverElapsedMs?: number) => {
      if (!nextSession?.eventId || handledEventIdRef.current === nextSession.eventId) return;
      handledEventIdRef.current = nextSession.eventId;
      lastRevealedRef.current = 0;
      shatterSoundPlayedRef.current = false;
      const safeElapsed =
        typeof serverElapsedMs === 'number' && Number.isFinite(serverElapsedMs)
          ? Math.max(0, serverElapsedMs)
          : 0;
      clockAnchorRef.current = { localMs: Date.now(), serverElapsedMs: safeElapsed };
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
      stopVanishSound();
      setConfig((prev) => ({ ...prev, ...nextSession.config }));
      setSession(nextSession);
      setVisibleCount(0);
      setBrokenCount(0);
      setStage('revealing');
    },
    []
  );

  // Clock-skew-proof uninterrupted loop driving:
  //   wait (longVib + firstReveal) -> #1 pops in -> gap -> #2 pops in -> ... -> hold 5s -> break one-by-one -> smoke -> Google
  useEffect(() => {
    if (!session) return;

    const cfg = session.config;
    const count = session.numbers.length;
    const tl = computeVoiceVanishTimeline(count, cfg);
    let stopped = false;

    const tick = () => {
      if (stopped) return;
      const elapsed =
        clockAnchorRef.current.serverElapsedMs +
        Math.max(0, Date.now() - clockAnchorRef.current.localMs);

      if (elapsed >= tl.smokeStartMs) {
        stopped = true;
        if (!simulated && !shatterSoundPlayedRef.current) {
          shatterSoundPlayedRef.current = true;
          playVanishSound();
          if (cfg.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
            try {
              navigator.vibrate([80, 40, 120, 40, 180]);
            } catch {
              // ignore
            }
          }
        }
        setVisibleCount(count);
        setBrokenCount(count);
        setStage('smoking');
        clearInterval(timer);
        return;
      }

      if (elapsed >= tl.breakStartMs) {
        setVisibleCount(count);
        let nextBroken = 0;
        for (let i = 0; i < tl.breakTimesMs.length; i++) {
          if (elapsed >= tl.breakTimesMs[i]) nextBroken = i + 1;
        }
        setBrokenCount((prev) => (prev === nextBroken ? prev : nextBroken));
        setStage((prev) => (prev === 'breaking' ? prev : 'breaking'));
        return;
      }

      let nextVis = 0;
      for (let i = 0; i < tl.revealTimesMs.length; i++) {
        if (elapsed >= tl.revealTimesMs[i]) nextVis = i + 1;
      }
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
      setVisibleCount((prev) => (prev === nextVis ? prev : nextVis));
      setStage((prev) => (prev === 'revealing' ? prev : 'revealing'));
    };

    const timer = setInterval(tick, 60);
    tick();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [session, simulated]);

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
            elapsedMs?: number;
            routineLocked?: boolean;
            config?: Partial<VoiceVanishConfig>;
            session?: VoiceVanishSession | null;
          };
          if (msg.type === 'voice:ready' || msg.type === 'voice:config_sync') {
            if (typeof msg.joinedAt === 'number') joinedAtRef.current = msg.joinedAt;
            if (msg.config) {
              setConfig((prev) => ({
                ...prev,
                ...msg.config,
                theme: isValidCalcTheme(msg.config?.theme) ? msg.config.theme : prev.theme,
              }));
            }
            if (msg.session && joinedAtRef.current > 0 && msg.session.startedAt >= joinedAtRef.current - 2000) {
              handleIncomingSession(msg.session, msg.elapsedMs);
            }
          } else if (msg.type === 'voice:start' && msg.session) {
            handleIncomingSession(msg.session, msg.elapsedMs ?? 0);
          } else if (msg.type === 'voice:reset') {
            handledEventIdRef.current = null;
            lastRevealedRef.current = 0;
            shatterSoundPlayedRef.current = false;
            if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
            stopVanishSound();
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
          elapsedMs?: number;
          session?: VoiceVanishSession;
        };
        if (data.config) setConfig((prev) => ({ ...prev, ...data.config }));
        if (data.session && handledEventIdRef.current !== data.session.eventId) {
          handleIncomingSession(data.session, data.elapsedMs ?? 0);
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
      stopVanishSound();
      ws?.close();
    };
  }, [handleIncomingSession, simulated]);

  const handleSmokeComplete = useCallback(() => {
    blackTapRef.current = { count: 0, lastTs: 0 };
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

  const handleBlackScreenTap = useCallback(() => {
    const now = Date.now();
    if (now - blackTapRef.current.lastTs > 1500) {
      blackTapRef.current = { count: 1, lastTs: now };
      return;
    }
    const nextCount = blackTapRef.current.count + 1;
    if (nextCount >= 3) {
      blackTapRef.current = { count: 0, lastTs: 0 };
      if (!simulated && config.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(25);
        } catch {
          // ignore
        }
      }
      // Keep handledEventIdRef intact so polling does not replay the finished vanished session
      setSession(null);
      setVisibleCount(0);
      setBrokenCount(0);
      setDisplayValue('0');
      setLocalAcc(null);
      setLocalOp(null);
      setLocalFresh(true);
      setStage('standby');
      return;
    }
    blackTapRef.current = { count: nextCount, lastTs: now };
  }, [config.vibrationEnabled, simulated]);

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
      <div
        className={containerClass}
        style={containerStyle}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={() => {
          if (!simulated) enforceLockGesture();
          handleBlackScreenTap();
        }}
      >
        {simulated && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center space-y-3 pointer-events-none">
            <p className="text-xs text-slate-400">
              Calculator broke into smoke &amp; screen is pitch black.
              {config.afterVanishAction === 'google_replace'
                ? ' (Live phone exits to Google)'
                : ' Tap 3 times anywhere to reopen.'}
            </p>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                handledEventIdRef.current = null;
                blackTapRef.current = { count: 0, lastTs: 0 };
                setSession(null);
                setVisibleCount(0);
                setBrokenCount(0);
                setDisplayValue('0');
                setStage('standby');
              }}
              className="pointer-events-auto px-4 py-2 rounded-lg bg-white/10 text-white text-xs font-medium"
            >
              Reset Preview
            </button>
          </div>
        )}
      </div>
    );
  }

  const isSingleDigitSequence =
    Boolean(session) &&
    session!.numbers.length > 1 &&
    session!.numbers.every((n) => n.length === 1);

  if (stage === 'smoking') {
    const shatterValue = session
      ? session.numbers.join(isSingleDigitSequence ? '' : ' ')
      : displayValue;
    return (
      <div className={containerClass}>
        <div className="absolute inset-0">
          <CalculatorShatterCanvas
            theme={effectiveTheme}
            displayValue={shatterValue}
            expression=""
            onComplete={() => {}}
          />
        </div>
        <div className="absolute inset-0 pointer-events-none">
          <VoiceVanishSmokeCanvas
            theme={effectiveTheme}
            durationSec={config.smokeDurationSec}
            transparentOverlay
            onComplete={handleSmokeComplete}
          />
        </div>
      </div>
    );
  }

  const shownNumbers =
    session && (stage === 'revealing' || stage === 'breaking')
      ? session.numbers.slice(0, visibleCount)
      : [];

  const totalShownChars = shownNumbers.join(isSingleDigitSequence ? '' : ' ').length;
  const matchedDisplayFontClass = simulated
    ? totalShownChars > 10
      ? 'text-[30px]'
      : totalShownChars > 7
      ? 'text-[38px]'
      : 'text-[46px]'
    : totalShownChars > 11
    ? 'text-[40px] sm:text-[48px]'
    : totalShownChars > 8
    ? 'text-[52px] sm:text-[60px]'
    : totalShownChars > 6
    ? 'text-[64px] sm:text-[72px]'
    : 'text-[76px] sm:text-[84px]';

  const revealedDisplayContent =
    shownNumbers.length > 0 ? (
      <div
        className={`w-full max-w-md ml-auto flex flex-wrap items-center justify-end ${
          isSingleDigitSequence ? 'gap-x-0.5 gap-y-1' : 'gap-x-3.5 gap-y-1'
        }`}
      >
        {shownNumbers.map((num, idx) => (
          <div
            key={`${session?.eventId}_${idx}`}
            className={`${matchedDisplayFontClass} text-white font-light tracking-tight leading-none tabular-nums`}
          >
            <ShatteringNumberChip value={num} isBroken={idx < brokenCount} />
          </div>
        ))}
      </div>
    ) : undefined;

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
      onClick={() => {
        if (!simulated) enforceLockGesture();
      }}
    >
      <CalculatorFace
        theme={effectiveTheme}
        displayValue={displayValue}
        expression=""
        activeOperator={stage === 'standby' ? localOp : null}
        clearLabel={displayValue !== '0' ? 'C' : 'AC'}
        onKeyPress={handleStandbyKey}
        compact={simulated}
        customDisplayContent={revealedDisplayContent}
      />
    </div>
  );
}
