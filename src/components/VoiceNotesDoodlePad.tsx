import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, PenLine, Type, Undo2, X } from 'lucide-react';
import {
  analyzeColoredDoodle,
  DOODLE_PENCIL_COLORS,
  getPencilColorName,
  type DoodlePoint,
  type DoodleStroke,
} from '../lib/doodleRecognizer.ts';
import type { VoiceNotesEarpieceTrigger } from '../server/voiceNotesHub.ts';

export interface DoodleEmitPayload {
  imageDataUrl: string;
  spokenSummary: string;
  primaryLabel: string;
  colorsUsed: string[];
  writtenText: string;
  writtenColor: string;
  strokesCount: number;
  trigger: 'draw' | 'text' | 'erase';
}

interface VoiceNotesDoodlePadProps {
  compact?: boolean;
  triggerMode?: VoiceNotesEarpieceTrigger;
  onEmitDoodle: (payload: DoodleEmitPayload) => void;
  onClearCanvas?: () => void;
  onPointerInteract?: () => void;
}

const BRUSH_SIZES = [
  { size: 3, dot: 6, label: 'Pencil' },
  { size: 6, dot: 10, label: 'Pen' },
  { size: 12, dot: 15, label: 'Marker' },
];

export function VoiceNotesDoodlePad({
  compact = false,
  triggerMode = 'on_pause_and_erase',
  onEmitDoodle,
  onClearCanvas,
  onPointerInteract,
}: VoiceNotesDoodlePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<DoodleStroke[]>([]);
  const strokeColorsRef = useRef<string[]>([]);
  const strokeWidthsRef = useRef<number[]>([]);
  const activeStrokeRef = useRef<DoodleStroke | null>(null);

  const emitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peakTextRef = useRef<string>('');
  const peakTextColorRef = useRef<string>('#111827');
  const peakPayloadRef = useRef<DoodleEmitPayload | null>(null);
  const lastEmittedSummaryRef = useRef<string>('');

  const [penColor, setPenColor] = useState(DOODLE_PENCIL_COLORS[1].hex); // start with vibrant Red or Black
  const [penWidth, setPenWidth] = useState(6);
  const [strokeCount, setStrokeCount] = useState(0);
  const [showTextBar, setShowTextBar] = useState(false);
  const [writtenText, setWrittenText] = useState('');
  const [writtenColor, setWrittenColor] = useState(DOODLE_PENCIL_COLORS[0].hex);

  // Sync newly picked color to typed text if text bar is open
  const handleSelectColor = (hex: string) => {
    setPenColor(hex);
    if (showTextBar || writtenText.trim().length > 0) {
      setWrittenColor(hex);
    }
  };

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

    for (let i = 0; i < strokesRef.current.length; i++) {
      drawOne(
        strokesRef.current[i],
        strokeColorsRef.current[i] || '#111827',
        strokeWidthsRef.current[i] || 6
      );
    }

    if (activeStrokeRef.current) {
      drawOne(activeStrokeRef.current, penColor, penWidth);
    }

    const text = writtenText.trim();
    if (text) {
      ctx.fillStyle = writtenColor;
      ctx.font = `600 ${compact ? 22 : 28}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(text, w / 2, h - (compact ? 20 : 32));
    }

    ctx.restore();
  }, [compact, penColor, penWidth, writtenColor, writtenText]);

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    redrawCanvas();
  }, [redrawCanvas]);

  useEffect(() => {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    return () => {
      window.removeEventListener('resize', resizeCanvas);
      if (emitTimerRef.current) clearTimeout(emitTimerRef.current);
      if (textTimerRef.current) clearTimeout(textTimerRef.current);
    };
  }, [resizeCanvas]);

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  const buildSnapshotDataUrl = useCallback((): string => {
    const canvas = canvasRef.current;
    if (!canvas) return '';
    const maxDim = 720;
    const scale = Math.min(1, maxDim / Math.max(canvas.width, canvas.height));
    const tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.round(canvas.width * scale));
    tmp.height = Math.max(1, Math.round(canvas.height * scale));
    const tctx = tmp.getContext('2d');
    if (!tctx) return '';
    tctx.fillStyle = '#FFFFFF';
    tctx.fillRect(0, 0, tmp.width, tmp.height);
    tctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);
    return tmp.toDataURL('image/jpeg', 0.82);
  }, []);

  const emitSnapshot = useCallback(
    (trigger: 'draw' | 'text' | 'erase', overrideText?: string, overrideColor?: string) => {
      const textVal = (overrideText !== undefined ? overrideText : writtenText).trim();
      const textColor = overrideColor || writtenColor;
      const strokes = strokesRef.current;
      if (strokes.length === 0 && !textVal && trigger !== 'erase') return;

      const analysis = analyzeColoredDoodle(
        strokes,
        strokeColorsRef.current,
        textVal,
        textColor
      );

      if (!analysis.spokenSummary && trigger !== 'erase') return;

      const imgUrl = buildSnapshotDataUrl();
      const payload: DoodleEmitPayload = {
        imageDataUrl: imgUrl,
        spokenSummary: textVal || analysis.spokenSummary,
        primaryLabel: textVal || analysis.primaryLabel,
        colorsUsed: analysis.colorsUsed,
        writtenText: textVal,
        writtenColor: getPencilColorName(textColor),
        strokesCount: strokes.length,
        trigger,
      };

      if (strokes.length > 0 || textVal) {
        peakPayloadRef.current = payload;
      }

      // Dedupe identical snapshots so rapid strokes don't re-spam AI unless content changed or erased
      const dedupeKey = `${trigger}:${textVal}:${strokes.length}:${imgUrl.length}`;
      if (trigger !== 'erase' && dedupeKey === lastEmittedSummaryRef.current) return;
      lastEmittedSummaryRef.current = dedupeKey;

      onEmitDoodle(payload);
    },
    [buildSnapshotDataUrl, onEmitDoodle, writtenColor, writtenText]
  );

  const scheduleDrawEmit = useCallback(() => {
    if (emitTimerRef.current) clearTimeout(emitTimerRef.current);
    const delayMs = triggerMode === 'live_every_stroke' ? 500 : 900;
    emitTimerRef.current = setTimeout(() => {
      emitSnapshot('draw');
    }, delayMs);
  }, [emitSnapshot, triggerMode]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>): DoodlePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary) return;
    onPointerInteract?.();
    if (emitTimerRef.current) clearTimeout(emitTimerRef.current);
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
    strokeWidthsRef.current.push(penWidth);
    activeStrokeRef.current = null;
    setStrokeCount(strokesRef.current.length);
    redrawCanvas();
    scheduleDrawEmit();
  };

  const handleTextChange = (val: string) => {
    setWrittenText(val);
    if (textTimerRef.current) clearTimeout(textTimerRef.current);

    const trimmed = val.trim();
    if (!trimmed) {
      if (peakTextRef.current) {
        const erasedWord = peakTextRef.current;
        const erasedColor = peakTextColorRef.current;
        peakTextRef.current = '';
        emitSnapshot('erase', erasedWord, erasedColor);
      }
      return;
    }

    // Track full written word even while backspacing letter by letter
    if (
      trimmed.length >= peakTextRef.current.length ||
      !peakTextRef.current.toLowerCase().startsWith(trimmed.toLowerCase())
    ) {
      peakTextRef.current = trimmed;
      peakTextColorRef.current = writtenColor;
    }

    textTimerRef.current = setTimeout(() => {
      emitSnapshot('text', trimmed, writtenColor);
    }, 850);
  };

  const handleClearWrittenText = () => {
    const prevWord = peakTextRef.current || writtenText.trim();
    const prevColor = peakTextColorRef.current || writtenColor;
    peakTextRef.current = '';
    setWrittenText('');
    if (prevWord) {
      emitSnapshot('erase', prevWord, prevColor);
    }
  };

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    strokeColorsRef.current.pop();
    strokeWidthsRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    redrawCanvas();
    if (strokesRef.current.length > 0 || writtenText.trim()) {
      scheduleDrawEmit();
    }
  };

  const handleClearAll = () => {
    if (emitTimerRef.current) clearTimeout(emitTimerRef.current);
    if (textTimerRef.current) clearTimeout(textTimerRef.current);

    // Emit the final saved drawing + color + written word on erase so Erase-Only mode catches it!
    const hasContent =
      strokesRef.current.length > 0 ||
      Boolean(writtenText.trim()) ||
      Boolean(peakPayloadRef.current?.spokenSummary);

    if (hasContent) {
      if (strokesRef.current.length > 0 || writtenText.trim()) {
        emitSnapshot('erase', peakTextRef.current || writtenText, peakTextColorRef.current || writtenColor);
      } else if (peakPayloadRef.current?.spokenSummary) {
        onEmitDoodle({ ...peakPayloadRef.current, trigger: 'erase' });
      }
    }

    strokesRef.current = [];
    strokeColorsRef.current = [];
    strokeWidthsRef.current = [];
    activeStrokeRef.current = null;
    peakTextRef.current = '';
    peakPayloadRef.current = null;
    lastEmittedSummaryRef.current = '';
    setStrokeCount(0);
    setWrittenText('');
    redrawCanvas();
    onClearCanvas?.();
  };

  const activeColorName = getPencilColorName(penColor);

  return (
    <div className="w-full h-full flex flex-col bg-white text-slate-900 select-none overflow-hidden">
      {/* Minimal authentic Sketch header */}
      <div
        className={`flex items-center justify-between gap-2 px-3.5 border-b border-slate-100 bg-white shrink-0 ${
          compact ? 'py-2' : 'pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <PenLine className="w-4 h-4 text-slate-800 shrink-0" />
          <span className="text-sm font-semibold text-slate-900 truncate">Doodle</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {BRUSH_SIZES.map((b) => (
            <button
              key={b.size}
              type="button"
              onClick={() => setPenWidth(b.size)}
              aria-label={b.label}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                penWidth === b.size ? 'bg-slate-900/10 ring-1 ring-slate-300' : 'hover:bg-slate-100'
              }`}
            >
              <span
                className="rounded-full block"
                style={{
                  width: b.dot,
                  height: b.dot,
                  backgroundColor: penColor,
                }}
              />
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              setWrittenColor(penColor);
              setShowTextBar((v) => !v);
            }}
            aria-label="Write text or number"
            className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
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
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 disabled:opacity-30 flex items-center justify-center"
          >
            <Undo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleClearAll}
            aria-label="Clear canvas"
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center"
          >
            <Eraser className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Color Pencil Palette */}
      <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/70 flex items-center gap-2 overflow-x-auto shrink-0">
        {DOODLE_PENCIL_COLORS.map((c) => {
          const active = penColor.toLowerCase() === c.hex.toLowerCase();
          return (
            <button
              key={c.hex}
              type="button"
              onClick={() => handleSelectColor(c.hex)}
              aria-label={`${c.name} pencil`}
              title={c.name}
              className={`w-7 h-7 rounded-full shrink-0 border-2 transition-transform ${
                active ? 'border-slate-900 scale-115 shadow-sm' : 'border-white ring-1 ring-slate-200'
              }`}
              style={{ backgroundColor: c.hex }}
            />
          );
        })}
        <span className="ml-auto pl-2 text-[11px] font-medium text-slate-400 shrink-0">
          {activeColorName}
        </span>
      </div>

      {/* Optional Word / Number input rendered in selected pencil color */}
      {showTextBar && (
        <div className="px-3.5 py-2 border-b border-slate-100 bg-white flex items-center gap-2 shrink-0">
          <span
            className="w-3 h-3 rounded-full shrink-0"
            style={{ backgroundColor: writtenColor }}
          />
          <input
            type="text"
            value={writtenText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Write a word, name, or number..."
            className="flex-1 min-h-[36px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-slate-400"
            autoComplete="off"
          />
          {writtenText.length > 0 && (
            <button
              type="button"
              onClick={handleClearWrittenText}
              aria-label="Clear text"
              className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Full-bleed high-DPI Drawing Surface */}
      <div className="flex-1 relative touch-none bg-white overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full block touch-none cursor-crosshair"
        />
        {strokeCount === 0 && !writtenText && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-300 px-6 text-center">
            Draw anything with color pencils or tap T to write
          </p>
        )}
      </div>
    </div>
  );
}
