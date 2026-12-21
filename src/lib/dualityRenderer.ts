import {
  resolveOverlayTransform,
  type DualityConfig,
  type DualityFontStyle,
  type DualityPredictionMode,
  type DualityStroke,
} from '../server/dualityHub.ts';

export const DUALITY_FONT_FAMILY: Record<DualityFontStyle, string> = {
  handwriting: '"Caveat", "Bradley Hand", "Segoe Print", "Comic Sans MS", cursive',
  marker: '"Permanent Marker", "Marker Felt", "Impact", sans-serif',
  serif: '"Playfair Display", Georgia, "Times New Roman", serif',
  chalk: '"Kalam", "Chalkboard SE", "Bradley Hand", cursive',
  mono: '"JetBrains Mono", "IBM Plex Mono", ui-monospace, monospace',
};

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

/**
 * Generates deterministic subtle paper grain dots so the demo card looks tactile without allocating offscreen noise every frame.
 */
const PAPER_SPECKS: Array<{ x: number; y: number; r: number; a: number }> = (() => {
  const arr: Array<{ x: number; y: number; r: number; a: number }> = [];
  let s = 133791;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let i = 0; i < 240; i++) {
    arr.push({
      x: rand() - 0.5,
      y: rand() - 0.5,
      r: 0.4 + rand() * 1.1,
      a: 0.025 + rand() * 0.055,
    });
  }
  return arr;
})();

/**
 * Renders the built-in cinematic close-up prediction card scene on canvas.
 * Matches a real pre-recorded magic prediction video: moody wood table, warm overhead light,
 * kraft prediction envelope, and a blank ivory card that slides up & flips face-up before revealStartSec.
 */
export function renderDemoSceneFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  durationSec: number
): { cardCenterX: number; cardCenterY: number; cardWidth: number; cardHeight: number; cardAngleRad: number } {
  const dur = Math.max(1, durationSec);
  const t = Math.max(0, Math.min(dur, timeSec));
  const minDim = Math.min(width, height);

  // Subtle handheld camera breathing motion
  const swayX = Math.sin(t * 0.85) * minDim * 0.008;
  const swayY = Math.cos(t * 0.62) * minDim * 0.006;
  const breathScale = 1 + Math.sin(t * 0.45) * 0.008;

  ctx.save();
  // Rich dark walnut tabletop backdrop
  const bg = ctx.createRadialGradient(
    width * 0.5 + swayX * 0.5,
    height * 0.42 + swayY * 0.5,
    minDim * 0.06,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.82
  );
  bg.addColorStop(0, '#3a2c22');
  bg.addColorStop(0.42, '#221812');
  bg.addColorStop(1, '#0d0907');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle wood grain planks
  ctx.save();
  ctx.translate(width / 2 + swayX * 0.35, height / 2 + swayY * 0.35);
  ctx.scale(breathScale, breathScale);
  ctx.translate(-width / 2, -height / 2);

  ctx.strokeStyle = 'rgba(255, 224, 186, 0.032)';
  ctx.lineWidth = Math.max(1, minDim * 0.002);
  const plankCount = 12;
  for (let i = 0; i <= plankCount; i++) {
    const y = (i / plankCount) * height;
    ctx.beginPath();
    ctx.moveTo(-20, y + Math.sin(i * 1.4) * 6);
    ctx.bezierCurveTo(
      width * 0.33,
      y + Math.cos(i * 0.9) * 8,
      width * 0.66,
      y - Math.sin(i * 1.2) * 8,
      width + 20,
      y
    );
    ctx.stroke();
  }

  // Soft velvet mat shadow ellipse under the envelope/card
  const isLandscape = width > height * 1.1;
  const envW = isLandscape ? minDim * 0.72 : width * 0.74;
  const envH = envW * 0.58;
  const baseCx = width * 0.5 + swayX;
  const baseCy = height * 0.56 + swayY;

  // Kraft prediction envelope resting slightly behind & below the card
  const envSlideOut = easeInOutQuad((t - 1.2) / 1.4);
  ctx.save();
  ctx.translate(baseCx - envSlideOut * minDim * 0.03, baseCy + envH * 0.28 + envSlideOut * minDim * 0.09);
  ctx.rotate((-6 + envSlideOut * -3) * (Math.PI / 180));
  ctx.shadowColor = 'rgba(0,0,0,0.62)';
  ctx.shadowBlur = minDim * 0.055;
  ctx.shadowOffsetY = minDim * 0.025;

  const envGrad = ctx.createLinearGradient(-envW / 2, -envH / 2, envW / 2, envH / 2);
  envGrad.addColorStop(0, '#9a7a52');
  envGrad.addColorStop(0.55, '#7c603e');
  envGrad.addColorStop(1, '#5d452a');
  roundRectPath(ctx, -envW / 2, -envH / 2, envW, envH, minDim * 0.018);
  ctx.fillStyle = envGrad;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  // Envelope top flap triangle seam
  ctx.beginPath();
  ctx.moveTo(-envW * 0.49, -envH * 0.48);
  ctx.lineTo(0, -envH * 0.04);
  ctx.lineTo(envW * 0.49, -envH * 0.48);
  ctx.strokeStyle = 'rgba(42, 28, 14, 0.42)';
  ctx.lineWidth = Math.max(1.2, minDim * 0.0025);
  ctx.stroke();

  // Wax seal detail on envelope
  const sealR = minDim * 0.032;
  ctx.beginPath();
  ctx.arc(0, -envH * 0.05, sealR, 0, Math.PI * 2);
  const sealGrad = ctx.createRadialGradient(-sealR * 0.3, -envH * 0.05 - sealR * 0.3, sealR * 0.1, 0, -envH * 0.05, sealR);
  sealGrad.addColorStop(0, '#b53838');
  sealGrad.addColorStop(1, '#681616');
  ctx.fillStyle = sealGrad;
  ctx.fill();
  ctx.restore();

  // Main blank ivory prediction card that emerges from the envelope & faces camera
  const cardW = isLandscape ? minDim * 0.66 : width * 0.72;
  const cardH = isLandscape ? cardW * 0.56 : cardW * 0.62;
  const liftProgress = easeOutCubic((t - 1.1) / 1.45);
  const flipProgress = easeInOutQuad((t - 2.3) / 1.0); // 0 = card back, 1 = blank ivory face-up
  const flipScaleX = Math.max(0.06, Math.abs(Math.cos(flipProgress * Math.PI)));
  const isFaceUp = flipProgress >= 0.5;

  const cardCx = baseCx + swayX * 0.35;
  const cardCy = baseCy + (1 - liftProgress) * envH * 0.3 - liftProgress * minDim * 0.02 + swayY * 0.25;
  const cardAngleDeg = -3 + Math.sin(t * 0.7) * 0.7 + (1 - liftProgress) * -4;
  const cardAngleRad = (cardAngleDeg * Math.PI) / 180;

  ctx.save();
  ctx.translate(cardCx, cardCy);
  ctx.rotate(cardAngleRad);
  ctx.scale(flipScaleX, 1);

  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = minDim * 0.065;
  ctx.shadowOffsetY = minDim * 0.028;

  const cornerR = minDim * 0.024;
  roundRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, cornerR);

  if (!isFaceUp) {
    // Back of prediction card (deep navy textured linen with subtle brass border)
    const backGrad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
    backGrad.addColorStop(0, '#1e2738');
    backGrad.addColorStop(0.5, '#151c29');
    backGrad.addColorStop(1, '#0f141e');
    ctx.fillStyle = backGrad;
    ctx.fill();

    ctx.shadowColor = 'transparent';
    roundRectPath(
      ctx,
      -cardW * 0.45,
      -cardH * 0.43,
      cardW * 0.9,
      cardH * 0.86,
      cornerR * 0.65
    );
    ctx.strokeStyle = 'rgba(218, 186, 128, 0.45)';
    ctx.lineWidth = Math.max(1.2, minDim * 0.0028);
    ctx.stroke();

    // Subtle label on card back
    ctx.fillStyle = 'rgba(232, 206, 158, 0.72)';
    ctx.font = `500 ${Math.round(minDim * 0.03)}px "Playfair Display", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PREDICTION', 0, 0);
  } else {
    // Front blank ivory cardstock ready for live ink reveal
    const frontGrad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
    frontGrad.addColorStop(0, '#fbf6ec');
    frontGrad.addColorStop(0.55, '#f2e9d8');
    frontGrad.addColorStop(1, '#e6dac3');
    ctx.fillStyle = frontGrad;
    ctx.fill();

    ctx.shadowColor = 'transparent';

    // Hairline vintage border inside the ivory card
    roundRectPath(
      ctx,
      -cardW * 0.46,
      -cardH * 0.43,
      cardW * 0.92,
      cardH * 0.86,
      cornerR * 0.6
    );
    ctx.strokeStyle = 'rgba(110, 92, 68, 0.22)';
    ctx.lineWidth = Math.max(1, minDim * 0.0018);
    ctx.stroke();

    // Paper fiber speckles
    for (let i = 0; i < PAPER_SPECKS.length; i++) {
      const p = PAPER_SPECKS[i];
      ctx.fillStyle = `rgba(92, 74, 52, ${p.a})`;
      ctx.beginPath();
      ctx.arc(p.x * cardW * 0.96, p.y * cardH * 0.94, p.r * (minDim / 500), 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle ruled pen line near bottom of prediction card
    ctx.beginPath();
    ctx.moveTo(-cardW * 0.34, cardH * 0.23);
    ctx.lineTo(cardW * 0.34, cardH * 0.23);
    ctx.strokeStyle = 'rgba(40, 48, 72, 0.14)';
    ctx.lineWidth = Math.max(1, minDim * 0.002);
    ctx.stroke();
  }
  ctx.restore();

  // Warm overhead spotlight vignette
  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    minDim * 0.26,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.46)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // Subtle opening caption during first 2.6s (disappears naturally before reveal)
  if (t < 2.8) {
    const capAlpha = t < 2.1 ? Math.min(1, t / 0.5) : Math.max(0, 1 - (t - 2.1) / 0.7);
    ctx.fillStyle = `rgba(255, 245, 230, ${capAlpha * 0.78})`;
    ctx.font = `400 ${Math.round(minDim * 0.032)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Recorded before we met', width / 2, height * 0.16);
  }

  ctx.restore();
  ctx.restore();

  return { cardCenterX: cardCx, cardCenterY: cardCy, cardWidth: cardW, cardHeight: cardH, cardAngleRad };
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export interface OverlayRenderOptions {
  config: DualityConfig;
  timeSec: number;
  predictionText: string;
  predictionSubtext: string;
  predictionMode: DualityPredictionMode;
  drawingStrokes: DualityStroke[];
  /** Force visible during calibration preview */
  forceVisible?: boolean;
  /** Force 100% progress during calibration preview */
  forceComplete?: boolean;
  /** Show dashed calibration guide rectangle in Settings */
  showGuideBox?: boolean;
  /** Set true when overlaying a transparent canvas using CSS mix-blend-mode over a native hardware <video> */
  skipBlendMode?: boolean;
}

interface TextStampCache {
  key: string;
  canvas: HTMLCanvasElement;
  logicalW: number;
  logicalH: number;
}

let textStampCache: TextStampCache | null = null;

export function clearDualityTextCache(): void {
  textStampCache = null;
}

function createOffscreenCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/**
 * Draws the live prediction text and/or self-drawing strokes seamlessly over the video frame.
 */
export function renderPredictionOverlay(
  ctx: CanvasRenderingContext2D,
  frameWidth: number,
  frameHeight: number,
  opts: OverlayRenderOptions
): void {
  const { config, timeSec, predictionText, predictionSubtext, predictionMode, drawingStrokes } = opts;

  const isWithinWindow =
    timeSec >= config.revealStartSec && timeSec <= config.revealEndSec;
  if (!isWithinWindow && !opts.forceVisible) return;

  const elapsed = Math.max(0, timeSec - config.revealStartSec);
  const drawDur = Math.max(0.25, config.drawDurationSec);
  const rawProgress = opts.forceComplete ? 1 : Math.min(1, elapsed / drawDur);
  const extendsToVideoEnd =
    config.revealEndSec >= (config.videoDurationSec || 0) - 0.1;
  const fadeOut =
    !opts.forceVisible && !extendsToVideoEnd && timeSec > config.revealEndSec - 0.14
      ? Math.max(0, (config.revealEndSec - timeSec) / 0.14)
      : 1;

  const progress =
    config.revealAnimation === 'instant'
      ? 1
      : config.revealAnimation === 'fade'
      ? easeOutCubic(rawProgress)
      : rawProgress;

  const tf = resolveOverlayTransform(config, timeSec);
  const cx = tf.x * frameWidth;
  const cy = tf.y * frameHeight;
  const boxW = config.overlayWidth * frameWidth * tf.scale;
  const boxH = boxW * 0.62;
  const scaleRef = frameHeight / 720;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((tf.rotationDeg * Math.PI) / 180);
  if (config.overlaySkewDeg !== 0) {
    ctx.transform(1, 0, Math.tan((config.overlaySkewDeg * Math.PI) / 180), 1, 0, 0);
  }
  if (tf.scaleX && tf.scaleX !== 1) {
    ctx.scale(tf.scaleX, 1);
  }

  // Optional dashed calibration box in Settings editor
  if (opts.showGuideBox) {
    ctx.save();
    ctx.strokeStyle = 'rgba(26, 115, 232, 0.9)';
    ctx.fillStyle = 'rgba(26, 115, 232, 0.08)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
    ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);
    ctx.setLineDash([]);
    // Corner anchor dots
    const corners = [
      [-boxW / 2, -boxH / 2],
      [boxW / 2, -boxH / 2],
      [-boxW / 2, boxH / 2],
      [boxW / 2, boxH / 2],
    ];
    ctx.fillStyle = '#1A73E8';
    for (const [qx, qy] of corners) {
      ctx.beginPath();
      ctx.arc(qx, qy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const effectiveAlpha =
    config.opacity * fadeOut * (config.revealAnimation === 'fade' ? progress : 1);

  ctx.globalAlpha = Math.max(0, Math.min(1, effectiveAlpha));
  ctx.globalCompositeOperation = opts.skipBlendMode
    ? 'source-over'
    : config.blendMode === 'multiply'
    ? 'multiply'
    : config.blendMode === 'screen'
    ? 'screen'
    : 'source-over';

  const showDrawing =
    (predictionMode === 'drawing' || predictionMode === 'both') && drawingStrokes.length > 0;
  const showText =
    (predictionMode === 'text' || predictionMode === 'both' || !showDrawing) &&
    predictionText.trim().length > 0;

  // Render self-drawing strokes first (if mode is drawing or both)
  if (showDrawing) {
    const totalSegments = drawingStrokes.reduce(
      (sum, st) => sum + Math.max(1, st.points.length - 1),
      0
    );
    const maxSegments =
      config.revealAnimation === 'write'
        ? Math.max(0, Math.floor(totalSegments * progress))
        : totalSegments;

    let drawn = 0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const drawYOffset = showText ? -boxH * 0.14 : 0;
    const drawScaleH = showText ? boxH * 0.68 : boxH * 0.9;

    for (const stroke of drawingStrokes) {
      if (drawn >= maxSegments) break;
      const pts = stroke.points;
      if (pts.length === 0) continue;
      ctx.strokeStyle = stroke.color || config.inkColor;
      ctx.lineWidth = Math.max(1.5, (stroke.width ?? 4.5) * scaleRef * 1.15);
      ctx.beginPath();
      const firstX = (pts[0].x - 0.5) * boxW * 0.92;
      const firstY = (pts[0].y - 0.5) * drawScaleH + drawYOffset;
      ctx.moveTo(firstX, firstY);
      if (pts.length === 1) {
        ctx.lineTo(firstX + 0.5, firstY + 0.5);
        drawn += 1;
      } else {
        for (let i = 1; i < pts.length; i++) {
          if (drawn >= maxSegments) break;
          ctx.lineTo(
            (pts[i].x - 0.5) * boxW * 0.92,
            (pts[i].y - 0.5) * drawScaleH + drawYOffset
          );
          drawn += 1;
        }
      }
      ctx.stroke();
    }
  }

  // Render prediction text via cached offscreen stamp (1 GPU blit per frame, zero CPU blur stutter!)
  if (showText) {
    const text = predictionText.trim();
    const header = (config.headerLabel || '').trim();
    const subtext = config.secondaryTextEnabled ? predictionSubtext.trim() : '';
    const fontFamily = DUALITY_FONT_FAMILY[config.fontStyle];
    const isMarker = config.fontStyle === 'marker';
    const isOrganicHand =
      config.fontStyle === 'handwriting' || config.fontStyle === 'chalk' || isMarker;
    const weight =
      isMarker || config.fontStyle === 'handwriting' ? '700' : '600';

    const baseBoxW = config.overlayWidth * frameWidth;
    const baseBoxH = baseBoxW * 0.62;
    const padX = Math.max(16, baseBoxW * 0.14);
    const padY = Math.max(16, baseBoxH * 0.2);
    const stampLogicalW = baseBoxW + padX * 2;
    const stampLogicalH = baseBoxH + padY * 2;
    const stampKey = [
      text,
      header,
      subtext,
      config.fontStyle,
      config.inkColor,
      config.fontSize,
      config.blurPx,
      Math.round(baseBoxW),
      Math.round(frameHeight),
      showDrawing ? '1' : '0',
    ].join('|');

    // Rebuild the offscreen text stamp ONLY when text/style/size changes (not every video frame!)
    if (!textStampCache || textStampCache.key !== stampKey) {
      const supersample = 1.5;
      const offCanvas = createOffscreenCanvas(
        stampLogicalW * supersample,
        stampLogicalH * supersample
      );
      if (offCanvas) {
        const octx = offCanvas.getContext('2d');
        if (octx) {
          octx.scale(supersample, supersample);
          octx.translate(stampLogicalW / 2, stampLogicalH / 2);
          if (config.blurPx > 0 && 'filter' in octx) {
            octx.filter = `blur(${(config.blurPx * Math.max(0.55, scaleRef)).toFixed(2)}px)`;
          }

          const splitHeaderLines = (raw: string): string[] => {
            if (!raw) return [];
            const upper = isMarker ? raw.toUpperCase() : raw;
            const words = upper.split(/\s+/).filter(Boolean);
            if (words.length <= 2 || upper.length <= 13) return [upper];
            if (words.length === 4 && words[3].length <= 8) {
              return [`${words[0]} ${words[1]} ${words[2]}`, words[3]];
            }
            const mid = Math.ceil(words.length / 2);
            return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
          };
          const headerLines = showDrawing ? [] : splitHeaderLines(header);

          const isHandFont = config.fontStyle === 'handwriting' || config.fontStyle === 'chalk';
          const maxW = baseBoxW * 0.92;
          let numPx = Math.max(20, config.fontSize * scaleRef);
          if (showDrawing) numPx *= 0.66;
          if (headerLines.length > 0) {
            numPx = Math.min(numPx, baseBoxH * (isHandFont ? 0.72 : 0.62));
          }

          octx.font = `${weight} ${numPx}px ${fontFamily}`;
          const measuredNum = octx.measureText(text).width;
          if (measuredNum > maxW && measuredNum > 0) {
            numPx = Math.max(14, numPx * (maxW / measuredNum));
          }

          let headerPx = 0;
          if (headerLines.length > 0) {
            headerPx = Math.max(
              11,
              Math.min(numPx * (isHandFont ? 0.4 : 0.36), baseBoxH * (isHandFont ? 0.25 : 0.21))
            );
            for (const hl of headerLines) {
              octx.font = `${weight} ${headerPx}px ${fontFamily}`;
              const hw = octx.measureText(hl).width;
              if (hw > maxW && hw > 0) {
                headerPx = Math.max(9.5, headerPx * (maxW / hw));
              }
            }
          }

          const charSeed = (idx: number, ch: string, salt: number) => {
            const code = ch.charCodeAt(0) || 1;
            const n = Math.sin((idx + 1) * 12.9898 + code * 78.233 + salt * 37.719) * 43758.5453;
            return n - Math.floor(n);
          };

          const drawStampLine = (
            line: string,
            baseY: number,
            linePx: number,
            alphaMul: number,
            seedSalt: number
          ) => {
            octx.font = `${weight} ${linePx}px ${fontFamily}`;
            octx.fillStyle = config.inkColor;
            octx.textBaseline = 'middle';

            if (!isOrganicHand) {
              octx.textAlign = 'center';
              octx.globalAlpha = alphaMul;
              octx.fillText(line, 0, baseY);
              return;
            }

            const jitterScale = isMarker ? 0.5 : 1.0;
            const chars = Array.from(line);
            const widths = chars.map((ch, i) => {
              const w = octx.measureText(ch).width;
              const gap = (charSeed(i, ch, 1 + seedSalt) - 0.5) * linePx * (isMarker ? 0.035 : 0.04);
              return Math.max(linePx * 0.14, w + gap);
            });
            const totalW = widths.reduce((a, b) => a + b, 0);
            let cursorX = -totalW / 2;

            octx.textAlign = 'center';
            for (let i = 0; i < chars.length; i++) {
              const ch = chars[i];
              const cw = widths[i];
              const gx = cursorX + cw / 2;
              cursorX += cw;
              if (ch === ' ') continue;

              const jy = (charSeed(i, ch, 2 + seedSalt) - 0.5) * linePx * 0.075 * jitterScale;
              const jRot =
                ((charSeed(i, ch, 3 + seedSalt) - 0.5) * 7.5 - 1.5) *
                jitterScale *
                (Math.PI / 180);
              const jScale = 1 + (charSeed(i, ch, 4 + seedSalt) - 0.5) * (isMarker ? 0.07 : 0.12);
              const jAlpha = (isMarker ? 0.91 : 0.88) + charSeed(i, ch, 5 + seedSalt) * 0.09;

              octx.save();
              octx.translate(gx, baseY + jy);
              octx.rotate(jRot);
              octx.scale(jScale, jScale);
              octx.globalAlpha = Math.max(0, Math.min(1, alphaMul * jAlpha));
              octx.fillText(ch, 0, 0);
              octx.globalAlpha = Math.max(
                0,
                Math.min(1, alphaMul * jAlpha * (isMarker ? 0.34 : 0.28))
              );
              octx.fillText(
                ch,
                (isMarker ? 0.8 : 0.55) * scaleRef,
                (isMarker ? 0.55 : 0.35) * scaleRef
              );
              if (isMarker) {
                octx.globalAlpha = Math.max(0, Math.min(1, alphaMul * jAlpha * 0.16));
                octx.fillText(ch, -0.55 * scaleRef, 0.2 * scaleRef);
              }
              octx.restore();
            }
          };

          if (showDrawing) {
            drawStampLine(text, baseBoxH * 0.34, numPx, 1, 0);
          } else if (headerLines.length > 0) {
            const headerLineGap = headerPx * 1.12;
            const totalHeaderH = headerLines.length * headerLineGap;
            const gapToNumber = Math.max(headerPx * 0.38, numPx * 0.16);
            const subH = subtext ? numPx * 0.48 : 0;
            const blockH = totalHeaderH + gapToNumber + numPx * 0.85 + subH;
            let yCursor = -blockH / 2 + headerLineGap / 2;

            headerLines.forEach((hl, idx) => {
              drawStampLine(hl, yCursor, headerPx, 0.96, 17 + idx * 13);
              yCursor += headerLineGap;
            });

            const numCenterY = yCursor - headerLineGap / 2 + gapToNumber + numPx * 0.42;
            drawStampLine(text, numCenterY, numPx, 1, 0);

            if (subtext) {
              drawStampLine(
                subtext,
                numCenterY + numPx * 0.72,
                Math.max(11, numPx * 0.42),
                0.88,
                53
              );
            }
          } else {
            const textY = subtext ? -numPx * 0.24 : 0;
            drawStampLine(text, textY, numPx, 1, 0);
            if (subtext) {
              drawStampLine(subtext, textY + numPx * 0.82, Math.max(12, numPx * 0.48), 0.88, 53);
            }
          }

          textStampCache = {
            key: stampKey,
            canvas: offCanvas,
            logicalW: stampLogicalW,
            logicalH: stampLogicalH,
          };
        }
      }
    }

    if (textStampCache && textStampCache.key === stampKey) {
      const drawW = textStampCache.logicalW * tf.scale;
      const drawH = textStampCache.logicalH * tf.scale;
      ctx.save();
      if (config.revealAnimation === 'write' && progress < 1) {
        const slant = boxH * 0.22;
        const edgeX = -boxW * 0.55 + boxW * (0.04 + progress * 1.14);
        ctx.beginPath();
        ctx.moveTo(-boxW * 0.65, -boxH * 0.75);
        ctx.lineTo(edgeX + slant * 0.5, -boxH * 0.75);
        ctx.lineTo(edgeX - slant * 0.5, boxH * 0.75);
        ctx.lineTo(-boxW * 0.65, boxH * 0.75);
        ctx.closePath();
        ctx.clip();
      }
      ctx.drawImage(textStampCache.canvas, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }
  }

  ctx.restore();
}
