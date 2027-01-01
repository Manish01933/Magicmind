import type {
  InkPaperConfig,
  InkPaperContent,
  InkPaperFontStyle,
  InkPaperStroke,
} from '../server/inkPaperHub.ts';

export const INKPAPER_FONT_FAMILY: Record<InkPaperFontStyle, string> = {
  handwriting: '"Caveat", "Bradley Hand", "Segoe Print", cursive',
  marker: '"Permanent Marker", "Marker Felt", sans-serif',
  chalk: '"Kalam", "Chalkboard SE", "Bradley Hand", cursive',
  serif: '"Playfair Display", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

function charSeed(idx: number, ch: string, salt: number): number {
  const code = ch.charCodeAt(0) || 1;
  const n = Math.sin((idx + 1) * 12.9898 + code * 78.233 + salt * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load paper photo'));
    img.src = src;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  raw: string,
  maxWidth: number
): string[] {
  const paragraphs = raw.replace(/\r/g, '').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

function drawHandwrittenLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  baseY: number,
  fontPx: number,
  weight: string,
  fontFamily: string,
  inkColor: string,
  isOrganic: boolean,
  isMarker: boolean,
  seedSalt: number,
  scaleRef: number
): void {
  if (!line.trim()) return;
  ctx.font = `${weight} ${fontPx}px ${fontFamily}`;
  ctx.fillStyle = inkColor;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  if (!isOrganic) {
    ctx.fillText(line, 0, baseY);
    return;
  }

  const jitterScale = isMarker ? 0.5 : 1.0;
  const chars = Array.from(line);
  const widths = chars.map((ch, i) => {
    const w = ctx.measureText(ch).width;
    const gap = (charSeed(i, ch, 1 + seedSalt) - 0.5) * fontPx * (isMarker ? 0.03 : 0.038);
    return Math.max(fontPx * 0.14, w + gap);
  });
  const totalW = widths.reduce((sum, w) => sum + w, 0);
  let cursorX = -totalW / 2;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cw = widths[i];
    const gx = cursorX + cw / 2;
    cursorX += cw;
    if (ch === ' ') continue;

    const jy = (charSeed(i, ch, 2 + seedSalt) - 0.5) * fontPx * 0.068 * jitterScale;
    const jRot =
      ((charSeed(i, ch, 3 + seedSalt) - 0.5) * 6.5 - 1.2) *
      jitterScale *
      (Math.PI / 180);
    const jScale = 1 + (charSeed(i, ch, 4 + seedSalt) - 0.5) * (isMarker ? 0.06 : 0.11);
    const jAlpha = (isMarker ? 0.92 : 0.88) + charSeed(i, ch, 5 + seedSalt) * 0.1;

    ctx.save();
    ctx.translate(gx, baseY + jy);
    ctx.rotate(jRot);
    ctx.scale(jScale, jScale);
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = Math.max(0, Math.min(1, prevAlpha * jAlpha));
    ctx.fillText(ch, 0, 0);
    // Subtle real-ink fiber double pass
    ctx.globalAlpha = Math.max(0, Math.min(1, prevAlpha * jAlpha * (isMarker ? 0.3 : 0.24)));
    ctx.fillText(
      ch,
      (isMarker ? 0.7 : 0.45) * scaleRef,
      (isMarker ? 0.45 : 0.3) * scaleRef
    );
    ctx.restore();
  }
}

export interface InkPaperCompositeOptions {
  showGuideBox?: boolean;
  /** Optional override for live preview text inside Settings */
  fallbackText?: string;
}

/**
 * Checks whether the current InkPaper state has real user content worth rendering/saving.
 */
export function hasInkPaperContent(content: InkPaperContent): boolean {
  if (content.activeTab === 'inkpad') {
    return content.strokes.some((s) => !s.isEraser && s.points.length > 0);
  }
  if (content.activeTab === 'notepad') {
    return content.noteText.trim().length > 0;
  }
  const cleanVal = content.calcValue.trim();
  return cleanVal.length > 0 && cleanVal !== '0';
}

/**
 * Draws a photorealistic handwritten ink overlay or hand-drawn strokes inside the white paper box
 * of the uploaded photo.
 */
export function renderInkPaperComposite(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  config: InkPaperConfig,
  content: InkPaperContent,
  opts?: InkPaperCompositeOptions
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);

  const cx = config.paperX * width;
  const cy = config.paperY * height;
  const boxW = config.paperWidth * width;
  const boxH = config.paperHeight * height;
  const scaleRef = Math.max(0.5, width / 900);

  ctx.save();
  ctx.translate(cx, cy);
  if (config.paperRotationDeg !== 0) {
    ctx.rotate((config.paperRotationDeg * Math.PI) / 180);
  }
  if (config.paperSkewDeg !== 0) {
    ctx.transform(1, 0, Math.tan((config.paperSkewDeg * Math.PI) / 180), 1, 0, 0);
  }

  // Optional dashed calibration box inside Magician Settings
  if (opts?.showGuideBox) {
    ctx.save();
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.92)';
    ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
    ctx.lineWidth = Math.max(2, 2.5 * scaleRef);
    ctx.setLineDash([8 * scaleRef, 6 * scaleRef]);
    ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
    ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);
    ctx.setLineDash([]);
    const corners: Array<[number, number]> = [
      [-boxW / 2, -boxH / 2],
      [boxW / 2, -boxH / 2],
      [-boxW / 2, boxH / 2],
      [boxW / 2, boxH / 2],
    ];
    ctx.fillStyle = '#2563EB';
    for (const [qx, qy] of corners) {
      ctx.beginPath();
      ctx.arc(qx, qy, 6 * scaleRef, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Clip strictly inside the writable paper area
  ctx.beginPath();
  ctx.rect(-boxW / 2, -boxH / 2, boxW, boxH);
  ctx.clip();

  // Render ink on a temporary offscreen layer so blend mode ('multiply') blends naturally with paper grain
  const pad = Math.ceil(16 * scaleRef);
  const layerW = Math.max(8, Math.ceil(boxW + pad * 2));
  const layerH = Math.max(8, Math.ceil(boxH + pad * 2));
  const inkCanvas = document.createElement('canvas');
  inkCanvas.width = layerW;
  inkCanvas.height = layerH;
  const ictx = inkCanvas.getContext('2d');

  if (ictx) {
    ictx.translate(layerW / 2, layerH / 2);
    if (config.blurPx > 0 && 'filter' in ictx) {
      ictx.filter = `blur(${(config.blurPx * scaleRef).toFixed(2)}px)`;
    }

    const header = config.headerLabel.trim();
    const footer = (config.footerLabel ?? '').trim().toLowerCase();
    const fontFamily = INKPAPER_FONT_FAMILY[config.fontStyle];
    const isMarker = config.fontStyle === 'marker';
    const isOrganic =
      config.fontStyle === 'handwriting' || config.fontStyle === 'chalk' || isMarker;
    const weight = isMarker || config.fontStyle === 'handwriting' ? '700' : '600';

    const drawFooterIfPresent = (): number => {
      if (!footer) return 0;
      // Keep signature small, neat, lowercase handwritten right near bottom of the white paper
      let footerPx = Math.max(11, Math.min(boxH * 0.088, boxW * 0.072));
      const footerFontFamily = '"Caveat", "Kalam", "Bradley Hand", cursive';
      const maxFooterW = boxW * 0.88;
      ictx.font = `600 ${footerPx}px ${footerFontFamily}`;
      const measured = ictx.measureText(footer).width;
      if (measured > maxFooterW && measured > 0) {
        footerPx = Math.max(10, footerPx * (maxFooterW / measured));
      }
      const footerY = boxH / 2 - footerPx * 0.72;
      ictx.save();
      ictx.globalAlpha = 0.86;
      drawHandwrittenLine(
        ictx,
        footer,
        footerY,
        footerPx,
        '600',
        footerFontFamily,
        config.inkColor,
        true,
        false,
        89,
        scaleRef
      );
      ictx.restore();
      return footerPx * 1.55;
    };

    const drawInkStrokes = (strokes: InkPaperStroke[], centerOffsetY: number, usableH: number) => {
      // Normalize bounding box of non-eraser strokes so drawings always look nicely centered on the paper
      const visibleStrokes = strokes.filter((s) => !s.isEraser && s.points.length > 0);
      if (visibleStrokes.length === 0) return;

      let minX = 1;
      let maxX = 0;
      let minY = 1;
      let maxY = 0;
      for (const st of visibleStrokes) {
        for (const p of st.points) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
      }
      const spanX = Math.max(0.18, maxX - minX);
      const spanY = Math.max(0.18, maxY - minY);
      const padX = boxW * 0.88;
      const padY = usableH * 0.88;
      const fitScale = Math.min(padX / spanX, padY / spanY) * Math.min(1.15, config.fontSizeScale);
      const centerNormX = (minX + maxX) / 2;
      const centerNormY = (minY + maxY) / 2;

      ictx.lineCap = 'round';
      ictx.lineJoin = 'round';

      // Erase strokes only affect ink layer via destination-out
      for (const st of strokes) {
        if (st.points.length === 0) continue;
        ictx.save();
        if (st.isEraser) {
          ictx.globalCompositeOperation = 'destination-out';
          ictx.strokeStyle = '#000000';
        } else {
          ictx.globalCompositeOperation = 'source-over';
          ictx.strokeStyle = st.color || config.inkColor;
        }
        const strokeW = Math.max(2.2, (st.width || 4) * scaleRef * 1.15);
        ictx.lineWidth = strokeW;
        ictx.beginPath();
        const x0 = (st.points[0].x - centerNormX) * fitScale;
        const y0 = (st.points[0].y - centerNormY) * fitScale + centerOffsetY;
        ictx.moveTo(x0, y0);
        if (st.points.length === 1) {
          ictx.lineTo(x0 + 0.6, y0 + 0.6);
        } else {
          for (let i = 1; i < st.points.length; i++) {
            const x = (st.points[i].x - centerNormX) * fitScale;
            const y = (st.points[i].y - centerNormY) * fitScale + centerOffsetY;
            ictx.lineTo(x, y);
          }
        }
        ictx.stroke();
        ictx.restore();
      }
    };

    const drawHeaderIfPresent = (): number => {
      if (!header) return 0;
      const headerPx = Math.max(14, Math.min(boxH * 0.14, boxW * 0.085) * Math.min(1.25, config.fontSizeScale));
      const headerY = -boxH / 2 + headerPx * 0.95;
      drawHandwrittenLine(
        ictx,
        isMarker ? header.toUpperCase() : header,
        headerY,
        headerPx,
        weight,
        fontFamily,
        config.inkColor,
        isOrganic,
        isMarker,
        19,
        scaleRef
      );
      return headerPx * 1.45;
    };

    const hasDrawing =
      content.activeTab === 'inkpad' && content.strokes.some((s) => !s.isEraser && s.points.length > 0);
    if (hasDrawing) {
      const topUsed = drawHeaderIfPresent();
      const bottomUsed = drawFooterIfPresent();
      const usableH = Math.max(24, boxH - topUsed - bottomUsed);
      const centerOffsetY = (topUsed - bottomUsed) / 2;
      drawInkStrokes(content.strokes, centerOffsetY, usableH);
    } else {
      let text = '';
      if (content.activeTab === 'notepad') {
        text = content.noteText.trim();
      } else if (content.activeTab === 'calculator') {
        text = content.calcValue.trim() && content.calcValue.trim() !== '0'
          ? content.calcValue.trim()
          : '';
      }
      if (!text && opts?.fallbackText) {
        text = opts.fallbackText;
      }

      if (text) {
        const topUsed = drawHeaderIfPresent();
        const bottomUsed = drawFooterIfPresent();
        const usableH = Math.max(24, boxH - topUsed - bottomUsed);
        const centerOffsetY = (topUsed - bottomUsed) / 2;
        const maxW = boxW * 0.88;
        const maxLines = text.includes('\n') || text.length > 18 ? 4 : 2;
        let fontPx = Math.min(usableH * 0.56, boxW * 0.3) * config.fontSizeScale;
        fontPx = Math.max(16, fontPx);

        let lines: string[] = [];
        for (let attempt = 0; attempt < 24; attempt++) {
          ictx.font = `${weight} ${fontPx}px ${fontFamily}`;
          lines = wrapTextLines(ictx, text, maxW);
          const lineH = fontPx * 1.18;
          const maxLineW = Math.max(...lines.map((l) => ictx.measureText(l).width), 0);
          if (maxLineW <= maxW && lines.length * lineH <= usableH * 0.88 && lines.length <= Math.max(maxLines, 6)) {
            break;
          }
          fontPx *= 0.88;
          if (fontPx < 14) break;
        }

        const lineH = fontPx * 1.18;
        const totalH = lines.length * lineH;
        const startY = centerOffsetY - totalH / 2 + lineH / 2;

        lines.forEach((line, idx) => {
          drawHandwrittenLine(
            ictx,
            line,
            startY + idx * lineH,
            fontPx,
            weight,
            fontFamily,
            config.inkColor,
            isOrganic,
            isMarker,
            idx * 17,
            scaleRef
          );
        });
      }
    }

    ctx.globalAlpha = Math.max(0.15, Math.min(1, config.opacity));
    ctx.globalCompositeOperation =
      config.blendMode === 'multiply' ? 'multiply' : 'source-over';
    ctx.drawImage(inkCanvas, -layerW / 2, -layerH / 2, layerW, layerH);
  }

  ctx.restore();
}

export async function generateInkPaperImageBlob(
  photoUrl: string,
  config: InkPaperConfig,
  content: InkPaperContent,
  opts?: InkPaperCompositeOptions
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
  const image = await loadImageElement(photoUrl);
  const maxDim = 1600;
  const natW = image.naturalWidth || 900;
  const natH = image.naturalHeight || 1200;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(240, Math.round(natW * scale));
  const h = Math.max(240, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas unavailable');
  }

  renderInkPaperComposite(ctx, image, w, h, config, content, opts);

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '_',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const filename = `M01_${stamp}.jpg`;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image export failed'))),
      'image/jpeg',
      0.92
    );
  });
  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  return { blob, dataUrl, filename };
}

/**
 * Triggers automatic save to the mobile device gallery (Downloads/Gallery on Android Chrome & desktop).
 * Returns whether Web Share (native iOS "Save Image" to Photos) is available for a follow-up tap.
 */
export function triggerGalleryDownload(blob: Blob, filename: string): {
  downloaded: boolean;
  canNativeShare: boolean;
} {
  let downloaded = false;
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 15000);
    downloaded = true;
  } catch {
    downloaded = false;
  }

  let canNativeShare = false;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
      const file = new File([blob], filename, { type: 'image/jpeg' });
      canNativeShare = navigator.canShare({ files: [file] });
    }
  } catch {
    canNativeShare = false;
  }

  return { downloaded, canNativeShare };
}

export async function shareToMobilePhotos(blob: Blob, filename: string): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return false;
    }
    const file = new File([blob], filename, { type: 'image/jpeg' });
    if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
      return false;
    }
    await navigator.share({
      files: [file],
      title: 'Saved Photo',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Compresses any uploaded photo client-side so uploading to the server is fast & reliable on mobile data.
 */
export function compressPhotoForUpload(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxSide = 1400;
        const natW = img.naturalWidth || 800;
        const natH = img.naturalHeight || 1000;
        const ratio = Math.min(1, maxSide / Math.max(natW, natH));
        const w = Math.max(200, Math.round(natW * ratio));
        const h = Math.max(200, Math.round(natH * ratio));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/jpeg', 0.86);
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
