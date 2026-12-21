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
import type {
  DualityHistoryItem,
  DualityPoint,
  DualityPredictionMode,
  DualityPublicState,
  DualityStroke,
} from '../server/dualityHub.ts';

export function DualityTransmitter() {
  const [stealth, setStealth] = useState(true);
  const [tab, setTab] = useState<'text' | 'draw'>('text');
  const [inputText, setInputText] = useState('');
  const [inputSubtext, setInputSubtext] = useState('');
  const [secondaryEnabled, setSecondaryEnabled] = useState(false);
  const [liveText, setLiveText] = useState('742');
  const [liveMode, setLiveMode] = useState<DualityPredictionMode>('text');
  const [playerCount, setPlayerCount] = useState(0);
  const [history, setHistory] = useState<DualityHistoryItem[]>([]);
  const [sentFlash, setSentFlash] = useState(false);

  // Drawing pad state
  const [strokes, setStrokes] = useState<DualityStroke[]>([]);
  const [inkColor, setInkColor] = useState('#1b2640');
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<DualityPoint[] | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    document.title = 'Transmitter';
  }, []);

  const applyState = useCallback((d: DualityPublicState) => {
    setLiveText(d.predictionText || '');
    setLiveMode(d.predictionMode || 'text');
    setPlayerCount(d.playerCount || 0);
    setSecondaryEnabled(Boolean(d.config?.secondaryTextEnabled));
    if (d.config?.inkColor) setInkColor(d.config.inkColor);
    if (Array.isArray(d.history)) setHistory(d.history);
  }, []);

  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/duality/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DualityPublicState | null) => {
        if (active && d) applyState(d);
      })
      .catch(() => {});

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
            if (typeof msg.predictionText === 'string') setLiveText(msg.predictionText);
            if (typeof msg.predictionMode === 'string') {
              setLiveMode(msg.predictionMode as DualityPredictionMode);
            }
            if (Array.isArray(msg.history)) setHistory(msg.history as DualityHistoryItem[]);
          } else if (msg.type === 'duality:counts') {
            if (typeof msg.playerCount === 'number') setPlayerCount(msg.playerCount);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!active) return;
        reconnectTimer = setTimeout(connect, 1500);
      };
    };

    connect();
    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
    };
  }, [applyState]);

  const pulseSent = () => {
    setSentFlash(true);
    setTimeout(() => setSentFlash(false), 700);
    try {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(22);
    } catch {
      // ignore
    }
  };

  const sendPrediction = useCallback(
    (payload: {
      text?: string;
      subtext?: string;
      mode: DualityPredictionMode;
      strokes?: DualityStroke[];
    }) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'duality:predict',
            text: payload.text,
            subtext: payload.subtext,
            mode: payload.mode,
            strokes: payload.strokes,
            recordHistory: true,
          })
        );
      } else {
        fetch('/api/duality/predict', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, recordHistory: true }),
        }).catch(() => {});
      }
      if (typeof payload.text === 'string') setLiveText(payload.text);
      setLiveMode(payload.mode);
      pulseSent();
    },
    []
  );

  const sendPlayback = useCallback((action: 'play' | 'pause' | 'restart' | 'reveal_now') => {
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
    try {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(14);
    } catch {
      // ignore
    }
  }, []);

  // Redraw sketch pad canvas
  useEffect(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawOne = (pts: DualityPoint[], color: string, width: number) => {
      if (pts.length === 0) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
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
    };

    const previewColor = stealth ? '#f4f4f5' : '#1b2640';
    for (const st of strokes) {
      drawOne(st.points, previewColor, st.width ?? 4.5);
    }
  }, [strokes, stealth, tab]);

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
        {/* Top bar */}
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

        {/* Currently armed in video */}
        <div className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${cardClass}`}>
          <div className="min-w-0">
            <p className={`text-[11px] ${mutedClass}`}>Live in Video</p>
            <p className="text-2xl font-semibold font-mono-tabular truncate">
              {liveMode === 'drawing'
                ? 'Drawing'
                : liveText || '—'}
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

        {/* Remote playback controls */}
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

        {/* Segmented mode selector: Number/Word vs Freehand Drawing */}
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
              {secondaryEnabled && (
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

              {/* Big thumb-friendly keypad for rapid eyes-free number entry */}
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

        {/* Recent history for quick recall */}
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
