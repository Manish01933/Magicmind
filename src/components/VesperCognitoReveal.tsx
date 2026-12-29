import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Camera, Eye, RefreshCw } from 'lucide-react';
import {
  FULL_VESPER_DECK,
  parseCardCode,
  type VesperCardInfo,
} from '../lib/vesperData.ts';
import { loadCachedPeek } from '../lib/vesperStore.ts';
import type { VesperPeekEntry } from '../server/vesperHub.ts';

interface VesperCognitoRevealProps {
  onBack?: () => void;
}

// Compute 13-16 anchor positions forming the rank + suit shape in normalized [0.12..0.88] space
function sampleGlyphPoints(rank: string, suitSymbol: string): Array<{ x: number; y: number }> {
  const off = document.createElement('canvas');
  off.width = 240;
  off.height = 180;
  const ctx = off.getContext('2d');
  if (!ctx) return [];

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, off.width, off.height);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${rank.length > 1 ? 82 : 98}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(`${rank}${suitSymbol}`, 120, 92);

  const img = ctx.getImageData(0, 0, off.width, off.height).data;
  const candidates: Array<{ x: number; y: number }> = [];
  for (let y = 10; y < off.height - 10; y += 8) {
    for (let x = 10; x < off.width - 10; x += 8) {
      const idx = (y * off.width + x) * 4;
      if (img[idx] > 180) {
        candidates.push({
          x: 0.08 + (x / off.width) * 0.84,
          y: 0.14 + (y / off.height) * 0.72,
        });
      }
    }
  }

  // Greedily pick ~13 well-spaced points so the silhouette is unmistakable
  const chosen: Array<{ x: number; y: number }> = [];
  let minSpacing = 0.12;
  for (let pass = 0; pass < 4 && chosen.length < 13; pass++) {
    for (const pt of candidates) {
      if (chosen.length >= 13) break;
      const farEnough = chosen.every(
        (c) => Math.hypot(c.x - pt.x, c.y - pt.y) >= minSpacing
      );
      if (farEnough) chosen.push(pt);
    }
    minSpacing *= 0.8;
  }
  return chosen;
}

interface PlacedCard {
  x: number;
  y: number;
  rot: number;
  faceUp: boolean;
  card?: VesperCardInfo;
}

export function VesperCognitoReveal({ onBack }: VesperCognitoRevealProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [targetCode, setTargetCode] = useState<string>(() => {
    const cached = loadCachedPeek();
    if (cached?.cardCode) return cached.cardCode;
    return parseCardCode(cached?.topItem || 'AS').code;
  });
  const [revealGlow, setRevealGlow] = useState(false);
  const [flash, setFlash] = useState(false);
  const [seed, setSeed] = useState(1);

  useEffect(() => {
    document.title = 'Photos';
    fetch('/api/vesper/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { activePeek?: VesperPeekEntry | null } | null) => {
        if (d?.activePeek?.cardCode) {
          setTargetCode(d.activePeek.cardCode);
        } else if (d?.activePeek?.topItem) {
          setTargetCode(parseCardCode(d.activePeek.topItem).code);
        }
      })
      .catch(() => {});
  }, []);

  const targetCard = useMemo(() => parseCardCode(targetCode), [targetCode]);

  // Draw photorealistic scattered deck of 52 cards (39 face-down, 13 face-up forming the thought-of card!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = Math.min(window.innerWidth || 420, 960);
    const h = Math.min(window.innerHeight - 130, 680);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Rich dark wooden/felt surface background
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, '#2C231C');
    bgGrad.addColorStop(0.65, '#1D1712');
    bgGrad.addColorStop(1, '#120E0B');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle wood grain lines
    ctx.strokeStyle = 'rgba(255,255,255,0.025)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 9) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + Math.sin(y * 0.05) * 4);
      ctx.stroke();
    }

    // 13 face-up cards forming the shape of targetCard (guaranteed NOT to include targetCard itself!)
    const otherCards = FULL_VESPER_DECK.filter((c) => c.code !== targetCard.code);
    const rng = (i: number) => {
      const v = Math.sin((i + 1) * 91.345 + seed * 17.7) * 43758.5453;
      return v - Math.floor(v);
    };
    const shuffledOthers = [...otherCards].sort((a, b) => {
      const ia = otherCards.indexOf(a);
      const ib = otherCards.indexOf(b);
      return rng(ia) - rng(ib);
    });

    const glyphPts = sampleGlyphPoints(targetCard.rank, targetCard.symbol);
    const faceUpCards: PlacedCard[] = glyphPts.map((pt, i) => ({
      x: pt.x * w,
      y: pt.y * h,
      rot: (rng(i + 50) - 0.5) * 0.35,
      faceUp: true,
      card: shuffledOthers[i % shuffledOthers.length],
    }));

    // 39 face-down cards scattered organically underneath
    const faceDownCards: PlacedCard[] = Array.from({ length: 39 }, (_, i) => ({
      x: (0.06 + rng(i + 200) * 0.88) * w,
      y: (0.09 + rng(i + 300) * 0.82) * h,
      rot: (rng(i + 400) - 0.5) * 2.8,
      faceUp: false,
    }));

    const cw = Math.max(32, Math.min(54, w * 0.095));
    const ch = cw * 1.4;

    const drawRoundRect = (x: number, y: number, rw: number, rh: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + rw, y, x + rw, y + rh, r);
      ctx.arcTo(x + rw, y + rh, x, y + rh, r);
      ctx.arcTo(x, y + rh, x, y, r);
      ctx.arcTo(x, y, x + rw, y, r);
      ctx.closePath();
    };

    const drawCard = (p: PlacedCard) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);

      // Soft table drop shadow
      ctx.shadowColor = 'rgba(0,0,0,0.58)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 5;

      if (!p.faceUp) {
        ctx.globalAlpha = revealGlow ? 0.25 : 1;
        drawRoundRect(-cw / 2, -ch / 2, cw, ch, 4);
        ctx.fillStyle = '#F8FAFC';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        drawRoundRect(-cw / 2 + 2.5, -ch / 2 + 2.5, cw - 5, ch - 5, 2.5);
        ctx.fillStyle = '#7F1D1D';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else if (p.card) {
        drawRoundRect(-cw / 2, -ch / 2, cw, ch, 4);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();

        if (revealGlow) {
          ctx.shadowColor = '#FACC15';
          ctx.shadowBlur = 18;
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
        ctx.shadowColor = 'transparent';

        ctx.fillStyle = p.card.color;
        ctx.font = `700 ${Math.round(cw * 0.31)}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(p.card.rank, -cw / 2 + 4, -ch / 2 + 3);
        ctx.font = `${Math.round(cw * 0.28)}px system-ui, sans-serif`;
        ctx.fillText(p.card.symbol, -cw / 2 + 4, -ch / 2 + 3 + cw * 0.29);

        ctx.font = `${Math.round(cw * 0.56)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.card.symbol, 0, 2);
      }

      ctx.restore();
    };

    // Draw face-down first so all 13 face-up cards stay completely legible on top
    faceDownCards.forEach(drawCard);
    faceUpCards.forEach(drawCard);

    // Subtle glowing silhouette when magician taps "Reveal Pattern"
    if (revealGlow) {
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#FACC15';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(Math.min(w, h) * 0.52)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(`${targetCard.rank}${targetCard.symbol}`, w / 2, h / 2);
      ctx.restore();
    }

    ctx.restore();
  }, [targetCard, revealGlow, seed]);

  const handleShutterFlash = () => {
    setFlash(true);
    setRevealGlow(false);
    setSeed((s) => s + 1);
    setTimeout(() => setFlash(false), 220);
  };

  return (
    <div className="min-h-[100dvh] bg-[#0C0A09] text-white flex flex-col justify-between">
      {flash && (
        <div className="fixed inset-0 bg-white z-50 pointer-events-none transition-opacity" />
      )}

      <header className="px-4 py-3 flex items-center justify-between border-b border-stone-800/80">
        <button
          type="button"
          onClick={() => {
            if (onBack) onBack();
            else {
              window.history.pushState({}, '', '/vesper');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }
          }}
          className="inline-flex items-center gap-1.5 text-xs text-stone-300 hover:text-white px-2.5 py-2 rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <span className="text-xs font-medium text-stone-400">
          13 face-up · 39 face-down
        </span>

        <select
          value={targetCard.code}
          onChange={(e) => {
            setTargetCode(e.target.value);
            setRevealGlow(false);
          }}
          aria-label="Target card"
          className="bg-stone-900 border border-stone-700 rounded-lg text-xs text-white px-2.5 py-1.5 outline-none"
        >
          {FULL_VESPER_DECK.map((c) => (
            <option key={c.code} value={c.code}>
              {c.rank}{c.symbol}
            </option>
          ))}
        </select>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-3">
        <canvas
          ref={canvasRef}
          onClick={() => setRevealGlow((v) => !v)}
          className="rounded-2xl shadow-2xl cursor-pointer max-w-full"
        />
      </main>

      <footer className="px-4 py-3.5 border-t border-stone-800/80 flex items-center justify-center gap-2.5 flex-wrap">
        <button
          type="button"
          onClick={handleShutterFlash}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-medium text-white"
        >
          <Camera className="w-4 h-4" />
          Capture Photo
        </button>
        <button
          type="button"
          onClick={() => setSeed((s) => s + 1)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-medium text-white"
        >
          <RefreshCw className="w-4 h-4" />
          Rescatter
        </button>
        <button
          type="button"
          onClick={() => setRevealGlow((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold transition ${
            revealGlow
              ? 'bg-amber-400 text-slate-950'
              : 'bg-white text-slate-950 hover:bg-stone-100'
          }`}
        >
          <Eye className="w-4 h-4" />
          {revealGlow ? 'Hide Pattern' : 'Reveal Pattern'}
        </button>
      </footer>
    </div>
  );
}
