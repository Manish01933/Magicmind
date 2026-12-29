import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Calculator,
  Check,
  Copy,
  ExternalLink,
  Lock,
  MoreVertical,
  QrCode,
  RotateCcw,
  Send,
  Smartphone,
  Spade,
  Sparkles,
  X,
} from 'lucide-react';
import {
  resolveActivePresetValue,
  type CalcConfig,
  type CalcThrowDirection,
  type ResolvedCalcTheme,
} from '../server/calcTeleportHub.ts';
import {
  cardDisplayLabel,
  DEFAULT_FOUR_CARDS,
  type CardSlot,
  type DeckConfig,
  type DeckThrowDirection,
} from '../server/deckTeleportHub.ts';
import type { ComboHubPublicState } from '../server/comboTeleportHub.ts';
import {
  CalculatorFace,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import {
  BICYCLE_RIDER_BACK_URL,
  BicycleCardBack,
  BicycleCardFace,
  GENUINE_LARGE_CARD_WIDTH,
} from './BicycleCardArt.tsx';
import { CalculatorForceSettings } from './CalculatorForceSettings.tsx';
import { DeckForceSettings } from './DeckForceSettings.tsx';
import { MagicComboSpectator } from './MagicComboSpectator.tsx';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

interface MagicComboMagicianProps {
  onBackToLauncher?: () => void;
}

type ComboMagicianStage =
  | 'calc_active'
  | 'calc_vanished_black'
  | 'card_blank_waiting'
  | 'card_visible';

type CardDragState = 'none' | 'dragging' | 'magic_float';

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

export function MagicComboMagician({ onBackToLauncher }: MagicComboMagicianProps) {
  const [hubState, setHubState] = useState<ComboHubPublicState>({
    calcConfig: {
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
      afterVanishAction: 'blank',
      spectatorVibration: 'strong',
    },
    deckConfig: {
      forceRank: 'A',
      forceSuit: 'spades',
      fourCards: DEFAULT_FOUR_CARDS.map((c) => ({ ...c })),
      forceMode: 'acaan',
      forcePosition: 3,
      showClockPracticeGuide: false,
      shatterDelaySec: 5,
      brightLightFlash: true,
      spectatorVibration: 'strong',
      afterVanishAction: 'black_locked',
    },
    spectatorCount: 0,
    routineLocked: true,
    phase: 'calc_idle',
    lastCalcTeleport: null,
    calcShatterRequestedAt: null,
    cardActivatedAt: null,
    lastCardTeleport: null,
    cardShatterRequestedAt: null,
  });

  const [stage, setStage] = useState<ComboMagicianStage>('calc_active');
  const stageRef = useRef<ComboMagicianStage>('calc_active');
  stageRef.current = stage;

  const [controlsUnlocked, setControlsUnlocked] = useState(false);
  const controlsUnlockedRef = useRef<boolean>(false);
  controlsUnlockedRef.current = controlsUnlocked;

  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'calc' | 'card'>('calc');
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

  // Calculator state (Phase 1)
  const [displayValue, setDisplayValue] = useState('0');
  const [expression, setExpression] = useState('');
  const [runningTotal, setRunningTotal] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [freshEntry, setFreshEntry] = useState(true);
  const [equalsPressCount, setEqualsPressCount] = useState(0);
  const [forceLocked, setForceLocked] = useState(false);
  const [isCalcFloating, setIsCalcFloating] = useState(false);
  const [calcDragOffset, setCalcDragOffset] = useState({ x: 0, y: 0 });
  const [calcLaunchTransform, setCalcLaunchTransform] = useState<string | null>(null);

  // Card state (Phase 2)
  const [activeCardOverride, setActiveCardOverride] = useState<CardSlot | null>(null);
  const [isFaceUp, setIsFaceUp] = useState(false);
  const [cardDragState, setCardDragState] = useState<CardDragState>('none');
  const [cardDragOffset, setCardDragOffset] = useState({ x: 0, y: 0 });
  const [cardFlyTransform, setCardFlyTransform] = useState<string | null>(null);
  const [isLaunchingCardTeleport, setIsLaunchingCardTeleport] = useState(false);

  const selectedRank = activeCardOverride?.rank ?? hubState.deckConfig.forceRank;
  const selectedSuit = activeCardOverride?.suit ?? hubState.deckConfig.forceSuit;

  const fourCardsRef = useRef<CardSlot[]>(DEFAULT_FOUR_CARDS);
  fourCardsRef.current =
    Array.isArray(hubState.deckConfig.fourCards) && hubState.deckConfig.fourCards.length === 4
      ? hubState.deckConfig.fourCards
      : DEFAULT_FOUR_CARDS;

  // Refs for gestures
  const wsRef = useRef<WebSocket | null>(null);
  const configSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const cardElRef = useRef<HTMLDivElement | null>(null);

  // Calculator drag/unlock refs
  const calcHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const calcUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const calcUnlockStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const calcDragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    lastTs: number;
    vx: number;
    vy: number;
  } | null>(null);
  const isCalcFloatingRef = useRef<boolean>(false);
  const calcDragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const suppressCalcClickRef = useRef<boolean>(false);
  const suppressCalcResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Black screen / Card pad hold refs (upper side 1.5s switch, 2s 4-zone switch, 5s unlock)
  const bgPrimaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bgUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bgHoldStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const bgHoldFiredRef = useRef<boolean>(false);

  // Card drag/flip refs
  const cardLastTapRef = useRef<number>(0);
  const cardHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressCardTapRef = useRef<boolean>(false);
  const suppressCardResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardDragStateRef = useRef<CardDragState>('none');
  const cardDragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const cardDragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    lastTs: number;
    vx: number;
    vy: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((refined) => {
      if (active) setLocalDeviceTheme(refined);
    });
    return () => {
      active = false;
    };
  }, []);

  const vibrateLight = useCallback((pattern: number | number[]) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore
      }
    }
  }, []);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !controlsUnlocked && !showPreview,
    historyKey: 'comboLocked',
  });

  const syncRemoteLock = useCallback((locked: boolean) => {
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'combo:set_lock', locked }));
    }
    fetch('/api/combo/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locked }),
    }).catch(() => {});
  }, []);

  const clearUnlockTimers = useCallback(() => {
    calcUnlockStartRef.current = null;
    if (calcUnlockTimerRef.current) {
      clearTimeout(calcUnlockTimerRef.current);
      calcUnlockTimerRef.current = null;
    }
    bgHoldStartRef.current = null;
    if (bgPrimaryTimerRef.current) {
      clearTimeout(bgPrimaryTimerRef.current);
      bgPrimaryTimerRef.current = null;
    }
    if (bgUnlockTimerRef.current) {
      clearTimeout(bgUnlockTimerRef.current);
      bgUnlockTimerRef.current = null;
    }
  }, []);

  const unlockControlsBar = useCallback(() => {
    clearUnlockTimers();
    bgHoldFiredRef.current = true;
    vibrateLight([22, 35, 22]);
    setControlsUnlocked(true);
    exitEdgeFullscreen();
    syncRemoteLock(false);
  }, [clearUnlockTimers, syncRemoteLock, vibrateLight]);

  const relockRoutine = useCallback(() => {
    setControlsUnlocked(false);
    setMenuOpen(false);
    requestEdgeFullscreen();
    syncRemoteLock(true);
  }, [syncRemoteLock]);

  const { registerTap: registerUnlockTripleTap } = useTripleTapDetector(unlockControlsBar);

  const spectatorUrl = useMemo(
    () => `${publicOrigin.replace(/\/+$/, '')}/x`,
    [publicOrigin]
  );
  const shortDisplayUrl = useMemo(
    () => spectatorUrl.replace(/^https?:\/\//i, ''),
    [spectatorUrl]
  );

  // Page setup: pure black background, preload card back
  useEffect(() => {
    const preload = new Image();
    preload.src = BICYCLE_RIDER_BACK_URL;

    document.title = stage === 'calc_active' ? 'Calculator' : '\u200E';
    const prevBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = '#000000';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = themeMeta?.getAttribute('content') || '#FFFFFF';
    themeMeta?.setAttribute('content', '#000000');

    return () => {
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, [stage]);

  useEffect(() => {
    syncRemoteLock(true);
  }, [syncRemoteLock]);

  // Resolve public origin
  useEffect(() => {
    let active = true;
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { publicUrl?: string | null } | null) => {
        if (!active || !data) return;
        const host = window.location.hostname;
        const isLocalOrPreview =
          host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app');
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

  // Real-time WebSocket connection to ComboTeleportHub
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/combo/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ComboHubPublicState | null) => {
        if (!cancelled && data?.calcConfig && data?.deckConfig) {
          setHubState((prev) => ({
            ...data,
            calcConfig: { ...prev.calcConfig, ...data.calcConfig },
            deckConfig: { ...prev.deckConfig, ...data.deckConfig },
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
        ws.send(JSON.stringify({ type: 'combo:join', role: 'magician' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            state?: ComboHubPublicState;
          };
          if (msg.type === 'combo:state' && msg.state) {
            setHubState((prev) => ({
              ...msg.state!,
              calcConfig: { ...prev.calcConfig, ...msg.state!.calcConfig },
              deckConfig: { ...prev.deckConfig, ...msg.state!.deckConfig },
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

  // Lazy QR generation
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

  const updateCalcConfig = useCallback((patch: Partial<CalcConfig>) => {
    setHubState((prev) => ({
      ...prev,
      calcConfig: { ...prev.calcConfig, ...patch },
    }));
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'combo:config', calc: patch }));
    }
    if (configSyncTimerRef.current) clearTimeout(configSyncTimerRef.current);
    configSyncTimerRef.current = setTimeout(() => {
      fetch('/api/combo/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ calc: patch }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((next: ComboHubPublicState | null) => {
          if (next?.calcConfig && next?.deckConfig) {
            setHubState((prev) => ({
              ...next,
              calcConfig: { ...prev.calcConfig, ...next.calcConfig },
              deckConfig: { ...prev.deckConfig, ...next.deckConfig },
            }));
          }
        })
        .catch(() => {});
    }, 80);
  }, []);

  const updateDeckConfig = useCallback((patch: Partial<DeckConfig>) => {
    if (patch.forceRank || patch.forceSuit) {
      setActiveCardOverride(null);
    }
    setHubState((prev) => ({
      ...prev,
      deckConfig: { ...prev.deckConfig, ...patch },
    }));
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'combo:config', deck: patch }));
    }
    if (configSyncTimerRef.current) clearTimeout(configSyncTimerRef.current);
    configSyncTimerRef.current = setTimeout(() => {
      fetch('/api/combo/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deck: patch }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((next: ComboHubPublicState | null) => {
          if (next?.calcConfig && next?.deckConfig) {
            setHubState((prev) => ({
              ...next,
              calcConfig: { ...prev.calcConfig, ...next.calcConfig },
              deckConfig: { ...prev.deckConfig, ...next.deckConfig },
            }));
          }
        })
        .catch(() => {});
    }, 80);
  }, []);

  // =========================================================================
  // PHASE 1: CALCULATOR LOGIC & THROW TO /x
  // =========================================================================
  const resetCalculatorLocal = useCallback(() => {
    setDisplayValue('0');
    setExpression('');
    setRunningTotal(null);
    setPendingOp(null);
    setFreshEntry(true);
    setEqualsPressCount(0);
    setForceLocked(false);
    isCalcFloatingRef.current = false;
    calcDragOffsetRef.current = { x: 0, y: 0 };
    setIsCalcFloating(false);
    setCalcDragOffset({ x: 0, y: 0 });
    setCalcLaunchTransform(null);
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

  const handleCalcKeyPress = (k: CalcKey) => {
    if (suppressCalcClickRef.current || isCalcFloating) {
      suppressCalcClickRef.current = false;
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
      const targetTrigger = Math.max(1, hubState.calcConfig.equalsPressTrigger || 2);

      if (hubState.calcConfig.forceEnabled && nextEqCount === targetTrigger) {
        const forcedStr = resolveActivePresetValue(hubState.calcConfig, new Date());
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
        vibrateLight([22]);
        return;
      }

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

    if (freshEntry || displayValue === '0') {
      setDisplayValue(k);
      setFreshEntry(false);
    } else if (displayValue.length < 13) {
      setDisplayValue(`${displayValue}${k}`);
    }
  };

  const fireCalcTeleportThrow = useCallback(
    (dir: CalcThrowDirection) => {
      const offscreenMap: Record<CalcThrowDirection, string> = {
        left: 'translate3d(-140vw, 0, 0) scale(0.35) rotate(-24deg)',
        right: 'translate3d(140vw, 0, 0) scale(0.35) rotate(24deg)',
        up: 'translate3d(0, -135vh, 0) scale(0.35) rotate(-8deg)',
        down: 'translate3d(0, 135vh, 0) scale(0.35) rotate(8deg)',
      };

      setCalcLaunchTransform(offscreenMap[dir]);
      vibrateLight([30, 25, 50]);

      const eventId = `cct_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const payload = {
        eventId,
        value: displayValue,
        expression,
        theme: hubState.calcConfig.theme,
        throwDirection: dir,
      };

      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'combo:teleport_calc', ...payload }));
      }
      fetch('/api/combo/teleport-calc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});

      setTimeout(() => {
        isCalcFloatingRef.current = false;
        calcDragOffsetRef.current = { x: 0, y: 0 };
        setIsCalcFloating(false);
        setCalcLaunchTransform(null);
        setCalcDragOffset({ x: 0, y: 0 });
        setStage('calc_vanished_black');
      }, 310);
    },
    [displayValue, expression, hubState.calcConfig.theme, vibrateLight]
  );

  const clearCalcUnlockHold = useCallback(() => {
    calcUnlockStartRef.current = null;
    if (calcUnlockTimerRef.current) {
      clearTimeout(calcUnlockTimerRef.current);
      calcUnlockTimerRef.current = null;
    }
  }, []);

  const finishCalcDragGesture = useCallback(
    (clientX?: number, clientY?: number) => {
      if (calcHoldTimerRef.current) {
        clearTimeout(calcHoldTimerRef.current);
        calcHoldTimerRef.current = null;
      }

      const start = calcDragStartRef.current;
      const wasFloating = isCalcFloatingRef.current;

      if (wasFloating && start) {
        const dx = typeof clientX === 'number' ? clientX - start.x : calcDragOffsetRef.current.x;
        const dy = typeof clientY === 'number' ? clientY - start.y : calcDragOffsetRef.current.y;
        const dist = Math.hypot(dx, dy);
        const flickSpeed = Math.hypot(start.vx, start.vy);

        if (suppressCalcResetTimerRef.current) clearTimeout(suppressCalcResetTimerRef.current);
        suppressCalcResetTimerRef.current = setTimeout(() => {
          suppressCalcClickRef.current = false;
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
          isCalcFloatingRef.current = false;
          fireCalcTeleportThrow(dir);
        } else {
          isCalcFloatingRef.current = false;
          calcDragOffsetRef.current = { x: 0, y: 0 };
          setIsCalcFloating(false);
          setCalcDragOffset({ x: 0, y: 0 });
        }
      }

      calcDragStartRef.current = null;
    },
    [fireCalcTeleportThrow]
  );

  // =========================================================================
  // PHASE 2: CARD ACTIVATION & TELEPORT TO /x
  // =========================================================================
  const activateCardPhaseNow = useCallback(() => {
    setStage('card_blank_waiting');
    setIsFaceUp(false);
    setCardFlyTransform(null);
    setCardDragOffset({ x: 0, y: 0 });
    setCardDragState('none');
    cardDragStateRef.current = 'none';
    cardDragOffsetRef.current = { x: 0, y: 0 };

    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'combo:activate_card' }));
    }
    fetch('/api/combo/activate-card', { method: 'POST' }).catch(() => {});
  }, []);

  const fireCardTeleport = useCallback(
    (dir: DeckThrowDirection) => {
      const offscreenMap: Record<DeckThrowDirection, string> = {
        left: 'translate3d(-140vw, 0, 0) scale(0.55) rotate(-30deg)',
        right: 'translate3d(140vw, 0, 0) scale(0.55) rotate(30deg)',
        up: 'translate3d(0, -135vh, 0) scale(0.55) rotate(-14deg)',
        down: 'translate3d(0, 135vh, 0) scale(0.55) rotate(14deg)',
      };

      setIsLaunchingCardTeleport(true);
      setCardFlyTransform(offscreenMap[dir]);
      vibrateLight([30, 25, 55]);

      const eventId = `cdt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const payload = {
        eventId,
        rank: selectedRank,
        suit: selectedSuit,
        throwDirection: dir,
      };

      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'combo:teleport_card', ...payload }));
      }
      fetch('/api/combo/teleport-card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});

      setTimeout(() => {
        cardDragStateRef.current = 'none';
        cardDragOffsetRef.current = { x: 0, y: 0 };
        setCardDragState('none');
        setCardFlyTransform(null);
        setIsLaunchingCardTeleport(false);
        setCardDragOffset({ x: 0, y: 0 });
        setStage('card_blank_waiting');
        setIsFaceUp(false);
      }, 310);
    },
    [selectedRank, selectedSuit, vibrateLight]
  );

  const finishCardDrag = useCallback(
    (clientX?: number, clientY?: number) => {
      if (cardHoldTimerRef.current) {
        clearTimeout(cardHoldTimerRef.current);
        cardHoldTimerRef.current = null;
      }

      const start = cardDragStartRef.current;
      const mode = cardDragStateRef.current;

      if (mode !== 'none' && start) {
        const finalX = typeof clientX === 'number' ? clientX : start.lastX;
        const finalY = typeof clientY === 'number' ? clientY : start.lastY;
        const dx = finalX - start.x;
        const dy = finalY - start.y;
        const dist = Math.hypot(dx, dy);
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        const flickSpeed = Math.hypot(start.vx, start.vy);

        if (suppressCardResetTimerRef.current) clearTimeout(suppressCardResetTimerRef.current);
        suppressCardResetTimerRef.current = setTimeout(() => {
          suppressCardTapRef.current = false;
        }, 140);

        if (dist >= 46 || (dist >= 22 && flickSpeed >= 0.25)) {
          let dir: DeckThrowDirection;
          if (absX >= absY) {
            dir = dx >= 0 ? 'right' : 'left';
          } else {
            dir = dy >= 0 ? 'down' : 'up';
          }
          cardDragStateRef.current = 'none';
          fireCardTeleport(dir);
          cardDragStartRef.current = null;
          return;
        }

        cardDragStateRef.current = 'none';
        cardDragOffsetRef.current = { x: 0, y: 0 };
        setCardDragState('none');
        setCardDragOffset({ x: 0, y: 0 });
      }

      cardDragStartRef.current = null;
    },
    [fireCardTeleport]
  );

  const clearBgHold = useCallback(() => {
    bgHoldStartRef.current = null;
    if (bgPrimaryTimerRef.current) {
      clearTimeout(bgPrimaryTimerRef.current);
      bgPrimaryTimerRef.current = null;
    }
    if (bgUnlockTimerRef.current) {
      clearTimeout(bgUnlockTimerRef.current);
      bgUnlockTimerRef.current = null;
    }
  }, []);

  // Unified window pointer listeners for Calculator float/throw & Card float/throw & Background holds
  useEffect(() => {
    const onWinPointerMove = (ev: PointerEvent) => {
      // Calculator 5s unlock check
      const calcUnlock = calcUnlockStartRef.current;
      if (calcUnlock && ev.pointerId === calcUnlock.pointerId) {
        if (Math.hypot(ev.clientX - calcUnlock.x, ev.clientY - calcUnlock.y) > 16) {
          clearCalcUnlockHold();
        }
      }

      // Black screen / Card pad hold cancellation on movement > 18px
      const bgStart = bgHoldStartRef.current;
      if (bgStart && ev.pointerId === bgStart.pointerId) {
        if (Math.hypot(ev.clientX - bgStart.x, ev.clientY - bgStart.y) > 18) {
          clearBgHold();
        }
      }

      // Calculator float drag
      const calcStart = calcDragStartRef.current;
      if (calcStart && ev.pointerId === calcStart.pointerId) {
        const dx = ev.clientX - calcStart.x;
        const dy = ev.clientY - calcStart.y;
        const now = performance.now();
        const dt = Math.max(8, now - calcStart.lastTs);
        calcStart.vx = (ev.clientX - calcStart.lastX) / dt;
        calcStart.vy = (ev.clientY - calcStart.lastY) / dt;
        calcStart.lastX = ev.clientX;
        calcStart.lastY = ev.clientY;
        calcStart.lastTs = now;

        if (!isCalcFloatingRef.current) {
          if (Math.hypot(dx, dy) > 36 && calcHoldTimerRef.current) {
            clearTimeout(calcHoldTimerRef.current);
            calcHoldTimerRef.current = null;
          }
        } else {
          ev.preventDefault();
          calcDragOffsetRef.current = { x: dx, y: dy };
          setCalcDragOffset({ x: dx, y: dy });
        }
      }

      // Card drag/throw
      const cardStart = cardDragStartRef.current;
      if (cardStart && ev.pointerId === cardStart.pointerId) {
        const dx = ev.clientX - cardStart.x;
        const dy = ev.clientY - cardStart.y;
        const dist = Math.hypot(dx, dy);
        const now = performance.now();
        const dt = Math.max(8, now - cardStart.lastTs);
        cardStart.vx = (ev.clientX - cardStart.lastX) / dt;
        cardStart.vy = (ev.clientY - cardStart.lastY) / dt;
        cardStart.lastX = ev.clientX;
        cardStart.lastY = ev.clientY;
        cardStart.lastTs = now;

        if (cardDragStateRef.current === 'none') {
          if (dist > 14) {
            if (cardHoldTimerRef.current) {
              clearTimeout(cardHoldTimerRef.current);
              cardHoldTimerRef.current = null;
            }
            suppressCardTapRef.current = true;
            cardDragStateRef.current = 'dragging';
            setCardDragState('dragging');
            try {
              cardElRef.current?.setPointerCapture(cardStart.pointerId);
            } catch {
              // window listeners handle fallback
            }
          } else {
            return;
          }
        }

        ev.preventDefault();
        cardDragOffsetRef.current = { x: dx, y: dy };
        setCardDragOffset({ x: dx, y: dy });
      }
    };

    const onWinPointerUp = (ev: PointerEvent) => {
      if (calcUnlockStartRef.current?.pointerId === ev.pointerId) {
        clearCalcUnlockHold();
      }
      if (bgHoldStartRef.current?.pointerId === ev.pointerId) {
        clearBgHold();
      }
      if (calcDragStartRef.current?.pointerId === ev.pointerId) {
        finishCalcDragGesture(ev.clientX, ev.clientY);
      }
      if (cardDragStartRef.current?.pointerId === ev.pointerId) {
        finishCardDrag(ev.clientX, ev.clientY);
      }
    };

    const onWinPointerCancel = (ev: PointerEvent) => {
      if (calcUnlockStartRef.current?.pointerId === ev.pointerId) {
        clearCalcUnlockHold();
      }
      if (bgHoldStartRef.current?.pointerId === ev.pointerId) {
        clearBgHold();
      }
      if (calcDragStartRef.current?.pointerId === ev.pointerId) {
        finishCalcDragGesture(calcDragStartRef.current.lastX, calcDragStartRef.current.lastY);
      }
      if (cardDragStartRef.current?.pointerId === ev.pointerId) {
        finishCardDrag(cardDragStartRef.current.lastX, cardDragStartRef.current.lastY);
      }
    };

    window.addEventListener('pointermove', onWinPointerMove, { passive: false });
    window.addEventListener('pointerup', onWinPointerUp);
    window.addEventListener('pointercancel', onWinPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', onWinPointerUp);
      window.removeEventListener('pointercancel', onWinPointerCancel);
    };
  }, [clearCalcUnlockHold, clearBgHold, finishCalcDragGesture, finishCardDrag]);

  // Prevent browser scroll/pull-to-refresh on surface
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const onTouchMove = (ev: TouchEvent) => {
      if (
        isCalcFloatingRef.current ||
        calcDragStartRef.current ||
        cardDragStateRef.current !== 'none' ||
        cardDragStartRef.current
      ) {
        ev.preventDefault();
      }
    };
    const onContextMenu = (ev: MouseEvent) => ev.preventDefault();
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('contextmenu', onContextMenu);
    return () => {
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('contextmenu', onContextMenu);
    };
  }, [stage, menuOpen]);

  // Calculator pointerDown
  const handleCalcPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || stage !== 'calc_active' || !e.isPrimary) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-combo-unlocked-bar="true"]')) return;

    if (!controlsUnlockedRef.current) {
      enforceLockGesture();
    }

    if (suppressCalcResetTimerRef.current) {
      clearTimeout(suppressCalcResetTimerRef.current);
      suppressCalcResetTimerRef.current = null;
    }
    suppressCalcClickRef.current = false;

    if (!controlsUnlockedRef.current && e.clientY < window.innerHeight * 0.34) {
      if (registerUnlockTripleTap(e.clientX, e.clientY)) {
        suppressCalcClickRef.current = true;
        calcDragStartRef.current = null;
        return;
      }
    }

    clearCalcUnlockHold();
    if (!controlsUnlockedRef.current) {
      calcUnlockStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      calcUnlockTimerRef.current = setTimeout(() => {
        clearCalcUnlockHold();
        if (calcHoldTimerRef.current) {
          clearTimeout(calcHoldTimerRef.current);
          calcHoldTimerRef.current = null;
        }
        isCalcFloatingRef.current = false;
        calcDragOffsetRef.current = { x: 0, y: 0 };
        setIsCalcFloating(false);
        setCalcDragOffset({ x: 0, y: 0 });
        calcDragStartRef.current = null;
        suppressCalcClickRef.current = true;
        unlockControlsBar();
      }, 5000);
    }

    const inTopHeaderZone = e.clientY < window.innerHeight * 0.22;
    if (inTopHeaderZone) {
      calcDragStartRef.current = null;
      return;
    }

    const now = performance.now();
    calcDragStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTs: now,
      vx: 0,
      vy: 0,
    };
    if (calcHoldTimerRef.current) clearTimeout(calcHoldTimerRef.current);
    calcHoldTimerRef.current = setTimeout(() => {
      if (!calcDragStartRef.current) return;
      suppressCalcClickRef.current = true;
      isCalcFloatingRef.current = true;
      calcDragOffsetRef.current = { x: 0, y: 0 };
      setIsCalcFloating(true);
      setCalcDragOffset({ x: 0, y: 0 });
      try {
        surfaceRef.current?.setPointerCapture(calcDragStartRef.current.pointerId);
      } catch {
        // fallback via window listener
      }
      vibrateLight([25, 30, 45]);
    }, 300);
  };

  // Black screen & Card pad PointerDown:
  // - If stage === 'calc_vanished_black':
  //     1.5s hold on UPPER SIDE (y < 45%) -> gentle vibration -> activates Card trick ('card_blank_waiting')
  //     5s continuous hold anywhere -> unlocks Back/Hide/Settings bar
  // - If stage === 'card_blank_waiting' | 'card_visible':
  //     2s hold in any of the 4 quadrants -> silent vibration -> picks quadrant's Force Card
  //     5s continuous hold anywhere -> unlocks Back/Hide/Settings bar
  const handleBlackOrCardSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || stage === 'calc_active') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-combo-unlocked-bar="true"]')) return;

    if (!controlsUnlockedRef.current) {
      enforceLockGesture();
    }

    if (e.isPrimary && !target?.closest('[data-card-interactive="true"]')) {
      const h = window.innerHeight || 1;
      const inEdgeUnlockZone = e.clientY < h * 0.24 || e.clientY > h * 0.85;
      if (!controlsUnlockedRef.current && inEdgeUnlockZone) {
        if (registerUnlockTripleTap(e.clientX, e.clientY)) {
          return;
        }
      }

      bgHoldFiredRef.current = false;
      clearBgHold();
      const touchX = e.clientX;
      const touchY = e.clientY;
      bgHoldStartRef.current = { pointerId: e.pointerId, x: touchX, y: touchY };

      if (stageRef.current === 'calc_vanished_black') {
        const isUpperSide = touchY < h * 0.45;
        if (isUpperSide) {
          bgPrimaryTimerRef.current = setTimeout(() => {
            bgPrimaryTimerRef.current = null;
            bgHoldFiredRef.current = true;
            vibrateLight([22]);
            activateCardPhaseNow();
          }, 1500);
        }
      } else {
        // Card mode active -> 2s 4-Part Touch Pad silent card swap
        bgPrimaryTimerRef.current = setTimeout(() => {
          bgPrimaryTimerRef.current = null;
          const w = window.innerWidth || 1;
          const isUpper = touchY < h * 0.5;
          const isLeft = touchX < w * 0.5;
          const zoneIdx = isUpper ? (isLeft ? 0 : 1) : isLeft ? 2 : 3;
          const cards = fourCardsRef.current;
          const chosen = cards[zoneIdx] ?? DEFAULT_FOUR_CARDS[zoneIdx];
          setActiveCardOverride({ rank: chosen.rank, suit: chosen.suit });
          bgHoldFiredRef.current = true;
          vibrateLight([20]);
        }, 2000);
      }

      // Strict 5-second stationary hold unlocks hidden controls bar
      bgUnlockTimerRef.current = setTimeout(() => {
        if (!controlsUnlockedRef.current) {
          unlockControlsBar();
        }
      }, 5000);
    }
  };

  const handleBlackOrCardSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    clearBgHold();
    if (bgHoldFiredRef.current) {
      bgHoldFiredRef.current = false;
      return;
    }
    if (menuOpen) return;

    const h = window.innerHeight || 1;
    if (e.clientY < h * 0.14 || e.clientY > h * 0.88) {
      return;
    }

    if (stage === 'calc_vanished_black') {
      if (hubState.phase === 'calc_teleported') {
        triggerCalcShatterRemote();
      }
      return;
    }

    if (stage === 'card_blank_waiting') {
      if (!controlsUnlocked) {
        enforceLockGesture();
      }
      vibrateLight([16]);
      cardLastTapRef.current = 0;
      setIsFaceUp(false);
      setCardFlyTransform(null);
      setCardDragOffset({ x: 0, y: 0 });
      setCardDragState('none');
      cardDragStateRef.current = 'none';
      cardDragOffsetRef.current = { x: 0, y: 0 };
      setStage('card_visible');
    }
  };

  const handleLargeCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || stage !== 'card_visible' || cardFlyTransform || !e.isPrimary) return;
    e.stopPropagation();
    clearBgHold();

    if (suppressCardResetTimerRef.current) {
      clearTimeout(suppressCardResetTimerRef.current);
      suppressCardResetTimerRef.current = null;
    }
    suppressCardTapRef.current = false;

    const now = performance.now();
    cardDragStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTs: now,
      vx: 0,
      vy: 0,
    };

    if (cardHoldTimerRef.current) clearTimeout(cardHoldTimerRef.current);
    cardHoldTimerRef.current = setTimeout(() => {
      if (!cardDragStartRef.current || cardDragStateRef.current !== 'none') return;
      suppressCardTapRef.current = true;
      cardDragStateRef.current = 'magic_float';
      cardDragOffsetRef.current = { x: 0, y: 0 };
      setCardDragState('magic_float');
      setCardDragOffset({ x: 0, y: 0 });
      try {
        cardElRef.current?.setPointerCapture(cardDragStartRef.current.pointerId);
      } catch {
        // window fallback
      }
      vibrateLight([24, 30, 42]);
    }, 280);
  };

  const handleLargeCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    clearBgHold();
    if (suppressCardTapRef.current || cardDragStateRef.current !== 'none' || cardFlyTransform) {
      suppressCardTapRef.current = false;
      return;
    }

    if (!controlsUnlocked) {
      enforceLockGesture();
    }

    const now = Date.now();
    if (cardLastTapRef.current > 0 && now - cardLastTapRef.current <= 340) {
      cardLastTapRef.current = 0;
      setIsFaceUp((prev) => !prev);
      vibrateLight([18, 20, 26]);
      return;
    }

    cardLastTapRef.current = now;
  };

  const triggerCalcShatterRemote = useCallback(() => {
    vibrateLight([20]);
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'combo:shatter_calc' }));
    }
    fetch('/api/combo/shatter-calc', { method: 'POST' }).catch(() => {});
  }, [vibrateLight]);

  const triggerCardShatterRemote = useCallback(() => {
    vibrateLight([20]);
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'combo:shatter_card' }));
    }
    fetch('/api/combo/shatter-card', { method: 'POST' }).catch(() => {});
  }, [vibrateLight]);

  const triggerComboReset = useCallback(() => {
    resetCalculatorLocal();
    cardDragStateRef.current = 'none';
    cardDragOffsetRef.current = { x: 0, y: 0 };
    setCardDragState('none');
    setCardDragOffset({ x: 0, y: 0 });
    setCardFlyTransform(null);
    setIsLaunchingCardTeleport(false);
    setIsFaceUp(false);
    setActiveCardOverride(null);
    setStage('calc_active');
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'combo:reset' }));
    }
    fetch('/api/combo/reset', { method: 'POST' }).catch(() => {});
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

  const calcTiltDeg = isCalcFloating
    ? Math.max(-14, Math.min(14, calcDragOffset.x * 0.06))
    : 0;
  const activeCalcTransform = calcLaunchTransform
    ? calcLaunchTransform
    : isCalcFloating
    ? `translate3d(${calcDragOffset.x}px, ${calcDragOffset.y}px, 0) scale(0.66) rotate(${calcTiltDeg}deg)`
    : 'translate3d(0, 0, 0) scale(1)';

  const isMagicCardFloating = cardDragState === 'magic_float';
  const isCardDragging = cardDragState === 'dragging' || isMagicCardFloating;
  const cardTiltDeg = isCardDragging
    ? Math.max(-18, Math.min(18, cardDragOffset.x * 0.07))
    : 0;
  const activeCardTransform = cardFlyTransform
    ? cardFlyTransform
    : isMagicCardFloating
    ? `translate3d(${cardDragOffset.x}px, ${cardDragOffset.y}px, 0) scale(1.06) rotate(${cardTiltDeg}deg)`
    : isCardDragging
    ? `translate3d(${cardDragOffset.x}px, ${cardDragOffset.y}px, 0) scale(1.03) rotate(${cardTiltDeg}deg)`
    : 'translate3d(0, 0, 0) scale(1) rotate(0deg)';

  return (
    <div
      ref={surfaceRef}
      className="relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black text-white select-none touch-none"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      onPointerDown={
        stage === 'calc_active' ? handleCalcPointerDown : handleBlackOrCardSurfacePointerDown
      }
      onPointerUp={stage === 'calc_active' ? undefined : clearBgHold}
      onPointerCancel={stage === 'calc_active' ? undefined : clearBgHold}
      onClick={stage === 'calc_active' ? undefined : handleBlackOrCardSurfaceClick}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Unlocked Top Bar for Black Screen / Card Phase (hidden until 5s continuous hold) */}
      {controlsUnlocked && stage !== 'calc_active' && !isMagicCardFloating && (
        <div
          data-combo-unlocked-bar="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="fixed top-3 inset-x-4 z-40 flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={() => {
              exitEdgeFullscreen();
              syncRemoteLock(false);
              onBackToLauncher?.();
            }}
            className="min-h-[44px] px-3.5 rounded-full bg-white/12 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-md"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5">
            {stage === 'card_visible' && (
              <button
                type="button"
                onClick={() => {
                  setStage('card_blank_waiting');
                  setIsFaceUp(false);
                }}
                className="min-h-[44px] px-3.5 rounded-full bg-white/12 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-md"
              >
                <span>Hide Card</span>
              </button>
            )}

            <button
              type="button"
              onClick={relockRoutine}
              className="min-h-[44px] px-3.5 rounded-full bg-white/12 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-md"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Hide Bar</span>
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Combo Settings"
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/12 active:bg-white/20 flex items-center justify-center text-white relative backdrop-blur-md"
            >
              <MoreVertical className="w-5 h-5" />
              {hubState.spectatorCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 absolute bottom-2 right-2.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* PHASE 1: Genuine Device-Matched Calculator Surface */}
      {stage === 'calc_active' && (
        <div
          className={`w-full h-full will-change-transform ${
            calcLaunchTransform
              ? 'transition-all duration-300 ease-in opacity-0'
              : isCalcFloating
              ? 'transition-shadow duration-150 rounded-[36px] overflow-hidden ring-2 ring-white/30 shadow-[0_28px_90px_rgba(255,159,10,0.28)]'
              : 'transition-transform duration-200 ease-out'
          }`}
          style={{ transform: activeCalcTransform }}
        >
          <CalculatorFace
            theme={
              hubState.calcConfig.theme === 'auto'
                ? localDeviceTheme
                : hubState.calcConfig.theme
            }
            displayValue={displayValue}
            expression={expression}
            activeOperator={pendingOp}
            clearLabel={displayValue !== '0' ? 'C' : 'AC'}
            onKeyPress={handleCalcKeyPress}
            showUnlockedBar={controlsUnlocked && !isCalcFloating}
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
      )}

      {/* PHASE 2: Single Card Display (after upper-side 1.5s hold + touch) */}
      {stage === 'card_visible' && (
        <div className="w-full h-full flex flex-col items-center justify-center relative">
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.06) 0%, rgba(0,0,0,0) 64%)',
            }}
          />
          <div
            ref={cardElRef}
            data-card-interactive="true"
            onPointerDown={handleLargeCardPointerDown}
            onClick={handleLargeCardClick}
            className={`relative z-20 will-change-transform touch-none select-none cursor-pointer ${
              cardFlyTransform
                ? isLaunchingCardTeleport
                  ? 'transition-all duration-300 ease-in opacity-0'
                  : 'transition-all duration-200 ease-out opacity-0'
                : isCardDragging
                ? ''
                : 'transition-transform duration-200 ease-out'
            }`}
            style={{
              width: GENUINE_LARGE_CARD_WIDTH,
              aspectRatio: '5 / 7',
              transform: activeCardTransform,
              perspective: '1400px',
            }}
          >
            <div
              className="relative w-full h-full"
              style={{
                transformStyle: 'preserve-3d',
                transform: isFaceUp ? 'rotateY(0deg)' : 'rotateY(180deg)',
                transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <div
                className={`absolute inset-0 rounded-[14px] transition-shadow duration-200 ${
                  isMagicCardFloating
                    ? 'ring-2 ring-amber-200/80 shadow-[0_0_60px_rgba(255,244,214,0.45),0_32px_90px_rgba(0,0,0,0.9)]'
                    : 'shadow-[0_24px_64px_rgba(0,0,0,0.85)]'
                }`}
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  transform: 'rotateY(0deg)',
                }}
              >
                <BicycleCardFace rank={selectedRank} suit={selectedSuit} size="large" />
              </div>

              <div
                className={`absolute inset-0 rounded-[14px] transition-shadow duration-200 ${
                  isMagicCardFloating
                    ? 'ring-2 ring-amber-200/80 shadow-[0_0_60px_rgba(255,244,214,0.45),0_32px_90px_rgba(0,0,0,0.9)]'
                    : 'shadow-[0_24px_64px_rgba(0,0,0,0.85)]'
                }`}
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)',
                }}
              >
                <BicycleCardBack />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Secret Combo Settings Drawer (only opens via 5-second continuous hold -> ⋮) */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center"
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
                  Combo Routine (Calc + Card)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {hubState.spectatorCount > 0
                    ? `${hubState.spectatorCount} Spectator ${
                        hubState.spectatorCount === 1 ? 'Phone' : 'Phones'
                      } Connected on /x · Card: ${cardDisplayLabel(selectedRank, selectedSuit)}`
                    : `Waiting for spectator phone on /x · Card: ${cardDisplayLabel(
                        selectedRank,
                        selectedSuit
                      )}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close combo settings"
                className="min-w-[44px] min-h-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Phase Switcher & Lock Controls */}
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
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (stage === 'calc_active') {
                    activateCardPhaseNow();
                  } else {
                    setStage('calc_active');
                  }
                }}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center"
              >
                <span>{stage === 'calc_active' ? 'Use Card Now' : 'Use Calc Now'}</span>
              </button>
              <button
                type="button"
                onClick={relockRoutine}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center"
              >
                Lock Fullscreen
              </button>
            </div>

            {/* Spectator Link (/x) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Spectator Phone Link (/x)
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
                    href="/x"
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
                    alt="QR code for combo spectator link"
                    className="w-40 h-40 rounded-xl border border-slate-200 p-2 bg-white"
                  />
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                1) Perform Calculator &amp; throw to <span className="font-mono-tabular">/x</span> ·
                2) After vanish, both screens stay black · 3) Long-press{' '}
                <span className="font-semibold text-slate-700">upper side (1.5s)</span> on black to
                feel subtle vibration &amp; activate Card mode!
              </p>
            </div>

            {/* Settings Tabs: Calculator vs Card */}
            <div className="pt-2 border-t border-slate-100 space-y-4">
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSettingsTab('calc')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    settingsTab === 'calc'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>Calculator Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsTab('card')}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    settingsTab === 'card'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Spade className="w-3.5 h-3.5" />
                  <span>Card Settings</span>
                </button>
              </div>

              {settingsTab === 'calc' ? (
                <CalculatorForceSettings
                  config={hubState.calcConfig}
                  onUpdate={updateCalcConfig}
                />
              ) : (
                <DeckForceSettings
                  config={hubState.deckConfig}
                  onUpdate={updateDeckConfig}
                />
              )}
            </div>

            {/* Live Stage Controls */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (stage === 'calc_active' || stage === 'calc_vanished_black') {
                    fireCalcTeleportThrow('up');
                  } else {
                    fireCardTeleport('right');
                  }
                }}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Throw Active</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (
                    hubState.phase === 'card_teleported' ||
                    hubState.phase === 'card_revealed' ||
                    stage === 'card_blank_waiting' ||
                    stage === 'card_visible'
                  ) {
                    triggerCardShatterRemote();
                  } else {
                    triggerCalcShatterRemote();
                  }
                }}
                className="min-h-[44px] px-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Shatter</span>
              </button>
              <button
                type="button"
                onClick={() => triggerComboReset()}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Both</span>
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
                  {showPreview ? 'Hide Spectator Phone Preview' : 'Test Spectator Phone (/x)'}
                </span>
              </button>

              {showPreview && (
                <div className="pt-1">
                  <MagicComboSpectator simulated />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
