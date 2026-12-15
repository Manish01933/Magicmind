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
} from '../server/calcTeleportHub.ts';
import { CalculatorFace, type CalcKey } from './CalculatorFace.tsx';
import { CalculatorForceSettings } from './CalculatorForceSettings.tsx';
import { MagicCalculatorSpectator } from './MagicCalculatorSpectator.tsx';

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
      theme: 'ios',
      forceEnabled: true,
      activePreset: 'dob',
      dobValue: '14081998',
      todayFormat: 'DDMMYYYY',
      todayCustomOverride: '',
      customValue: '786042',
      liveTimeFormat: 'HHMM',
      liveTimeOffsetMin: 0,
      liveTimeCustomOverride: '',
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
  const [publicOrigin, setPublicOrigin] = useState<string>(() => window.location.origin);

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
  const dragStartRef = useRef<{ x: number; y: number; ts: number } | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const blankLastTapRef = useRef<number>(0);
  const blankHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const configSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  // Authentic Calculator + 4-Preset '=' Press Count Force Engine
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

      // Reveal the active preset's live value on the exact configured '=' press count!
      if (hubState.config.forceEnabled && nextEqCount === targetTrigger) {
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

      {/* Hidden Magician Calculator Settings Drawer (opens via 3x % -> ⋮) */}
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
