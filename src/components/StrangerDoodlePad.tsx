import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, PenLine, Type, Undo2 } from 'lucide-react';
import {
  recognizeDoodle,
  type DoodlePoint,
  type DoodleStroke,
} from '../lib/doodleRecognizer.ts';
import {
  useRoutineScreenLock,
  useTripleTapDetector,
} from '../hooks/useRoutineScreenLock.ts';
import {
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from '../lib/strangerAudioStore.ts';
import type { StrangerConfig, StrangerRevealTarget } from '../server/strangerHub.ts';

interface StrangerDoodlePadProps {
  onBackToLauncher?: () => void;
  onOpenDialer?: () => void;
}

function buildWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

const PEN_COLORS = ['#111827', '#2563EB', '#DC2626'];

export function StrangerDoodlePad({
  onBackToLauncher,
  onOpenDialer,
}: StrangerDoodlePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<DoodleStroke[]>([]);
  const activeStrokeRef = useRef<DoodleStroke | null>(null);
  const strokeColorsRef = useRef<string[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [penColor, setPenColor] = useState('#111827');
  const [penWidth, setPenWidth] = useState(4);
  const [strokeCount, setStrokeCount] = useState(0);
  const [showTextBar, setShowTextBar] = useState(false);
  const [writtenText, setWrittenText] = useState('');
  const [hiddenMenu, setHiddenMenu] = useState(false);

  const { enforceLockGesture } = useRoutineScreenLock({
    locked: !hiddenMenu,
    historyKey: 'strangerDoodleLocked',
  });

  const { registerTap: registerUnlockTap } = useTripleTapDetector(() => {
    setHiddenMenu(true);
  });

  useEffect(() => {
    document.title = 'Sketch';
    const prevBg = document.body.style.backgroundColor;
    document.body.style.backgroundColor = '#FFFFFF';

    let cancelled = false;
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
        ws?.send(JSON.stringify({ type: 'stranger:join', role: 'magician' }));
      };
      ws.onclose = () => {
        if (cancelled) return;
        reconnectTimer = setTimeout(connect, 2000);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    return () => {
      cancelled = true;
      document.body.style.backgroundColor = prevBg;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      ws?.close();
    };
  }, []);

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawOne = (pts: DoodleStroke, color: string, width: number) => {
      if (pts.length === 0) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      if (pts.length === 1) {
        ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
      } else {
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
      }
      ctx.stroke();
    };

    strokesRef.current.forEach((s, i) => {
      drawOne(s, strokeColorsRef.current[i] || '#111827', penWidth);
    });
    if (activeStrokeRef.current) {
      drawOne(activeStrokeRef.current, penColor, penWidth);
    }

    // Also render optional written text cleanly at bottom when exporting/viewing
    if (writtenText.trim()) {
      ctx.fillStyle = '#111827';
      ctx.font = '600 28px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(writtenText.trim(), w / 2, h - 28);
    }

    ctx.restore();
  }, [penColor, penWidth, writtenText]);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    redrawCanvas();
  }, [redrawCanvas]);

  useEffect(() => {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    return () => window.removeEventListener('resize', resizeCanvas);
  }, [resizeCanvas]);

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  const buildSnapshotDataUrl = useCallback((): string => {
    const canvas = canvasRef.current;
    if (!canvas) return '';
    // Scale down to a crisp, super lightweight JPEG (~15–45 KB) for instant WS + mobile peek
    const maxDim = 560;
    const scale = Math.min(1, maxDim / Math.max(canvas.width, canvas.height));
    const tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.round(canvas.width * scale));
    tmp.height = Math.max(1, Math.round(canvas.height * scale));
    const tctx = tmp.getContext('2d');
    if (!tctx) return '';
    tctx.fillStyle = '#FFFFFF';
    tctx.fillRect(0, 0, tmp.width, tmp.height);
    tctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);
    return tmp.toDataURL('image/jpeg', 0.72);
  }, []);

  const syncDoodleNow = useCallback(
    (overrideText?: string) => {
      const textVal = (overrideText !== undefined ? overrideText : writtenText).trim();
      if (strokesRef.current.length === 0 && !textVal) return;

      const rec = recognizeDoodle(strokesRef.current);
      const imageDataUrl = buildSnapshotDataUrl();
      const payload = {
        imageDataUrl,
        strokesCount: strokesRef.current.length,
        detectedLabel: rec.label || (textVal ? textVal : 'Drawing'),
        customLabel: textVal,
      };

      try {
        window.localStorage.setItem(
          'stranger_last_doodle_v1',
          JSON.stringify({ ...payload, updatedAt: Date.now() })
        );
        const snap = loadOfflineSnapshot<{ config?: StrangerConfig; activeReveal?: StrangerRevealTarget }>();
        if (snap?.config && snap?.activeReveal) {
          saveOfflineSnapshot({
            config: { ...snap.config, useDoodleInCall: true },
            activeReveal: {
              kind: 'word',
              label: payload.customLabel || payload.detectedLabel || 'Drawing',
              source: 'doodle',
              updatedAt: Date.now(),
            },
          });
        }
      } catch {
        // ignore
      }

      if (wsRef.current && wsRef.current.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'stranger:set_doodle', ...payload }));
        wsRef.current.send(
          JSON.stringify({ type: 'stranger:config', patch: { useDoodleInCall: true } })
        );
      }
      fetch('/api/stranger/doodle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify(payload),
      }).catch(() => {});
    },
    [buildSnapshotDataUrl, writtenText]
  );

  const scheduleSync = useCallback(() => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => syncDoodleNow(), 140);
  }, [syncDoodleNow]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>): DoodlePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary) return;
    enforceLockGesture();
    e.currentTarget.setPointerCapture(e.pointerId);
    activeStrokeRef.current = [getLocalPoint(e)];
    redrawCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current) return;
    activeStrokeRef.current.push(getLocalPoint(e));
    redrawCanvas();
  };

  const handlePointerUp = () => {
    if (!activeStrokeRef.current) return;
    strokesRef.current.push(activeStrokeRef.current);
    strokeColorsRef.current.push(penColor);
    activeStrokeRef.current = null;
    setStrokeCount(strokesRef.current.length);
    redrawCanvas();
    scheduleSync();
  };

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    strokeColorsRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    redrawCanvas();
    if (strokesRef.current.length > 0 || writtenText.trim()) {
      scheduleSync();
    }
  };

  const handleClear = () => {
    strokesRef.current = [];
    strokeColorsRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    setWrittenText('');
    redrawCanvas();
    try {
      window.localStorage.removeItem('stranger_last_doodle_v1');
      const snap = loadOfflineSnapshot<{ config?: StrangerConfig; activeReveal?: StrangerRevealTarget }>();
      if (snap?.config && snap?.activeReveal) {
        saveOfflineSnapshot({
          config: { ...snap.config, useDoodleInCall: false },
          activeReveal: snap.activeReveal,
        });
      }
    } catch {
      // ignore
    }
    if (wsRef.current && wsRef.current.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'stranger:clear_doodle' }));
    }
    fetch('/api/stranger/doodle/clear', { method: 'POST' }).catch(() => {});
  };

  return (
    <div className="fixed inset-0 w-full h-[100dvh] bg-white text-slate-900 flex flex-col select-none overflow-hidden">
      {/* Minimal innocent sketch toolbar */}
      <div className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 border-b border-slate-100 bg-white z-10">
        <div
          className="flex items-center gap-2 min-w-[80px]"
          onPointerDown={(e) => registerUnlockTap(e.clientX, e.clientY)}
        >
          <PenLine className="w-5 h-5 text-slate-800" />
          <span className="text-sm font-semibold text-slate-800">Sketch</span>
        </div>

        <div className="flex items-center gap-2">
          {PEN_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setPenColor(c)}
              aria-label="Pen color"
              className={`w-6 h-6 rounded-full border-2 transition-transform ${
                penColor === c ? 'border-slate-900 scale-110' : 'border-slate-200'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}

          <button
            type="button"
            onClick={() => setPenWidth((w) => (w === 4 ? 7 : 4))}
            aria-label="Brush size"
            className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center"
          >
            <span
              className="rounded-full bg-slate-900 block"
              style={{ width: penWidth + 4, height: penWidth + 4 }}
            />
          </button>

          <button
            type="button"
            onClick={() => setShowTextBar((v) => !v)}
            aria-label="Write text or number"
            className={`w-8 h-8 rounded-full flex items-center justify-center ${
              showTextBar ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Type className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={strokeCount === 0}
            aria-label="Undo"
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 disabled:opacity-35 flex items-center justify-center"
          >
            <Undo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear sketch"
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center"
          >
            <Eraser className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Optional innocent note / number / name line */}
      {showTextBar && (
        <div className="px-4 py-2 border-b border-slate-100 bg-slate-50 flex items-center gap-2 z-10">
          <input
            type="text"
            value={writtenText}
            onChange={(e) => {
              const next = e.target.value;
              setWrittenText(next);
              if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
              syncTimerRef.current = setTimeout(() => syncDoodleNow(next), 180);
            }}
            placeholder="Write a word, name, or number..."
            className="flex-1 min-h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-900"
          />
        </div>
      )}

      {/* Full-bleed high-DPI Sketchpad */}
      <div className="flex-1 relative touch-none bg-white">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full block touch-none cursor-crosshair"
        />
        {strokeCount === 0 && !writtenText && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-300">
            Draw anything or tap T to write
          </p>
        )}
      </div>

      {/* Hidden quick menu (triple-tap Sketch title) */}
      {hiddenMenu && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setHiddenMenu(false)}
        >
          <div
            className="w-full max-w-xs bg-white rounded-2xl p-4 space-y-2.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-xs font-semibold text-slate-900">Sketch Controls</p>
            <div className="grid grid-cols-2 gap-2">
              {onOpenDialer && (
                <button
                  type="button"
                  onClick={() => {
                    syncDoodleNow();
                    setHiddenMenu(false);
                    onOpenDialer();
                  }}
                  className="min-h-[40px] rounded-xl bg-slate-900 text-white text-xs font-semibold"
                >
                  Open Dialer
                </button>
              )}
              {onBackToLauncher && (
                <button
                  type="button"
                  onClick={() => {
                    syncDoodleNow();
                    setHiddenMenu(false);
                    onBackToLauncher();
                  }}
                  className="min-h-[40px] rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold"
                >
                  All Tricks
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                handleClear();
                setHiddenMenu(false);
              }}
              className="w-full min-h-[38px] rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold"
            >
              Clear Canvas
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
