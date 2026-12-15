import React, { useEffect, useRef } from 'react';
import { ArrowLeft, Delete, Lock, MoreVertical } from 'lucide-react';
import type { CalcTheme } from '../server/calcTeleportHub.ts';

export type CalcKey =
  | 'AC'
  | 'NEG'
  | 'PCT'
  | 'DIV'
  | 'MUL'
  | 'SUB'
  | 'ADD'
  | 'EQ'
  | 'DOT'
  | 'BKSP'
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9';

export function formatCalcDisplay(raw: string): string {
  if (!raw || raw === 'Error') return raw || '0';
  if (raw.includes('e') || raw.includes('E')) return raw;
  const isNeg = raw.startsWith('-');
  const unsigned = isNeg ? raw.slice(1) : raw;
  const [intPart, decPart] = unsigned.split('.');
  const formattedInt = (intPart || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = isNeg ? '-' : '';
  return decPart !== undefined ? `${sign}${formattedInt}.${decPart}` : `${sign}${formattedInt}`;
}

interface CalculatorFaceProps {
  theme: CalcTheme;
  displayValue: string;
  expression: string;
  activeOperator?: 'DIV' | 'MUL' | 'SUB' | 'ADD' | null;
  clearLabel?: 'AC' | 'C';
  onKeyPress?: (key: CalcKey) => void;
  /** Shown ONLY after magician taps % 3 times secretly */
  showUnlockedBar?: boolean;
  onBackClick?: () => void;
  onMenuClick?: () => void;
  onLockClick?: () => void;
  connectedDot?: boolean;
  compact?: boolean;
}

export function CalculatorFace({
  theme,
  displayValue,
  expression,
  activeOperator = null,
  clearLabel = 'AC',
  onKeyPress,
  showUnlockedBar = false,
  onBackClick,
  onMenuClick,
  onLockClick,
  connectedDot = false,
  compact = false,
}: CalculatorFaceProps) {
  const formatted = formatCalcDisplay(displayValue);
  const len = formatted.replace(/,/g, '').length;
  const displaySizeClass = compact
    ? len > 10
      ? 'text-[30px]'
      : len > 7
      ? 'text-[38px]'
      : 'text-[46px]'
    : len > 11
    ? 'text-[40px] sm:text-[48px]'
    : len > 8
    ? 'text-[52px] sm:text-[60px]'
    : len > 6
    ? 'text-[64px] sm:text-[72px]'
    : 'text-[76px] sm:text-[84px]';

  const press = (k: CalcKey) => (e: React.MouseEvent) => {
    e.stopPropagation();
    onKeyPress?.(k);
  };

  const unlockedTopBar = showUnlockedBar ? (
    <div
      data-calc-unlocked-bar="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="flex items-center justify-between gap-2 pb-1"
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onBackClick?.();
        }}
        aria-label="Back to routines"
        className="min-h-[44px] px-3 rounded-full bg-white/10 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onLockClick?.();
          }}
          aria-label="Lock fullscreen"
          className="min-h-[44px] px-3 rounded-full bg-white/10 active:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Hide Bar</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMenuClick?.();
          }}
          aria-label="Calculator menu"
          className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 active:bg-white/20 flex items-center justify-center text-white relative"
        >
          <MoreVertical className="w-5 h-5" />
          {connectedDot && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 absolute bottom-2 right-2.5" />
          )}
        </button>
      </div>
    </div>
  ) : null;

  if (theme === 'android') {
    // Authentic Android Pixel / Material You Dark Calculator
    return (
      <div
        className={`w-full ${
          compact ? 'h-full' : 'min-h-[100dvh]'
        } bg-[#141418] text-[#E3E2E6] flex flex-col justify-between select-none touch-none`}
      >
        {/* Display Panel */}
        <div
          className={`bg-[#1E1F25] rounded-b-[28px] px-5 ${
            compact ? 'pt-3 pb-4' : 'pt-4 pb-6'
          } flex flex-col justify-between flex-1 min-h-[160px]`}
        >
          {unlockedTopBar}

          <div className="text-right space-y-1.5 mt-auto pointer-events-none">
            <p className="text-[18px] text-[#9FA3B2] font-normal min-h-[26px] truncate tabular-nums">
              {expression}
            </p>
            <p
              className={`${displaySizeClass} font-light tracking-tight leading-none text-[#F2F2F7] tabular-nums break-all`}
            >
              {formatted}
            </p>
          </div>
        </div>

        {/* Material You Keypad */}
        <div
          className={`grid grid-cols-4 ${
            compact ? 'gap-2 p-3' : 'gap-2.5 sm:gap-3 px-4 pt-5 pb-7 pb-safe'
          } max-w-md w-full mx-auto`}
        >
          {[
            { k: 'AC' as CalcKey, label: clearLabel, tone: 'accent_ac' },
            { k: 'NEG' as CalcKey, label: '+/−', tone: 'op' },
            { k: 'PCT' as CalcKey, label: '%', tone: 'op' },
            { k: 'DIV' as CalcKey, label: '÷', tone: 'op' },
            { k: '7' as CalcKey, label: '7', tone: 'num' },
            { k: '8' as CalcKey, label: '8', tone: 'num' },
            { k: '9' as CalcKey, label: '9', tone: 'num' },
            { k: 'MUL' as CalcKey, label: '×', tone: 'op' },
            { k: '4' as CalcKey, label: '4', tone: 'num' },
            { k: '5' as CalcKey, label: '5', tone: 'num' },
            { k: '6' as CalcKey, label: '6', tone: 'num' },
            { k: 'SUB' as CalcKey, label: '−', tone: 'op' },
            { k: '1' as CalcKey, label: '1', tone: 'num' },
            { k: '2' as CalcKey, label: '2', tone: 'num' },
            { k: '3' as CalcKey, label: '3', tone: 'num' },
            { k: 'ADD' as CalcKey, label: '+', tone: 'op' },
            { k: '0' as CalcKey, label: '0', tone: 'num' },
            { k: 'DOT' as CalcKey, label: '.', tone: 'num' },
            { k: 'BKSP' as CalcKey, label: 'BKSP', tone: 'num' },
            { k: 'EQ' as CalcKey, label: '=', tone: 'eq' },
          ].map((btn) => {
            const isOpActive = activeOperator === btn.k;
            const toneClass =
              btn.tone === 'accent_ac'
                ? 'bg-[#3C4A3E] text-[#C4EED0] active:bg-[#4A5C4D]'
                : btn.tone === 'eq'
                ? 'bg-[#A8C7FA] text-[#062E6F] active:bg-[#C2D8FC]'
                : btn.tone === 'op'
                ? isOpActive
                  ? 'bg-[#D3E3FD] text-[#041E49]'
                  : 'bg-[#2C364A] text-[#D3E3FD] active:bg-[#3A4660]'
                : 'bg-[#212228] text-[#E3E2E6] active:bg-[#30323B]';

            return (
              <button
                key={btn.k}
                type="button"
                onClick={press(btn.k)}
                onContextMenu={(e) => e.preventDefault()}
                className={`${
                  compact ? 'h-12 text-lg' : 'aspect-square max-h-[82px] text-[28px]'
                } rounded-full font-normal flex items-center justify-center transition-transform active:scale-95 touch-none select-none ${toneClass}`}
              >
                {btn.k === 'BKSP' ? (
                  <Delete className={compact ? 'w-4 h-4' : 'w-6 h-6'} />
                ) : (
                  btn.label
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Authentic iPhone (iOS) Dark Calculator
  return (
    <div
      className={`w-full ${
        compact ? 'h-full' : 'min-h-[100dvh]'
      } bg-[#000000] text-white flex flex-col justify-end select-none touch-none`}
    >
      <div className="max-w-md w-full mx-auto flex flex-col flex-1 justify-between px-4 pb-6 pb-safe pt-3">
        {unlockedTopBar}

        {/* Display Area */}
        <div className={`text-right px-2 ${compact ? 'pb-3' : 'pb-5'} mt-auto space-y-1 pointer-events-none`}>
          <p className="text-[19px] text-[#8E8E93] font-light min-h-[26px] truncate tabular-nums">
            {expression}
          </p>
          <p
            className={`${displaySizeClass} font-light tracking-tight leading-none text-white tabular-nums break-all`}
          >
            {formatted}
          </p>
        </div>

        {/* iOS 4-Column Circular Keypad */}
        <div className={`grid grid-cols-4 ${compact ? 'gap-2' : 'gap-3 sm:gap-3.5'}`}>
          {[
            { k: 'AC' as CalcKey, label: clearLabel, tone: 'top' },
            { k: 'NEG' as CalcKey, label: '⁺/₋', tone: 'top' },
            { k: 'PCT' as CalcKey, label: '%', tone: 'top' },
            { k: 'DIV' as CalcKey, label: '÷', tone: 'op' },
            { k: '7' as CalcKey, label: '7', tone: 'num' },
            { k: '8' as CalcKey, label: '8', tone: 'num' },
            { k: '9' as CalcKey, label: '9', tone: 'num' },
            { k: 'MUL' as CalcKey, label: '×', tone: 'op' },
            { k: '4' as CalcKey, label: '4', tone: 'num' },
            { k: '5' as CalcKey, label: '5', tone: 'num' },
            { k: '6' as CalcKey, label: '6', tone: 'num' },
            { k: 'SUB' as CalcKey, label: '−', tone: 'op' },
            { k: '1' as CalcKey, label: '1', tone: 'num' },
            { k: '2' as CalcKey, label: '2', tone: 'num' },
            { k: '3' as CalcKey, label: '3', tone: 'num' },
            { k: 'ADD' as CalcKey, label: '+', tone: 'op' },
            { k: '0' as CalcKey, label: '0', tone: 'zero' },
            { k: 'DOT' as CalcKey, label: '.', tone: 'num' },
            { k: 'EQ' as CalcKey, label: '=', tone: 'op' },
          ].map((btn) => {
            const isOpActive = activeOperator === btn.k;
            const toneClass =
              btn.tone === 'top'
                ? 'bg-[#A5A5A5] text-black active:bg-[#D9D9D9]'
                : btn.tone === 'op'
                ? isOpActive
                  ? 'bg-white text-[#FF9F0A]'
                  : 'bg-[#FF9F0A] text-white active:bg-[#FFB94D]'
                : 'bg-[#333333] text-white active:bg-[#5C5C5C]';

            if (btn.tone === 'zero') {
              return (
                <button
                  key={btn.k}
                  type="button"
                  onClick={press(btn.k)}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`col-span-2 ${
                    compact ? 'h-12 text-xl pl-5' : 'h-[76px] sm:h-[82px] text-[32px] pl-7'
                  } rounded-full font-normal flex items-center justify-start transition-transform active:scale-95 touch-none select-none ${toneClass}`}
                >
                  0
                </button>
              );
            }

            return (
              <button
                key={btn.k}
                type="button"
                onClick={press(btn.k)}
                onContextMenu={(e) => e.preventDefault()}
                className={`${
                  compact ? 'h-12 text-lg' : 'aspect-square max-h-[82px] text-[30px]'
                } rounded-full font-normal flex items-center justify-center transition-transform active:scale-95 touch-none select-none ${toneClass}`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface ShatterParticle {
  // Source crop rectangle on offscreen snapshot canvas
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  // Current screen position
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  vRot: number;
  scale: number;
  delay: number;
  life: number;
  maxLife: number;
  sparkle: boolean;
  sparkleColor: string;
}

interface CalculatorShatterCanvasProps {
  theme: CalcTheme;
  displayValue: string;
  expression: string;
  onComplete: () => void;
}

/**
 * Draws the exact calculator visual onto an offscreen canvas, then shatters it into
 * ~180 crisp tumbling shards + subtle luminous dust motes that slowly scatter and dissolve
 * into pure black emptiness.
 */
export function CalculatorShatterCanvas({
  theme,
  displayValue,
  expression,
  onComplete,
}: CalculatorShatterCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    // 1. Render an identical snapshot of the Calculator onto an offscreen canvas
    const offscreen = document.createElement('canvas');
    offscreen.width = canvas.width;
    offscreen.height = canvas.height;
    const octx = offscreen.getContext('2d');
    if (!octx) return;
    octx.scale(dpr, dpr);

    const isAndroid = theme === 'android';
    octx.fillStyle = isAndroid ? '#141418' : '#000000';
    octx.fillRect(0, 0, width, height);

    const padX = Math.max(16, (width - Math.min(width, 448)) / 2 + 16);
    const innerW = width - padX * 2;
    const gap = isAndroid ? 11 : 13;
    const btnSize = Math.min(82, (innerW - gap * 3) / 4);
    const gridH = btnSize * 5 + gap * 4;
    const gridTop = Math.max(180, height - gridH - 28);

    if (isAndroid) {
      octx.fillStyle = '#1E1F25';
      octx.beginPath();
      octx.roundRect(0, 0, width, gridTop - 16, [0, 0, 28, 28]);
      octx.fill();
    }

    // Draw expression & forced result digits
    const formatted = formatCalcDisplay(displayValue);
    octx.textAlign = 'right';
    octx.textBaseline = 'alphabetic';
    if (expression) {
      octx.fillStyle = isAndroid ? '#9FA3B2' : '#8E8E93';
      octx.font = `300 18px "Plus Jakarta Sans", system-ui, sans-serif`;
      octx.fillText(expression, width - padX - 8, gridTop - 88);
    }

    const fontPx = formatted.length > 10 ? 44 : formatted.length > 7 ? 56 : 72;
    octx.fillStyle = isAndroid ? '#F2F2F7' : '#FFFFFF';
    octx.font = `300 ${fontPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
    octx.fillText(formatted, width - padX - 8, gridTop - 26);

    // Draw keypad buttons
    const rows = isAndroid
      ? [
          [
            { l: 'AC', bg: '#3C4A3E', fg: '#C4EED0' },
            { l: '+/−', bg: '#2C364A', fg: '#D3E3FD' },
            { l: '%', bg: '#2C364A', fg: '#D3E3FD' },
            { l: '÷', bg: '#2C364A', fg: '#D3E3FD' },
          ],
          [
            { l: '7', bg: '#212228', fg: '#E3E2E6' },
            { l: '8', bg: '#212228', fg: '#E3E2E6' },
            { l: '9', bg: '#212228', fg: '#E3E2E6' },
            { l: '×', bg: '#2C364A', fg: '#D3E3FD' },
          ],
          [
            { l: '4', bg: '#212228', fg: '#E3E2E6' },
            { l: '5', bg: '#212228', fg: '#E3E2E6' },
            { l: '6', bg: '#212228', fg: '#E3E2E6' },
            { l: '−', bg: '#2C364A', fg: '#D3E3FD' },
          ],
          [
            { l: '1', bg: '#212228', fg: '#E3E2E6' },
            { l: '2', bg: '#212228', fg: '#E3E2E6' },
            { l: '3', bg: '#212228', fg: '#E3E2E6' },
            { l: '+', bg: '#2C364A', fg: '#D3E3FD' },
          ],
          [
            { l: '0', bg: '#212228', fg: '#E3E2E6' },
            { l: '.', bg: '#212228', fg: '#E3E2E6' },
            { l: '⌫', bg: '#212228', fg: '#E3E2E6' },
            { l: '=', bg: '#A8C7FA', fg: '#062E6F' },
          ],
        ]
      : [
          [
            { l: 'AC', bg: '#A5A5A5', fg: '#000000' },
            { l: '+/−', bg: '#A5A5A5', fg: '#000000' },
            { l: '%', bg: '#A5A5A5', fg: '#000000' },
            { l: '÷', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
          [
            { l: '7', bg: '#333333', fg: '#FFFFFF' },
            { l: '8', bg: '#333333', fg: '#FFFFFF' },
            { l: '9', bg: '#333333', fg: '#FFFFFF' },
            { l: '×', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
          [
            { l: '4', bg: '#333333', fg: '#FFFFFF' },
            { l: '5', bg: '#333333', fg: '#FFFFFF' },
            { l: '6', bg: '#333333', fg: '#FFFFFF' },
            { l: '−', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
          [
            { l: '1', bg: '#333333', fg: '#FFFFFF' },
            { l: '2', bg: '#333333', fg: '#FFFFFF' },
            { l: '3', bg: '#333333', fg: '#FFFFFF' },
            { l: '+', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
          [
            { l: '0', bg: '#333333', fg: '#FFFFFF', span: 2 },
            { l: '.', bg: '#333333', fg: '#FFFFFF' },
            { l: '=', bg: '#FF9F0A', fg: '#FFFFFF' },
          ],
        ];

    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    octx.font = `400 28px "Plus Jakarta Sans", system-ui, sans-serif`;

    rows.forEach((row, rIdx) => {
      let colCursor = 0;
      row.forEach((cell) => {
        const span = 'span' in cell && cell.span === 2 ? 2 : 1;
        const bx = padX + colCursor * (btnSize + gap);
        const by = gridTop + rIdx * (btnSize + gap);
        const bw = span === 2 ? btnSize * 2 + gap : btnSize;
        octx.fillStyle = cell.bg;
        octx.beginPath();
        octx.roundRect(bx, by, bw, btnSize, btnSize / 2);
        octx.fill();

        octx.fillStyle = cell.fg;
        const textX = span === 2 ? bx + btnSize * 0.5 : bx + bw / 2;
        octx.fillText(cell.l, textX, by + btnSize / 2 + 1);
        colCursor += span;
      });
    });

    // 2. Slice into ~180 jagged shard tiles starting from bottom & edges inward
    const cols = 12;
    const tileRows = 16;
    const tileW = width / cols;
    const tileH = height / tileRows;
    const particles: ShatterParticle[] = [];

    for (let r = 0; r < tileRows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * tileW;
        const y = r * tileH;
        // Stagger: bottom & outer edges crumble first, then top digits dissolve last
        const nx = Math.abs((c + 0.5) / cols - 0.5) * 2;
        const ny = (r + 0.5) / tileRows;
        const waveDelay = 0.42 + (1 - ny) * 0.85 + (1 - nx) * 0.35 + Math.random() * 0.45;
        const angle = (Math.random() - 0.5) * Math.PI * 1.4 - Math.PI / 2;
        const speed = 28 + Math.random() * 95;
        particles.push({
          sx: x * dpr,
          sy: y * dpr,
          sw: tileW * dpr,
          sh: tileH * dpr,
          x,
          y,
          vx: Math.cos(angle) * speed * (c < cols / 2 ? -0.9 : 0.9) + (Math.random() - 0.5) * 45,
          vy: -20 - Math.random() * 65,
          rotation: 0,
          vRot: (Math.random() - 0.5) * 5.2,
          scale: 1,
          delay: waveDelay,
          life: 0,
          maxLife: 1.45 + Math.random() * 0.85,
          sparkle: Math.random() < 0.32,
          sparkleColor: isAndroid ? '#A8C7FA' : '#FF9F0A',
        });
      }
    }

    // 3. Animate hairline crack tremor -> shard separation -> dust fade into pure black
    let animId = 0;
    const startTs = performance.now();
    let lastTs = startTs;
    let completed = false;

    const frame = (now: number) => {
      const elapsed = (now - startTs) / 1000;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      let aliveCount = 0;

      for (const p of particles) {
        if (elapsed < p.delay) {
          aliveCount += 1;
          // Subtle pre-break shiver
          const tremor =
            elapsed > 0.1 && elapsed < p.delay
              ? Math.sin(elapsed * 42 + p.x) * Math.min(1.6, elapsed * 1.8)
              : 0;
          ctx.drawImage(
            offscreen,
            p.sx,
            p.sy,
            p.sw,
            p.sh,
            p.x + tremor,
            p.y,
            tileW + 0.5,
            tileH + 0.5
          );
          // Faint fracture glint right before detaching
          if (p.delay - elapsed < 0.22) {
            ctx.strokeStyle = 'rgba(255,255,255,0.28)';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(p.x + tremor, p.y, tileW, tileH);
          }
          continue;
        }

        p.life += dt;
        const progress = p.life / p.maxLife;
        if (progress >= 1) continue;

        aliveCount += 1;
        // Gentle levitation then soft gravity drift downward & outward
        p.vy += 175 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vRot * dt;
        p.scale = Math.max(0.12, 1 - progress * 0.85);
        const alpha = Math.max(0, 1 - Math.pow(progress, 1.35));

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x + tileW / 2, p.y + tileH / 2);
        ctx.rotate(p.rotation);
        ctx.scale(p.scale, p.scale);
        ctx.drawImage(
          offscreen,
          p.sx,
          p.sy,
          p.sw,
          p.sh,
          -tileW / 2,
          -tileH / 2,
          tileW,
          tileH
        );

        if (p.sparkle && progress > 0.15 && progress < 0.85) {
          ctx.fillStyle = p.sparkleColor;
          ctx.globalAlpha = alpha * 0.7;
          ctx.beginPath();
          ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (aliveCount === 0 && !completed) {
        completed = true;
        onCompleteRef.current();
        return;
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [theme, displayValue, expression]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block bg-black"
      aria-label="Calculator vanishing effect"
    />
  );
}
