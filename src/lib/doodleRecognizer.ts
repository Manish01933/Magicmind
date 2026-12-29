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

/**
 * Fast offline geometric doodle recognizer for common mentalism drawings:
 * Circle, Square, Triangle, Heart, Star, House/Hut, Line, or Writing/Number.
 */
export function recognizeDoodle(strokes: DoodleStroke[]): DoodleRecognition {
  const valid = strokes.filter((s) => s.length >= 2);
  if (valid.length === 0) return { label: '', confidence: 0 };

  const box = getBBox(valid);
  const diag = Math.hypot(box.width, box.height);
  const aspect = box.width / box.height;

  // Multiple separated small strokes usually indicate handwritten text or numbers
  if (valid.length >= 4) {
    const avgBoxWidth =
      valid.reduce((acc, s) => acc + getBBox([s]).width, 0) / valid.length;
    if (avgBoxWidth < box.width * 0.45) {
      return { label: 'Writing / Number', confidence: 0.72 };
    }
  }

  // House / Hut heuristic: 2-5 strokes where a triangular roof sits above a square/rect base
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
  if (len < 20) return { label: 'Dot / Mark', confidence: 0.5 };

  const closedGap = dist(main[0], main[main.length - 1]);
  const isClosed = closedGap < diag * 0.32 || valid.length === 2;

  if (!isClosed && len < diag * 1.2) {
    return { label: 'Line / Arrow', confidence: 0.62 };
  }

  if (countTopDipsForHeart(main, box.cy, box.height) && valid.length <= 2) {
    const corners = countSharpCorners(main, 65);
    if (corners >= 1 && corners <= 4) {
      return { label: 'Heart', confidence: 0.8 };
    }
  }

  // Check radial variance around center to identify Circle / Round
  const radii = main.map((p) => dist(p, { x: box.cx, y: box.cy }));
  const meanR = radii.reduce((a, b) => a + b, 0) / radii.length;
  const variance = radii.reduce((a, r) => a + (r - meanR) ** 2, 0) / radii.length;
  const relStd = Math.sqrt(variance) / Math.max(1, meanR);
  const corners = countSharpCorners(main, 58);

  if (valid.length === 1 && relStd < 0.22 && aspect > 0.68 && aspect < 1.48 && corners <= 2) {
    return { label: 'Circle', confidence: 0.88 };
  }

  if (corners >= 7 && corners <= 12 && isClosed) {
    return { label: 'Star', confidence: 0.76 };
  }

  if (corners === 3 || (corners === 2 && isClosed)) {
    return { label: 'Triangle', confidence: 0.78 };
  }

  if (corners >= 4 && corners <= 6 && isClosed && aspect > 0.55 && aspect < 1.8) {
    return { label: aspect > 1.32 || aspect < 0.74 ? 'Rectangle' : 'Square', confidence: 0.8 };
  }

  if (relStd < 0.28 && isClosed) {
    return { label: 'Circle', confidence: 0.68 };
  }

  return { label: 'Drawing', confidence: 0.55 };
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
