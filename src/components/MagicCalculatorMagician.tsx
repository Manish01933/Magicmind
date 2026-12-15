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
import type {
  CalcAfterVanish,
  CalcConfig,
  CalcForceMode,
  CalcHubPublicState,
  CalcIdleLook,
  CalcShatterMode,
  CalcTheme,
  CalcThrowDirection,
} from '../server/calcTeleportHub.ts';
import { CalculatorFace, type CalcKey } from './CalculatorFace.tsx';
import { MagicCalculatorSpectator } from './MagicCalculatorSpectator.tsx';

interface MagicCalculatorMagicianProps {
  onBackToLauncher?: () => void;
  onSwitchToWeb?: () => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function buildCurrentDateTimeForce(format: 'ddmmhhmm' | 'ddmmyyyy'): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  if (format === 'ddmmyyyy') {
    return `${dd}${mm}${now.getFullYear()}`;
  }
  // Predict 1 minute ahead so it matches right when revealed
  const plus1 = new Date(now.getTime() + 60_000);
  const hh = String(plus1.getHours()).padStart(2, '0');
  const min = String(plus1.getMinutes()).padStart(2, '0');
  return `${dd}${mm}${hh}${min}`;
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
      theme: 'ios',
      forceEnabled: true,
      forceValue: '14082026',
      forceMode: 'toxic_sum',
      toxicStepTrigger: 2,
      spectatorIdleLook: 'calculator',
      shatterMode: 'auto_after_view',
      shatterDelaySec: 5,
      afterVanishAction: 'google_replace',
    },
    spectatorCount: 0,
    phase: 'idle',
    lastTeleport: null,
    shatterRequestedAt: null,
  });

  const [forceDraft, setForceDraft] = useState('14082026');
  const [controlsUnlocked, setControlsUnlocked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [publicOrigin, setPublicOrigin] = useState<string>(() => window.location.origin);

  // Genuine calculator + covert Toxic/Direct Force engine state
  const [displayValue, setDisplayValue] = useState('0');
  const [expression, setExpression] = useState('');
  const [runningTotal, setRunningTotal] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [freshEntry, setFreshEntry] = useState(true);
  const [opCount, setOpCount] = useState(0);
  const [toxicMissingDigits, setToxicMissingDigits] = useState<string | null>(null);
  const [toxicDigitIdx, setToxicDigitIdx] = useState(0);
  const [forceLocked, setForceLocked] = useState(false);

  // Long-press Floating & Throw physics state
  const [isFloating, setIsFloating] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [launchTransform, setLaunchTransform] = useState<string | null>(null);
  const [isVanishedLocal, setIsVanishedLocal] = useState(false);

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; ts: number } | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const blankLastTapRef = useRef<number>(0);
  const blankHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const forceSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pctTapCountRef = useRef<number>(0);
  const pctTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controlsUnlockedRef = useRef<boolean>(false);
  controlsUnlockedRef.current = controlsUnlocked;
  const wsRef = useRef<WebSocket | null>(null);

  const enterLockedFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) return;
    const el = document.documentElement;
    if (typeof el.requestFullscreen === 'function') {
      el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
        // Fallback for browsers without options support
        el.requestFullscreen().catch(() => {});
      });
    }
  }, []);

  const exitFullscreenClean = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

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

    // Guard accidental hardware/gesture Back navigation while calculator is locked
    window.history.pushState({ calcLocked: true }, '', window.location.pathname);
    const onPopState = () => {
      if (!controlsUnlockedRef.current) {
        window.history.pushState({ calcLocked: true }, '', window.location.pathname);
      }
    };
    window.addEventListener('popstate', onPopState);

    return () => {
      window.removeEventListener('popstate', onPopState);
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, []);

  // Resolve public domain (e.g. https://www.19cart.shop)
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

  // Keep forceDraft aligned with server config
  useEffect(() => {
    setForceDraft((prev) =>
      prev === hubState.config.forceValue ? prev : hubState.config.forceValue
    );
  }, [hubState.config.forceValue]);

  // Real-time WebSocket connection to CalcTeleportHub
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/calc/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CalcHubPublicState | null) => {
        if (!cancelled && data?.config) setHubState(data);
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
            setHubState(msg.state);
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

  const updateConfig = useCallback(async (patch: Partial<CalcConfig>) => {
    setHubState((prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
    }));
    try {
      const res = await fetch('/api/calc/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const next = (await res.json()) as CalcHubPublicState;
        if (next?.config) setHubState(next);
      }
    } catch {
      // ignore
    }
  }, []);

  const resetCalculatorLocal = useCallback(() => {
    setDisplayValue('0');
    setExpression('');
    setRunningTotal(null);
    setPendingOp(null);
    setFreshEntry(true);
    setOpCount(0);
    setToxicMissingDigits(null);
    setToxicDigitIdx(0);
    setForceLocked(false);
    setIsFloating(false);
    setDragOffset({ x: 0, y: 0 });
    setLaunchTransform(null);
    setIsVanishedLocal(false);
  }, []);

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

  // Authentic Calculator + Covert Toxic Sum / Direct Force Key Handler
  const handleKeyPress = (k: CalcKey) => {
    if (suppressClickRef.current || isFloating) {
      suppressClickRef.current = false;
      return;
    }

    // Secret Unlock: tapping % 3 times in a row toggles Back + Settings nav bar & fullscreen lock
    if (k === 'PCT') {
      pctTapCountRef.current += 1;
      if (pctTapTimerRef.current) clearTimeout(pctTapTimerRef.current);
      pctTapTimerRef.current = setTimeout(() => {
        pctTapCountRef.current = 0;
      }, 2400);

      if (pctTapCountRef.current >= 3) {
        pctTapCountRef.current = 0;
        if (pctTapTimerRef.current) clearTimeout(pctTapTimerRef.current);
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate([18, 25, 18]);
        }
        if (controlsUnlocked) {
          setControlsUnlocked(false);
          setMenuOpen(false);
          enterLockedFullscreen();
        } else {
          setControlsUnlocked(true);
          exitFullscreenClean();
        }
        return;
      }
    } else {
      pctTapCountRef.current = 0;
      if (pctTapTimerRef.current) {
        clearTimeout(pctTapTimerRef.current);
        pctTapTimerRef.current = null;
      }
      // Keep locked mode edge-to-edge fullscreen if browser wasn't already fullscreen
      if (!controlsUnlocked && !document.fullscreenElement) {
        enterLockedFullscreen();
      }
    }

    const { forceEnabled, forceValue, forceMode, toxicStepTrigger } = hubState.config;
    const targetNum = parseFloat(forceValue);
    const hasValidTarget = forceEnabled && Number.isFinite(targetNum) && forceValue.trim().length > 0;

    if (k === 'AC') {
      resetCalculatorLocal();
      return;
    }

    if (k === 'BKSP') {
      if (toxicMissingDigits !== null) {
        if (toxicDigitIdx > 0) {
          const nextIdx = toxicDigitIdx - 1;
          setToxicDigitIdx(nextIdx);
          setDisplayValue(nextIdx === 0 ? '0' : toxicMissingDigits.slice(0, nextIdx));
        }
        return;
      }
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
      const nextOpCount = opCount + 1;
      setRunningTotal(nextTotal);
      setPendingOp(k);
      setOpCount(nextOpCount);
      setFreshEntry(true);
      setExpression(`${formatNumClean(nextTotal)} ${opSymbol(k)}`);

      // Arm Toxic Auto-Sum substitution on the configured operation step!
      if (hasValidTarget && forceMode === 'toxic_sum' && nextOpCount >= toxicStepTrigger) {
        let missing: number | null = null;
        if (k === 'ADD') missing = targetNum - nextTotal;
        else if (k === 'SUB') missing = nextTotal - targetNum;
        else if (k === 'MUL' && nextTotal !== 0 && targetNum % nextTotal === 0) {
          missing = targetNum / nextTotal;
        }
        if (missing !== null && Number.isFinite(missing) && missing > 0) {
          const missingStr = formatNumClean(missing);
          setToxicMissingDigits(missingStr);
          setToxicDigitIdx(0);
        } else {
          // Fallback: still guarantee exact forceValue on =
          setToxicMissingDigits(null);
          setToxicDigitIdx(0);
        }
      } else {
        setToxicMissingDigits(null);
        setToxicDigitIdx(0);
      }
      return;
    }

    if (k === 'EQ') {
      const currentVal = parseFloat(displayValue) || 0;
      if (hasValidTarget) {
        const shouldForceNow =
          forceMode === 'direct_equals' ||
          toxicMissingDigits !== null ||
          opCount >= toxicStepTrigger;

        if (shouldForceNow) {
          const shownExpr =
            runningTotal !== null && pendingOp
              ? `${formatNumClean(runningTotal)} ${opSymbol(pendingOp)} ${
                  toxicMissingDigits || formatNumClean(currentVal)
                } =`
              : `${formatNumClean(currentVal)} =`;
          setExpression(shownExpr);
          setDisplayValue(forceValue);
          setRunningTotal(targetNum);
          setPendingOp(null);
          setFreshEntry(true);
          setToxicMissingDigits(null);
          setToxicDigitIdx(0);
          setForceLocked(true);
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate([22]);
          }
          return;
        }
      }

      if (runningTotal !== null && pendingOp) {
        const out = computeMath(runningTotal, currentVal, pendingOp);
        setExpression(`${formatNumClean(runningTotal)} ${opSymbol(pendingOp)} ${formatNumClean(currentVal)} =`);
        setDisplayValue(formatNumClean(out));
        setRunningTotal(out);
        setPendingOp(null);
        setFreshEntry(true);
      }
      return;
    }

    // Toxic silent digit substitution: each digit tap feeds the exact missing difference!
    if (toxicMissingDigits !== null && /^[0-9.]$/.test(k === 'DOT' ? '.' : k)) {
      const nextIdx = Math.min(toxicDigitIdx + 1, toxicMissingDigits.length);
      setToxicDigitIdx(nextIdx);
      setDisplayValue(toxicMissingDigits.slice(0, nextIdx));
      setFreshEntry(false);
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

  // Fire Teleport to Spectator's /c phone & launch floating calculator off Magician's screen
  const fireTeleportThrow = useCallback(
    (dir: CalcThrowDirection) => {
      const offscreenMap: Record<CalcThrowDirection, string> = {
        left: 'translate3d(-140vw, 0, 0) scale(0.35) rotate(-24deg)',
        right: 'translate3d(140vw, 0, 0) scale(0.35) rotate(24deg)',
        up: 'translate3d(0, -135vh, 0) scale(0.35) rotate(-8deg)',
        down: 'translate3d(0, 135vh, 0) scale(0.35) rotate(8deg)',
      };

      setLaunchTransform(offscreenMap[dir]);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([30, 25, 50]);
      }

      const payload = {
        value: displayValue,
        expression,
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

      setTimeout(() => {
        setIsFloating(false);
        setLaunchTransform(null);
        setDragOffset({ x: 0, y: 0 });
        setIsVanishedLocal(true);
      }, 310);
    },
    [displayValue, expression, hubState.config.theme]
  );

  // Pointer handlers for Long-Press -> Float under finger -> Throw in Spectator's direction!
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || isVanishedLocal) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-calc-unlocked-bar="true"]')) return;

    dragStartRef.current = { x: e.clientX, y: e.clientY, ts: Date.now() };
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);

    holdTimerRef.current = setTimeout(() => {
      suppressClickRef.current = true;
      setIsFloating(true);
      setDragOffset({ x: 0, y: 0 });
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([25, 30, 40]);
      }
    }, 380);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    if (!isFloating) {
      if (Math.hypot(dx, dy) > 16 && holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      return;
    }

    setDragOffset({ x: dx, y: dy });
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    if (isFloating && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      const dist = Math.hypot(dx, dy);

      if (dist >= 72) {
        const dir: CalcThrowDirection =
          Math.abs(dx) >= Math.abs(dy)
            ? dx > 0
              ? 'right'
              : 'left'
            : dy > 0
            ? 'down'
            : 'up';
        fireTeleportThrow(dir);
      } else {
        // Released without throwing: snap calculator cleanly back into full screen
        setIsFloating(false);
        setDragOffset({ x: 0, y: 0 });
      }
    }

    dragStartRef.current = null;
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

  const handleForceDraftChange = (val: string) => {
    const cleaned = val.replace(/[^0-9.\-]/g, '').slice(0, 14);
    setForceDraft(cleaned);
    if (forceSyncTimerRef.current) clearTimeout(forceSyncTimerRef.current);
    forceSyncTimerRef.current = setTimeout(() => {
      if (cleaned) void updateConfig({ forceValue: cleaned });
    }, 280);
  };

  // Blank Black Screen after Magician throws the Calculator away!
  if (isVanishedLocal && !menuOpen) {
    return (
      <div
        className="w-full min-h-[100dvh] h-[100dvh] bg-black select-none touch-none"
        onPointerDown={() => {
          if (blankHoldTimerRef.current) clearTimeout(blankHoldTimerRef.current);
          blankHoldTimerRef.current = setTimeout(() => {
            setMenuOpen(true);
          }, 750);
        }}
        onPointerUp={() => {
          if (blankHoldTimerRef.current) {
            clearTimeout(blankHoldTimerRef.current);
            blankHoldTimerRef.current = null;
          }
        }}
        onClick={() => {
          const now = Date.now();
          if (now - blankLastTapRef.current > 0 && now - blankLastTapRef.current <= 380) {
            // Double-tap blank black screen -> silently brings Calculator back for next performance
            blankLastTapRef.current = 0;
            setIsVanishedLocal(false);
            return;
          }
          blankLastTapRef.current = now;
          // Single tap on blank screen -> remote shatter trigger on spectator's /c phone!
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
      className="relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black select-none touch-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
    >
      {/* Floating / Fullscreen Calculator Surface */}
      <div
        className={`w-full h-full will-change-transform ${
          launchTransform
            ? 'transition-all duration-300 ease-in opacity-0'
            : isFloating
            ? 'transition-shadow duration-150 rounded-[36px] overflow-hidden ring-1 ring-white/25 shadow-[0_24px_80px_rgba(255,159,10,0.22)]'
            : 'transition-transform duration-200 ease-out'
        }`}
        style={{ transform: activeTransform }}
      >
        <CalculatorFace
          theme={hubState.config.theme}
          displayValue={displayValue}
          expression={expression}
          activeOperator={pendingOp}
          clearLabel={displayValue !== '0' ? 'C' : 'AC'}
          onKeyPress={handleKeyPress}
          showUnlockedBar={controlsUnlocked && !isFloating}
          onBackClick={() => {
            exitFullscreenClean();
            onBackToLauncher?.();
          }}
          onMenuClick={() => setMenuOpen(true)}
          onLockClick={() => {
            setControlsUnlocked(false);
            setMenuOpen(false);
            enterLockedFullscreen();
          }}
          connectedDot={hubState.spectatorCount > 0 || forceLocked}
        />
      </div>

      {/* Hidden Magician Calculator Settings Drawer (opens via top-right ⋮) */}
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
                    exitFullscreenClean();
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
                    exitFullscreenClean();
                    onSwitchToWeb();
                  }}
                  className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center"
                >
                  <span>Web Trick</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setControlsUnlocked(false);
                  enterLockedFullscreen();
                }}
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
                Open <span className="font-mono-tabular text-slate-700">{shortDisplayUrl}</span> on
                spectator’s phone and place it face-down. Once forced value appears here,{' '}
                <span className="font-semibold text-slate-700">long-press &amp; drag</span> the
                calculator toward their phone to throw it! On the blank screen: 1 tap shatters
                their calculator, double-tap brings yours back.
              </p>
            </div>

            {/* Calculator Skin + Force Settings */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Calculator Style</p>
                  <p className="text-[11px] text-slate-500">Syncs both phones instantly</p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'ios', label: 'iPhone' },
                      { id: 'android', label: 'Android' },
                    ] as { id: CalcTheme; label: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void updateConfig({ theme: t.id })}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        hubState.config.theme === t.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Secret Forced Value Box */}
              <div className="space-y-2.5 bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="calc-force-value"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Secret Force Value
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      void updateConfig({ forceEnabled: !hubState.config.forceEnabled })
                    }
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border ${
                      hubState.config.forceEnabled
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {hubState.config.forceEnabled ? 'Force ON' : 'Force OFF'}
                  </button>
                </div>

                <input
                  id="calc-force-value"
                  type="text"
                  inputMode="decimal"
                  value={forceDraft}
                  onChange={(e) => handleForceDraftChange(e.target.value)}
                  onBlur={() => {
                    if (forceDraft.trim()) void updateConfig({ forceValue: forceDraft.trim() });
                  }}
                  placeholder="e.g. 14082026"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-base font-mono-tabular font-semibold text-slate-900 focus:outline-none focus:border-slate-400"
                />

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const v = buildCurrentDateTimeForce('ddmmhhmm');
                      setForceDraft(v);
                      void updateConfig({ forceValue: v, forceEnabled: true });
                    }}
                    className="min-h-[40px] px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Date + Time
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const v = buildCurrentDateTimeForce('ddmmyyyy');
                      setForceDraft(v);
                      void updateConfig({ forceValue: v, forceEnabled: true });
                    }}
                    className="min-h-[40px] px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Today Date
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const v = String(Math.floor(100000 + Math.random() * 900000));
                      setForceDraft(v);
                      void updateConfig({ forceValue: v, forceEnabled: true });
                    }}
                    className="min-h-[40px] px-2 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Random 6D
                  </button>
                </div>

                {/* Force Mode */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-semibold text-slate-700">Force Method</span>
                  <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                    {(
                      [
                        { id: 'toxic_sum', label: 'Auto-Sum Force' },
                        { id: 'direct_equals', label: 'Direct on =' },
                      ] as { id: CalcForceMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => void updateConfig({ forceMode: m.id })}
                        className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap ${
                          hubState.config.forceMode === m.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {hubState.config.forceMode === 'toxic_sum' && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-600">Force after operations</span>
                    <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                      {[1, 2, 3].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => void updateConfig({ toxicStepTrigger: n })}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                            hubState.config.toxicStepTrigger === n
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Spectator Idle + Shatter & Vanish Controls */}
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-slate-800">Spectator Before Throw</p>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'calculator', label: 'Calculator' },
                      { id: 'blank', label: 'Blank' },
                    ] as { id: CalcIdleLook; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void updateConfig({ spectatorIdleLook: opt.id })}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium ${
                        hubState.config.spectatorIdleLook === opt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Shatter &amp; Dissolve</p>
                  <p className="text-[11px] text-slate-500">When pieces crumble on /c</p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'auto_after_view', label: 'Auto' },
                      { id: 'manual_remote', label: 'Remote Tap' },
                    ] as { id: CalcShatterMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void updateConfig({ shatterMode: opt.id })}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                        hubState.config.shatterMode === opt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {hubState.config.shatterMode === 'auto_after_view' && (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-slate-800">Delay Before Crumble</p>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {[3, 5, 8].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => void updateConfig({ shatterDelaySec: sec })}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-medium ${
                          hubState.config.shatterDelaySec === sec
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">After Vanish</p>
                  <p className="text-[11px] text-slate-500">Zero link trace on spectator phone</p>
                </div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'google_replace', label: 'Exit Google' },
                      { id: 'blank', label: 'Stay Blank' },
                    ] as { id: CalcAfterVanish; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => void updateConfig({ afterVanishAction: opt.id })}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                        hubState.config.afterVanishAction === opt.id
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
                <span>Throw Now</span>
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
