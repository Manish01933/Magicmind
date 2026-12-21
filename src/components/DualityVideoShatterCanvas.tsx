import React, { useEffect, useRef } from 'react';
import { createRisingSmokeSystem } from './SmokeEffectEngine.ts';

interface VideoShatterShard {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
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
}

interface DualityVideoShatterCanvasProps {
  /** Pre-captured composite frame (video + handwritten prediction). Falls back cleanly if null. */
  snapshotCanvas: HTMLCanvasElement | null;
  /** Prediction text shown in fallback card if video snapshot could not be read */
  fallbackText?: string;
  headerLabel?: string;
  onComplete: () => void;
}

/**
 * Shatters the final video frame into ~180 tumbling glass-like pieces with rising smoke
 * and fine luminous motes, dissolving completely to pure black.
 */
export function DualityVideoShatterCanvas({
  snapshotCanvas,
  fallbackText = '',
  headerLabel = 'THIS IS YOUR NUMBER',
  onComplete,
}: DualityVideoShatterCanvasProps) {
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

    // Prepare crisp offscreen snapshot sized to the viewport
    const offscreen = document.createElement('canvas');
    offscreen.width = canvas.width;
    offscreen.height = canvas.height;
    const octx = offscreen.getContext('2d');
    if (!octx) return;

    let drewSnapshot = false;
    if (snapshotCanvas && snapshotCanvas.width > 0 && snapshotCanvas.height > 0) {
      try {
        octx.fillStyle = '#000000';
        octx.fillRect(0, 0, offscreen.width, offscreen.height);
        const sAspect = snapshotCanvas.width / snapshotCanvas.height;
        const dAspect = offscreen.width / offscreen.height;
        let dw = offscreen.width;
        let dh = offscreen.height;
        let dx = 0;
        let dy = 0;
        if (sAspect > dAspect) {
          dh = offscreen.height;
          dw = dh * sAspect;
          dx = (offscreen.width - dw) / 2;
        } else {
          dw = offscreen.width;
          dh = dw / sAspect;
          dy = (offscreen.height - dh) / 2;
        }
        octx.drawImage(snapshotCanvas, dx, dy, dw, dh);
        drewSnapshot = true;
      } catch {
        drewSnapshot = false;
      }
    }

    if (!drewSnapshot) {
      octx.scale(dpr, dpr);
      const grad = octx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        40,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, '#2a2622');
      grad.addColorStop(0.55, '#121215');
      grad.addColorStop(1, '#000000');
      octx.fillStyle = grad;
      octx.fillRect(0, 0, width, height);

      if (fallbackText) {
        const cardW = Math.min(width * 0.72, 290);
        const cardH = cardW * 0.85;
        const cx = width / 2;
        const cy = height / 2;
        octx.fillStyle = '#ece6dc';
        octx.beginPath();
        octx.roundRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 10);
        octx.fill();

        octx.fillStyle = '#1b2b52';
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        if (headerLabel) {
          octx.font = `700 ${Math.round(cardW * 0.085)}px "Caveat", cursive, sans-serif`;
          octx.fillText(headerLabel, cx, cy - cardH * 0.2);
        }
        octx.font = `700 ${Math.round(cardW * 0.34)}px "Caveat", cursive, sans-serif`;
        octx.fillText(fallbackText, cx, cy + cardH * 0.12);
      }
    }

    // Slice into ~192 crisp tumbling shards starting from bottom & edges inward
    const cols = 12;
    const tileRows = 16;
    const tileW = width / cols;
    const tileH = height / tileRows;
    const shards: VideoShatterShard[] = [];

    for (let r = 0; r < tileRows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * tileW;
        const y = r * tileH;
        const nx = Math.abs((c + 0.5) / cols - 0.5) * 2;
        const ny = (r + 0.5) / tileRows;
        const distFromCenter = Math.hypot((c + 0.5) / cols - 0.5, (r + 0.5) / tileRows - 0.5);
        const waveDelay = 0.28 + distFromCenter * 0.7 + (1 - ny) * 0.35 + (1 - nx) * 0.15 + Math.random() * 0.35;
        const angle = (Math.random() - 0.5) * Math.PI * 1.6 - Math.PI / 2;
        const speed = 42 + Math.random() * 145;
        shards.push({
          sx: x * dpr,
          sy: y * dpr,
          sw: tileW * dpr,
          sh: tileH * dpr,
          x,
          y,
          vx:
            Math.cos(angle) * speed * (c < cols / 2 ? -0.95 : 0.95) +
            (Math.random() - 0.5) * 75,
          vy: -35 - Math.random() * 105,
          rotation: 0,
          vRot: (Math.random() - 0.5) * 6.4,
          scale: 1,
          delay: waveDelay,
          life: 0,
          maxLife: 1.35 + Math.random() * 0.8,
          sparkle: Math.random() < 0.38,
        });
      }
    }

    const smoke = createRisingSmokeSystem(width, height);

    let animId = 0;
    const startTs = performance.now();
    let lastTs = startTs;
    let completed = false;

    const frame = (now: number) => {
      const elapsed = (now - startTs) / 1000;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      smoke.step(dt, elapsed);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      smoke.renderBack(ctx, elapsed);

      let aliveCount = 0;
      for (const p of shards) {
        if (elapsed < p.delay) {
          aliveCount += 1;
          const tremor =
            elapsed > 0.06 && elapsed < p.delay
              ? Math.sin(elapsed * 48 + p.x * 0.1) * Math.min(2.2, elapsed * 2.4)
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
          if (p.delay - elapsed < 0.24) {
            ctx.strokeStyle = 'rgba(255,255,255,0.42)';
            ctx.lineWidth = 0.85;
            ctx.strokeRect(p.x + tremor, p.y, tileW, tileH);
          }
          continue;
        }

        p.life += dt;
        const progress = p.life / p.maxLife;
        if (progress >= 1) continue;

        aliveCount += 1;
        p.vy += 210 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vRot * dt;
        p.scale = Math.max(0.08, 1 - progress * 0.88);
        const alpha = Math.max(0, 1 - Math.pow(progress, 1.3));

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
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 0.6;
        ctx.strokeRect(-tileW / 2, -tileH / 2, tileW, tileH);

        if (p.sparkle && progress > 0.12 && progress < 0.85) {
          ctx.fillStyle = '#e6f0ff';
          ctx.globalAlpha = alpha * 0.8;
          ctx.beginPath();
          ctx.arc(0, 0, 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      smoke.renderFront(ctx, elapsed);

      if (aliveCount === 0 && smoke.isComplete(elapsed) && !completed) {
        completed = true;
        onCompleteRef.current();
        return;
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [snapshotCanvas, fallbackText, headerLabel]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block bg-black"
      aria-label="Video vanishing effect"
    />
  );
}
