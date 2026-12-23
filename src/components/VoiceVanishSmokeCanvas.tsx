import React, { useEffect, useRef } from 'react';
import type { CalcTheme } from '../server/calcTeleportHub.ts';
import { resolveCalcTheme } from './CalculatorFace.tsx';

interface VoiceVanishSmokeCanvasProps {
  theme: CalcTheme;
  durationSec?: number;
  transparentOverlay?: boolean;
  onComplete: () => void;
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  grow: number;
  alpha: number;
  delay: number;
  life: number;
  tone: number;
  wobblePhase: number;
  wobbleSpeed: number;
}

/**
 * Full-screen volumetric smoke dissolve: draws the calculator snapshot and evaporates it
 * smoothly upward into billowing layered gray/white smoke wisps until pure black.
 */
export function VoiceVanishSmokeCanvas({
  theme,
  durationSec = 2.8,
  transparentOverlay = false,
  onComplete,
}: VoiceVanishSmokeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const parent = canvas.parentElement;
    const width = Math.max(240, parent?.clientWidth || window.innerWidth);
    const height = Math.max(360, parent?.clientHeight || window.innerHeight);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const resolvedTheme = resolveCalcTheme(theme);

    // Build offscreen snapshot of the calculator shell dissolving into smoke
    const snap = document.createElement('canvas');
    snap.width = Math.round(width * dpr);
    snap.height = Math.round(height * dpr);
    const sctx = snap.getContext('2d');
    if (sctx) {
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const isIos = resolvedTheme === 'ios';
      const bg =
        resolvedTheme === 'samsung' || isIos
          ? '#000000'
          : resolvedTheme === 'xiaomi'
          ? '#0A0A0C'
          : resolvedTheme === 'oneplus'
          ? '#0D0E12'
          : '#141418';
      sctx.fillStyle = bg;
      sctx.fillRect(0, 0, width, height);

      const cols = 4;
      const rows = 5;
      const padX = Math.max(12, width * 0.045);
      const gap = Math.max(8, width * 0.025);
      const btnW = (width - padX * 2 - gap * (cols - 1)) / cols;
      const btnH = Math.min(btnW * 0.92, (height * 0.56) / rows);
      const gridH = rows * btnH + (rows - 1) * gap;
      const gridTop = height - gridH - Math.max(20, height * 0.04);

      const opBg = isIos
        ? '#FF9F0A'
        : resolvedTheme === 'samsung'
        ? '#1F1F1F'
        : resolvedTheme === 'oneplus'
        ? '#22252E'
        : '#2C364A';
      const numBg = isIos
        ? '#333333'
        : resolvedTheme === 'samsung'
        ? '#171717'
        : resolvedTheme === 'xiaomi'
        ? '#17171A'
        : '#212228';
      const eqBg = isIos
        ? '#FF9F0A'
        : resolvedTheme === 'samsung'
        ? '#31B76B'
        : resolvedTheme === 'xiaomi'
        ? '#FF6900'
        : resolvedTheme === 'oneplus'
        ? '#FF5E1A'
        : '#A8C7FA';

      const labels = [
        ['AC', '+/−', '%', '÷'],
        ['7', '8', '9', '×'],
        ['4', '5', '6', '−'],
        ['1', '2', '3', '+'],
        ['0', '.', '⌫', '='],
      ];

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = padX + c * (btnW + gap);
          const y = gridTop + r * (btnH + gap);
          const label = labels[r][c];
          const fill =
            label === '=' ? eqBg : c === 3 ? opBg : r === 0 ? opBg : numBg;
          const fg =
            label === '=' && resolvedTheme === 'android'
              ? '#062E6F'
              : resolvedTheme === 'samsung' && r === 0 && c === 0
              ? '#FF6B6B'
              : resolvedTheme === 'samsung' && c === 3
              ? '#31B76B'
              : '#FFFFFF';

          sctx.fillStyle = fill;
          sctx.beginPath();
          const rad = Math.min(btnW, btnH) / 2;
          sctx.roundRect(x, y, btnW, btnH, rad);
          sctx.fill();

          sctx.fillStyle = fg;
          sctx.font = `500 ${Math.round(btnH * 0.36)}px "Plus Jakarta Sans", system-ui, sans-serif`;
          sctx.textAlign = 'center';
          sctx.textBaseline = 'middle';
          sctx.fillText(label, x + btnW / 2, y + btnH / 2 + 1);
        }
      }
    }

    // Generate dense rising volumetric smoke puffs across the entire screen
    const puffs: SmokePuff[] = [];
    const totalPuffs = 115;
    for (let i = 0; i < totalPuffs; i++) {
      const bandY = height * (0.12 + Math.random() * 0.88);
      const startX = Math.random() * width;
      puffs.push({
        x: startX,
        y: bandY,
        vx: (Math.random() - 0.5) * 42,
        vy: -(48 + Math.random() * 92),
        radius: 24 + Math.random() * 44,
        grow: 42 + Math.random() * 76,
        alpha: 0.24 + Math.random() * 0.3,
        delay: Math.random() * 0.42,
        life: 0.55 + Math.random() * 0.45,
        tone: 185 + Math.floor(Math.random() * 60),
        wobblePhase: Math.random() * Math.PI * 2,
        wobbleSpeed: 2.2 + Math.random() * 2.5,
      });
    }

    const totalMs = Math.max(1200, durationSec * 1000);
    const startTs = performance.now();
    let rafId = 0;

    const frame = (now: number) => {
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / totalMs);

      if (transparentOverlay) {
        ctx.clearRect(0, 0, width, height);
        // Smooth dark veil fade near the end so the screen resolves into pure pitch-black void
        if (t > 0.55) {
          const veil = Math.min(1, (t - 0.55) / 0.45);
          ctx.fillStyle = `rgba(0, 0, 0, ${veil.toFixed(3)})`;
          ctx.fillRect(0, 0, width, height);
        }
      } else {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        // Fade and erode the calculator snapshot upward into smoke
        const snapAlpha = Math.max(0, 1 - Math.pow(t / 0.58, 1.35));
        if (snapAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = snapAlpha;
          ctx.filter = `blur(${Math.min(18, t * 28).toFixed(1)}px)`;
          const liftY = -t * height * 0.08;
          ctx.drawImage(snap, 0, liftY, width, height);
          ctx.restore();
        }
      }

      // Render billowing layered smoke puffs
      for (const p of puffs) {
        const localT = (t - p.delay) / p.life;
        if (localT <= 0 || localT >= 1) continue;

        const env = Math.sin(localT * Math.PI);
        const ageSec = localT * durationSec;
        const wobbleX = Math.sin(p.wobblePhase + ageSec * p.wobbleSpeed) * 18;
        const px = p.x + p.vx * ageSec + wobbleX;
        const py = p.y + p.vy * ageSec;
        const r = p.radius + p.grow * localT;
        const a = p.alpha * env * (1 - localT * 0.25);

        const grad = ctx.createRadialGradient(px, py, r * 0.08, px, py, r);
        grad.addColorStop(0, `rgba(${p.tone}, ${p.tone + 3}, ${p.tone + 8}, ${a.toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${p.tone - 22}, ${p.tone - 18}, ${p.tone - 10}, ${(a * 0.58).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(20, 22, 26, 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (t < 1) {
        rafId = requestAnimationFrame(frame);
      } else if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current();
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [durationSec, theme, transparentOverlay]);

  return (
    <canvas
      ref={canvasRef}
      className={`w-full h-full block ${transparentOverlay ? 'bg-transparent pointer-events-none' : 'bg-black'}`}
      aria-label="Calculator dissolving into smoke"
    />
  );
}
