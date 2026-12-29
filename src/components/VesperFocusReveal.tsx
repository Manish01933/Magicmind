import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, SlidersHorizontal, X } from 'lucide-react';
import { loadCachedPeek, loadCachedVesperConfig, saveCachedVesperConfig } from '../lib/vesperStore.ts';
import type { VesperConfig, VesperPeekEntry } from '../server/vesperHub.ts';

interface VesperFocusRevealProps {
  onBack?: () => void;
}

export function VesperFocusReveal({ onBack }: VesperFocusRevealProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [text, setText] = useState<string>(() => loadCachedPeek()?.topItem || 'INCEPTION');
  const [contrast, setContrast] = useState<number>(() => loadCachedVesperConfig().focusContrast ?? 0.42);
  const [stripeWidth, setStripeWidth] = useState<number>(() => loadCachedVesperConfig().focusStripeWidth ?? 5);
  const [angleDeg, setAngleDeg] = useState<number>(() => loadCachedVesperConfig().focusAngleDeg ?? 0);
  const [invert, setInvert] = useState<boolean>(() => loadCachedVesperConfig().focusInvert ?? false);
  const [squintBlur, setSquintBlur] = useState(false);
  const [showControls, setShowControls] = useState(false);

  useEffect(() => {
    document.title = 'Focus';
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch('/api/vesper/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { config?: Partial<VesperConfig>; activePeek?: VesperPeekEntry | null } | null) => {
        if (cancelled || !d) return;
        if (d.activePeek?.topItem) setText(d.activePeek.topItem);
        if (typeof d.config?.focusContrast === 'number') setContrast(d.config.focusContrast);
        if (typeof d.config?.focusStripeWidth === 'number') setStripeWidth(d.config.focusStripeWidth);
        if (typeof d.config?.focusAngleDeg === 'number') setAngleDeg(d.config.focusAngleDeg);
        if (typeof d.config?.focusInvert === 'boolean') setInvert(d.config.focusInvert);
      })
      .catch(() => {});

    const connect = () => {
      if (cancelled) return;
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      } catch {
        return;
      }
      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        ws?.send(JSON.stringify({ type: 'vesper:join', role: 'magician' }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            entry?: VesperPeekEntry;
            state?: { activePeek?: VesperPeekEntry | null };
          };
          if (msg.type === 'vesper:peek' && msg.entry?.topItem) {
            setText(msg.entry.topItem);
          } else if (msg.type === 'vesper:state' && msg.state?.activePeek?.topItem) {
            setText(msg.state.activePeek.topItem);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!cancelled) reconnectTimer = setTimeout(connect, 2500);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  useEffect(() => {
    saveCachedVesperConfig({
      focusContrast: contrast,
      focusStripeWidth: stripeWidth,
      focusAngleDeg: angleDeg,
      focusInvert: invert,
    });
  }, [contrast, stripeWidth, angleDeg, invert]);

  // Draw alternating black-and-white TV-static optical grating with hidden squint-to-reveal text
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const render = () => {
      const w = window.innerWidth || 400;
      const h = window.innerHeight || 720;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;

      // Offscreen text mask
      const mask = document.createElement('canvas');
      mask.width = canvas.width;
      mask.height = canvas.height;
      const mctx = mask.getContext('2d');
      if (!mctx) return;

      mctx.fillStyle = '#000000';
      mctx.fillRect(0, 0, mask.width, mask.height);

      const cleanText = (text || 'FOCUS').toUpperCase();
      const lines = cleanText.length > 12 ? cleanText.split(/\s+/).reduce<string[]>((acc, word) => {
        const last = acc[acc.length - 1];
        if (!last || (last + ' ' + word).length > 11) acc.push(word);
        else acc[acc.length - 1] = last + ' ' + word;
        return acc;
      }, []) : [cleanText];

      const maxLineLen = Math.max(...lines.map((l) => l.length), 4);
      const fontSize = Math.min(
        (mask.width * 0.86) / (maxLineLen * 0.62),
        (mask.height * 0.56) / Math.max(1, lines.length),
        190 * dpr
      );

      mctx.fillStyle = '#FFFFFF';
      mctx.font = `900 ${Math.round(fontSize)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      mctx.textAlign = 'center';
      mctx.textBaseline = 'middle';
      const lineH = fontSize * 1.12;
      const startY = mask.height / 2 - ((lines.length - 1) * lineH) / 2;
      lines.forEach((line, idx) => {
        mctx.fillText(line, mask.width / 2, startY + idx * lineH);
      });

      const maskData = mctx.getImageData(0, 0, mask.width, mask.height).data;
      const out = ctx.createImageData(canvas.width, canvas.height);
      const data = out.data;

      const period = Math.max(3, Math.round(stripeWidth * dpr));
      const half = period / 2;
      const rad = (angleDeg * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);

      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const i = (y * canvas.width + x) * 4;
          const isText = maskData[i] > 128;

          // Subtle TV-static jitter keeps stripes looking like pure monochrome noise
          const noise = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1;
          const jitter = (noise - 0.5) * 18;

          const coord = x * cosA + y * sinA;
          const phase = ((coord % period) + period) % period;
          const inStripe = phase < half;

          let val: number;
          if (!isText) {
            val = inStripe ? 242 : 14;
          } else {
            // Inside the hidden word: slightly shift luminance/phase so eyes squinting merge it clearly!
            const darkBand = invert ? 24 : Math.round(14 + contrast * 92);
            const lightBand = invert ? Math.round(242 - contrast * 110) : Math.round(242 - contrast * 105);
            val = inStripe ? lightBand : darkBand;
          }

          const clamped = Math.max(0, Math.min(255, Math.round(val + jitter)));
          data[i] = clamped;
          data[i + 1] = clamped;
          data[i + 2] = clamped;
          data[i + 3] = 255;
        }
      }

      ctx.putImageData(out, 0, 0);
    };

    render();
    window.addEventListener('resize', render);
    return () => window.removeEventListener('resize', render);
  }, [text, contrast, stripeWidth, angleDeg, invert]);

  return (
    <div
      className="relative w-full h-[100dvh] bg-black overflow-hidden select-none"
      onDoubleClick={() => setShowControls((v) => !v)}
    >
      <canvas
        ref={canvasRef}
        className={`block w-full h-full transition-all duration-300 ${
          squintBlur ? 'blur-[6px] scale-[1.03]' : ''
        }`}
      />

      {/* Discreet corner trigger for magician tuning */}
      <button
        type="button"
        onClick={() => setShowControls((v) => !v)}
        aria-label="Toggle optical tuning"
        className="fixed bottom-4 right-4 z-20 w-10 h-10 rounded-full bg-black/25 hover:bg-black/60 text-white/40 hover:text-white flex items-center justify-center transition"
      >
        {showControls ? <X className="w-4 h-4" /> : <SlidersHorizontal className="w-4 h-4" />}
      </button>

      {showControls && (
        <div
          className="fixed bottom-4 left-4 right-16 sm:right-auto sm:w-96 z-30 bg-slate-950/92 backdrop-blur-md border border-slate-700/80 text-white rounded-2xl p-4 space-y-3 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                if (onBack) onBack();
                else {
                  window.history.pushState({}, '', '/vesper');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Studio
            </button>
            <button
              type="button"
              onClick={() => setSquintBlur((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                squintBlur ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              {squintBlur ? 'Squint ON' : 'Test Squint'}
            </button>
          </div>

          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Hidden word / movie / song..."
            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white outline-none focus:border-amber-400"
          />

          <div className="grid grid-cols-2 gap-3 text-[11px] text-slate-300">
            <label className="space-y-1">
              <span>Visibility ({Math.round(contrast * 100)}%)</span>
              <input
                type="range"
                min={0.12}
                max={1}
                step={0.02}
                value={contrast}
                onChange={(e) => setContrast(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
            </label>
            <label className="space-y-1">
              <span>Stripe Width ({stripeWidth}px)</span>
              <input
                type="range"
                min={3}
                max={10}
                step={1}
                value={stripeWidth}
                onChange={(e) => setStripeWidth(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            {[0, 45, 90].map((deg) => (
              <button
                key={deg}
                type="button"
                onClick={() => setAngleDeg(deg)}
                className={`px-3 py-1 rounded-lg text-[11px] font-medium ${
                  angleDeg === deg ? 'bg-white text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {deg}°
              </button>
            ))}
            <button
              type="button"
              onClick={() => setInvert((v) => !v)}
              className={`ml-auto px-3 py-1 rounded-lg text-[11px] font-medium ${
                invert ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              Invert
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
