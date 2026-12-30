export interface DoodlePoint {
  x: number;
  y: number;
}

export type DoodleStroke = DoodlePoint[];

export interface DoodleRecognition {
  label: string;
  confidence: number;
}

function dist(a: DoodlePoint, b: DoodlePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function strokeLength(stroke: DoodleStroke): number {
  let len = 0;
  for (let i = 1; i < stroke.length; i++) {
    len += dist(stroke[i - 1], stroke[i]);
  }
  return len;
}

function getBBox(strokes: DoodleStroke[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    for (const p of s) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  return { minX, minY, maxX, maxY, width, height, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function countSharpCorners(stroke: DoodleStroke, minAngleDeg = 55): number {
  if (stroke.length < 6) return 0;
  // Subsample evenly so tiny hand jitters don't count as corners
  const step = Math.max(2, Math.floor(stroke.length / 24));
  const pts: DoodlePoint[] = [];
  for (let i = 0; i < stroke.length; i += step) pts.push(stroke[i]);
  if (pts[pts.length - 1] !== stroke[stroke.length - 1]) pts.push(stroke[stroke.length - 1]);

  let corners = 0;
  let lastCornerIdx = -3;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const v1x = b.x - a.x;
    const v1y = b.y - a.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const m1 = Math.hypot(v1x, v1y);
    const m2 = Math.hypot(v2x, v2y);
    if (m1 < 6 || m2 < 6) continue;
    const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
    const angleDeg = (Math.acos(cos) * 180) / Math.PI;
    if (angleDeg >= minAngleDeg && i - lastCornerIdx >= 2) {
      corners += 1;
      lastCornerIdx = i;
    }
  }
  return corners;
}

function countTopDipsForHeart(stroke: DoodleStroke, cy: number, height: number): boolean {
  if (stroke.length < 16) return false;
  let topPeaks = 0;
  let sawMiddleDip = false;
  const upperBand = cy - height * 0.1;
  const midBand = cy - height * 0.05;
  let leftPeak = false;
  let rightPeak = false;

  const box = getBBox([stroke]);
  for (const p of stroke) {
    if (p.y < box.minY + height * 0.25) {
      if (p.x < box.cx - box.width * 0.12) leftPeak = true;
      if (p.x > box.cx + box.width * 0.12) rightPeak = true;
      topPeaks += 1;
    } else if (
      leftPeak &&
      !rightPeak &&
      Math.abs(p.x - box.cx) < box.width * 0.18 &&
      p.y > midBand
    ) {
      sawMiddleDip = true;
    }
  }
  const bottomNarrow = stroke.some(
    (p) => p.y > box.maxY - height * 0.12 && Math.abs(p.x - box.cx) < box.width * 0.22
  );
  return topPeaks >= 2 && leftPeak && rightPeak && (sawMiddleDip || bottomNarrow) && stroke[0].y < upperBand + height * 0.45;
}

export interface DoodlePencilColor {
  hex: string;
  name: string;
}

export const DOODLE_PENCIL_COLORS: DoodlePencilColor[] = [
  { hex: '#111827', name: 'Black' },
  { hex: '#EF4444', name: 'Red' },
  { hex: '#2563EB', name: 'Blue' },
  { hex: '#16A34A', name: 'Green' },
  { hex: '#EAB308', name: 'Yellow' },
  { hex: '#F97316', name: 'Orange' },
  { hex: '#9333EA', name: 'Purple' },
  { hex: '#EC4899', name: 'Pink' },
  { hex: '#92400E', name: 'Brown' },
  { hex: '#06B6D4', name: 'Cyan' },
];

export function getPencilColorName(hex?: string): string {
  if (!hex) return 'Black';
  const normalized = hex.trim().toLowerCase();
  const exact = DOODLE_PENCIL_COLORS.find((c) => c.hex.toLowerCase() === normalized);
  if (exact) return exact.name;

  // Map legacy Stranger colors or arbitrary hex codes by closest RGB distance
  const legacy: Record<string, string> = {
    '#dc2626': 'Red',
    '#ff0000': 'Red',
    '#0000ff': 'Blue',
    '#00ff00': 'Green',
    '#000000': 'Black',
    '#ffffff': 'White',
  };
  if (legacy[normalized]) return legacy[normalized];

  const m = normalized.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/);
  if (!m) return 'Black';
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);

  let best = 'Black';
  let bestDist = Infinity;
  for (const c of DOODLE_PENCIL_COLORS) {
    const cm = c.hex.toLowerCase().match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/);
    if (!cm) continue;
    const dr = r - parseInt(cm[1], 16);
    const dg = g - parseInt(cm[2], 16);
    const db = b - parseInt(cm[3], 16);
    const d = dr * dr + dg * dg + db * db;
    if (d < bestDist) {
      bestDist = d;
      best = c.name;
    }
  }
  return best;
}

function isMostlyStraight(stroke: DoodleStroke): boolean {
  if (stroke.length < 2) return false;
  const chord = dist(stroke[0], stroke[stroke.length - 1]);
  const len = strokeLength(stroke);
  return len > 12 && chord / len > 0.86;
}

function isCheckmark(stroke: DoodleStroke): boolean {
  if (stroke.length < 5) return false;
  const box = getBBox([stroke]);
  let minYIdx = 0;
  for (let i = 1; i < stroke.length; i++) {
    if (stroke[i].y > stroke[minYIdx].y) minYIdx = i; // lowest visual point
  }
  if (minYIdx < 1 || minYIdx >= stroke.length - 1) return false;
  const start = stroke[0];
  const dip = stroke[minYIdx];
  const end = stroke[stroke.length - 1];
  const goesDownLeft = dip.y - start.y > box.height * 0.35 && dip.x >= start.x - box.width * 0.1;
  const goesUpRight = dip.y - end.y > box.height * 0.65 && end.x - dip.x > box.width * 0.35;
  return goesDownLeft && goesUpRight && end.y < start.y + box.height * 0.25;
}

function isDiamond(stroke: DoodleStroke, box: ReturnType<typeof getBBox>): boolean {
  if (stroke.length < 8) return false;
  const nearTop = stroke.some((p) => p.y < box.minY + box.height * 0.16 && Math.abs(p.x - box.cx) < box.width * 0.2);
  const nearBot = stroke.some((p) => p.y > box.maxY - box.height * 0.16 && Math.abs(p.x - box.cx) < box.width * 0.2);
  const nearLeft = stroke.some((p) => p.x < box.minX + box.width * 0.16 && Math.abs(p.y - box.cy) < box.height * 0.2);
  const nearRight = stroke.some((p) => p.x > box.maxX - box.width * 0.16 && Math.abs(p.y - box.cy) < box.height * 0.2);
  const cornersEmpty = !stroke.some(
    (p) =>
      (p.x < box.minX + box.width * 0.18 && p.y < box.minY + box.height * 0.18) ||
      (p.x > box.maxX - box.width * 0.18 && p.y > box.maxY - box.height * 0.18)
  );
  return nearTop && nearBot && nearLeft && nearRight && cornersEmpty;
}

/**
 * Fast offline geometric doodle recognizer for common mentalism drawings:
 * Circle, Oval, Square, Rectangle, Diamond, Triangle, Heart, Star, House,
 * Sun, Smiley Face, Cross/Plus, Checkmark, Line/Arrow, or Writing/Number.
 */
export function recognizeDoodle(strokes: DoodleStroke[]): DoodleRecognition {
  const valid = strokes.filter((s) => s.length >= 2);
  if (valid.length === 0) return { label: '', confidence: 0 };

  const box = getBBox(valid);
  const diag = Math.hypot(box.width, box.height);
  const aspect = box.width / box.height;

  // Cross / Plus: 2 intersecting straight strokes (one horizontal, one vertical)
  if (valid.length === 2 && isMostlyStraight(valid[0]) && isMostlyStraight(valid[1])) {
    const b0 = getBBox([valid[0]]);
    const b1 = getBBox([valid[1]]);
    const s0Horiz = b0.width > b0.height * 1.8;
    const s0Vert = b0.height > b0.width * 1.8;
    const s1Horiz = b1.width > b1.height * 1.8;
    const s1Vert = b1.height > b1.width * 1.8;
    if ((s0Horiz && s1Vert) || (s0Vert && s1Horiz)) {
      return { label: 'Plus Cross', confidence: 0.84 };
    }
    const diag0 = Math.abs(b0.width - b0.height) < Math.max(b0.width, b0.height) * 0.45;
    const diag1 = Math.abs(b1.width - b1.height) < Math.max(b1.width, b1.height) * 0.45;
    if (diag0 && diag1) {
      return { label: 'X Cross', confidence: 0.8 };
    }
  }

  // Smiley face or Sun (dominant outer loop + multiple small inner/outer strokes)
  if (valid.length >= 3 && valid.length <= 16) {
    const main = valid.reduce((a, b) => (strokeLength(a) >= strokeLength(b) ? a : b));
    const mb = getBBox([main]);
    const mainRadii = main.map((p) => dist(p, { x: mb.cx, y: mb.cy }));
    const mMean = mainRadii.reduce((a, b) => a + b, 0) / mainRadii.length;
    const mStd = Math.sqrt(mainRadii.reduce((a, r) => a + (r - mMean) ** 2, 0) / mainRadii.length) / Math.max(1, mMean);
    const closedMain = dist(main[0], main[main.length - 1]) < Math.hypot(mb.width, mb.height) * 0.34;

    if (mStd < 0.25 && closedMain) {
      const others = valid.filter((s) => s !== main);
      const insideCount = others.filter((s) => {
        const sb = getBBox([s]);
        return (
          sb.cx > mb.minX + mb.width * 0.12 &&
          sb.cx < mb.maxX - mb.width * 0.12 &&
          sb.cy > mb.minY + mb.height * 0.12 &&
          sb.cy < mb.maxY - mb.height * 0.12
        );
      }).length;
      const outsideRayCount = others.filter((s) => {
        const sb = getBBox([s]);
        const dCenter = Math.hypot(sb.cx - mb.cx, sb.cy - mb.cy);
        return dCenter > mMean * 0.9 && isMostlyStraight(s);
      }).length;

      if (insideCount >= 2 && insideCount <= 5 && others.length <= 6) {
        return { label: 'Smiley Face', confidence: 0.8 };
      }
      if (outsideRayCount >= 4) {
        return { label: 'Sun', confidence: 0.82 };
      }
    }
  }

  // Multiple separated strokes (handwritten words, digits, or complex sketches) are left blank for AI Vision OCR
  if (valid.length >= 4) {
    const avgBoxWidth =
      valid.reduce((acc, s) => acc + getBBox([s]).width, 0) / valid.length;
    if (avgBoxWidth < box.width * 0.45) {
      return { label: '', confidence: 0 };
    }
  }

  // House / Hut heuristic: 2-6 strokes where a triangular roof sits above a square/rect base
  if (valid.length >= 2 && valid.length <= 6 && aspect > 0.65 && aspect < 1.5) {
    const hasTopPeak = valid.some((s) => {
      const sb = getBBox([s]);
      return sb.minY <= box.minY + box.height * 0.15 && sb.maxY <= box.cy + box.height * 0.2;
    });
    const hasBottomBase = valid.some((s) => {
      const sb = getBBox([s]);
      return sb.maxY >= box.maxY - box.height * 0.15 && sb.height >= box.height * 0.35;
    });
    if (hasTopPeak && hasBottomBase && valid.length >= 2) {
      return { label: 'House', confidence: 0.74 };
    }
  }

  // Analyze primary dominant stroke (or merged contour)
  const main = valid.reduce((a, b) => (strokeLength(a) >= strokeLength(b) ? a : b));
  const len = strokeLength(main);
  if (len < 16) return { label: 'Dot / Mark', confidence: 0.5 };

  if (valid.length === 1 && isCheckmark(main)) {
    return { label: 'Checkmark', confidence: 0.78 };
  }

  const closedGap = dist(main[0], main[main.length - 1]);
  const isClosed = closedGap < diag * 0.32 || valid.length === 2;

  if (!isClosed && len < diag * 1.2) {
    return { label: valid.length >= 2 ? 'Arrow' : 'Line', confidence: 0.66 };
  }

  if (countTopDipsForHeart(main, box.cy, box.height) && valid.length <= 2) {
    const corners = countSharpCorners(main, 65);
    if (corners >= 1 && corners <= 4) {
      return { label: 'Heart', confidence: 0.8 };
    }
  }

  // Check radial variance around center to identify Circle / Oval
  const radii = main.map((p) => dist(p, { x: box.cx, y: box.cy }));
  const meanR = radii.reduce((a, b) => a + b, 0) / radii.length;
  const variance = radii.reduce((a, r) => a + (r - meanR) ** 2, 0) / radii.length;
  const relStd = Math.sqrt(variance) / Math.max(1, meanR);
  const corners = countSharpCorners(main, 58);

  if (valid.length === 1 && relStd < 0.22 && aspect > 0.72 && aspect < 1.38 && corners <= 2) {
    return { label: 'Circle', confidence: 0.88 };
  }

  if (valid.length === 1 && relStd < 0.3 && isClosed && corners <= 2 && (aspect <= 0.72 || aspect >= 1.38)) {
    return { label: 'Oval', confidence: 0.76 };
  }

  if (corners >= 7 && corners <= 12 && isClosed) {
    return { label: 'Star', confidence: 0.76 };
  }

  if (corners === 3 || (corners === 2 && isClosed)) {
    return { label: 'Triangle', confidence: 0.78 };
  }

  if (corners >= 4 && corners <= 6 && isClosed && aspect > 0.55 && aspect < 1.8) {
    if (isDiamond(main, box)) {
      return { label: 'Diamond', confidence: 0.79 };
    }
    return { label: aspect > 1.32 || aspect < 0.74 ? 'Rectangle' : 'Square', confidence: 0.8 };
  }

  if (relStd < 0.28 && isClosed) {
    return { label: 'Circle', confidence: 0.68 };
  }

  return { label: 'Drawing', confidence: 0.55 };
}

export interface ColoredDoodleItem {
  color: string;
  label: string;
}

export interface ColoredDoodleAnalysis {
  items: ColoredDoodleItem[];
  colorsUsed: string[];
  primaryLabel: string;
  spokenSummary: string;
}

/**
 * Analyzes strokes grouped by pencil color + optional typed word/value so the magician
 * hears both the exact pencil color AND the shape/word (e.g. "Red Heart", "Blue Lion").
 */
export function analyzeColoredDoodle(
  strokes: DoodleStroke[],
  strokeColors: string[],
  writtenText = '',
  writtenColor = '#111827'
): ColoredDoodleAnalysis {
  const byColor = new Map<string, DoodleStroke[]>();
  const colorOrder: string[] = [];

  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (!s || s.length < 2) continue;
    const cName = getPencilColorName(strokeColors[i]);
    if (!byColor.has(cName)) {
      byColor.set(cName, []);
      colorOrder.push(cName);
    }
    byColor.get(cName)!.push(s);
  }

  const items: ColoredDoodleItem[] = [];
  for (const cName of colorOrder) {
    const group = byColor.get(cName) || [];
    const rec = recognizeDoodle(group);
    if (rec.label) {
      items.push({ color: cName, label: rec.label });
    }
  }

  // If multiple colors collaborated on a single cohesive drawing (like House/Sun/Smiley), check overall shape too
  let overallLabel = '';
  if (strokes.length >= 2 && colorOrder.length >= 2) {
    const allRec = recognizeDoodle(strokes);
    if (
      allRec.label === 'House' ||
      allRec.label === 'Sun' ||
      allRec.label === 'Smiley Face' ||
      allRec.label === 'Plus Cross' ||
      allRec.label === 'X Cross' ||
      allRec.label === 'Star'
    ) {
      overallLabel = allRec.label;
    }
  }

  const cleanText = writtenText.trim();
  const colorsUsed = [...colorOrder];
  if (cleanText) {
    const textColorName = getPencilColorName(writtenColor);
    if (!colorsUsed.includes(textColorName)) colorsUsed.push(textColorName);
  }

  const parts: string[] = [];
  if (cleanText) {
    const textColorName = getPencilColorName(writtenColor);
    parts.push(`${textColorName} ${cleanText}`);
  }

  if (overallLabel && items.length >= 2) {
    parts.push(`${colorOrder.slice(0, 2).join(' and ')} ${overallLabel}`);
  } else {
    for (const item of items.slice(0, 4)) {
      parts.push(`${item.color} ${item.label}`);
    }
  }

  const primaryLabel =
    cleanText ||
    overallLabel ||
    items[items.length - 1]?.label ||
    (strokes.length > 0 ? 'Drawing' : '');

  return {
    items,
    colorsUsed,
    primaryLabel,
    spokenSummary: parts.join(', '),
  };
}

export function formatDoodleSpeechLine(
  label: string,
  lang: 'hi-IN' | 'pa-IN' | 'en-IN' | 'en-US'
): string {
  const clean = label.trim() || 'something special';
  const hindiMap: Record<string, string> = {
    Circle: 'एक गोल सर्कल',
    Square: 'एक चौकोर स्क्वायर',
    Rectangle: 'एक रेक्टैंगल',
    Triangle: 'एक त्रिकोण, ट्रायंगल',
    Heart: 'एक दिल, हार्ट',
    House: 'एक घर, हाउस',
    Star: 'एक तारा, स्टार',
    'Line / Arrow': 'एक लाइन या एरो',
    'Writing / Number': 'कुछ लिखा हुआ नाम या नंबर',
    Drawing: 'एक खास ड्राइंग',
  };
  const punjabiMap: Record<string, string> = {
    Circle: 'ਇੱਕ ਗੋਲ ਸਰਕਲ',
    Square: 'ਇੱਕ ਚੌਕੋਰ ਸਕਵੇਅਰ',
    Rectangle: 'ਇੱਕ ਰੈਕਟੈਂਗਲ',
    Triangle: 'ਇੱਕ ਟ੍ਰਾਇਐਂਗਲ',
    Heart: 'ਇੱਕ ਦਿਲ, ਹਾਰਟ',
    House: 'ਇੱਕ ਘਰ',
    Star: 'ਇੱਕ ਤਾਰਾ, ਸਟਾਰ',
    'Line / Arrow': 'ਇੱਕ ਲਾਈਨ ਜਾਂ ਐਰੋ',
    'Writing / Number': 'ਕੁਝ ਲਿਖਿਆ ਹੋਇਆ ਨਾਮ ਜਾਂ ਨੰਬਰ',
    Drawing: 'ਇੱਕ ਖਾਸ ਡਰਾਇੰਗ',
  };

  if (lang === 'pa-IN') {
    const phrase = punjabiMap[clean] || clean;
    return `ਅੱਛਾ ਰੁਕੋ... ਪਤਾ ਨਹੀਂ ਕਿਉਂ, ਮੇਰੇ ਦਿਮਾਗ ਵਿੱਚ ਹੁਣ ਇੱਕ ਹੀ ਚੀਜ਼ ਆ ਰਹੀ ਹੈ... ${phrase}. ਇਹੀ ਬਣਾਇਆ ਸੀ ਨਾ ਤੁਸੀਂ?`;
  }
  if (lang === 'hi-IN') {
    const phrase = hindiMap[clean] || clean;
    return `अच्छा रुको... अजीब बात है, मेरे दिमाग में अभी बस एक ही ड्राइंग आ रही है... ${phrase}. क्या यही बनाया था आपने?`;
  }
  return `Wait a second... this is so weird, I keep picturing ${clean} in my head. Is that what you just drew?`;
}

export function formatDoodleSpeechLineDevanagariPunjabi(label: string): string {
  const clean = label.trim() || 'drawing';
  const map: Record<string, string> = {
    Circle: 'इक गोल सर्कल',
    Square: 'इक चौकोर स्क्वायर',
    Rectangle: 'इक रेक्टैंगल',
    Triangle: 'इक ट्रायंगल',
    Heart: 'इक दिल, हार्ट',
    House: 'इक घर',
    Star: 'इक तारा, स्टार',
    'Line / Arrow': 'इक लाइन या एरो',
    'Writing / Number': 'कुछ लिखया होया नाम या नंबर',
    Drawing: 'इक खास ड्राइंग',
  };
  const phrase = map[clean] || clean;
  return `अच्छा रुको... पता नहीं क्यों, मेरे दिमाग विच हुण बस इक ही चीज़ आ रही है... ${phrase}. यही बनाया सी ना तुसी?`;
}
