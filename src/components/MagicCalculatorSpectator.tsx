import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  isValidCalcTheme,
  type CalcAfterVanish,
  type CalcIdleLook,
  type CalcPresetId,
  type CalcShatterMode,
  type CalcSpectatorVibration,
  type CalcTeleportPayload,
  type CalcTheme,
  type CalcThrowDirection,
  type ResolvedCalcTheme,
} from '../server/calcTeleportHub.ts';
import {
  CalculatorFace,
  CalculatorShatterCanvas,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
} from '../hooks/useRoutineScreenLock.ts';
import {
  playVanishSound,
  primeVanishSound,
  stopVanishSound,
} from '../lib/vanishSound.ts';

interface MagicCalculatorSpectatorProps {
  simulated?: boolean;
}

type SpectatorStage = 'standby' | 'arriving' | 'showing' | 'shattering' | 'vanished';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function getArrivalOffset(dir: CalcThrowDirection): string {
  switch (dir) {
    case 'right':
      return 'translate3d(-115%, 0, 0) scale(0.72)';
    case 'left':
      return 'translate3d(115%, 0, 0) scale(0.72)';
    case 'down':
      return 'translate3d(0, -115%, 0) scale(0.72)';
    case 'up':
    default:
      return 'translate3d(0, 115%, 0) scale(0.72)';
  }
}

export function MagicCalculatorSpectator({ simulated = false }: MagicCalculatorSpectatorProps) {
  const [themeMode, setThemeMode] = useState<CalcTheme>('auto');
  const [detectedTheme, setDetectedTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );
  const effectiveTheme: ResolvedCalcTheme =
    themeMode === 'auto' ? detectedTheme : themeMode;
  const [idleLook, setIdleLook] = useState<CalcIdleLook>('calculator');
  const [stage, setStage] = useState<SpectatorStage>('standby');
  const [displayValue, setDisplayValue] = useState('0');
  const [expression, setExpression] = useState('');
  const [arrivalDir, setArrivalDir] = useState<CalcThrowDirection>('up');
  const [shatterMode, setShatterMode] = useState<CalcShatterMode>('auto_after_view');
  const [shatterDelaySec, setShatterDelaySec] = useState(5);
  const [afterVanish, setAfterVanish] = useState<CalcAfterVanish>('google_replace');
  const [spectatorVibration, setSpectatorVibration] = useState<CalcSpectatorVibration>('strong');
  const [routineLocked, setRoutineLocked] = useState(true);

  // Local working calculator state in standby (so if spectator taps before throw, it works genuinely)
  const [localAcc, setLocalAcc] = useState<number | null>(null);
  const [localOp, setLocalOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [localFresh, setLocalFresh] = useState(true);

  const joinedAtRef = useRef<number>(Date.now());
  const handledEventIdRef = useRef<string | null>(null);
  const handledShatterTsRef = useRef<number | null>(null);
  const shatterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arrivalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vanishExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFaceDownRef = useRef<boolean>(false);
  const waitingForFlipUpRef = useRef<boolean>(false);
  const hapticsPrimedRef = useRef<boolean>(false);
  const shatterDelayRef = useRef<number>(5);
  shatterDelayRef.current = shatterDelaySec;
  const [activePreset, setActivePreset] = useState<CalcPresetId>('dob');
  const activePresetRef = useRef<CalcPresetId>('dob');
  activePresetRef.current = activePreset;
  const stageRef = useRef<SpectatorStage>('standby');
  stageRef.current = stage;
  const lastMirrorTsRef = useRef<number>(0);
  const vibrationModeRef = useRef<CalcSpectatorVibration>('strong');
  vibrationModeRef.current = spectatorVibration;

  // Refine Android model brand (Samsung / Xiaomi / OnePlus) via User-Agent Client Hints
  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((refined) => {
      if (active) setDetectedTheme(refined);
    });
    return () => {
      active = false;
    };
  }, []);

  // Zero-save ephemeral browser mode: unregister SW & clear caches on spectator phone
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

  // Neutral browser title & pure black edge-to-edge status bar tint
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

  const triggerHaptic = useCallback(
    (pattern: number | number[]) => {
      if (simulated || typeof navigator === 'undefined') return;
      if (typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(pattern);
        } catch {
          // ignore unsupported browser
        }
      }
    },
    [simulated]
  );

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !simulated && routineLocked,
    historyKey: 'calcSpectatorLocked',
  });

  // Android Chrome requires at least one user touch gesture to unlock remote navigator.vibrate()
  const primeSpectatorSession = useCallback(() => {
    if (simulated || typeof document === 'undefined') return;
    if (!hapticsPrimedRef.current) {
      hapticsPrimedRef.current = true;
      triggerHaptic(1);
    }
    primeVanishSound();
    enforceLockGesture();
  }, [enforceLockGesture, simulated, triggerHaptic]);

  const startShatter = useCallback(() => {
    if (shatterTimerRef.current) {
      clearTimeout(shatterTimerRef.current);
      shatterTimerRef.current = null;
    }
    waitingForFlipUpRef.current = false;
    setStage((prev) => {
      if (prev === 'shattering' || prev === 'vanished') return prev;
      if (!simulated) playVanishSound();
      const mode = vibrationModeRef.current;
      if (mode === 'strong') {
        triggerHaptic([45, 35, 35, 30, 65]);
      } else if (mode === 'subtle') {
        triggerHaptic([22, 35, 22]);
      }
      return 'shattering';
    });
  }, [simulated, triggerHaptic]);

  const scheduleAutoShatter = useCallback(
    (delaySec: number) => {
      if (shatterTimerRef.current) clearTimeout(shatterTimerRef.current);
      shatterTimerRef.current = setTimeout(() => {
        startShatter();
      }, Math.max(2, delaySec) * 1000);
    },
    [startShatter]
  );

  // Detect face-down -> face-up pickup on spectator's phone so shatter starts ONLY after they look
  useEffect(() => {
    if (simulated || typeof window === 'undefined') return;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (typeof ev.beta !== 'number') return;
      const absBeta = Math.abs(ev.beta);
      const nowFaceDown = absBeta > 115;
      isFaceDownRef.current = nowFaceDown;

      if (waitingForFlipUpRef.current && absBeta < 85) {
        waitingForFlipUpRef.current = false;
        scheduleAutoShatter(shatterDelayRef.current);
      }
    };

    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [simulated, scheduleAutoShatter]);

  const handleIncomingTeleport = useCallback(
    (teleport: CalcTeleportPayload) => {
      if (!teleport?.eventId || handledEventIdRef.current === teleport.eventId) return;
      handledEventIdRef.current = teleport.eventId;
      handledShatterTsRef.current = null;

      if (shatterTimerRef.current) clearTimeout(shatterTimerRef.current);
      if (arrivalTimerRef.current) clearTimeout(arrivalTimerRef.current);
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);

      const vibMode: CalcSpectatorVibration =
        teleport.spectatorVibration === 'strong' ||
        teleport.spectatorVibration === 'subtle' ||
        teleport.spectatorVibration === 'off'
          ? teleport.spectatorVibration
          : vibrationModeRef.current;

      if (isValidCalcTheme(teleport.theme)) setThemeMode(teleport.theme);
      setDisplayValue(teleport.value);
      setExpression(teleport.expression || '');
      setArrivalDir(teleport.throwDirection);
      setShatterMode(teleport.shatterMode);
      setShatterDelaySec(teleport.shatterDelaySec);
      setAfterVanish(teleport.afterVanishAction);
      setSpectatorVibration(vibMode);

      // Immediate unmistakable landing buzz right as the calculator teleports into spectator's phone
      if (vibMode === 'strong') {
        triggerHaptic([220, 80, 320]);
      } else if (vibMode === 'subtle') {
        triggerHaptic([90, 60, 110]);
      }

      // Start offscreen opposite throw direction for classic teleport, OR transform in place for Spectator Wish message reveal
      const isMsgReveal = teleport.revealType === 'message';
      if (isMsgReveal) {
        setStage('showing');
        if (teleport.shatterMode === 'auto_after_view') {
          if (!simulated && isFaceDownRef.current) {
            waitingForFlipUpRef.current = true;
          } else {
            waitingForFlipUpRef.current = false;
            scheduleAutoShatter(teleport.shatterDelaySec);
          }
        }
        return;
      }

      setStage('arriving');
      arrivalTimerRef.current = setTimeout(() => {
        setStage('showing');

        if (teleport.shatterMode === 'auto_after_view') {
          if (!simulated && isFaceDownRef.current) {
            // Wait until spectator picks up phone and turns it face-up!
            waitingForFlipUpRef.current = true;
          } else {
            waitingForFlipUpRef.current = false;
            scheduleAutoShatter(teleport.shatterDelaySec);
          }
        }
      }, 45);
    },
    [simulated, scheduleAutoShatter, triggerHaptic]
  );

  // Live WebSocket + resilient HTTP poll listener for instant teleport & remote shatter
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const connectWs = () => {
      if (cancelled) return;
      ws = new WebSocket(buildWsUrl());

      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'calc:join', role: 'spectator' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            joinedAt?: number;
            routineLocked?: boolean;
            theme?: CalcTheme;
            activePreset?: CalcPresetId;
            spectatorIdleLook?: CalcIdleLook;
            shatterMode?: CalcShatterMode;
            shatterDelaySec?: number;
            afterVanishAction?: CalcAfterVanish;
            spectatorVibration?: CalcSpectatorVibration;
            mirrorValue?: string;
            mirrorExpression?: string;
            mirrorUpdatedAt?: number;
            value?: string;
            expression?: string;
            updatedAt?: number;
            teleport?: CalcTeleportPayload;
            shatterRequestedAt?: number;
          };

          if (msg.type === 'calc:ready' || msg.type === 'calc:config_sync') {
            if (typeof msg.joinedAt === 'number') joinedAtRef.current = msg.joinedAt;
            if (typeof msg.routineLocked === 'boolean') {
              setRoutineLocked(msg.routineLocked);
              if (!msg.routineLocked && !simulated) exitEdgeFullscreen();
            }
            if (isValidCalcTheme(msg.theme)) setThemeMode(msg.theme);
            if (msg.activePreset) setActivePreset(msg.activePreset);
            if (msg.spectatorIdleLook === 'calculator' || msg.spectatorIdleLook === 'blank') {
              setIdleLook(msg.spectatorIdleLook);
            }
            if (msg.shatterMode === 'auto_after_view' || msg.shatterMode === 'manual_remote') {
              setShatterMode(msg.shatterMode);
            }
            if (typeof msg.shatterDelaySec === 'number') setShatterDelaySec(msg.shatterDelaySec);
            if (msg.afterVanishAction === 'google_replace' || msg.afterVanishAction === 'blank') {
              setAfterVanish(msg.afterVanishAction);
            }
            if (
              msg.spectatorVibration === 'strong' ||
              msg.spectatorVibration === 'subtle' ||
              msg.spectatorVibration === 'off'
            ) {
              setSpectatorVibration(msg.spectatorVibration);
            }
            if (
              (msg.activePreset || activePresetRef.current) === 'spectator_wish' &&
              stageRef.current === 'standby' &&
              typeof msg.mirrorValue === 'string' &&
              (msg.mirrorUpdatedAt || 0) > lastMirrorTsRef.current
            ) {
              lastMirrorTsRef.current = msg.mirrorUpdatedAt || Date.now();
              setDisplayValue(msg.mirrorValue);
              setExpression(msg.mirrorExpression || '');
            }
          } else if (msg.type === 'calc:mirror') {
            if (stageRef.current === 'standby' && typeof msg.value === 'string') {
              lastMirrorTsRef.current = msg.updatedAt || Date.now();
              setDisplayValue(msg.value);
              setExpression(msg.expression || '');
            }
          } else if (msg.type === 'calc:lock_state' && typeof msg.routineLocked === 'boolean') {
            setRoutineLocked(msg.routineLocked);
            if (!msg.routineLocked && !simulated) exitEdgeFullscreen();
          } else if (msg.type === 'calc:teleported' && msg.teleport) {
            setRoutineLocked(true);
            handleIncomingTeleport(msg.teleport);
          } else if (msg.type === 'calc:shatter_now') {
            if (msg.shatterRequestedAt && handledShatterTsRef.current !== msg.shatterRequestedAt) {
              handledShatterTsRef.current = msg.shatterRequestedAt;
              startShatter();
            } else if (!msg.shatterRequestedAt) {
              startShatter();
            }
          } else if (msg.type === 'calc:reset') {
            setRoutineLocked(true);
            if (isValidCalcTheme(msg.theme)) setThemeMode(msg.theme);
            if (msg.activePreset) setActivePreset(msg.activePreset);
            handledEventIdRef.current = null;
            handledShatterTsRef.current = null;
            lastMirrorTsRef.current = 0;
            waitingForFlipUpRef.current = false;
            if (shatterTimerRef.current) clearTimeout(shatterTimerRef.current);
            if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
            stopVanishSound();
            setDisplayValue('0');
            setExpression('');
            setStage('standby');
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connectWs, 1200);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connectWs();

    pollTimer = setInterval(async () => {
      if (cancelled) return;
      try {
        const res = await fetch(`/api/calc/poll?since=${joinedAtRef.current}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          routineLocked?: boolean;
          theme?: CalcTheme;
          activePreset?: CalcPresetId;
          spectatorIdleLook?: CalcIdleLook;
          spectatorVibration?: CalcSpectatorVibration;
          mirrorValue?: string;
          mirrorExpression?: string;
          mirrorUpdatedAt?: number;
          teleport?: CalcTeleportPayload;
          shatterRequestedAt?: number | null;
        };
        if (typeof data.routineLocked === 'boolean') {
          setRoutineLocked(data.routineLocked);
          if (!data.routineLocked && !simulated) exitEdgeFullscreen();
        }
        if (isValidCalcTheme(data.theme)) setThemeMode(data.theme);
        if (data.activePreset) setActivePreset(data.activePreset);
        if (data.spectatorIdleLook === 'calculator' || data.spectatorIdleLook === 'blank') {
          setIdleLook(data.spectatorIdleLook);
        }
        if (
          data.spectatorVibration === 'strong' ||
          data.spectatorVibration === 'subtle' ||
          data.spectatorVibration === 'off'
        ) {
          setSpectatorVibration(data.spectatorVibration);
        }
        if (
          (data.activePreset || activePresetRef.current) === 'spectator_wish' &&
          stageRef.current === 'standby' &&
          typeof data.mirrorValue === 'string' &&
          (data.mirrorUpdatedAt || 0) > lastMirrorTsRef.current
        ) {
          lastMirrorTsRef.current = data.mirrorUpdatedAt || Date.now();
          setDisplayValue(data.mirrorValue);
          setExpression(data.mirrorExpression || '');
        }
        if (data.teleport && handledEventIdRef.current !== data.teleport.eventId) {
          setRoutineLocked(true);
          handleIncomingTeleport(data.teleport);
        }
        if (
          data.shatterRequestedAt &&
          handledShatterTsRef.current !== data.shatterRequestedAt &&
          handledEventIdRef.current
        ) {
          handledShatterTsRef.current = data.shatterRequestedAt;
          startShatter();
        }
      } catch {
        // retry next tick
      }
    }, 1500);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      if (shatterTimerRef.current) clearTimeout(shatterTimerRef.current);
      if (arrivalTimerRef.current) clearTimeout(arrivalTimerRef.current);
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
      stopVanishSound();
      ws?.close();
    };
  }, [handleIncomingTeleport, simulated, startShatter]);

  const handleShatterComplete = useCallback(() => {
    setStage('vanished');
    if (!simulated) {
      fetch('/api/calc/vanished', { method: 'POST' }).catch(() => {});
      if (afterVanish === 'google_replace') {
        vanishExitTimerRef.current = setTimeout(() => {
          exitEdgeFullscreen();
          window.location.replace('https://www.google.com');
        }, 900);
      }
    }
  }, [simulated, afterVanish]);

  // Basic working calculator in standby so spectator can tap keys freely before trick starts
  const handleStandbyKey = (k: CalcKey) => {
    if (stage !== 'standby') return;
    if (k === 'AC') {
      setDisplayValue('0');
      setExpression('');
      setLocalAcc(null);
      setLocalOp(null);
      setLocalFresh(true);
      return;
    }
    if (k === 'BKSP') {
      setDisplayValue((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
      return;
    }
    if (k === 'NEG') {
      setDisplayValue((prev) =>
        prev === '0' ? '0' : prev.startsWith('-') ? prev.slice(1) : `-${prev}`
      );
      return;
    }
    if (k === 'PCT') {
      const n = parseFloat(displayValue);
      if (Number.isFinite(n)) setDisplayValue(String(Number((n / 100).toPrecision(10))));
      return;
    }
    if (k === 'DIV' || k === 'MUL' || k === 'SUB' || k === 'ADD') {
      const curr = parseFloat(displayValue) || 0;
      setLocalAcc(curr);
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
    // Digit
    if (localFresh || displayValue === '0') {
      setDisplayValue(k);
      setLocalFresh(false);
    } else if (displayValue.length < 12) {
      setDisplayValue(`${displayValue}${k}`);
    }
  };

  const containerClass = simulated
    ? 'relative w-full h-[460px] rounded-2xl overflow-hidden bg-black border border-slate-800'
    : 'relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black';

  // Vanished empty black void
  if (stage === 'vanished') {
    return (
      <div className={containerClass}>
        {simulated && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center space-y-3">
            <p className="text-xs text-slate-400">
              Calculator dissolved & vanished completely.
              {afterVanish === 'google_replace' ? ' (Live phone exits to Google with zero trace)' : ''}
            </p>
            <button
              type="button"
              onClick={() => {
                handledEventIdRef.current = null;
                setDisplayValue('0');
                setExpression('');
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

  // Magical Shatter & Dissolve Particle Effect
  if (stage === 'shattering') {
    return (
      <div className={containerClass}>
        <CalculatorShatterCanvas
          theme={effectiveTheme}
          displayValue={displayValue}
          expression={expression}
          onComplete={handleShatterComplete}
        />
      </div>
    );
  }

  // Standby blank option (before magician throws calculator)
  if (stage === 'standby' && idleLook === 'blank') {
    return (
      <div
        className={containerClass}
        onPointerDown={primeSpectatorSession}
        onClick={primeSpectatorSession}
      >
        {simulated && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
            Waiting for Magician to throw calculator...
          </div>
        )}
      </div>
    );
  }

  const isArriving = stage === 'arriving';

  return (
    <div
      className={containerClass}
      onPointerDown={primeSpectatorSession}
      onClick={() => {
        primeSpectatorSession();
        // Fallback: if spectator taps the teleported calculator while viewing in auto mode, ensure shatter countdown is running
        if (stage === 'showing' && shatterMode === 'auto_after_view' && waitingForFlipUpRef.current) {
          waitingForFlipUpRef.current = false;
          scheduleAutoShatter(shatterDelaySec);
        }
      }}
    >
      <div
        className="w-full h-full transition-all duration-500 ease-out"
        style={{
          transform: isArriving ? getArrivalOffset(arrivalDir) : 'translate3d(0, 0, 0) scale(1)',
          opacity: isArriving ? 0.15 : 1,
        }}
      >
        <CalculatorFace
          theme={effectiveTheme}
          displayValue={displayValue}
          expression={expression}
          activeOperator={stage === 'standby' ? localOp : null}
          clearLabel={displayValue !== '0' ? 'C' : 'AC'}
          onKeyPress={handleStandbyKey}
          compact={simulated}
        />
      </div>
    </div>
  );
}
