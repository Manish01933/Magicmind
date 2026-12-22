import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  QrCode,
  RotateCcw,
  Send,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  resolveActivePresetValue,
  type CalcConfig,
  type CalcHubPublicState,
  type CalcThrowDirection,
  type ResolvedCalcTheme,
} from '../server/calcTeleportHub.ts';
import {
  CalculatorFace,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import { CalculatorForceSettings } from './CalculatorForceSettings.tsx';
import { MagicCalculatorSpectator } from './MagicCalculatorSpectator.tsx';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

interface MagicCalculatorMagicianProps {
  onBackToLauncher?: () => void;
  onSwitchToWeb?: () => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function opSymbol(op: 'DIV' | 'MUL' | 'SUB' | 'ADD'): string {
  switch (op) {
    case 'DIV':
      return '÷';
    case 'MUL':
      return '×';
    case 'SUB':
      return '−';
    case 'ADD':
      return '+';
  }
}

export function MagicCalculatorMagician({
  onBackToLauncher,
  onSwitchToWeb,
}: MagicCalculatorMagicianProps) {
  const [hubState, setHubState] = useState<CalcHubPublicState>({
    config: {
      theme: 'auto',
      forceEnabled: true,
      activePreset: 'dob',
      dobValue: '14081998',
      todayFormat: 'DDMMYYYY',
      todayCustomOverride: '',
      customValue: '786042',
      liveTimeFormat: 'HHMM',
      liveTimeOffsetMin: 0,
      liveTimeCustomOverride: '',
      wishRevealMessage: 'THIS IS REAL MENTALISM BY MANISH',
      equalsPressTrigger: 2,
      forceValue: '14081998',
      forceMode: 'direct_equals',
      toxicStepTrigger: 2,
      spectatorIdleLook: 'calculator',
      shatterMode: 'auto_after_view',
      shatterDelaySec: 5,
      afterVanishAction: 'google_replace',
      spectatorVibration: 'strong',
    },
    spectatorCount: 0,
    routineLocked: true,
    phase: 'idle',
    lastTeleport: null,
    shatterRequestedAt: null,
  });

  const [controlsUnlocked, setControlsUnlocked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [publicOrigin, setPublicOrigin] = useState<string>(() => {
    const h = window.location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app')
      ? 'https://m01.in'
      : window.location.origin;
  });
  const [localDeviceTheme, setLocalDeviceTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );

  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((refined) => {
      if (active) setLocalDeviceTheme(refined);
    });
    return () => {
      active = false;
    };
  }, []);

  // Genuine calculator + '=' press count force engine state
  const [displayValue, setDisplayValue] = useState('0');
  const [expression, setExpression] = useState('');
  const [runningTotal, setRunningTotal] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [freshEntry, setFreshEntry] = useState(true);
  const [equalsPressCount, setEqualsPressCount] = useState(0);
  const [forceLocked, setForceLocked] = useState(false);

  // Long-press Floating & Throw physics state
  const [isFloating, setIsFloating] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [launchTransform, setLaunchTransform] = useState<string | null>(null);
  const [isVanishedLocal, setIsVanishedLocal] = useState(false);

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    lastTs: number;
    vx: number;
    vy: number;
    ts: number;
  } | null>(null);
  const isFloatingRef = useRef<boolean>(false);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const suppressClickRef = useRef<boolean>(false);
  const suppressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const blankLastTapRef = useRef<number>(0);
  const blankHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blankHoldStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const unlockHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const configSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controlsUnlockedRef = useRef<boolean>(false);
  controlsUnlockedRef.current = controlsUnlocked;
  const wsRef = useRef<WebSocket | null>(null);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !controlsUnlocked && !showPreview,
    historyKey: 'calcLocked',
  });

  const syncRemoteLock = useCallback((locked: boolean) => {
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'calc:set_lock', locked }));
    }
    fetch('/api/calc/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked }),
    }).catch(() => {});
  }, []);

  const clearUnlockHold = useCallback(() => {
    unlockStartRef.current = null;
    if (unlockHoldTimerRef.current) {
      clearTimeout(unlockHoldTimerRef.current);
      unlockHoldTimerRef.current = null;
    }
  }, []);

  const clearBlankHold = useCallback(() => {
    blankHoldStartRef.current = null;
    if (blankHoldTimerRef.current) {
      clearTimeout(blankHoldTimerRef.current);
      blankHoldTimerRef.current = null;
    }
  }, []);

  const unlockRoutine = useCallback(() => {
    clearUnlockHold();
    clearBlankHold();
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    isFloatingRef.current = false;
    dragOffsetRef.current = { x: 0, y: 0 };
    setIsFloating(false);
    setDragOffset({ x: 0, y: 0 });
    dragStartRef.current = null;
    setIsVanishedLocal(false);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([22, 35, 22]);
    }
    setControlsUnlocked(true);
    exitEdgeFullscreen();
    syncRemoteLock(false);
  }, [clearBlankHold, clearUnlockHold, syncRemoteLock]);

  const relockRoutine = useCallback(() => {
    setControlsUnlocked(false);
    setMenuOpen(false);
    requestEdgeFullscreen();
    syncRemoteLock(true);
  }, [syncRemoteLock]);

  const { registerTap: registerUnlockTripleTap } = useTripleTapDetector(unlockRoutine);

  const spectatorUrl = useMemo(
    () => `${publicOrigin.replace(/\/+$/, '')}/c`,
    [publicOrigin]
  );
  const shortDisplayUrl = useMemo(
    () => spectatorUrl.replace(/^https?:\/\//i, ''),
    [spectatorUrl]
  );

  useEffect(() => {
    document.title = 'Calculator';
    const prevBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = '#000000';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = themeMeta?.getAttribute('content') || '#FFFFFF';
    themeMeta?.setAttribute('content', '#000000');
    syncRemoteLock(true);

    return () => {
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, [syncRemoteLock]);

  // Resolve public domain (e.g. https://m01.in)
  useEffect(() => {
    let active = true;
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { publicUrl?: string | null } | null) => {
        if (!active || !data) return;
        const currentHost = window.location.hostname;
        const isLocalOrPreview =
          currentHost === 'localhost' ||
          currentHost === '127.0.0.1' ||
          currentHost.endsWith('.run.app');
        if (data.publicUrl && isLocalOrPreview) {
          setPublicOrigin(data.publicUrl.replace(/\/+$/, ''));
        } else {
          setPublicOrigin(window.location.origin);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Real-time WebSocket connection to CalcTeleportHub
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/calc/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CalcHubPublicState | null) => {
        if (!cancelled && data?.config) {
          setHubState((prev) => ({
            ...data,
            config: { ...prev.config, ...data.config },
          }));
        }
      })
      .catch(() => {});

    const connect = () => {
      if (cancelled) return;
      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: 'calc:join', role: 'magician' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            state?: CalcHubPublicState;
          };
          if (msg.type === 'calc:state' && msg.state?.config) {
            setHubState((prev) => ({
              ...msg.state!,
              config: { ...prev.config, ...msg.state!.config },
            }));
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 1400);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  // Lazy QR generation when opened
  useEffect(() => {
    if (!showQr || !menuOpen) return;
    let active = true;
    QRCode.toDataURL(spectatorUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showQr, menuOpen, spectatorUrl]);

  const updateConfig = useCallback((patch: Partial<CalcConfig>) => {
    setHubState((prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
    }));
    if (configSyncTimerRef.current) clearTimeout(configSyncTimerRef.current);
    configSyncTimerRef.current = setTimeout(() => {
      fetch('/api/calc/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((next: CalcHubPublicState | null) => {
          if (next?.config) {
            setHubState((prev) => ({
              ...next,
              config: { ...prev.config, ...next.config },
            }));
          }
        })
        .catch(() => {});
    }, 120);
  }, []);

  const resetCalculatorLocal = useCallback(() => {
    setDisplayValue('0');
    setExpression('');
    setRunningTotal(null);
    setPendingOp(null);
    setFreshEntry(true);
    setEqualsPressCount(0);
    setForceLocked(false);
    isFloatingRef.current = false;
    dragOffsetRef.current = { x: 0, y: 0 };
    setIsFloating(false);
    setDragOffset({ x: 0, y: 0 });
    setLaunchTransform(null);
    setIsVanishedLocal(false);
  }, []);

  // Live-mirror magician calculator numbers to spectator's face-down /c screen in Spectator Wish mode
  useEffect(() => {
    if (hubState.config.activePreset !== 'spectator_wish') return;
    const msg = { type: 'calc:mirror', value: displayValue, expression };
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify(msg));
    }
    const timer = setTimeout(() => {
      fetch('/api/calc/mirror', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: displayValue, expression }),
      }).catch(() => {});
    }, 60);
    return () => clearTimeout(timer);
  }, [displayValue, expression, hubState.config.activePreset]);

  const computeMath = (a: number, b: number, op: 'DIV' | 'MUL' | 'SUB' | 'ADD'): number => {
    if (op === 'ADD') return a + b;
    if (op === 'SUB') return a - b;
    if (op === 'MUL') return a * b;
    if (op === 'DIV') return b === 0 ? 0 : a / b;
    return b;
  };

  const formatNumClean = (n: number): string => {
    if (!Number.isFinite(n)) return '0';
    return String(Number(n.toPrecision(12)));
  };

  // Authentic Calculator + 4-Preset '=' Press Count Force Engine
  const handleKeyPress = (k: CalcKey) => {
    if (suppressClickRef.current || isFloating) {
      suppressClickRef.current = false;
      return;
    }

    if (!controlsUnlocked) {
      enforceLockGesture();
    }

    if (k === 'AC') {
      resetCalculatorLocal();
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
      if (Number.isFinite(n)) setDisplayValue(formatNumClean(n / 100));
      return;
    }

    if (k === 'DIV' || k === 'MUL' || k === 'SUB' || k === 'ADD') {
      const currentVal = parseFloat(displayValue) || 0;
      let nextTotal = currentVal;
      if (runningTotal !== null && pendingOp && !freshEntry) {
        nextTotal = computeMath(runningTotal, currentVal, pendingOp);
        setDisplayValue(formatNumClean(nextTotal));
      }
      setRunningTotal(nextTotal);
      setPendingOp(k);
      setFreshEntry(true);
      setExpression(`${formatNumClean(nextTotal)} ${opSymbol(k)}`);
      return;
    }

    if (k === 'EQ') {
      const currentVal = parseFloat(displayValue) || 0;
      const nextEqCount = equalsPressCount + 1;
      const targetTrigger = Math.max(1, hubState.config.equalsPressTrigger || 2);

      // Reveal the active preset's live value on the exact configured '=' press count (skipped in Spectator Wish mode)
      if (
        hubState.config.activePreset !== 'spectator_wish' &&
        hubState.config.forceEnabled &&
        nextEqCount === targetTrigger
      ) {
        const forcedStr = resolveActivePresetValue(hubState.config, new Date());
        const forcedNum = parseFloat(forcedStr);
        const shownExpr =
          runningTotal !== null && pendingOp
            ? `${formatNumClean(runningTotal)} ${opSymbol(pendingOp)} ${formatNumClean(currentVal)} =`
            : `${formatNumClean(currentVal)} =`;

        setExpression(shownExpr);
        setDisplayValue(forcedStr);
        setRunningTotal(Number.isFinite(forcedNum) ? forcedNum : 0);
        setPendingOp(null);
        setFreshEntry(true);
        setEqualsPressCount(0);
        setForceLocked(true);
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([22]);
        }
        return;
      }

      // All '=' presses before targetTrigger compute 100% genuine real arithmetic
      setEqualsPressCount(nextEqCount);
      if (runningTotal !== null && pendingOp) {
        const out = computeMath(runningTotal, currentVal, pendingOp);
        setExpression(
          `${formatNumClean(runningTotal)} ${opSymbol(pendingOp)} ${formatNumClean(currentVal)} =`
        );
        setDisplayValue(formatNumClean(out));
        setRunningTotal(out);
        setPendingOp(null);
        setFreshEntry(true);
      } else {
        setExpression(`${formatNumClean(currentVal)} =`);
        setFreshEntry(true);
      }
      return;
    }

    if (k === 'DOT') {
      if (freshEntry) {
        setDisplayValue('0.');
        setFreshEntry(false);
      } else if (!displayValue.includes('.')) {
        setDisplayValue(`${displayValue}.`);
      }
      return;
    }

    // Normal digit entry
    if (freshEntry || displayValue === '0') {
      setDisplayValue(k);
      setFreshEntry(false);
    } else if (displayValue.length < 13) {
      setDisplayValue(`${displayValue}${k}`);
    }
  };

  // Fire Teleport to Spectator's /c phone (or Message Climax in Spectator Wish mode without hiding magician calculator)
  const fireTeleportThrow = useCallback(
    (dir: CalcThrowDirection) => {
      const isWishMode = hubState.config.activePreset === 'spectator_wish';

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([30, 25, 50]);
      }

      const payload = isWishMode
        ? {
            value: hubState.config.wishRevealMessage || 'THIS IS REAL MENTALISM BY MANISH',
            expression: '',
            revealType: 'message' as const,
            theme: hubState.config.theme,
            throwDirection: dir,
          }
        : {
            value: displayValue,
            expression,
            revealType: 'number' as const,
            theme: hubState.config.theme,
            throwDirection: dir,
          };

      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'calc:teleport', ...payload }));
      }
      fetch('/api/calc/teleport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});

      if (isWishMode) {
        // Keep magician's calculator right where it is — only spectator's screen transforms into the reveal message!
        isFloatingRef.current = false;
        dragOffsetRef.current = { x: 0, y: 0 };
        setIsFloating(false);
        setLaunchTransform(null);
        setDragOffset({ x: 0, y: 0 });
        return;
      }

      const offscreenMap: Record<CalcThrowDirection, string> = {
        left: 'translate3d(-140vw, 0, 0) scale(0.35) rotate(-24deg)',
        right: 'translate3d(140vw, 0, 0) scale(0.35) rotate(24deg)',
        up: 'translate3d(0, -135vh, 0) scale(0.35) rotate(-8deg)',
        down: 'translate3d(0, 135vh, 0) scale(0.35) rotate(8deg)',
      };

      setLaunchTransform(offscreenMap[dir]);
      setTimeout(() => {
        isFloatingRef.current = false;
        dragOffsetRef.current = { x: 0, y: 0 };
        setIsFloating(false);
        setLaunchTransform(null);
        setDragOffset({ x: 0, y: 0 });
        setIsVanishedLocal(true);
      }, 310);
    },
    [displayValue, expression, hubState.config.activePreset, hubState.config.theme, hubState.config.wishRevealMessage]
  );

  // Prevent native mobile scroll / pull-to-refresh while calculator is floating under finger
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const onTouchMove = (ev: TouchEvent) => {
      if (isFloatingRef.current || dragStartRef.current) {
        ev.preventDefault();
      }
    };
    const onContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('contextmenu', onContextMenu);
    return () => {
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('contextmenu', onContextMenu);
    };
  }, [isVanishedLocal, menuOpen]);

  const finishDragGesture = useCallback(
    (clientX?: number, clientY?: number) => {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }

      const start = dragStartRef.current;
      const wasFloating = isFloatingRef.current;

      if (wasFloating && start) {
        const dx = typeof clientX === 'number' ? clientX - start.x : dragOffsetRef.current.x;
        const dy = typeof clientY === 'number' ? clientY - start.y : dragOffsetRef.current.y;
        const dist = Math.hypot(dx, dy);
        const flickSpeed = Math.hypot(start.vx, start.vy);

        // Release trailing click suppression safely after synthetic click window
        if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
        suppressResetTimerRef.current = setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);

        if (dist >= 55 || (dist >= 28 && flickSpeed >= 0.35)) {
          const dir: CalcThrowDirection =
            Math.abs(dx) >= Math.abs(dy)
              ? dx > 0
                ? 'right'
                : 'left'
              : dy > 0
              ? 'down'
              : 'up';
          isFloatingRef.current = false;
          fireTeleportThrow(dir);
        } else {
          isFloatingRef.current = false;
          dragOffsetRef.current = { x: 0, y: 0 };
          setIsFloating(false);
          setDragOffset({ x: 0, y: 0 });
        }
      }

      dragStartRef.current = null;
    },
    [fireTeleportThrow]
  );

  // unlock timers cleared via callbacks above

  // Window-level pointer tracking so finger never loses control even when calculator shrinks or hits screen edges
  useEffect(() => {
    const onWinPointerMove = (ev: PointerEvent) => {
      const unlockStart = unlockStartRef.current;
      if (unlockStart && ev.pointerId === unlockStart.pointerId) {
        if (Math.hypot(ev.clientX - unlockStart.x, ev.clientY - unlockStart.y) > 16) {
          clearUnlockHold();
        }
      }

      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;

      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      const now = performance.now();
      const dt = Math.max(8, now - start.lastTs);
      start.vx = (ev.clientX - start.lastX) / dt;
      start.vy = (ev.clientY - start.lastY) / dt;
      start.lastX = ev.clientX;
      start.lastY = ev.clientY;
      start.lastTs = now;

      if (!isFloatingRef.current) {
        // Generous 36px thumb-roll tolerance before canceling the hold timer
        if (Math.hypot(dx, dy) > 36 && holdTimerRef.current) {
          clearTimeout(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        return;
      }

      ev.preventDefault();
      dragOffsetRef.current = { x: dx, y: dy };
      setDragOffset({ x: dx, y: dy });
    };

    const onWinPointerUp = (ev: PointerEvent) => {
      if (unlockStartRef.current?.pointerId === ev.pointerId) {
        clearUnlockHold();
      }
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;
      finishDragGesture(ev.clientX, ev.clientY);
    };

    const onWinPointerCancel = (ev: PointerEvent) => {
      if (unlockStartRef.current?.pointerId === ev.pointerId) {
        clearUnlockHold();
      }
      const start = dragStartRef.current;
      if (!start || ev.pointerId !== start.pointerId) return;
      finishDragGesture(start.lastX, start.lastY);
    };

    window.addEventListener('pointermove', onWinPointerMove, { passive: false });
    window.addEventListener('pointerup', onWinPointerUp);
    window.addEventListener('pointercancel', onWinPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', onWinPointerUp);
      window.removeEventListener('pointercancel', onWinPointerCancel);
    };
  }, [clearUnlockHold, finishDragGesture]);

  // Pointer down: 3-tap in top display zone (or 5s hold) unlocks Bar & Nav + ends trick lock; keypad 300ms hold floats to throw
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || isVanishedLocal) return;
    if (!e.isPrimary) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-calc-unlocked-bar="true"]')) return;

    if (!controlsUnlockedRef.current) {
      enforceLockGesture();
    }

    if (suppressResetTimerRef.current) {
      clearTimeout(suppressResetTimerRef.current);
      suppressResetTimerRef.current = null;
    }
    suppressClickRef.current = false;

    const inUpperUnlockZone = e.clientY < window.innerHeight * 0.34;
    if (!controlsUnlockedRef.current && inUpperUnlockZone) {
      if (registerUnlockTripleTap(e.clientX, e.clientY)) {
        suppressClickRef.current = true;
        dragStartRef.current = null;
        return;
      }
    }

    // 5-second continuous stationary long press backup to unlock bar & nav bar
    clearUnlockHold();
    if (!controlsUnlockedRef.current) {
      unlockStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      unlockHoldTimerRef.current = setTimeout(() => {
        suppressClickRef.current = true;
        unlockRoutine();
      }, 5000);
    }

    // Top bezel/header zone (above display digits) stays calm for unlock instead of floating
    const inTopHeaderZone = e.clientY < window.innerHeight * 0.22;
    if (inTopHeaderZone) {
      dragStartRef.current = null;
      return;
    }

    const now = performance.now();
    dragStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTs: now,
      vx: 0,
      vy: 0,
      ts: Date.now(),
    };
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);

    holdTimerRef.current = setTimeout(() => {
      if (!dragStartRef.current) return;
      suppressClickRef.current = true;
      isFloatingRef.current = true;
      dragOffsetRef.current = { x: 0, y: 0 };
      setIsFloating(true);
      setDragOffset({ x: 0, y: 0 });
      try {
        surfaceRef.current?.setPointerCapture(dragStartRef.current.pointerId);
      } catch {
        // window listeners still track even if capture isn't supported
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate([25, 30, 45]);
        } catch {
          // ignore
        }
      }
    }, 300);
  };

  const triggerRemoteShatter = useCallback(() => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([20]);
    }
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'calc:shatter' }));
    }
    fetch('/api/calc/shatter', { method: 'POST' }).catch(() => {});
  }, []);

  const triggerRemoteReset = useCallback(() => {
    resetCalculatorLocal();
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'calc:reset' }));
    }
    fetch('/api/calc/reset', { method: 'POST' }).catch(() => {});
  }, [resetCalculatorLocal]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(spectatorUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  // Blank Black Screen after Magician throws the Calculator away! (3-tap upper zone or 5s hold finishes & unlocks both phones)
  if (isVanishedLocal && !menuOpen) {
    return (
      <div
        className="w-full min-h-[100dvh] h-[100dvh] bg-black select-none touch-none"
        onPointerDown={(e) => {
          if (!controlsUnlockedRef.current) {
            enforceLockGesture();
          }
          if (e.isPrimary && !controlsUnlockedRef.current) {
            if (registerUnlockTripleTap(e.clientX, e.clientY)) {
              return;
            }
          }
          clearBlankHold();
          blankHoldStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
          blankHoldTimerRef.current = setTimeout(() => {
            unlockRoutine();
          }, 5000);
        }}
        onPointerMove={(e) => {
          const start = blankHoldStartRef.current;
          if (start && e.pointerId === start.pointerId) {
            if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 16) {
              clearBlankHold();
            }
          }
        }}
        onPointerUp={clearBlankHold}
        onPointerCancel={clearBlankHold}
        onClick={(e) => {
          if (e.clientY < window.innerHeight * 0.34) {
            return;
          }
          const now = Date.now();
          if (now - blankLastTapRef.current > 0 && now - blankLastTapRef.current <= 380) {
            blankLastTapRef.current = 0;
            setIsVanishedLocal(false);
            return;
          }
          blankLastTapRef.current = now;
          if (hubState.phase === 'teleported') {
            triggerRemoteShatter();
          }
        }}
      />
    );
  }

  const tiltDeg = isFloating ? Math.max(-14, Math.min(14, dragOffset.x * 0.06)) : 0;
  const activeTransform = launchTransform
    ? launchTransform
    : isFloating
    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(0.66) rotate(${tiltDeg}deg)`
    : 'translate3d(0, 0, 0) scale(1)';

  return (
    <div
      ref={surfaceRef}
      className="relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black select-none touch-none"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      onPointerDown={handlePointerDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Floating / Fullscreen Calculator Surface */}
      <div
        className={`w-full h-full will-change-transform ${
          launchTransform
            ? 'transition-all duration-300 ease-in opacity-0'
            : isFloating
            ? 'transition-shadow duration-150 rounded-[36px] overflow-hidden ring-2 ring-white/30 shadow-[0_28px_90px_rgba(255,159,10,0.28)]'
            : 'transition-transform duration-200 ease-out'
        }`}
        style={{ transform: activeTransform }}
      >
        <CalculatorFace
          theme={hubState.config.theme === 'auto' ? localDeviceTheme : hubState.config.theme}
          displayValue={displayValue}
          expression={expression}
          activeOperator={pendingOp}
          clearLabel={displayValue !== '0' ? 'C' : 'AC'}
          onKeyPress={handleKeyPress}
          showUnlockedBar={controlsUnlocked && !isFloating}
          onBackClick={() => {
            exitEdgeFullscreen();
            syncRemoteLock(false);
            onBackToLauncher?.();
          }}
          onMenuClick={() => setMenuOpen(true)}
          onLockClick={relockRoutine}
          connectedDot={hubState.spectatorCount > 0 || forceLocked}
        />
      </div>

      {/* Hidden Magician Calculator Settings Drawer (opens via 5s hold -> ⋮) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
          onClick={() => setMenuOpen(false)}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div
            className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto bg-white text-[#202124] rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5 select-text touch-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Calculator Teleport Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {hubState.spectatorCount > 0
                    ? `${hubState.spectatorCount} Spectator ${
                        hubState.spectatorCount === 1 ? 'Phone' : 'Phones'
                      } Connected on /c`
                    : 'Waiting for spectator phone on /c'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Trick Switcher + Lock Fullscreen */}
            <div className="grid grid-cols-3 gap-2">
              {onBackToLauncher && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    exitEdgeFullscreen();
                    syncRemoteLock(false);
                    onBackToLauncher();
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All Tricks</span>
                </button>
              )}
              {onSwitchToWeb && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    requestEdgeFullscreen();
                    onSwitchToWeb();
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center"
                >
                  <span>Web Trick</span>
                </button>
              )}
              <button
                type="button"
                onClick={relockRoutine}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center"
              >
                Lock Fullscreen
              </button>
            </div>

            {/* Spectator Remote Link (/c) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Spectator Phone Link (Calculator)
                </span>
                <span
                  className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                    hubState.spectatorCount > 0 ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      hubState.spectatorCount > 0 ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  />
                  {hubState.spectatorCount > 0 ? 'Connected' : 'Offline'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 min-w-0">
                  <span className="font-mono-tabular text-sm font-semibold text-slate-900 truncate">
                    {shortDisplayUrl}
                  </span>
                  <a
                    href="/c"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Open</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  aria-label="Show QR code"
                  className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center shrink-0 ${
                    showQr
                      ? 'bg-blue-50 border-blue-300 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>

              {showQr && qrDataUrl && (
                <div className="pt-2 flex items-center justify-center">
                  <img
                    src={qrDataUrl}
                    alt="QR code for spectator calculator phone"
                    className="w-40 h-40 rounded-xl border border-slate-200 p-2 bg-white"
                  />
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Open <span className="font-mono-tabular text-slate-700">{shortDisplayUrl}</span> in
                an <span className="font-semibold text-slate-700">Incognito tab</span> on
                spectator’s phone (0 Chrome History) and place it face-down. Once forced value
                appears here, <span className="font-semibold text-slate-700">long-press &amp; drag</span>{' '}
                toward their phone to throw it!
              </p>
            </div>

            {/* Shared 4 Customizable Force Presets + '=' Press Count Settings */}
            <div className="pt-2 border-t border-slate-100">
              <CalculatorForceSettings config={hubState.config} onUpdate={updateConfig} />
            </div>

            {/* Live Stage Action Controls */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  fireTeleportThrow('up');
                }}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {hubState.config.activePreset === 'spectator_wish' ? 'Reveal Msg' : 'Throw Now'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => triggerRemoteShatter()}
                className="min-h-[44px] px-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Shatter</span>
              </button>
              <button
                type="button"
                onClick={() => triggerRemoteReset()}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Built-in Spectator Rehearsal Preview */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Smartphone className="w-4 h-4" />
                <span>
                  {showPreview ? 'Hide Spectator Phone Preview' : 'Test Spectator Calculator (/c)'}
                </span>
              </button>

              {showPreview && (
                <div className="pt-1">
                  <MagicCalculatorSpectator simulated />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
