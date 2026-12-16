import React, { useEffect, useRef } from 'react';
import {
  cardSuitSymbol,
  type CardRank,
  type CardSuit,
} from '../server/deckTeleportHub.ts';

export const BICYCLE_DECK_ART_URL = '/assets/aistudio/_001-100___20__8df7c3e9.jpg';

export function isRedSuit(suit: CardSuit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

/**
 * Authentic Red Bicycle Rider Back Tuck Box Front (cropped directly from user's uploaded artwork)
 * with realistic 3D stacked-deck depth edge underneath.
 */
export function BicycleDeckBox({ className = '' }: { className?: string }) {
  return (
    <div
      className={`relative select-none pointer-events-none ${className}`}
      style={{ aspectRatio: '9 / 14' }}
    >
      {/* Physical 3D deck thickness layers (right & bottom edge of stacked cards) */}
      <div className="absolute inset-0 translate-x-[7px] translate-y-[9px] rounded-[14px] bg-gradient-to-br from-[#d9d5cc] via-[#ece9e1] to-[#bcb7ad] shadow-[0_26px_65px_rgba(0,0,0,0.85)]" />
      <div className="absolute inset-0 translate-x-[4px] translate-y-[5px] rounded-[14px] bg-[#f4f1ea] border border-black/15" />

      {/* Main Tuck Box Front cropped cleanly from left half of uploaded 1280x720 artwork */}
      <div className="relative w-full h-full rounded-[14px] overflow-hidden bg-white shadow-[0_14px_36px_rgba(0,0,0,0.7)] ring-1 ring-white/25">
        <img
          src={BICYCLE_DECK_ART_URL}
          alt="Bicycle Rider Back Playing Cards Deck"
          draggable={false}
          className="absolute max-w-none select-none pointer-events-none"
          style={{
            width: '272.34%',
            height: '109.09%',
            left: '-20.0%',
            top: '-4.85%',
          }}
        />
        {/* Subtle physical linen sheen & edge vignette */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 42%, rgba(0,0,0,0.12) 100%)',
          }}
        />
      </div>
    </div>
  );
}

/**
 * Pristine symmetrical Red Bicycle Rider Back Playing Card Back
 * built directly from the ornate Rider Back half of the user's uploaded artwork
 * (seamlessly mirroring the clean bottom half so no black tuck seal covers the card back).
 */
export function BicycleCardBack({ className = '' }: { className?: string }) {
  const halfImgStyle: React.CSSProperties = {
    width: '272.34%',
    height: '218.18%',
    left: '-154.25%',
    top: '-109.70%',
  };

  return (
    <div
      className={`relative w-full h-full rounded-[14px] overflow-hidden bg-[#FDFCFA] ring-1 ring-black/20 select-none ${className}`}
    >
      {/* Top half: vertically mirrored pristine Rider Back */}
      <div className="absolute inset-x-0 top-0 h-1/2 overflow-hidden">
        <div className="w-full h-full scale-y-[-1] relative overflow-hidden">
          <img
            src={BICYCLE_DECK_ART_URL}
            alt=""
            draggable={false}
            className="absolute max-w-none select-none pointer-events-none"
            style={halfImgStyle}
          />
        </div>
      </div>

      {/* Bottom half: pristine Rider Back */}
      <div className="absolute inset-x-0 bottom-0 h-1/2 overflow-hidden">
        <img
          src={BICYCLE_DECK_ART_URL}
          alt="Bicycle Rider Back Card"
          draggable={false}
          className="absolute max-w-none select-none pointer-events-none"
          style={halfImgStyle}
        />
      </div>

      {/* Subtle air-cushion finish lighting */}
      <div
        className="absolute inset-0 pointer-events-none rounded-[14px]"
        style={{
          background:
            'linear-gradient(130deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,0.08) 100%)',
        }}
      />
    </div>
  );
}

interface PipCoord {
  x: number; // % inside pip grid (0..100)
  y: number; // % inside pip grid (0..100)
  flip?: boolean;
}

const PIP_LAYOUTS: Record<string, PipCoord[]> = {
  '2': [
    { x: 50, y: 14 },
    { x: 50, y: 86, flip: true },
  ],
  '3': [
    { x: 50, y: 14 },
    { x: 50, y: 50 },
    { x: 50, y: 86, flip: true },
  ],
  '4': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '5': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 50, y: 50 },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '6': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 26, y: 50 },
    { x: 74, y: 50 },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '7': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 50, y: 32 },
    { x: 26, y: 50 },
    { x: 74, y: 50 },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '8': [
    { x: 26, y: 15 },
    { x: 74, y: 15 },
    { x: 50, y: 32 },
    { x: 26, y: 50 },
    { x: 74, y: 50 },
    { x: 50, y: 68, flip: true },
    { x: 26, y: 85, flip: true },
    { x: 74, y: 85, flip: true },
  ],
  '9': [
    { x: 26, y: 13 },
    { x: 74, y: 13 },
    { x: 26, y: 37 },
    { x: 74, y: 37 },
    { x: 50, y: 50 },
    { x: 26, y: 63, flip: true },
    { x: 74, y: 63, flip: true },
    { x: 26, y: 87, flip: true },
    { x: 74, y: 87, flip: true },
  ],
  '10': [
    { x: 26, y: 13 },
    { x: 74, y: 13 },
    { x: 50, y: 26 },
    { x: 26, y: 38 },
    { x: 74, y: 38 },
    { x: 26, y: 62, flip: true },
    { x: 74, y: 62, flip: true },
    { x: 50, y: 74, flip: true },
    { x: 26, y: 87, flip: true },
    { x: 74, y: 87, flip: true },
  ],
};

export const GENUINE_LARGE_CARD_WIDTH = 'min(82vw, 50dvh, 330px)';

/**
 * Authentic Bicycle-style Poker Playing Card Face for all 52 cards (A-K x 4 suits).
 */
export function BicycleCardFace({
  rank,
  suit,
  compact = false,
  size,
  className = '',
}: {
  rank: CardRank;
  suit: CardSuit;
  compact?: boolean;
  size?: 'thumb' | 'grid' | 'large';
  className?: string;
}) {
  const mode: 'thumb' | 'grid' | 'large' = size || (compact ? 'thumb' : 'large');
  const isThumb = mode === 'thumb';
  const isGrid = mode === 'grid';
  const red = isRedSuit(suit);
  const ink = red ? '#C8102E' : '#141416';
  const symbol = cardSuitSymbol(suit);
  const isCourt = rank === 'J' || rank === 'Q' || rank === 'K';
  const pips = PIP_LAYOUTS[rank];

  const courtTitle = rank === 'K' ? 'KING' : rank === 'Q' ? 'QUEEN' : 'JACK';

  const cornerPosTL = isThumb ? 'top-1.5 left-1.5' : isGrid ? 'top-2 left-2' : 'top-3 left-3';
  const cornerPosBR = isThumb ? 'bottom-1.5 right-1.5' : isGrid ? 'bottom-2 right-2' : 'bottom-3 right-3';
  const rankFontCls = isThumb
    ? 'text-[13px]'
    : isGrid
    ? rank === '10'
      ? 'text-[16px]'
      : 'text-[18px]'
    : rank === '10'
    ? 'text-[26px]'
    : 'text-[30px]';
  const cornerSuitCls = isThumb ? 'text-[12px] -mt-0.5' : isGrid ? 'text-[15px] -mt-0.5' : 'text-[23px] -mt-0.5';
  const centerInsetCls = isThumb
    ? 'inset-x-3.5 inset-y-4'
    : isGrid
    ? 'inset-x-5 inset-y-6'
    : 'inset-x-9 inset-y-10';

  return (
    <div
      className={`relative w-full h-full rounded-[14px] overflow-hidden bg-[#FCFBF8] ring-1 ring-black/15 select-none ${className}`}
      style={{ color: ink }}
    >
      {/* Top-Left Corner Index */}
      <div className={`absolute ${cornerPosTL} flex flex-col items-center leading-none pointer-events-none`}>
        <span className={`font-serif font-bold tracking-tighter ${rankFontCls}`}>
          {rank}
        </span>
        <span className={cornerSuitCls}>{symbol}</span>
      </div>

      {/* Bottom-Right Rotated Corner Index */}
      <div
        className={`absolute ${cornerPosBR} flex flex-col items-center leading-none rotate-180 pointer-events-none`}
      >
        <span className={`font-serif font-bold tracking-tighter ${rankFontCls}`}>
          {rank}
        </span>
        <span className={cornerSuitCls}>{symbol}</span>
      </div>

      {/* Center Card Artwork */}
      <div className={`absolute ${centerInsetCls} flex items-center justify-center pointer-events-none`}>
        {rank === 'A' ? (
          <div className="flex flex-col items-center justify-center text-center">
            {suit === 'spades' ? (
              <div className="relative flex flex-col items-center">
                <span
                  className={`${
                    isThumb ? 'text-[44px]' : isGrid ? 'text-[72px]' : 'text-[138px]'
                  } leading-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.08)]`}
                >
                  ♠
                </span>
                {mode === 'large' && (
                  <span className="mt-1.5 text-[10px] font-serif tracking-[0.28em] uppercase text-[#141416]/75">
                    BICYCLE · U.S.A.
                  </span>
                )}
              </div>
            ) : (
              <span
                className={`${
                  isThumb ? 'text-[42px]' : isGrid ? 'text-[68px]' : 'text-[128px]'
                } leading-none`}
              >
                {symbol}
              </span>
            )}
          </div>
        ) : isCourt ? (
          <div
            className={`w-full h-full rounded-lg border-2 flex flex-col items-center justify-between ${
              isGrid ? 'py-2 px-1.5' : 'py-3.5 px-2.5'
            } relative overflow-hidden`}
            style={{
              borderColor: red ? 'rgba(200,16,46,0.35)' : 'rgba(20,20,22,0.3)',
              background: red
                ? 'linear-gradient(180deg, rgba(200,16,46,0.06) 0%, rgba(212,163,45,0.08) 50%, rgba(200,16,46,0.06) 100%)'
                : 'linear-gradient(180deg, rgba(20,20,22,0.05) 0%, rgba(212,163,45,0.10) 50%, rgba(20,20,22,0.05) 100%)',
            }}
          >
            <div className="flex items-center justify-between w-full px-1 opacity-85">
              <span className={isThumb ? 'text-[11px]' : isGrid ? 'text-[14px]' : 'text-[24px]'}>
                {symbol}
              </span>
              <span
                className={`${
                  isThumb ? 'text-[7px]' : isGrid ? 'text-[8px]' : 'text-[11px]'
                } font-serif font-semibold tracking-[0.22em] text-[#9A7420]`}
              >
                {courtTitle}
              </span>
              <span className={isThumb ? 'text-[11px]' : isGrid ? 'text-[14px]' : 'text-[24px]'}>
                {symbol}
              </span>
            </div>

            <div className="flex flex-col items-center justify-center my-auto">
              <span
                className={`font-serif font-bold leading-none ${
                  isThumb ? 'text-[30px]' : isGrid ? 'text-[44px]' : 'text-[84px]'
                }`}
              >
                {rank}
              </span>
              <span
                className={`${
                  isThumb ? 'text-[18px]' : isGrid ? 'text-[26px]' : 'text-[48px]'
                } leading-none -mt-1`}
              >
                {symbol}
              </span>
            </div>

            <div className="flex items-center justify-between w-full px-1 rotate-180 opacity-85">
              <span className={isThumb ? 'text-[11px]' : isGrid ? 'text-[14px]' : 'text-[24px]'}>
                {symbol}
              </span>
              <span
                className={`${
                  isThumb ? 'text-[7px]' : isGrid ? 'text-[8px]' : 'text-[11px]'
                } font-serif font-semibold tracking-[0.22em] text-[#9A7420]`}
              >
                {courtTitle}
              </span>
              <span className={isThumb ? 'text-[11px]' : isGrid ? 'text-[14px]' : 'text-[24px]'}>
                {symbol}
              </span>
            </div>
          </div>
        ) : (
          <div className="relative w-full h-full">
            {(pips || []).map((pip, idx) => (
              <span
                key={idx}
                className={`absolute leading-none ${
                  isThumb ? 'text-[13px]' : isGrid ? 'text-[19px]' : 'text-[36px]'
                }`}
                style={{
                  left: `${pip.x}%`,
                  top: `${pip.y}%`,
                  transform: `translate(-50%, -50%)${pip.flip ? ' rotate(180deg)' : ''}`,
                }}
              >
                {symbol}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Air-cushion linen highlight */}
      <div
        className="absolute inset-0 pointer-events-none rounded-[14px]"
        style={{
          background:
            'linear-gradient(135deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0) 40%, rgba(0,0,0,0.04) 100%)',
        }}
      />
    </div>
  );
}

interface CardShard {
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
  sparkleColor: string;
}

interface PlayingCardShatterCanvasProps {
  rank: CardRank;
  suit: CardSuit;
  onComplete: () => void;
}

/**
 * Draws the exact revealed Bicycle Playing Card onto an offscreen canvas centered
 * in the viewport, then fractures and dissolves it into ~160 magical tumbling shards
 * and golden-white dust motes until only pitch-black emptiness remains.
 */
export function PlayingCardShatterCanvas({
  rank,
  suit,
  onComplete,
}: PlayingCardShatterCanvasProps) {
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

    // Match the centered genuine large Bridge/Poker (9:14) card dimensions on screen
    const cardW = Math.min(width * 0.82, height * 0.50, 330);
    const cardH = cardW * (14 / 9);
    const cardX = (width - cardW) / 2;
    const cardY = (height - cardH) / 2;

    // 1. Render sharp playing card onto offscreen canvas
    const offscreen = document.createElement('canvas');
    offscreen.width = Math.round(cardW * dpr);
    offscreen.height = Math.round(cardH * dpr);
    const octx = offscreen.getContext('2d');
    if (!octx) return;
    octx.scale(dpr, dpr);

    const red = isRedSuit(suit);
    const ink = red ? '#C8102E' : '#141416';
    const symbol = cardSuitSymbol(suit);

    // Card stock background
    octx.fillStyle = '#FCFBF8';
    octx.beginPath();
    octx.roundRect(0, 0, cardW, cardH, 14);
    octx.fill();
    octx.strokeStyle = 'rgba(0,0,0,0.16)';
    octx.lineWidth = 1.5;
    octx.stroke();

    // Corner indices
    octx.fillStyle = ink;
    octx.textAlign = 'center';
    octx.textBaseline = 'top';
    const rankFontSize = rank === '10' ? cardW * 0.092 : cardW * 0.105;
    octx.font = `700 ${rankFontSize}px Georgia, serif`;
    octx.fillText(rank, cardW * 0.105, cardH * 0.038);
    octx.font = `400 ${cardW * 0.088}px Georgia, serif`;
    octx.fillText(symbol, cardW * 0.105, cardH * 0.038 + rankFontSize * 0.96);

    octx.save();
    octx.translate(cardW, cardH);
    octx.rotate(Math.PI);
    octx.font = `700 ${rankFontSize}px Georgia, serif`;
    octx.fillText(rank, cardW * 0.105, cardH * 0.038);
    octx.font = `400 ${cardW * 0.088}px Georgia, serif`;
    octx.fillText(symbol, cardW * 0.105, cardH * 0.038 + rankFontSize * 0.96);
    octx.restore();

    // Center artwork
    octx.textAlign = 'center';
    octx.textBaseline = 'middle';
    const isCourt = rank === 'J' || rank === 'Q' || rank === 'K';
    if (rank === 'A') {
      octx.font = `400 ${cardW * 0.42}px Georgia, serif`;
      octx.fillText(symbol, cardW / 2, cardH / 2);
      if (suit === 'spades') {
        octx.fillStyle = 'rgba(20,20,22,0.7)';
        octx.font = `600 ${cardW * 0.035}px Georgia, serif`;
        octx.fillText('BICYCLE · U.S.A.', cardW / 2, cardH * 0.69);
      }
    } else if (isCourt) {
      const bx = cardW * 0.18;
      const by = cardH * 0.14;
      const bw = cardW * 0.64;
      const bh = cardH * 0.72;
      octx.strokeStyle = red ? 'rgba(200,16,46,0.38)' : 'rgba(20,20,22,0.32)';
      octx.lineWidth = 2;
      octx.strokeRect(bx, by, bw, bh);
      octx.fillStyle = ink;
      octx.font = `700 ${cardW * 0.27}px Georgia, serif`;
      octx.fillText(rank, cardW / 2, cardH * 0.43);
      octx.font = `400 ${cardW * 0.17}px Georgia, serif`;
      octx.fillText(symbol, cardW / 2, cardH * 0.61);
    } else {
      const pips = PIP_LAYOUTS[rank] || [];
      const padX = cardW * 0.18;
      const padY = cardH * 0.14;
      const innerW = cardW - padX * 2;
      const innerH = cardH - padY * 2;
      octx.font = `400 ${cardW * 0.135}px Georgia, serif`;
      for (const pip of pips) {
        const px = padX + (pip.x / 100) * innerW;
        const py = padY + (pip.y / 100) * innerH;
        octx.save();
        octx.translate(px, py);
        if (pip.flip) octx.rotate(Math.PI);
        octx.fillText(symbol, 0, 0);
        octx.restore();
      }
    }

    // 2. Slice card into ~160 crisp shards
    const cols = 10;
    const rows = 15;
    const tileW = cardW / cols;
    const tileH = cardH / rows;
    const shards: CardShard[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lx = c * tileW;
        const ly = r * tileH;
        const nx = Math.abs((c + 0.5) / cols - 0.5) * 2;
        const ny = (r + 0.5) / rows;
        const waveDelay = 0.28 + (1 - ny) * 0.72 + (1 - nx) * 0.3 + Math.random() * 0.35;
        const angle = (Math.random() - 0.5) * Math.PI * 1.5 - Math.PI / 2;
        const speed = 35 + Math.random() * 115;

        shards.push({
          sx: lx * dpr,
          sy: ly * dpr,
          sw: tileW * dpr,
          sh: tileH * dpr,
          x: cardX + lx,
          y: cardY + ly,
          vx: Math.cos(angle) * speed * (c < cols / 2 ? -0.95 : 0.95) + (Math.random() - 0.5) * 55,
          vy: -30 - Math.random() * 75,
          rotation: 0,
          vRot: (Math.random() - 0.5) * 6.5,
          scale: 1,
          delay: waveDelay,
          life: 0,
          maxLife: 1.35 + Math.random() * 0.8,
          sparkle: Math.random() < 0.42,
          sparkleColor: Math.random() < 0.5 ? '#FFF3C4' : '#FFFFFF',
        });
      }
    }

    // 3. Animate shimmer fracture -> magic dust crumble -> pure pitch black
    let animId = 0;
    const startTs = performance.now();
    let lastTs = startTs;
    let done = false;

    const frame = (now: number) => {
      const elapsed = (now - startTs) / 1000;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      let alive = 0;
      for (const p of shards) {
        if (elapsed < p.delay) {
          alive += 1;
          const tremor =
            elapsed > 0.08
              ? Math.sin(elapsed * 48 + p.x) * Math.min(2.2, elapsed * 2.4)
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
            ctx.strokeStyle = 'rgba(255, 240, 195, 0.55)';
            ctx.lineWidth = 0.85;
            ctx.strokeRect(p.x + tremor, p.y, tileW, tileH);
          }
          continue;
        }

        p.life += dt;
        const progress = p.life / p.maxLife;
        if (progress >= 1) continue;

        alive += 1;
        p.vy += 155 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.vRot * dt;
        p.scale = Math.max(0.08, 1 - progress * 0.9);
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
        if (p.sparkle && progress > 0.12 && progress < 0.88) {
          ctx.fillStyle = p.sparkleColor;
          ctx.globalAlpha = alpha * 0.85;
          ctx.beginPath();
          ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (alive === 0 && !done) {
        done = true;
        onCompleteRef.current();
        return;
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, [rank, suit]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block bg-black"
      aria-label="Playing card dissolving into particles"
    />
  );
}
