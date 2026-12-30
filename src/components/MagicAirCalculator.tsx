import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalculatorFace,
  detectDeviceCalcThemeAsync,
  detectDeviceCalcThemeSync,
  type CalcKey,
} from './CalculatorFace.tsx';
import type { ResolvedCalcTheme } from '../server/calcTeleportHub.ts';
import type { MagicAirEventKind } from '../server/magicAirHub.ts';
import {
  exitEdgeFullscreen,
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

const OP_SYMBOL: Record<'DIV' | 'MUL' | 'SUB' | 'ADD', string> = {
  DIV: '÷',
  MUL: '×',
  SUB: '−',
  ADD: '+',
};

function formatResult(num: number): string {
  if (!Number.isFinite(num)) return 'Error';
  const rounded = Math.round(num * 1e10) / 1e10;
  return String(rounded).slice(0, 14);
}

function compute(a: number, b: number, op: 'DIV' | 'MUL' | 'SUB' | 'ADD'): number {
  if (op === 'ADD') return a + b;
  if (op === 'SUB') return a - b;
  if (op === 'MUL') return a * b;
  return b === 0 ? NaN : a / b;
}

export function MagicAirCalculator() {
  const [theme, setTheme] = useState<ResolvedCalcTheme>(() => detectDeviceCalcThemeSync());
  const [display, setDisplay] = useState('0');
  const [expression, setExpression] = useState('');
  const [acc, setAcc] = useState<number | null>(null);
  const [op, setOp] = useState<'DIV' | 'MUL' | 'SUB' | 'ADD' | null>(null);
  const [fresh, setFresh] = useState(true);

  const [exiting, setExiting] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitingRef = useRef(false);
  const peakValueRef = useRef<string>('');
  const initialFinishSeqRef = useRef<number | null>(null);

  useRoutineScreenLock({
    locked: !exiting,
    historyKey: 'airCalcLocked',
  });

  const exitToGoogle = useCallback((delayMs = 0) => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    setExiting(true);
    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    exitTimerRef.current = setTimeout(() => {
      exitEdgeFullscreen();
      window.location.replace('https://www.google.com');
    }, delayMs);
  }, []);

  const { registerTap: registerExitTap } = useTripleTapDetector(() => {
    exitToGoogle(0);
  });

  useEffect(() => {
    document.title = 'Calculator';
    const prevBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = '#000000';

    let cancelled = false;
    void detectDeviceCalcThemeAsync().then((t) => {
      if (!cancelled) setTheme(t);
    });

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      try {
        ws = new WebSocket(buildWsUrl());
        wsRef.current = ws;
      } catch {
        return;
      }
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'air:join', role: 'spectator' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            finishSeq?: number;
            state?: { finishSeq?: number };
          };
          if (msg.type === 'air:finish') {
            exitToGoogle(0);
            return;
          }
          if (msg.type === 'air:state' && typeof msg.state?.finishSeq === 'number') {
            if (initialFinishSeqRef.current === null) {
              initialFinishSeqRef.current = msg.state.finishSeq;
            } else if (msg.state.finishSeq > initialFinishSeqRef.current) {
              exitToGoogle(0);
            }
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!cancelled) reconnectTimer = setTimeout(connect, 2200);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    const finishPoll = setInterval(() => {
      if (cancelled || exitingRef.current) return;
      fetch('/api/air/state', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { finishSeq?: number } | null) => {
          if (!d || typeof d.finishSeq !== 'number') return;
          if (initialFinishSeqRef.current === null) {
            initialFinishSeqRef.current = d.finishSeq;
          } else if (d.finishSeq > initialFinishSeqRef.current) {
            exitToGoogle(0);
          }
        })
        .catch(() => {});
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(finishPoll);
      document.body.style.backgroundColor = prevBg;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      ws?.close();
    };
  }, [exitToGoogle]);

  const sendEvent = useCallback(
    (kind: MagicAirEventKind, value: string, rawDetail?: string, forceHttpBackup = false) => {
      if (!value.trim()) return;
      const clientId = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const payload = { type: 'air:event', kind, value, rawDetail, clientId };
      const wsOpen = Boolean(wsRef.current && wsRef.current.readyState === 1);
      if (wsOpen) {
        wsRef.current!.send(JSON.stringify(payload));
      }
      if (!wsOpen || forceHttpBackup) {
        fetch('/api/air/event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({ kind, value, rawDetail, clientId }),
        }).catch(() => {});
      }
    },
    []
  );

  const emitEraseReveal = useCallback(
    (fallback?: string, expr?: string) => {
      const candidate = (peakValueRef.current || fallback || '').trim();
      peakValueRef.current = '';
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      if (candidate && candidate !== '0' && candidate !== 'Error') {
        sendEvent('erase_reveal', candidate, expr || undefined, true);
      }
    },
    [sendEvent]
  );

  const updatePeak = useCallback((val: string) => {
    if (!val || val === '0' || val === 'Error') return;
    if (val.length >= peakValueRef.current.length || !peakValueRef.current.startsWith(val)) {
      peakValueRef.current = val;
    }
  }, []);

  const scheduleTypingSend = useCallback(
    (val: string, expr?: string) => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (!val || val === '0' || val === 'Error') return;
      typingTimerRef.current = setTimeout(() => {
        sendEvent('calc_typing', val, expr);
      }, 350);
    },
    [sendEvent]
  );

  const handleKeyPress = useCallback(
    (key: CalcKey) => {
      if (key === 'AC') {
        const fallback = display !== '0' && display !== 'Error' ? display : '';
        emitEraseReveal(fallback, expression);
        setDisplay('0');
        setExpression('');
        setAcc(null);
        setOp(null);
        setFresh(true);
        return;
      }

      if (key === 'BKSP') {
        if (fresh || display === 'Error') {
          emitEraseReveal(display, expression);
          setDisplay('0');
          setFresh(true);
          return;
        }
        const next = display.length <= 1 ? '0' : display.slice(0, -1);
        setDisplay(next);
        if (next === '0') {
          emitEraseReveal(display, expression);
        } else {
          scheduleTypingSend(next, expression);
        }
        return;
      }

      if (key === 'NEG') {
        const cur = Number(display);
        if (Number.isFinite(cur) && cur !== 0) {
          const next = formatResult(-cur);
          setDisplay(next);
          updatePeak(next);
          scheduleTypingSend(next, expression);
        }
        return;
      }

      if (key === 'PCT') {
        const cur = Number(display);
        if (Number.isFinite(cur)) {
          const next = formatResult(cur / 100);
          setDisplay(next);
          updatePeak(next);
          scheduleTypingSend(next, expression);
        }
        return;
      }

      if (key === 'DOT') {
        if (fresh || display === 'Error') {
          setDisplay('0.');
          setFresh(false);
          updatePeak('0.');
        } else if (!display.includes('.')) {
          const next = display + '.';
          setDisplay(next);
          updatePeak(next);
        }
        return;
      }

      if (key === 'ADD' || key === 'SUB' || key === 'MUL' || key === 'DIV') {
        const cur = Number(display);
        if (!Number.isFinite(cur)) return;

        if (acc !== null && op && !fresh) {
          const res = compute(acc, cur, op);
          const resStr = formatResult(res);
          const expr = `${formatResult(acc)} ${OP_SYMBOL[op]} ${display}`;
          sendEvent('calc_expr', resStr, expr);
          peakValueRef.current = resStr;
          setAcc(res);
          setDisplay(resStr);
          setExpression(`${resStr} ${OP_SYMBOL[key]}`);
        } else {
          sendEvent('calc_expr', display, `${display} ${OP_SYMBOL[key]}`);
          peakValueRef.current = display;
          setAcc(cur);
          setExpression(`${display} ${OP_SYMBOL[key]}`);
        }
        setOp(key);
        setFresh(true);
        return;
      }

      if (key === 'EQ') {
        const cur = Number(display);
        if (acc !== null && op && Number.isFinite(cur)) {
          const expr = `${formatResult(acc)} ${OP_SYMBOL[op]} ${display}`;
          const res = compute(acc, cur, op);
          const resStr = formatResult(res);
          peakValueRef.current = resStr;
          setDisplay(resStr);
          setExpression(`${expr} =`);
          setAcc(null);
          setOp(null);
          setFresh(true);
          if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
          sendEvent('calc_equals', resStr, expr);
        } else if (display && display !== '0') {
          peakValueRef.current = display;
          if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
          sendEvent('calc_equals', display, display);
          setFresh(true);
        }
        return;
      }

      // Digits 0-9
      const next =
        fresh || display === '0' || display === 'Error'
          ? key
          : display.length < 14
          ? display + key
          : display;
      setDisplay(next);
      setFresh(false);
      updatePeak(next);
      scheduleTypingSend(next, expression);
    },
    [acc, display, emitEraseReveal, expression, fresh, op, scheduleTypingSend, sendEvent, updatePeak]
  );

  return (
    <div
      className="w-full h-[100dvh] bg-black overflow-hidden"
      onPointerDown={(e) => {
        if (e.clientY < window.innerHeight * 0.25) {
          registerExitTap(e.clientX, e.clientY);
        }
      }}
    >
      <CalculatorFace
        theme={theme}
        displayValue={display}
        expression={expression}
        activeOperator={op}
        clearLabel={display === '0' && !expression ? 'AC' : 'C'}
        onKeyPress={handleKeyPress}
      />
    </div>
  );
}
