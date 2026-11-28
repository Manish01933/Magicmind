import { useEffect, useRef } from 'react';
import type { DrawingStroke } from '../types/magic.ts';

interface DrawingCanvasMirrorProps {
  strokes: DrawingStroke[];
  height?: number;
}

export function DrawingCanvasMirror({ strokes, height = 220 }: DrawingCanvasMirrorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 320;
    const h = canvas.clientHeight || height;
    canvas.width = width * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#070A12';
    ctx.fillRect(0, 0, width, h);

    // Subtle alignment crosshair grid
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width / 2, h);
    ctx.moveTo(0, h / 2);
    ctx.lineTo(width, h / 2);
    ctx.stroke();

    for (const stroke of strokes) {
      if (stroke.points.length < 1) continue;
      ctx.strokeStyle = stroke.color === '#111827' ? '#F5D061' : stroke.color;
      ctx.lineWidth = Math.max(2, stroke.width);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      stroke.points.forEach((pt, idx) => {
        const x = pt.x * width;
        const y = pt.y * h;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      if (stroke.points.length === 1) {
        const pt = stroke.points[0];
        ctx.arc(pt.x * width, pt.y * h, Math.max(1.5, stroke.width / 2), 0, Math.PI * 2);
      }
      ctx.stroke();
    }
  }, [strokes, height]);

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-amber-500/20 bg-[#070A12]">
      <canvas
        ref={canvasRef}
        style={{ height }}
        className="w-full block"
      />
      {strokes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="text-xs text-slate-500">Waiting for spectator strokes...</span>
        </div>
      )}
    </div>
  );
}
