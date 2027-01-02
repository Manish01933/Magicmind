import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Play,
  QrCode,
  RotateCcw,
  Smartphone,
  X,
} from 'lucide-react';
import type { ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import {
  computeVoiceVanishTimeline,
  type VoiceVanishConfig,
  type VoiceVanishPublicState,
} from '../server/voiceVanishHub.ts';
import {
  CalculatorFace,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import { VoiceVanishSettings } from './VoiceVanishSettings.tsx';
import { MagicVoiceVanishSpectator } from './MagicVoiceVanishSpectator.tsx';
import {
  exitEdgeFullscreen,
  requestEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

interface MagicVoiceVanishMagicianProps {
  onBackToLauncher?: () => void;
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

export function MagicVoiceVanishMagician({
  onBackToLauncher,
}: MagicVoiceVanishMagicianProps) {
  const [hubState, setHubState] = useState<VoiceVanishPublicState>({
    config: {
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
    },
    spectatorCount: 0,
    routineLocked: true,
    phase: 'idle',
    draftCount: 0,
    draftNumbers: [],
    lastRemoteTriggerAt: null,
    session: null,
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

  // Authentic real calculator + hidden operand recorder
  const [displayValue, setDisplayValue] = useState('0');
  const [expression, setExpression] = useState('');
  const [runningTotal, setRunningTotal] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [freshEntry, setFreshEntry] = useState(true);
  const [capturedNumbers, setCapturedNumbers] = useState<string[]>([]);
  const capturedRef = useRef<string[]>([]);
  capturedRef.current = capturedNumbers;
  const displayRef = useRef<string>('0');
  displayRef.current = displayValue;
  const lastOpWasEqualsRef = useRef<boolean>(false);
  const lastNonZeroEntryRef = useRef<string>('');
  const pendingBkspEraseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sequenceArmedRef = useRef<boolean>(false);

  // Hold & pocket vibration cue timers
  const wsRef = useRef<WebSocket | null>(null);
  const centerHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const centerHoldStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const unlockHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const pocketTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const suppressClickRef = useRef<boolean>(false);
  const suppressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hapticsPrimedRef = useRef<boolean>(false);
  const configSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controlsUnlockedRef = useRef<boolean>(false);
  controlsUnlockedRef.current = controlsUnlocked;
  const configRef = useRef<VoiceVanishConfig>(hubState.config);
  configRef.current = hubState.config;

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !controlsUnlocked && !showPreview,
    historyKey: 'voiceVanishLocked',
  });

  useEffect(() => {
    let active = true;
    void detectDeviceCalcThemeAsync().then((t) => {
      if (active) setLocalDeviceTheme(t);
    });
    return () => {
      active = false;
    };
  }, []);

  const clearPocketTimers = useCallback(() => {
    for (const t of pocketTimersRef.current) clearTimeout(t);
    pocketTimersRef.current = [];
  }, []);

  const vibratePocket = useCallback((pattern: number | number[], force = false) => {
    if (!force && !configRef.current.vibrationEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(0);
        navigator.vibrate(pattern);
      } catch {
        // ignore unsupported browser
      }
    }
  }, []);

  const primeMagicianHaptics = useCallback(() => {
    if (hapticsPrimedRef.current) return;
    hapticsPrimedRef.current = true;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(1);
      } catch {
        // ignore
      }
    }
  }, []);

  const markSuppressNextClick = useCallback(() => {
    suppressClickRef.current = true;
    if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
    suppressResetTimerRef.current = setTimeout(() => {
      suppressClickRef.current = false;
      suppressResetTimerRef.current = null;
    }, 600);
  }, []);

  const syncRemoteLock = useCallback((locked: boolean) => {
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'voice:set_lock', locked }));
    }
    fetch('/api/voice/lock', {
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

  const clearCenterHold = useCallback(() => {
    centerHoldStartRef.current = null;
    if (centerHoldTimerRef.current) {
      clearTimeout(centerHoldTimerRef.current);
      centerHoldTimerRef.current = null;
    }
  }, []);

  const unlockRoutine = useCallback(() => {
    clearUnlockHold();
    clearCenterHold();
    vibratePocket([22, 35, 22]);
    setControlsUnlocked(true);
    exitEdgeFullscreen();
    syncRemoteLock(false);
  }, [clearCenterHold, clearUnlockHold, syncRemoteLock, vibratePocket]);

  const relockRoutine = useCallback(() => {
    setControlsUnlocked(false);
    setMenuOpen(false);
    requestEdgeFullscreen();
    syncRemoteLock(true);
  }, [syncRemoteLock]);

  const { registerTap: registerUnlockTripleTap } = useTripleTapDetector(unlockRoutine);

  const spectatorUrl = useMemo(
    () => `${publicOrigin.replace(/\/+$/, '')}/v`,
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
      clearPocketTimers();
      if (pendingBkspEraseTimerRef.current) clearTimeout(pendingBkspEraseTimerRef.current);
      if (suppressResetTimerRef.current) clearTimeout(suppressResetTimerRef.current);
      document.body.style.backgroundColor = prevBg;
      themeMeta?.setAttribute('content', prevTheme);
    };
  }, [clearPocketTimers, syncRemoteLock]);

  useEffect(() => {
    let active = true;
    fetch('/api/config/public-url', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { publicUrl?: string | null } | null) => {
        if (!active || !data) return;
        const h = window.location.hostname;
        const isLocal = h === 'localhost' || h === '127.0.0.1' || h.endsWith('.run.app');
        if (data.publicUrl && isLocal) {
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

  // Real-time WebSocket connection to VoiceVanishHub
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/voice/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: VoiceVanishPublicState | null) => {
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
        ws.send(JSON.stringify({ type: 'voice:join', role: 'magician' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            state?: VoiceVanishPublicState;
          };
          if (msg.type === 'voice:state' && msg.state?.config) {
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

      ws.onerror = () => ws.close();
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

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

  const updateConfig = useCallback((patch: Partial<VoiceVanishConfig>) => {
    setHubState((prev) => ({
      ...prev,
      config: { ...prev.config, ...patch },
    }));
    if (configSyncTimerRef.current) clearTimeout(configSyncTimerRef.current);
    configSyncTimerRef.current = setTimeout(() => {
      fetch('/api/voice/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((next: VoiceVanishPublicState | null) => {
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

  const lastSyncedDraftRef = useRef<string>('');

  const pushDraftNumbers = useCallback((numbers: string[], force = false) => {
    const key = numbers.join('|');
    if (!force && lastSyncedDraftRef.current === key) return;
    lastSyncedDraftRef.current = key;
    if (wsRef.current && wsRef.current.readyState === 1) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'voice:draft', numbers }));
      } catch {
        // HTTP keepalive below guarantees delivery
      }
    }
    fetch('/api/voice/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ numbers }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  // Continuously mirror entered numbers to server so even if spectator locks phone right after typing,
  // pressing Volume Down (via MacroDroid) fires the trick with the exact numbers!
  useEffect(() => {
    const list = [...capturedNumbers];
    const current = displayValue.replace(/[^0-9.\-]/g, '').trim();
    if (!lastOpWasEqualsRef.current && current && current !== '0' && list[list.length - 1] !== current) {
      list.push(current);
    }
    if (list.length === 0) return;
    pushDraftNumbers(list);
  }, [capturedNumbers, displayValue, pushDraftNumbers]);

  const resetLocal = useCallback(() => {
    clearPocketTimers();
    if (pendingBkspEraseTimerRef.current) {
      clearTimeout(pendingBkspEraseTimerRef.current);
      pendingBkspEraseTimerRef.current = null;
    }
    sequenceArmedRef.current = false;
    lastOpWasEqualsRef.current = false;
    lastNonZeroEntryRef.current = '';
    setDisplayValue('0');
    setExpression('');
    setRunningTotal(null);
    setPendingOp(null);
    setFreshEntry(true);
    setCapturedNumbers([]);
    pushDraftNumbers([], true);
  }, [clearPocketTimers, pushDraftNumbers]);

  const recordEnteredOperand = useCallback((val: string) => {
    const clean = val.replace(/[^0-9.\-]/g, '').trim();
    if (!clean) return;
    setCapturedNumbers((prev) => (prev.length >= 12 ? prev : [...prev, clean]));
  }, []);

  // Schedules the magician's pocket vibration cues matching the spectator's exact reveal timeline:
  //   longVibDelaySec (5s) -> strong pocket buzz [700, 100, 700]
  //   + firstRevealDelaySec (2s) -> #1 appears on spectator phone
  //   right after #1..#(n-1) -> strong buzz [350] -> + perNumberIntervalSec (2s) -> next value appears
  //   + holdBeforeBreakSec (3s) after last value -> calculator shatters into pieces with sound & smoke
  const schedulePocketCues = useCallback(
    (count: number, cfg: VoiceVanishConfig) => {
      clearPocketTimers();
      const tl = computeVoiceVanishTimeline(count, cfg);

      // Strong pocket vibration cue at 5s before the 1st value appears
      pocketTimersRef.current.push(
        setTimeout(() => {
          vibratePocket([700, 100, 700]);
        }, tl.longVibAtMs)
      );

      // Strong pocket buzz 2s BEFORE each subsequent value reveals
      for (const cueMs of tl.cueBeforeNextMs) {
        pocketTimersRef.current.push(
          setTimeout(() => {
            vibratePocket([350]);
          }, cueMs)
        );
      }

      // Closing triple pulse when the whole calculator shatters into pieces with sound & smoke
      pocketTimersRef.current.push(
        setTimeout(() => {
          vibratePocket([220, 80, 220, 80, 220]);
        }, tl.smokeStartMs)
      );
    },
    [clearPocketTimers, vibratePocket]
  );

  // Trigger the full Magical Voice Vanish sequence (on full erase OR manual center long-press)
  const activateVoiceVanish = useCallback(
    (opts?: { overrideNumbers?: string[]; skipStartBuzz?: boolean }) => {
      const existing = capturedRef.current;
      let list = opts?.overrideNumbers ? [...opts.overrideNumbers] : [...existing];
      const current = (lastNonZeroEntryRef.current || displayRef.current)
        .replace(/[^0-9.\-]/g, '')
        .trim();

      if (!opts?.overrideNumbers) {
        // If user typed a final number without pressing = yet, include it
        if (
          !lastOpWasEqualsRef.current &&
          current &&
          current !== '0' &&
          list[list.length - 1] !== current
        ) {
          list.push(current);
        }
      }

      if (list.length === 0) {
        // Fallback sample if magician tests immediately without typing numbers
        list = ['12', '27', '45', '63', '89'];
      } else if (list.length === 1) {
        // If spectator typed ONE multi-digit number (e.g. 7896) without pressing +,
        // split into individual digits so each digit appears one-by-one every 2s after the vibration!
        const digits = list[0].split('').filter((ch) => /[0-9.\-]/.test(ch));
        if (digits.length > 1) {
          list = digits.slice(0, 12);
        }
      }

      sequenceArmedRef.current = true;
      // Silent start on auto-erase so Phone 1 vibrates strictly at longVibDelaySec (10s).
      // Manual center long-press keeps instant confirmation buzz.
      if (!opts?.skipStartBuzz) {
        vibratePocket([500, 90, 300], true);
      }
      schedulePocketCues(list.length, configRef.current);

      if (!controlsUnlockedRef.current) {
        window.history.pushState({ voiceVanishLocked: true }, '', window.location.pathname);
        requestEdgeFullscreen();
      }

      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'voice:activate', numbers: list }));
      }
      fetch('/api/voice/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ numbers: list }),
      }).catch(() => {});
    },
    [schedulePocketCues, vibratePocket]
  );

  const collectEraseSnapshot = useCallback((): string[] => {
    const list = [...capturedRef.current];
    const candidate = (
      displayRef.current !== '0' && displayRef.current.trim() !== ''
        ? displayRef.current
        : lastNonZeroEntryRef.current
    )
      .replace(/[^0-9.\-]/g, '')
      .trim();
    if (
      candidate &&
      candidate !== '0' &&
      (!lastOpWasEqualsRef.current || list.length === 0) &&
      list[list.length - 1] !== candidate
    ) {
      list.push(candidate);
    }
    return list;
  }, []);

  const fireEraseAutoTrigger = useCallback(
    (snapshot: string[]) => {
      if (!configRef.current.eraseAutoTrigger) return;
      if (snapshot.length === 0) return;
      // Clean calculator face immediately while keeping the sequence running silently for 10s
      lastNonZeroEntryRef.current = '';
      lastOpWasEqualsRef.current = false;
      setDisplayValue('0');
      setExpression('');
      setRunningTotal(null);
      setPendingOp(null);
      setFreshEntry(true);
      setCapturedNumbers([]);
      pushDraftNumbers([], true);
      activateVoiceVanish({ overrideNumbers: snapshot, skipStartBuzz: true });
    },
    [activateVoiceVanish, pushDraftNumbers]
  );

  const triggerRemoteReset = useCallback(() => {
    resetLocal();
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'voice:reset' }));
    }
    fetch('/api/voice/reset', { method: 'POST' }).catch(() => {});
  }, [resetLocal]);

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

  // 100% genuine calculator — records every number added and auto-triggers on full erase (AC/C or Backspace to 0)
  const handleKeyPress = (k: CalcKey) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (!controlsUnlocked) enforceLockGesture();

    // Cancel any pending Backspace-to-zero auto-trigger if the spectator immediately types again
    if (k !== 'BKSP' && pendingBkspEraseTimerRef.current) {
      clearTimeout(pendingBkspEraseTimerRef.current);
      pendingBkspEraseTimerRef.current = null;
    }

    if (k === 'AC') {
      const snapshot = collectEraseSnapshot();
      if (configRef.current.eraseAutoTrigger && snapshot.length > 0) {
        fireEraseAutoTrigger(snapshot);
      } else {
        resetLocal();
      }
      return;
    }
    if (k === 'BKSP') {
      if (displayValue.length <= 1) {
        const snapshot = collectEraseSnapshot();
        setDisplayValue('0');
        setFreshEntry(true);
        if (configRef.current.eraseAutoTrigger && snapshot.length > 0) {
          if (pendingBkspEraseTimerRef.current) clearTimeout(pendingBkspEraseTimerRef.current);
          pendingBkspEraseTimerRef.current = setTimeout(() => {
            pendingBkspEraseTimerRef.current = null;
            fireEraseAutoTrigger(snapshot);
          }, 420);
        }
      } else {
        setDisplayValue(displayValue.slice(0, -1));
      }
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
      if (!freshEntry && !lastOpWasEqualsRef.current) {
        recordEnteredOperand(displayValue);
      } else if (capturedRef.current.length === 0 && displayValue !== '0') {
        recordEnteredOperand(displayValue);
      }
      lastOpWasEqualsRef.current = false;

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
      if (!freshEntry && !lastOpWasEqualsRef.current) {
        recordEnteredOperand(displayValue);
      }
      lastOpWasEqualsRef.current = true;
      if (runningTotal !== null && pendingOp) {
        const out = computeMath(runningTotal, currentVal, pendingOp);
        setExpression(
          `${formatNumClean(runningTotal)} ${opSymbol(pendingOp)} ${formatNumClean(currentVal)} =`
        );
        const outStr = formatNumClean(out);
        setDisplayValue(outStr);
        if (outStr !== '0') lastNonZeroEntryRef.current = outStr;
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
      lastOpWasEqualsRef.current = false;
      sequenceArmedRef.current = false;
      if (freshEntry) {
        setDisplayValue('0.');
        lastNonZeroEntryRef.current = '0.';
        setFreshEntry(false);
      } else if (!displayValue.includes('.')) {
        const nextVal = `${displayValue}.`;
        setDisplayValue(nextVal);
        lastNonZeroEntryRef.current = nextVal;
      }
      return;
    }

    // Normal digit
    lastOpWasEqualsRef.current = false;
    sequenceArmedRef.current = false;
    if (freshEntry || displayValue === '0') {
      setDisplayValue(k);
      if (k !== '0') lastNonZeroEntryRef.current = k;
      setFreshEntry(false);
    } else if (displayValue.length < 13) {
      const nextVal = `${displayValue}${k}`;
      setDisplayValue(nextVal);
      lastNonZeroEntryRef.current = nextVal;
    }
  };

  // Pointer handler: very top strip = 3-tap/5s hold unlock Settings; center zone = 650ms long-press activates Magical Voice Vanish!
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (menuOpen || !e.isPrimary) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-calc-unlocked-bar="true"]')) return;

    primeMagicianHaptics();
    if (!controlsUnlockedRef.current) {
      enforceLockGesture(e.target);
    }
    suppressClickRef.current = false;

    const yRatio = e.clientY / Math.max(1, window.innerHeight);

    // Very top strip only: triple-tap or 5s hold to unlock Settings bar (prevents accidental unlocks during trick)
    if (yRatio < 0.16 && !controlsUnlockedRef.current) {
      if (registerUnlockTripleTap(e.clientX, e.clientY)) {
        markSuppressNextClick();
        return;
      }
      clearUnlockHold();
      unlockStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      unlockHoldTimerRef.current = setTimeout(() => {
        markSuppressNextClick();
        unlockRoutine();
      }, 5000);
      return;
    }

    // Center zone (middle of calculator): secret 650ms long-press activates trick with strong vibration!
    if (yRatio >= 0.28 && yRatio <= 0.88) {
      clearCenterHold();
      centerHoldStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      centerHoldTimerRef.current = setTimeout(() => {
        markSuppressNextClick();
        centerHoldStartRef.current = null;
        activateVoiceVanish();
      }, 650);
    }
  };

  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const us = unlockStartRef.current;
      if (us && ev.pointerId === us.pointerId && Math.hypot(ev.clientX - us.x, ev.clientY - us.y) > 16) {
        clearUnlockHold();
      }
      const cs = centerHoldStartRef.current;
      if (cs && ev.pointerId === cs.pointerId && Math.hypot(ev.clientX - cs.x, ev.clientY - cs.y) > 28) {
        clearCenterHold();
      }
    };
    const onEnd = () => {
      clearUnlockHold();
      clearCenterHold();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
  }, [clearCenterHold, clearUnlockHold]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(spectatorUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-black select-none touch-none"
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
        overscrollBehavior: 'none',
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={() => {
        if (!controlsUnlockedRef.current && !menuOpen) enforceLockGesture();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <CalculatorFace
        theme={hubState.config.theme === 'auto' ? localDeviceTheme : hubState.config.theme}
        displayValue={displayValue}
        expression={expression}
        activeOperator={pendingOp}
        clearLabel={displayValue !== '0' ? 'C' : 'AC'}
        onKeyPress={handleKeyPress}
        showUnlockedBar={controlsUnlocked}
        onBackClick={() => {
          exitEdgeFullscreen();
          syncRemoteLock(false);
          onBackToLauncher?.();
        }}
        onMenuClick={() => setMenuOpen(true)}
        onLockClick={relockRoutine}
        connectedDot={hubState.spectatorCount > 0 || sequenceArmedRef.current}
      />

      {/* Hidden Settings Drawer */}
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
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Magical Voice Vanish Number
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {hubState.spectatorCount > 0
                    ? `${hubState.spectatorCount} Spectator Phone Connected on /v`
                    : 'Waiting for spectator phone on /v'}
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

            <div className="grid grid-cols-2 gap-2">
              {onBackToLauncher && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    exitEdgeFullscreen();
                    syncRemoteLock(false);
                    onBackToLauncher();
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All Tricks</span>
                </button>
              )}
              <button
                type="button"
                onClick={relockRoutine}
                className="min-h-[44px] px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center"
              >
                Lock Fullscreen
              </button>
            </div>

            {/* Spectator Link (/v) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Spectator Phone Link (/v)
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
                    href="/v"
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
                  className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  aria-label="Show QR code"
                  className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center shrink-0 ${
                    showQr ? 'bg-blue-50 border-blue-300 text-blue-700' : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>

              {showQr && qrDataUrl && (
                <div className="pt-2 flex items-center justify-center">
                  <img
                    src={qrDataUrl}
                    alt="QR code for spectator phone"
                    className="w-40 h-40 rounded-xl border border-slate-200 p-2 bg-white"
                  />
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Captured numbers: <span className="font-mono-tabular font-semibold text-slate-800">
                  {capturedNumbers.length > 0 ? capturedNumbers.join(' → ') : 'None yet'}
                </span>
                . When the spectator erases the full number (AC/C or ⌫ to 0), it silently waits 10s → vibrates → reveals digits every 2s on /v → breaks into smoke &amp; pure black (3 taps to reopen).
              </p>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <VoiceVanishSettings config={hubState.config} onUpdate={updateConfig} />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  activateVoiceVanish();
                }}
                className="min-h-[44px] px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Activate Now</span>
              </button>
              <button
                type="button"
                onClick={() => triggerRemoteReset()}
                className="min-h-[44px] px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Smartphone className="w-4 h-4" />
                <span>{showPreview ? 'Hide Spectator Preview' : 'Test Spectator Phone (/v)'}</span>
              </button>
              {showPreview && (
                <div className="pt-1">
                  <MagicVoiceVanishSpectator simulated />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
