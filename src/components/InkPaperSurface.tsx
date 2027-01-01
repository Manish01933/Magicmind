import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calculator as CalculatorIcon,
  Check,
  Eraser,
  NotebookPen,
  PenLine,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  InkPaperCalcTheme,
  InkPaperContent,
  InkPaperPoint,
  InkPaperStroke,
  InkPaperTab,
} from '../server/inkPaperHub.ts';
import { resolveCalcTheme } from './CalculatorFace.tsx';

interface InkPaperSurfaceProps {
  role: 'magician' | 'spectator';
  content: InkPaperContent;
  allowTabSwitching: boolean;
  calcTheme: InkPaperCalcTheme;
  onChangeTab: (tab: InkPaperTab) => void;
  onChangeStrokes: (strokes: InkPaperStroke[]) => void;
  onChangeNote: (text: string) => void;
  onChangeCalc: (expression: string, value: string) => void;
  onDoneAction?: () => void;
  /** Optional right-side header slot (e.g. Magician Settings & Preview buttons inside the InkPad) */
  headerRightSlot?: React.ReactNode;
  /** Optional left-side header slot (e.g. subtle back button when unlocked) */
  headerLeftSlot?: React.ReactNode;
  title?: string;
  saveStatusLabel?: string | null;
  onHeaderTap?: (x: number, y: number) => void;
}

const PEN_COLORS = [
  { color: '#1b2640', label: 'Blue-Black Ink' },
  { color: '#111111', label: 'Black Ink' },
  { color: '#8f1d21', label: 'Red Ink' },
  { color: '#14532d', label: 'Green Ink' },
];

const PEN_WIDTHS = [
  { width: 3.5, label: 'Fine' },
  { width: 6, label: 'Medium' },
  { width: 10, label: 'Bold' },
];

function safeEvalExpression(expr: string): string {
  const cleaned = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/[^0-9+\-*/().%\s]/g, '');
  if (!cleaned.trim()) return '0';
  try {
    // Replace trailing percentage on a number cleanly
    const withPct = cleaned.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
    // Strict arithmetic-only check before evaluating
    if (!/^[0-9+\-*/().\s]+$/.test(withPct)) return 'Error';
    const result = Function(`"use strict"; return (${withPct});`)() as unknown;
    if (typeof result !== 'number' || !Number.isFinite(result)) return 'Error';
    const rounded = Math.round(result * 1e10) / 1e10;
    return String(rounded).slice(0, 18);
  } catch {
    return 'Error';
  }
}

export function InkPaperSurface({
  role,
  content,
  allowTabSwitching,
  calcTheme,
  onChangeTab,
  onChangeStrokes,
  onChangeNote,
  onChangeCalc,
  onDoneAction,
  headerRightSlot,
  headerLeftSlot,
  title = 'InkPad',
  saveStatusLabel,
  onHeaderTap,
}: InkPaperSurfaceProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const isDrawingRef = useRef(false);
  const activeStrokeRef = useRef<InkPaperStroke | null>(null);
  const strokesRef = useRef<InkPaperStroke[]>(content.strokes);
  const lastBroadcastRef = useRef<number>(0);

  const [penColor, setPenColor] = useState('#1b2640');
  const [penWidth, setPenWidth] = useState(6);
  const [isEraser, setIsEraser] = useState(false);

  const [calcInput, setCalcInput] = useState<string>(content.calcExpression || '');
  const [calcJustEvaluated, setCalcJustEvaluated] = useState(false);

  strokesRef.current = content.strokes;

  // Keep local calculator expression in sync when remote updates arrive (e.g. Magician mirroring Spectator)
  useEffect(() => {
    if (role === 'magician' || content.calcExpression !== calcInput) {
      setCalcInput(content.calcExpression || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content.calcExpression, role]);

  const resolvedTheme = resolveCalcTheme(calcTheme);
  const isIosCalc = resolvedTheme === 'ios';

  const drawCanvas = useCallback((strokes: InkPaperStroke[]) => {
    const canvas = canvasRef.current;
    const wrap = canvasWrapRef.current;
    if (!canvas || !wrap) return;

    const rect = wrap.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width));
    const h = Math.max(220, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Clean tactile off-white paper canvas
    ctx.fillStyle = '#fcfbf8';
    ctx.fillRect(0, 0, w, h);

    // Subtle ruled paper lines for authentic InkPad feel
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    const step = 36;
    for (let y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const scale = Math.min(w, h) / 360;
    for (const st of strokes) {
      if (st.points.length === 0) continue;
      ctx.save();
      ctx.strokeStyle = st.isEraser ? '#fcfbf8' : st.color || '#1b2640';
      ctx.lineWidth = Math.max(2, (st.isEraser ? Math.max(18, st.width * 2.8) : st.width) * Math.max(0.75, scale));
      ctx.beginPath();
      ctx.moveTo(st.points[0].x * w, st.points[0].y * h);
      if (st.points.length === 1) {
        ctx.lineTo(st.points[0].x * w + 0.5, st.points[0].y * h + 0.5);
      } else {
        for (let i = 1; i < st.points.length; i++) {
          ctx.lineTo(st.points[i].x * w, st.points[i].y * h);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  }, []);

  useEffect(() => {
    if (content.activeTab !== 'inkpad') return;
    drawCanvas(content.strokes);
  }, [content.activeTab, content.strokes, drawCanvas]);

  useEffect(() => {
    if (content.activeTab !== 'inkpad') return;
    const onResize = () => drawCanvas(strokesRef.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [content.activeTab, drawCanvas]);

  const toNormPoint = (e: React.PointerEvent<HTMLCanvasElement>): InkPaperPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    isDrawingRef.current = true;
    const pt = toNormPoint(e);
    const stroke: InkPaperStroke = {
      color: penColor,
      width: isEraser ? 22 : penWidth,
      ...(isEraser ? { isEraser: true } : {}),
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    const next = [...strokesRef.current, stroke];
    drawCanvas(next);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    e.preventDefault();
    const pt = toNormPoint(e);
    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.004) return;
    if (pts.length < 580) {
      pts.push(pt);
    }
    const next = [...strokesRef.current, activeStrokeRef.current];
    drawCanvas(next);

    const now = performance.now();
    if (now - lastBroadcastRef.current > 65) {
      lastBroadcastRef.current = now;
      onChangeStrokes(next);
    }
  };

  const finishStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (finished && finished.points.length > 0) {
      const next = [...strokesRef.current, finished];
      onChangeStrokes(next);
      drawCanvas(next);
    }
  };

  const handleUndo = () => {
    if (content.strokes.length === 0) return;
    const next = content.strokes.slice(0, -1);
    onChangeStrokes(next);
    drawCanvas(next);
  };

  const handleClearCanvas = () => {
    onChangeStrokes([]);
    drawCanvas([]);
  };

  const pressCalcKey = (key: string) => {
    if (key === 'AC') {
      setCalcInput('');
      setCalcJustEvaluated(false);
      onChangeCalc('', '0');
      return;
    }
    if (key === '⌫') {
      const next = calcJustEvaluated ? '' : calcInput.slice(0, -1);
      setCalcInput(next);
      setCalcJustEvaluated(false);
      const val = next ? (safeEvalExpression(next) === 'Error' ? next : safeEvalExpression(next)) : '0';
      onChangeCalc(next, val);
      return;
    }
    if (key === '=') {
      const result = safeEvalExpression(calcInput || content.calcValue);
      const display = result === 'Error' ? content.calcValue : result;
      setCalcInput(display);
      setCalcJustEvaluated(true);
      onChangeCalc(display, display);
      return;
    }
    if (key === '±') {
      const current = calcInput || content.calcValue || '0';
      const num = Number(current);
      if (Number.isFinite(num) && num !== 0) {
        const next = String(-num);
        setCalcInput(next);
        onChangeCalc(next, next);
      }
      return;
    }

    const isOp = ['+', '−', '×', '÷', '%'].includes(key);
    let next = calcInput;
    if (calcJustEvaluated && !isOp) {
      next = key === '.' ? '0.' : key;
    } else if (isOp && /[+−×÷]$/.test(next)) {
      next = next.slice(0, -1) + key;
    } else if (key === '.' && next.split(/[+−×÷]/).pop()?.includes('.')) {
      return;
    } else {
      next = next === '0' && !isOp && key !== '.' ? key : next + key;
    }
    setCalcJustEvaluated(false);
    setCalcInput(next);

    // Live value for handwriting reveal: if pure number show it, otherwise evaluate safely
    const isSimpleNumber = /^-?\d+(\.\d*)?$/.test(next);
    const liveValue = isSimpleNumber
      ? next
      : (() => {
          const ev = safeEvalExpression(next);
          return ev === 'Error' ? next.replace(/[+−×÷]+$/, '') || '0' : ev;
        })();
    onChangeCalc(next, liveValue);
  };

  const canSwitch = role === 'magician' || allowTabSwitching;
  const activeTab = content.activeTab;

  const tabs: Array<{ id: InkPaperTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'inkpad', label: 'InkPad', icon: PenLine },
    { id: 'notepad', label: 'Notepad', icon: NotebookPen },
    { id: 'calculator', label: 'Calculator', icon: CalculatorIcon },
  ];

  const isDarkSurface = activeTab === 'calculator';

  return (
    <div
      className={`w-full h-[100dvh] flex flex-col overflow-hidden select-none transition-colors duration-200 ${
        isDarkSurface ? 'bg-black text-white' : 'bg-[#F8F7F4] text-slate-900'
      }`}
    >
      {/* Clean Mobile Top App Bar (compact height to stay well under 15% cap) */}
      <header
        onClick={(e) => {
          if (onHeaderTap && !(e.target as HTMLElement).closest('button')) {
            onHeaderTap(e.clientX, e.clientY);
          }
        }}
        className={`shrink-0 h-14 px-3 flex items-center justify-between gap-2 border-b ${
          isDarkSurface
            ? 'bg-black/95 border-white/10 text-white'
            : 'bg-white/90 backdrop-blur-md border-slate-200/80 text-slate-900'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {headerLeftSlot}
          <span className="text-[16px] font-semibold tracking-tight truncate">{title}</span>
          {saveStatusLabel && (
            <span
              className={`text-xs truncate ${
                isDarkSurface ? 'text-emerald-400' : 'text-emerald-700'
              }`}
            >
              · {saveStatusLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerRightSlot}
          {onDoneAction && (
            <button
              type="button"
              onClick={onDoneAction}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition active:scale-[0.97] ${
                isDarkSurface
                  ? 'bg-white text-black hover:bg-zinc-200'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeTab === 'inkpad' && (
          <div className="flex-1 min-h-0 flex flex-col p-3 gap-2.5">
            {/* Compact Drawing Canvas */}
            <div
              ref={canvasWrapRef}
              className="flex-1 min-h-0 relative rounded-2xl border border-slate-200 bg-[#fcfbf8] overflow-hidden shadow-xs touch-none"
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
                onPointerLeave={finishStroke}
                className="w-full h-full block touch-none cursor-crosshair"
              />
              {content.strokes.length === 0 && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <p className="text-sm text-slate-400 font-medium">
                    Draw or write anything here
                  </p>
                </div>
              )}
            </div>

            {/* InkPad Tool Strip */}
            <div className="shrink-0 flex items-center justify-between gap-2 bg-white border border-slate-200/90 rounded-2xl px-2.5 py-2">
              <div className="flex items-center gap-1.5">
                {PEN_COLORS.map((p) => {
                  const active = !isEraser && penColor === p.color;
                  return (
                    <button
                      key={p.color}
                      type="button"
                      aria-label={p.label}
                      onClick={() => {
                        setIsEraser(false);
                        setPenColor(p.color);
                      }}
                      className={`min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center transition ${
                        active ? 'bg-slate-100 ring-2 ring-slate-900' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-full border border-black/15"
                        style={{ backgroundColor: p.color }}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="hidden sm:flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                {PEN_WIDTHS.map((pw) => (
                  <button
                    key={pw.width}
                    type="button"
                    onClick={() => {
                      setIsEraser(false);
                      setPenWidth(pw.width);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
                      !isEraser && penWidth === pw.width
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {pw.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Eraser"
                  onClick={() => setIsEraser((v) => !v)}
                  className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition ${
                    isEraser
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Eraser className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Undo"
                  onClick={handleUndo}
                  disabled={content.strokes.length === 0}
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-35 transition"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Clear pad"
                  onClick={handleClearCanvas}
                  disabled={content.strokes.length === 0}
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-rose-600 hover:bg-rose-50 disabled:opacity-35 transition"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'notepad' && (
          <div className="flex-1 min-h-0 flex flex-col p-3">
            <div className="flex-1 min-h-0 bg-white rounded-2xl border border-slate-200/90 flex flex-col overflow-hidden">
              <div className="px-4 pt-3.5 pb-2 border-b border-slate-100 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">
                  {new Date().toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                {content.noteText && (
                  <button
                    type="button"
                    onClick={() => onChangeNote('')}
                    className="text-xs font-medium text-rose-600 hover:text-rose-700 min-h-[32px] px-2"
                  >
                    Clear
                  </button>
                )}
              </div>
              <textarea
                value={content.noteText}
                onChange={(e) => onChangeNote(e.target.value)}
                placeholder="Write a word, name, number, or thought..."
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="sentences"
                className="flex-1 w-full resize-none bg-transparent outline-none p-5 text-2xl sm:text-3xl leading-snug font-medium text-slate-900 placeholder:text-slate-300 select-text"
                style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
              />
            </div>
          </div>
        )}

        {activeTab === 'calculator' && (
          <div className="flex-1 min-h-0 flex flex-col justify-end w-full max-w-md mx-auto px-4 pt-4 pb-4 gap-4">
            <div className="flex-1 flex flex-col justify-end items-end px-2 pb-2 overflow-hidden">
              {calcInput && calcInput !== content.calcValue && (
                <p className="text-lg text-zinc-400 font-mono-tabular truncate max-w-full">
                  {calcInput}
                </p>
              )}
              <p className="text-5xl sm:text-6xl font-light tracking-tight font-mono-tabular text-white truncate max-w-full">
                {content.calcValue || '0'}
              </p>
            </div>

            <div className="grid grid-cols-4 gap-3">
              {(
                [
                  { label: 'AC', kind: 'fn' },
                  { label: '±', kind: 'fn' },
                  { label: '%', kind: 'fn' },
                  { label: '÷', kind: 'op' },
                  { label: '7', kind: 'num' },
                  { label: '8', kind: 'num' },
                  { label: '9', kind: 'num' },
                  { label: '×', kind: 'op' },
                  { label: '4', kind: 'num' },
                  { label: '5', kind: 'num' },
                  { label: '6', kind: 'num' },
                  { label: '−', kind: 'op' },
                  { label: '1', kind: 'num' },
                  { label: '2', kind: 'num' },
                  { label: '3', kind: 'num' },
                  { label: '+', kind: 'op' },
                  { label: '⌫', kind: 'num' },
                  { label: '0', kind: 'num' },
                  { label: '.', kind: 'num' },
                  { label: '=', kind: 'eq' },
                ] as Array<{ label: string; kind: 'fn' | 'op' | 'num' | 'eq' }>
              ).map((btn) => {
                const bg =
                  btn.kind === 'eq'
                    ? isIosCalc
                      ? 'bg-[#FF9F0A] text-white active:bg-[#ffb340]'
                      : 'bg-[#10B981] text-white active:bg-[#34D399]'
                    : btn.kind === 'op'
                    ? isIosCalc
                      ? 'bg-[#FF9F0A] text-white active:bg-[#ffb340]'
                      : 'bg-zinc-800 text-[#10B981] active:bg-zinc-700'
                    : btn.kind === 'fn'
                    ? isIosCalc
                      ? 'bg-[#A5A5A5] text-black active:bg-[#d4d4d4]'
                      : 'bg-zinc-800 text-zinc-200 active:bg-zinc-700'
                    : isIosCalc
                    ? 'bg-[#333333] text-white active:bg-[#525252]'
                    : 'bg-zinc-900 text-white active:bg-zinc-700';

                return (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => pressCalcKey(btn.label)}
                    className={`h-16 sm:h-[68px] ${
                      isIosCalc ? 'rounded-full' : 'rounded-2xl'
                    } ${bg} text-2xl font-medium flex items-center justify-center transition-transform active:scale-95`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Bottom 3-Mode Selector Bar (InkPad / Notepad / Calculator) */}
      {canSwitch && (
        <nav
          className={`shrink-0 border-t px-3 py-1.5 pb-safe ${
            isDarkSurface
              ? 'bg-zinc-950/95 border-white/10'
              : 'bg-white/95 backdrop-blur-md border-slate-200/80'
          }`}
        >
          <div className="max-w-md mx-auto grid grid-cols-3 gap-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeTab(tab.id)}
                  className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition whitespace-nowrap ${
                    isActive
                      ? isDarkSurface
                        ? 'bg-white/15 text-white'
                        : 'bg-slate-900 text-white'
                      : isDarkSurface
                      ? 'text-zinc-400 hover:text-zinc-200'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
