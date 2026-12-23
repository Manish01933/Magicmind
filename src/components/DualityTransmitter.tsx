import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Delete,
  Eraser,
  Moon,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Sun,
  Type,
  Undo2,
} from 'lucide-react';
import {
  DEFAULT_DUALITY_CONFIG,
  DUALITY_MARKER_VIDEO_URL,
  type DualityCalcTheme,
  type DualityConfig,
  type DualityHistoryItem,
  type DualityPoint,
  type DualityPredictionMode,
  type DualityPublicState,
  type DualityStroke,
  type DualityTeleportPayload,
  type DualityThrowDirection,
} from '../server/dualityHub.ts';
import type { ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import {
  CalculatorFace,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import { DualityNotesFace } from './DualityNotesFace.tsx';
import {
  DualitySpectatorVideo,
  type DualitySpectatorVideoHandle,
} from './DualitySpectatorVideo.tsx';
import { DualityVideoShatterCanvas } from './DualityVideoShatterCanvas.tsx';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
} from '../hooks/useRoutineScreenLock.ts';
import {
  playVanishSound,
  primeVanishSound,
  stopVanishSound,
} from '../lib/vanishSound.ts';

interface DualityTransmitterProps {
  /** True when rendered inside Magician's Settings Drawer preview */
  simulated?: boolean;
}

type SpectatorStage = 'standby' | 'arriving' | 'playing' | 'shattering' | 'vanished';

function getArrivalOffset(dir: DualityThrowDirection): string {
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

function formatNumClean(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return String(Number(n.toPrecision(10)));
}

export function DualityTransmitter({ simulated = false }: DualityTransmitterProps) {
  const [config, setConfig] = useState<DualityConfig>({
    ...DEFAULT_DUALITY_CONFIG,
    keyframes: DEFAULT_DUALITY_CONFIG.keyframes.map((k) => ({ ...k })),
  });
  const [routineLocked, setRoutineLocked] = useState(true);
  const [stage, setStage] = useState<SpectatorStage>('standby');
  const [arrivalDir, setArrivalDir] = useState<DualityThrowDirection>('up');
  const [activeVideoSrc, setActiveVideoSrc] = useState<string | null>(
    DEFAULT_DUALITY_CONFIG.customVideoUrl
  );
  const [shatterSnap, setShatterSnap] = useState<HTMLCanvasElement | null>(null);

  // Live prediction state (also used by Classic Transmitter mode)
  const [liveText, setLiveText] = useState('742');
  const [liveSubtext, setLiveSubtext] = useState('');
  const [liveMode, setLiveMode] = useState<DualityPredictionMode>('text');
  const [liveStrokes, setLiveStrokes] = useState<DualityStroke[]>([]);
  const [playerCount, setPlayerCount] = useState(0);
  const [history, setHistory] = useState<DualityHistoryItem[]>([]);

  // Spectator Disguise Calculator state
  const [detectedTheme, setDetectedTheme] = useState<ResolvedCalcTheme>(() =>
    detectDeviceCalcThemeSync()
  );
  const [calcDisplay, setCalcDisplay] = useState('0');
  const [calcExpr, setCalcExpr] = useState('');
  const [calcAcc, setCalcAcc] = useState<number | null>(null);
  const [calcOp, setCalcOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [calcFresh, setCalcFresh] = useState(true);
  const [noteText, setNoteText] = useState('');

  // Classic Transmitter state
  const [stealth, setStealth] = useState(true);
  const [tab, setTab] = useState<'text' | 'draw'>('text');
  const [inputText, setInputText] = useState('');
  const [inputSubtext, setInputSubtext] = useState('');
  const [sentFlash, setSentFlash] = useState(false);
  const [strokes, setStrokes] = useState<DualityStroke[]>([]);
  const [inkColor, setInkColor] = useState('#1b2640');

  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<DualityPoint[] | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const spectatorVideoRef = useRef<DualitySpectatorVideoHandle | null>(null);
  const handledEventIdRef = useRef<string | null>(null);
  const handledShatterTsRef = useRef<number | null>(null);
  const lastPredSeqRef = useRef<number>(0);
  const hasJoinedStateRef = useRef<boolean>(false);
  const myClientIdRef = useRef<string>(
    `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  );
  const lastSelfSentTextRef = useRef<string>('');
  const lastSelfSentAtRef = useRef<number>(0);
  const stageRef = useRef<SpectatorStage>('standby');
  stageRef.current = stage;
  const arrivalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shatterDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vanishExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoRouteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hapticsPrimedRef = useRef(false);
  const configRef = useRef(config);
  configRef.current = config;

  const effectiveCalcTheme: ResolvedCalcTheme =
    (config.calculatorTheme as DualityCalcTheme) === 'auto'
      ? detectedTheme
      : (config.calculatorTheme as ResolvedCalcTheme);

  const isNotesMode = config.spectatorMode === 'notes';
  const isCalculatorMode = config.spectatorMode !== 'transmitter' && !isNotesMode;
  const isDisguiseMode = isCalculatorMode || isNotesMode;

  // Refine Android model (Samsung / Xiaomi / OnePlus) via UA Client Hints
  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((refined) => {
      if (active) setDetectedTheme(refined);
    });
    return () => {
      active = false;
    };
  }, []);

  // Zero-save ephemeral browser privacy on spectator's phone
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

  // Neutral browser title & pure black status bar tint
  useEffect(() => {
    if (simulated || typeof document === 'undefined') return;
    const prev = document.title;
    const prevBg = document.body.style.backgroundColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const prevTheme = themeMeta?.getAttribute('content') || '#FFFFFF';
    document.title = isNotesMode ? 'Notes' : isCalculatorMode ? 'Calculator' : 'Transmitter';
    document.body.style.backgroundColor = '#000000';
    themeMeta?.setAttribute('content', '#000000');
    return () => {
      document.title = prev;
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, [isCalculatorMode, isNotesMode, simulated]);

  const triggerHaptic = useCallback(
    (pattern: number | number[]) => {
      if (simulated || typeof navigator === 'undefined') return;
      if (configRef.current.transmitterVibration === 'off') return;
      if (typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(pattern);
        } catch {
          // ignore
        }
      }
    },
    [simulated]
  );

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !simulated && isDisguiseMode && routineLocked,
    historyKey: 'dualitySpectatorLocked',
  });

  const primeSession = useCallback(
    (target?: EventTarget | null) => {
      if (simulated || !isDisguiseMode) return;
      if (!hapticsPrimedRef.current) {
        hapticsPrimedRef.current = true;
        triggerHaptic(1);
      }
      primeVanishSound();
      enforceLockGesture(target);
    },
    [enforceLockGesture, isDisguiseMode, simulated, triggerHaptic]
  );

  const startShatter = useCallback(() => {
    if (shatterDelayTimerRef.current) {
      clearTimeout(shatterDelayTimerRef.current);
      shatterDelayTimerRef.current = null;
    }
    setStage((prev) => {
      if (prev === 'shattering' || prev === 'vanished') return prev;
      if (!simulated) playVanishSound();
      const snap = spectatorVideoRef.current?.captureSnapshot() || null;
      setShatterSnap(snap);
      const vib = configRef.current.transmitterVibration;
      if (vib === 'strong') {
        triggerHaptic([45, 35, 35, 30, 65]);
      } else if (vib === 'subtle') {
        triggerHaptic([22, 35, 22]);
      }
      return 'shattering';
    });
  }, [simulated, triggerHaptic]);

  const handleVideoEnded = useCallback(() => {
    const delayMs = Math.max(200, Math.round((configRef.current.shatterAfterVideoEndSec ?? 0.7) * 1000));
    if (shatterDelayTimerRef.current) clearTimeout(shatterDelayTimerRef.current);
    shatterDelayTimerRef.current = setTimeout(() => {
      startShatter();
    }, delayMs);
  }, [startShatter]);

  const handleShatterComplete = useCallback(() => {
    setStage('vanished');
    setShatterSnap(null);

    if (!simulated) {
      // Wipe any local client storage/caches so zero trace remains
      try {
        window.sessionStorage.clear();
      } catch {
        // ignore
      }
      try {
        window.localStorage.removeItem('dualitySpectatorLocked');
      } catch {
        // ignore
      }
      if ('caches' in window) {
        caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
          .catch(() => {});
      }

      fetch('/api/duality/vanished', { method: 'POST' }).catch(() => {});

      if (configRef.current.afterVanishAction !== 'blank') {
        vanishExitTimerRef.current = setTimeout(() => {
          exitEdgeFullscreen();
          window.location.replace('https://www.google.com');
        }, 700);
      }
    }
  }, [simulated]);

  const handleIncomingTeleport = useCallback(
    (tp: DualityTeleportPayload) => {
      if (!tp?.eventId || handledEventIdRef.current === tp.eventId) return;
      handledEventIdRef.current = tp.eventId;
      handledShatterTsRef.current = null;

      if (arrivalTimerRef.current) clearTimeout(arrivalTimerRef.current);
      if (shatterDelayTimerRef.current) clearTimeout(shatterDelayTimerRef.current);
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
      if (autoRouteTimerRef.current) clearTimeout(autoRouteTimerRef.current);

      if (typeof tp.predictionText === 'string') setLiveText(tp.predictionText);
      if (typeof tp.predictionSubtext === 'string') setLiveSubtext(tp.predictionSubtext);
      if (tp.predictionMode) setLiveMode(tp.predictionMode);
      if (Array.isArray(tp.drawingStrokes)) setLiveStrokes(tp.drawingStrokes);

      if (tp.useCustomVideo) {
        setActiveVideoSrc(tp.videoUrl || DUALITY_MARKER_VIDEO_URL);
      } else {
        setActiveVideoSrc(null);
      }

      setArrivalDir(tp.throwDirection || 'up');

      const vib = configRef.current.transmitterVibration;
      if (vib === 'strong') {
        triggerHaptic([220, 80, 320]);
      } else if (vib === 'subtle') {
        triggerHaptic([90, 60, 110]);
      }

      setStage('arriving');
      arrivalTimerRef.current = setTimeout(() => {
        setStage('playing');
      }, 45);
    },
    [triggerHaptic]
  );

  const maybeMirrorToCalculator = useCallback(
    (nextText: string, mode: DualityPredictionMode | undefined, originId?: string) => {
      const specMode = configRef.current.spectatorMode || 'calculator';
      if (specMode === 'transmitter') return;
      if (configRef.current.mirrorCalcToSpectator === false) return;
      if (stageRef.current !== 'standby') return;

      const isFromSelf = originId
        ? originId === myClientIdRef.current
        : nextText === lastSelfSentTextRef.current && Date.now() - lastSelfSentAtRef.current < 1500;
      if (isFromSelf) return;

      const trimmed = nextText.trim();
      if (specMode === 'notes') {
        if (mode && mode !== 'text' && mode !== 'both') return;
        setNoteText(trimmed);
        return;
      }

      if (!trimmed) {
        setCalcDisplay('0');
        setCalcExpr('');
        setCalcAcc(null);
        setCalcOp(null);
        setCalcFresh(true);
        return;
      }
      if (mode && mode !== 'text') return;
      if (!/^-?\d{1,12}(\.\d+)?$/.test(trimmed)) return;

      setCalcDisplay(trimmed);
      setCalcExpr('');
      setCalcAcc(parseFloat(trimmed));
      setCalcOp(null);
      setCalcFresh(true);
    },
    []
  );

  const applyState = useCallback(
    (d: DualityPublicState) => {
      if (d.config) {
        setConfig(d.config);
        if (d.config.inkColor) setInkColor(d.config.inkColor);
        if (d.config.useCustomVideo) {
          setActiveVideoSrc(d.config.customVideoUrl || DUALITY_MARKER_VIDEO_URL);
        } else {
          setActiveVideoSrc(null);
        }
      }
      if (typeof d.routineLocked === 'boolean') {
        setRoutineLocked(d.routineLocked);
        if (!d.routineLocked && !simulated) exitEdgeFullscreen();
      }
      const incomingSeq = typeof d.predictionSeq === 'number' ? d.predictionSeq : 0;
      const isInitialSnapshot = !hasJoinedStateRef.current;
      hasJoinedStateRef.current = true;
      const isNewerPred = incomingSeq > lastPredSeqRef.current;
      if (incomingSeq >= lastPredSeqRef.current) {
        lastPredSeqRef.current = incomingSeq;
        if (typeof d.predictionText === 'string') setLiveText(d.predictionText);
        if (typeof d.predictionSubtext === 'string') setLiveSubtext(d.predictionSubtext);
        if (d.predictionMode) setLiveMode(d.predictionMode);
        if (Array.isArray(d.drawingStrokes)) setLiveStrokes(d.drawingStrokes);
        if (!isInitialSnapshot && isNewerPred && typeof d.predictionText === 'string') {
          maybeMirrorToCalculator(d.predictionText, d.predictionMode, d.predictionOriginId);
        }
      }
      if (typeof d.playerCount === 'number') setPlayerCount(d.playerCount);
      if (Array.isArray(d.history)) setHistory(d.history);

      if (d.phase === 'idle' && handledEventIdRef.current) {
        handledEventIdRef.current = null;
        handledShatterTsRef.current = null;
        setShatterSnap(null);
        setStage('standby');
      }
    },
    [maybeMirrorToCalculator, simulated]
  );

  // WebSocket + resilient polling fallback (never trusts WS alone on mobile proxies)
  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const syncFromHttp = () => {
      if (!active) return;
      fetch('/api/duality/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: DualityPublicState | null) => {
          if (!active || !d) return;
          applyState(d);
          if (
            d.lastTeleport &&
            handledEventIdRef.current !== d.lastTeleport.eventId &&
            d.phase === 'teleported'
          ) {
            if (Math.abs(Date.now() - d.lastTeleport.issuedAt) < 45_000) {
              handleIncomingTeleport(d.lastTeleport);
            }
          }
          if (
            d.shatterRequestedAt &&
            handledShatterTsRef.current !== d.shatterRequestedAt &&
            handledEventIdRef.current
          ) {
            handledShatterTsRef.current = d.shatterRequestedAt;
            startShatter();
          }
        })
        .catch(() => {});
    };

    syncFromHttp();

    const connect = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'duality:join', role: 'transmitter' }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (msg.type === 'duality:state' && msg.state) {
            applyState(msg.state as DualityPublicState);
          } else if (msg.type === 'duality:prediction') {
            const incomingSeq =
              typeof msg.predictionSeq === 'number' ? msg.predictionSeq : lastPredSeqRef.current;
            if (incomingSeq >= lastPredSeqRef.current) {
              const isNewer = incomingSeq > lastPredSeqRef.current;
              lastPredSeqRef.current = incomingSeq;
              if (typeof msg.predictionText === 'string') setLiveText(msg.predictionText);
              if (typeof msg.predictionSubtext === 'string') setLiveSubtext(msg.predictionSubtext);
              if (typeof msg.predictionMode === 'string') {
                setLiveMode(msg.predictionMode as DualityPredictionMode);
              }
              if (Array.isArray(msg.drawingStrokes)) {
                setLiveStrokes(msg.drawingStrokes as DualityStroke[]);
              }
              if (hasJoinedStateRef.current && isNewer && typeof msg.predictionText === 'string') {
                maybeMirrorToCalculator(
                  msg.predictionText,
                  typeof msg.predictionMode === 'string'
                    ? (msg.predictionMode as DualityPredictionMode)
                    : undefined,
                  typeof msg.predictionOriginId === 'string' ? msg.predictionOriginId : undefined
                );
              }
            }
            if (Array.isArray(msg.history)) setHistory(msg.history as DualityHistoryItem[]);
          } else if (msg.type === 'duality:teleported' && msg.teleport) {
            handleIncomingTeleport(msg.teleport as DualityTeleportPayload);
          } else if (msg.type === 'duality:shatter_now') {
            const ts = typeof msg.shatterRequestedAt === 'number' ? msg.shatterRequestedAt : null;
            if (ts && handledShatterTsRef.current !== ts) {
              handledShatterTsRef.current = ts;
              startShatter();
            } else if (!ts) {
              startShatter();
            }
          } else if (msg.type === 'duality:counts') {
            if (typeof msg.playerCount === 'number') setPlayerCount(msg.playerCount);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!active) return;
        reconnectTimer = setTimeout(connect, 1400);
      };
    };

    connect();

    const pollTimer = setInterval(() => {
      if (!active || document.visibilityState === 'hidden') return;
      syncFromHttp();
    }, 1200);

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncFromHttp();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('pageshow', onVisibilityOrFocus);

    return () => {
      active = false;
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('pageshow', onVisibilityOrFocus);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (arrivalTimerRef.current) clearTimeout(arrivalTimerRef.current);
      if (shatterDelayTimerRef.current) clearTimeout(shatterDelayTimerRef.current);
      if (vanishExitTimerRef.current) clearTimeout(vanishExitTimerRef.current);
      if (autoRouteTimerRef.current) clearTimeout(autoRouteTimerRef.current);
      stopVanishSound();
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
    };
  }, [applyState, handleIncomingTeleport, maybeMirrorToCalculator, startShatter]);

  const sendPrediction = useCallback(
    (payload: {
      text?: string;
      subtext?: string;
      mode: DualityPredictionMode;
      strokes?: DualityStroke[];
      recordHistory?: boolean;
      silent?: boolean;
    }) => {
      const ws = wsRef.current;
      if (typeof payload.text === 'string') {
        lastSelfSentTextRef.current = payload.text.trim();
        lastSelfSentAtRef.current = Date.now();
      }
      const msgBody = {
        text: payload.text,
        subtext: payload.subtext,
        mode: payload.mode,
        strokes: payload.strokes,
        recordHistory: payload.recordHistory ?? false,
        originId: myClientIdRef.current,
      };
      // Send over BOTH WebSocket (instant) AND HTTP keepalive (immune to half-open mobile sockets)
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'duality:predict', ...msgBody }));
        } catch {
          // HTTP fallback below guarantees delivery
        }
      }
      fetch('/api/duality/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(msgBody),
        keepalive: true,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: DualityPublicState | null) => {
          if (d && typeof d.predictionSeq === 'number' && d.predictionSeq >= lastPredSeqRef.current) {
            lastPredSeqRef.current = d.predictionSeq;
            if (typeof d.predictionText === 'string') setLiveText(d.predictionText);
          }
        })
        .catch(() => {});

      if (typeof payload.text === 'string') setLiveText(payload.text);
      setLiveMode(payload.mode);
      if (!payload.silent) {
        setSentFlash(true);
        setTimeout(() => setSentFlash(false), 700);
        triggerHaptic(22);
      }
    },
    [triggerHaptic]
  );

  // Silent routing from spectator's disguise calculator into the magician's saved video (zero history!)
  const routeCalcNumberToVideo = useCallback(
    (val: string, allowZero = false) => {
      const clean = String(val || '').trim();
      if (!clean || clean === 'Error' || clean === '-') return;
      if (!allowZero && clean === '0') return;
      sendPrediction({
        text: clean,
        subtext: '',
        mode: 'text',
        recordHistory: false,
        silent: true,
      });
    },
    [sendPrediction]
  );

  const scheduleAutoRoute = useCallback(
    (val: string) => {
      if (autoRouteTimerRef.current) clearTimeout(autoRouteTimerRef.current);
      // Route immediately so handing the phone back or locking right after typing never drops digits
      routeCalcNumberToVideo(val, false);
    },
    [routeCalcNumberToVideo]
  );

  const handleCalcKey = (k: CalcKey) => {
    primeSession();
    if (stage !== 'standby') return;

    if (k === 'AC') {
      if (autoRouteTimerRef.current) clearTimeout(autoRouteTimerRef.current);
      // Clearing calculator display never erases the number already routed into magician's video
      setCalcDisplay('0');
      setCalcExpr('');
      setCalcAcc(null);
      setCalcOp(null);
      setCalcFresh(true);
      return;
    }

    if (k === 'BKSP') {
      const next = calcDisplay.length <= 1 ? '0' : calcDisplay.slice(0, -1);
      setCalcDisplay(next);
      if (!calcOp && next !== '0') scheduleAutoRoute(next);
      return;
    }

    if (k === 'NEG') {
      const next =
        calcDisplay === '0'
          ? '0'
          : calcDisplay.startsWith('-')
          ? calcDisplay.slice(1)
          : `-${calcDisplay}`;
      setCalcDisplay(next);
      if (!calcOp && next !== '0') scheduleAutoRoute(next);
      return;
    }

    if (k === 'PCT') {
      const n = parseFloat(calcDisplay);
      if (Number.isFinite(n)) {
        const next = formatNumClean(n / 100);
        setCalcDisplay(next);
        if (!calcOp) scheduleAutoRoute(next);
      }
      return;
    }

    if (k === 'DIV' || k === 'MUL' || k === 'SUB' || k === 'ADD') {
      if (autoRouteTimerRef.current) clearTimeout(autoRouteTimerRef.current);
      const curr = parseFloat(calcDisplay) || 0;
      let nextTotal = curr;
      if (calcAcc !== null && calcOp && !calcFresh) {
        if (calcOp === 'ADD') nextTotal = calcAcc + curr;
        else if (calcOp === 'SUB') nextTotal = calcAcc - curr;
        else if (calcOp === 'MUL') nextTotal = calcAcc * curr;
        else if (calcOp === 'DIV') nextTotal = curr === 0 ? 0 : calcAcc / curr;
        setCalcDisplay(formatNumClean(nextTotal));
      }
      setCalcAcc(nextTotal);
      setCalcOp(k);
      setCalcFresh(true);
      setCalcExpr(`${formatNumClean(nextTotal)} ${opSymbol(k)}`);
      return;
    }

    if (k === 'EQ') {
      if (autoRouteTimerRef.current) clearTimeout(autoRouteTimerRef.current);
      const curr = parseFloat(calcDisplay) || 0;
      if (calcAcc !== null && calcOp) {
        let out = curr;
        if (calcOp === 'ADD') out = calcAcc + curr;
        else if (calcOp === 'SUB') out = calcAcc - curr;
        else if (calcOp === 'MUL') out = calcAcc * curr;
        else if (calcOp === 'DIV') out = curr === 0 ? 0 : calcAcc / curr;
        const formattedOut = formatNumClean(out);
        setCalcExpr(`${formatNumClean(calcAcc)} ${opSymbol(calcOp)} ${formatNumClean(curr)} =`);
        setCalcDisplay(formattedOut);
        setCalcAcc(out);
        setCalcOp(null);
        setCalcFresh(true);
        routeCalcNumberToVideo(formattedOut, true);
      } else {
        const cleanVal = calcDisplay.replace(/\.$/, '');
        setCalcExpr(`${cleanVal} =`);
        setCalcFresh(true);
        routeCalcNumberToVideo(cleanVal, true);
      }
      return;
    }

    if (k === 'DOT') {
      if (calcFresh) {
        setCalcDisplay('0.');
        setCalcFresh(false);
      } else if (!calcDisplay.includes('.')) {
        setCalcDisplay(`${calcDisplay}.`);
      }
      return;
    }

    // Digit key
    let nextDisplay: string = k;
    if (calcFresh || calcDisplay === '0') {
      nextDisplay = k;
      setCalcFresh(false);
    } else if (calcDisplay.length < 12) {
      nextDisplay = `${calcDisplay}${k}`;
    } else {
      nextDisplay = calcDisplay;
    }
    setCalcDisplay(nextDisplay);
    // If spectator just types their thought-of number without an operator, silently route it
    if (calcOp === null) {
      scheduleAutoRoute(nextDisplay);
    }
  };

  const sendPlayback = useCallback(
    (action: 'play' | 'pause' | 'restart' | 'reveal_now') => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'duality:playback', action }));
      } else {
        fetch('/api/duality/playback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        }).catch(() => {});
      }
      triggerHaptic(14);
    },
    [triggerHaptic]
  );

  // Redraw sketch pad canvas (classic transmitter mode)
  useEffect(() => {
    if (isCalculatorMode) return;
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const previewColor = stealth ? '#f4f4f5' : '#1b2640';
    for (const st of strokes) {
      const pts = st.points;
      if (pts.length === 0) continue;
      ctx.strokeStyle = previewColor;
      ctx.lineWidth = st.width ?? 4.5;
      ctx.beginPath();
      ctx.moveTo(pts[0].x * canvas.width, pts[0].y * canvas.height);
      if (pts.length === 1) {
        ctx.lineTo(pts[0].x * canvas.width + 1, pts[0].y * canvas.height + 1);
      } else {
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x * canvas.width, pts[i].y * canvas.height);
        }
      }
      ctx.stroke();
    }
  }, [strokes, stealth, tab, isCalculatorMode]);

  const getPadPoint = (e: React.PointerEvent<HTMLCanvasElement>): DualityPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePadDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = getPadPoint(e);
    activeStrokeRef.current = [p];
    setStrokes((prev) => [...prev, { points: [p], color: inkColor, width: 4.5 }]);
  };

  const handlePadMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current) return;
    const p = getPadPoint(e);
    activeStrokeRef.current.push(p);
    const copy = [...activeStrokeRef.current];
    setStrokes((prev) => {
      if (prev.length === 0) return [{ points: copy, color: inkColor, width: 4.5 }];
      const next = [...prev];
      next[next.length - 1] = { points: copy, color: inkColor, width: 4.5 };
      return next;
    });
  };

  const handlePadUp = () => {
    activeStrokeRef.current = null;
  };

  const containerClass = simulated
    ? 'relative w-full h-[460px] rounded-2xl overflow-hidden bg-black border border-slate-800'
    : 'relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-black';

  // Vanished empty black void after shattering
  if (stage === 'vanished') {
    return (
      <div className={containerClass}>
        {simulated && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center space-y-3">
            <p className="text-xs text-slate-300">
              Video shattered &amp; vanished completely.
              {config.afterVanishAction !== 'blank'
                ? ' (Live phone exits to Google with zero history trace.)'
                : ''}
            </p>
            <button
              type="button"
              onClick={() => {
                handledEventIdRef.current = null;
                setCalcDisplay('0');
                setCalcExpr('');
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

  // Magical Shatter & Smoke Dissolve of the final video frame
  if (stage === 'shattering') {
    return (
      <div className={containerClass}>
        <DualityVideoShatterCanvas
          snapshotCanvas={shatterSnap}
          fallbackText={liveText}
          headerLabel={config.headerLabel}
          onComplete={handleShatterComplete}
        />
      </div>
    );
  }

  // Receiving & Playing the thrown video on the spectator's phone
  if (stage === 'arriving' || stage === 'playing') {
    const isArriving = stage === 'arriving';
    return (
      <div className={containerClass} onPointerDown={(e) => primeSession(e.target)}>
        <div
          className="w-full h-full transition-all duration-500 ease-out"
          style={{
            transform: isArriving ? getArrivalOffset(arrivalDir) : 'translate3d(0, 0, 0) scale(1)',
            opacity: isArriving ? 0.15 : 1,
          }}
        >
          <DualitySpectatorVideo
            ref={spectatorVideoRef}
            config={config}
            videoSrc={activeVideoSrc}
            predictionText={liveText}
            predictionSubtext={liveSubtext}
            predictionMode={liveMode}
            drawingStrokes={liveStrokes}
            autoPlay
            onEnded={handleVideoEnded}
          />
        </div>
      </div>
    );
  }

  // Authentic Disguise Notes mode (names, cities, countries, words, or numbers)
  if (isNotesMode) {
    return (
      <div className={containerClass}>
        {!simulated && activeVideoSrc && (
          <video
            src={activeVideoSrc}
            preload="auto"
            muted
            playsInline
            aria-hidden="true"
            className="fixed top-0 left-0 w-px h-px opacity-0 pointer-events-none"
          />
        )}
        <DualityNotesFace
          theme={effectiveCalcTheme}
          text={noteText}
          onInteract={primeSession}
          onChangeText={(next) => {
            setNoteText(next);
            const clean = next.replace(/[\r\n\t]+/g, ' ').trim();
            if (!clean) return;
            sendPrediction({
              text: clean,
              subtext: '',
              mode: 'text',
              recordHistory: false,
              silent: true,
            });
          }}
          compact={simulated}
        />
      </div>
    );
  }

  // DEFAULT: Realistic Disguise Calculator matching spectator's real phone OS
  if (isCalculatorMode) {
    return (
      <div className={containerClass} onPointerDown={(e) => primeSession(e.target)}>
        {/* Silent background preload so the thrown video starts playing instantaneously */}
        {!simulated && activeVideoSrc && (
          <video
            src={activeVideoSrc}
            preload="auto"
            muted
            playsInline
            aria-hidden="true"
            className="fixed top-0 left-0 w-px h-px opacity-0 pointer-events-none"
          />
        )}

        <CalculatorFace
          theme={effectiveCalcTheme}
          displayValue={calcDisplay}
          expression={calcExpr}
          activeOperator={calcOp}
          clearLabel={calcDisplay !== '0' ? 'C' : 'AC'}
          onKeyPress={handleCalcKey}
          compact={simulated}
        />
      </div>
    );
  }

  // Classic Accomplice Transmitter mode (selectable in settings)
  const bgClass = stealth ? 'bg-black text-zinc-100' : 'bg-[#F7F8FA] text-slate-900';
  const cardClass = stealth
    ? 'bg-zinc-950 border-zinc-800/90'
    : 'bg-white border-slate-200/90';
  const mutedClass = stealth ? 'text-zinc-500' : 'text-slate-500';
  const keyClass = stealth
    ? 'bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border-zinc-800'
    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-200';

  return (
    <div className={`min-h-[100dvh] ${bgClass} flex flex-col px-4 py-5 sm:py-8`}>
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col gap-5">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-semibold tracking-tight">Video Transmitter</h1>
            <p className={`text-xs ${mutedClass}`}>
              {playerCount > 0 ? `${playerCount} video screen connected` : 'Waiting for /video'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setStealth((s) => !s)}
            className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 ${keyClass}`}
          >
            {stealth ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{stealth ? 'Light' : 'Stealth'}</span>
          </button>
        </header>

        <div className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${cardClass}`}>
          <div className="min-w-0">
            <p className={`text-[11px] ${mutedClass}`}>Live in Video</p>
            <p className="text-2xl font-semibold font-mono-tabular truncate">
              {liveMode === 'drawing' ? 'Drawing' : liveText || '—'}
            </p>
          </div>
          <span
            className={`text-xs font-semibold px-2.5 py-1 rounded-lg shrink-0 ${
              sentFlash
                ? 'bg-emerald-500/20 text-emerald-400'
                : stealth
                ? 'bg-zinc-900 text-zinc-400'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {sentFlash ? 'Sent' : liveMode === 'drawing' ? 'Sketch' : 'Armed'}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => sendPlayback('play')}
            className={`min-h-[44px] rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1 ${keyClass}`}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Play</span>
          </button>
          <button
            type="button"
            onClick={() => sendPlayback('pause')}
            className={`min-h-[44px] rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1 ${keyClass}`}
          >
            <Pause className="w-3.5 h-3.5" />
            <span>Pause</span>
          </button>
          <button
            type="button"
            onClick={() => sendPlayback('restart')}
            className={`min-h-[44px] rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1 ${keyClass}`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            onClick={() => sendPlayback('reveal_now')}
            className={`min-h-[44px] rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1 ${keyClass}`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Reveal</span>
          </button>
        </div>

        <div
          className={`grid grid-cols-2 gap-1 p-1 rounded-xl border ${
            stealth ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-200/70 border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={() => setTab('text')}
            className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'text'
                ? stealth
                  ? 'bg-zinc-800 text-white'
                  : 'bg-white text-slate-900 shadow-sm'
                : mutedClass
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span>Word / Number</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('draw')}
            className={`min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'draw'
                ? stealth
                  ? 'bg-zinc-800 text-white'
                  : 'bg-white text-slate-900 shadow-sm'
                : mutedClass
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Self-Draw</span>
          </button>
        </div>

        {tab === 'text' ? (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendPrediction({
                  text: inputText,
                  subtext: inputSubtext,
                  mode: strokes.length > 0 && !inputText.trim() ? 'drawing' : 'text',
                  recordHistory: true,
                });
              }}
              className="space-y-2.5"
            >
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Type number, name, country..."
                className={`w-full min-h-[52px] px-4 rounded-2xl border text-lg font-semibold font-mono-tabular focus:outline-none ${
                  stealth
                    ? 'bg-zinc-950 border-zinc-800 text-white placeholder:text-zinc-600 focus:border-zinc-500'
                    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-900'
                }`}
              />
              {config.secondaryTextEnabled && (
                <input
                  type="text"
                  value={inputSubtext}
                  onChange={(e) => setInputSubtext(e.target.value)}
                  placeholder="Optional 2nd line..."
                  className={`w-full min-h-[44px] px-4 rounded-xl border text-sm focus:outline-none ${
                    stealth
                      ? 'bg-zinc-950 border-zinc-800 text-zinc-200 placeholder:text-zinc-600'
                      : 'bg-white border-slate-300 text-slate-800 placeholder:text-slate-400'
                  }`}
                />
              )}

              <div className="grid grid-cols-3 gap-2 pt-1">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Del'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      if (k === 'Clear') {
                        setInputText('');
                      } else if (k === 'Del') {
                        setInputText((prev) => prev.slice(0, -1));
                      } else {
                        setInputText((prev) => `${prev}${k}`);
                      }
                    }}
                    className={`min-h-[50px] rounded-xl border text-base font-semibold font-mono-tabular inline-flex items-center justify-center active:scale-95 transition-transform ${keyClass}`}
                  >
                    {k === 'Del' ? <Delete className="w-4 h-4" /> : k}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                className={`w-full min-h-[52px] rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-transform ${
                  stealth ? 'bg-white text-black' : 'bg-slate-900 text-white'
                }`}
              >
                <Send className="w-4 h-4" />
                <span>Send Live To Video</span>
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-3">
            <div className={`rounded-2xl border overflow-hidden ${cardClass}`}>
              <canvas
                ref={drawCanvasRef}
                width={640}
                height={360}
                onPointerDown={handlePadDown}
                onPointerMove={handlePadMove}
                onPointerUp={handlePadUp}
                onPointerCancel={handlePadUp}
                className="w-full aspect-[16/9] touch-none cursor-crosshair"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                className={`min-h-[46px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${keyClass}`}
              >
                <Undo2 className="w-4 h-4" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={() => setStrokes([])}
                className={`min-h-[46px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${keyClass}`}
              >
                <Eraser className="w-4 h-4" />
                <span>Clear</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  sendPrediction({
                    text: inputText,
                    subtext: inputSubtext,
                    mode: inputText.trim() ? 'both' : 'drawing',
                    strokes,
                    recordHistory: true,
                  })
                }
                className={`flex-1 min-h-[46px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 ${
                  stealth ? 'bg-white text-black' : 'bg-slate-900 text-white'
                }`}
              >
                <Send className="w-4 h-4" />
                <span>Send Drawing</span>
              </button>
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div className="pt-2 space-y-2">
            <p className={`text-[11px] font-medium ${mutedClass}`}>Recent</p>
            <div className="flex flex-wrap gap-1.5">
              {history.slice(0, 6).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.text) {
                      setInputText(item.text);
                      sendPrediction({
                        text: item.text,
                        subtext: item.subtext,
                        mode: 'text',
                        recordHistory: true,
                      });
                    }
                  }}
                  className={`min-h-[34px] px-3 rounded-lg border text-xs font-mono-tabular ${keyClass}`}
                >
                  {item.mode === 'drawing' ? 'Sketch' : item.text || 'Empty'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
