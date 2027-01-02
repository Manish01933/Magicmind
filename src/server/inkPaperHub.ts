import type { WebSocket } from 'ws';

export type InkPaperTab = 'inkpad' | 'notepad' | 'calculator';
export type InkPaperFontStyle = 'handwriting' | 'marker' | 'chalk' | 'serif' | 'mono';
export type InkPaperBlendMode = 'multiply' | 'normal';
export type InkPaperSaveMode = 'on_done' | 'auto_idle' | 'face_down' | 'magician_only';
export type InkPaperCalcTheme = 'auto' | 'ios' | 'android' | 'samsung' | 'xiaomi' | 'oneplus';
export type InkPaperSlotNumber = 1 | 2 | 3 | 4 | 5;

export interface InkPaperPoint {
  x: number;
  y: number;
}

export interface InkPaperStroke {
  color: string;
  width: number;
  isEraser?: boolean;
  points: InkPaperPoint[];
}

export interface InkPaperPhotoSlot {
  slot: InkPaperSlotNumber;
  label: string;
  hasCustomPhoto: boolean;
  defaultUrl: string | null;
  version: number;
  paperX: number;
  paperY: number;
  paperWidth: number;
  paperHeight: number;
  paperRotationDeg: number;
  paperSkewDeg: number;
}

export interface InkPaperConfig {
  /** Which tab opens first on /ip and /inkpad */
  defaultTab: InkPaperTab;
  /** Whether the spectator can freely switch between InkPad, Notepad, and Calculator */
  allowTabSwitching: boolean;
  /** Active photo slot (1..5) */
  activeSlot: InkPaperSlotNumber;
  /** Per-slot saved photos & paper alignment boxes */
  photoSlots: InkPaperPhotoSlot[];
  /** Active normalized photo overlay box (kept synced with activeSlot) */
  paperX: number;
  paperY: number;
  paperWidth: number;
  paperHeight: number;
  paperRotationDeg: number;
  paperSkewDeg: number;
  /** Handwriting & ink appearance */
  fontStyle: InkPaperFontStyle;
  inkColor: string;
  headerLabel: string;
  /** Small lowercase handwritten signature printed at the bottom of the white paper */
  footerLabel: string;
  fontSizeScale: number;
  opacity: number;
  blurPx: number;
  blendMode: InkPaperBlendMode;
  /** Auto-save behaviour on spectator mobile */
  saveMode: InkPaperSaveMode;
  idleSaveDelaySec: number;
  showSavedPreview: boolean;
  /** Whether custom uploaded photo is active on current slot */
  useCustomPhoto: boolean;
  photoVersion: number;
  /** Calculator disguise theme */
  calcTheme: InkPaperCalcTheme;
  /** Neutral page title on spectator phone */
  spectatorTitle: string;
}

export const DEFAULT_INKPAPER_PHOTO_URL =
  '/assets/aistudio/file_00000000ed889208a01a460d979870ac_e327d55c.png';

export const DEFAULT_INKPAPER_FOOTER = 'by mentalist manish';

export interface InkPaperDefaultSlotMeta {
  url: string | null;
  label: string;
  alignment: {
    paperX: number;
    paperY: number;
    paperWidth: number;
    paperHeight: number;
    paperRotationDeg: number;
    paperSkewDeg: number;
  };
}

// Calibrated directly onto each uploaded white paper / whiteboard / laptop screen
export const DEFAULT_SLOT1_ALIGNMENT = {
  paperX: 0.548,
  paperY: 0.498,
  paperWidth: 0.292,
  paperHeight: 0.296,
  paperRotationDeg: 0.5,
  paperSkewDeg: 0,
};

export const DEFAULT_INKPAPER_SLOT_META: Record<InkPaperSlotNumber, InkPaperDefaultSlotMeta> = {
  1: {
    url: DEFAULT_INKPAPER_PHOTO_URL,
    label: 'Paper Photo',
    alignment: DEFAULT_SLOT1_ALIGNMENT,
  },
  2: {
    url: '/assets/aistudio/file_00000000fa5c9211a9cdb818f262c476_96ed33fd.png',
    label: 'Tripod Board',
    alignment: {
      paperX: 0.726,
      paperY: 0.408,
      paperWidth: 0.39,
      paperHeight: 0.38,
      paperRotationDeg: -1.5,
      paperSkewDeg: -3.5,
    },
  },
  3: {
    url: '/assets/aistudio/file_00000000792892118d4fd6ba20eb373a_65f35307.png',
    label: 'Laptop Screen',
    alignment: {
      paperX: 0.76,
      paperY: 0.535,
      paperWidth: 0.355,
      paperHeight: 0.138,
      paperRotationDeg: 0,
      paperSkewDeg: 0,
    },
  },
  4: {
    url: '/assets/aistudio/file_000000008e409208b2502f9517238e77_386605b3.png',
    label: 'Garden Board',
    alignment: {
      paperX: 0.634,
      paperY: 0.304,
      paperWidth: 0.422,
      paperHeight: 0.41,
      paperRotationDeg: 0,
      paperSkewDeg: 0,
    },
  },
  5: {
    url: null,
    label: 'Photo 5',
    alignment: DEFAULT_SLOT1_ALIGNMENT,
  },
};

export function createDefaultPhotoSlots(): InkPaperPhotoSlot[] {
  return ([1, 2, 3, 4, 5] as InkPaperSlotNumber[]).map((slot) => {
    const meta = DEFAULT_INKPAPER_SLOT_META[slot];
    return {
      slot,
      label: meta.label,
      hasCustomPhoto: false,
      defaultUrl: meta.url,
      version: 1,
      ...meta.alignment,
    };
  });
}

export const DEFAULT_INKPAPER_CONFIG: InkPaperConfig = {
  defaultTab: 'inkpad',
  allowTabSwitching: true,
  activeSlot: 1,
  photoSlots: createDefaultPhotoSlots(),
  ...DEFAULT_SLOT1_ALIGNMENT,
  fontStyle: 'handwriting',
  inkColor: '#1b2640',
  headerLabel: '',
  footerLabel: DEFAULT_INKPAPER_FOOTER,
  fontSizeScale: 1,
  opacity: 0.92,
  blurPx: 0.35,
  blendMode: 'multiply',
  saveMode: 'auto_idle',
  idleSaveDelaySec: 15,
  showSavedPreview: false,
  useCustomPhoto: false,
  photoVersion: 1,
  calcTheme: 'auto',
  spectatorTitle: 'InkPad',
};

export interface InkPaperContent {
  activeTab: InkPaperTab;
  strokes: InkPaperStroke[];
  noteText: string;
  calcExpression: string;
  calcValue: string;
  updatedAt: number;
  revision: number;
}

export interface InkPaperSaveEvent {
  id: number;
  source: 'spectator_done' | 'auto_idle' | 'magician_remote';
  tab: InkPaperTab;
  timestamp: number;
}

export interface InkPaperPublicState {
  config: InkPaperConfig;
  content: InkPaperContent;
  photoUrl: string;
  slotPhotoUrls: Record<string, string | null>;
  magicianCount: number;
  spectatorCount: number;
  lastSaveEvent: InkPaperSaveEvent | null;
  spectatorSavedAt: number | null;
}

function clamp(n: number, min: number, max: number, fallback: number): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizeSlot(raw: unknown, fallback: InkPaperSlotNumber = 1): InkPaperSlotNumber {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  return fallback;
}

function sanitizeColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  return fallback;
}

function sanitizeTab(raw: unknown, fallback: InkPaperTab): InkPaperTab {
  if (raw === 'inkpad' || raw === 'notepad' || raw === 'calculator') return raw;
  return fallback;
}

function sanitizeStrokes(raw: unknown): InkPaperStroke[] {
  if (!Array.isArray(raw)) return [];
  const out: InkPaperStroke[] = [];
  const maxStrokes = 80;
  const maxPointsPerStroke = 600;
  for (let i = 0; i < Math.min(raw.length, maxStrokes); i++) {
    const s = raw[i] as Partial<InkPaperStroke> | null;
    if (!s || !Array.isArray(s.points) || s.points.length === 0) continue;
    const pts: InkPaperPoint[] = [];
    for (let j = 0; j < Math.min(s.points.length, maxPointsPerStroke); j++) {
      const p = s.points[j];
      if (!p || typeof p !== 'object') continue;
      const x = clamp(p.x, -0.05, 1.05, 0.5);
      const y = clamp(p.y, -0.05, 1.05, 0.5);
      pts.push({
        x: Math.round(x * 10000) / 10000,
        y: Math.round(y * 10000) / 10000,
      });
    }
    if (pts.length === 0) continue;
    out.push({
      color: sanitizeColor(s.color, '#1b2640'),
      width: clamp(s.width ?? 4, 1, 36, 4),
      ...(s.isEraser ? { isEraser: true } : {}),
      points: pts,
    });
  }
  return out;
}

export class InkPaperHub {
  private config: InkPaperConfig = {
    ...DEFAULT_INKPAPER_CONFIG,
    photoSlots: createDefaultPhotoSlots(),
  };
  private content: InkPaperContent = {
    activeTab: 'inkpad',
    strokes: [],
    noteText: '',
    calcExpression: '',
    calcValue: '0',
    updatedAt: Date.now(),
    revision: 0,
  };
  private lastSaveEvent: InkPaperSaveEvent | null = null;
  private spectatorSavedAt: number | null = null;
  private saveEventSeq = 1;
  private magicianSockets = new Set<WebSocket>();
  private spectatorSockets = new Set<WebSocket>();
  private onConfigChange?: (cfg: InkPaperConfig) => void;

  constructor(opts?: { onConfigChange?: (cfg: InkPaperConfig) => void }) {
    this.onConfigChange = opts?.onConfigChange;
  }

  hydrateConfig(
    patch: Partial<InkPaperConfig>,
    customPhotoExists?: (slot: InkPaperSlotNumber) => boolean
  ): void {
    const merged = this.mergeConfig(patch);
    if (customPhotoExists) {
      merged.photoSlots = merged.photoSlots.map((s) => {
        const meta = DEFAULT_INKPAPER_SLOT_META[s.slot];
        const hasCustom = customPhotoExists(s.slot);
        // Apply freshly calibrated built-in alignment when a slot has no custom photo and matches old Slot 1 fallback
        const looksUntouchedFallback =
          !hasCustom &&
          s.slot !== 1 &&
          meta.url !== null &&
          Math.abs(s.paperX - DEFAULT_SLOT1_ALIGNMENT.paperX) < 0.001 &&
          Math.abs(s.paperY - DEFAULT_SLOT1_ALIGNMENT.paperY) < 0.001 &&
          Math.abs(s.paperWidth - DEFAULT_SLOT1_ALIGNMENT.paperWidth) < 0.001;
        return {
          ...s,
          label: !hasCustom && meta.url && s.label === `Photo ${s.slot}` ? meta.label : s.label,
          hasCustomPhoto: hasCustom,
          defaultUrl: meta.url,
          ...(looksUntouchedFallback ? meta.alignment : {}),
        };
      });
    }
    // Sync top-level photo box with active slot
    const active = merged.photoSlots.find((s) => s.slot === merged.activeSlot) ?? merged.photoSlots[0];
    this.config = {
      ...merged,
      activeSlot: active.slot,
      paperX: active.paperX,
      paperY: active.paperY,
      paperWidth: active.paperWidth,
      paperHeight: active.paperHeight,
      paperRotationDeg: active.paperRotationDeg,
      paperSkewDeg: active.paperSkewDeg,
      useCustomPhoto: active.hasCustomPhoto,
      photoVersion: active.version,
    };
  }

  getSlotPhotoUrl(slot: InkPaperSlotNumber): string | null {
    const entry = this.config.photoSlots.find((s) => s.slot === slot);
    const defaultUrl = DEFAULT_INKPAPER_SLOT_META[slot]?.url ?? null;
    if (!entry) return defaultUrl;
    if (entry.hasCustomPhoto) {
      return `/api/inkpaper/photo/${slot}?v=${entry.version}`;
    }
    return entry.defaultUrl ?? defaultUrl;
  }

  getPhotoUrl(): string {
    return this.getSlotPhotoUrl(this.config.activeSlot) || DEFAULT_INKPAPER_PHOTO_URL;
  }

  private buildSlotPhotoUrls(): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    for (const s of this.config.photoSlots) {
      out[String(s.slot)] = this.getSlotPhotoUrl(s.slot);
    }
    return out;
  }

  getPublicState(): InkPaperPublicState {
    return {
      config: {
        ...this.config,
        photoSlots: this.config.photoSlots.map((s) => ({ ...s })),
      },
      content: {
        ...this.content,
        strokes: this.content.strokes,
      },
      photoUrl: this.getPhotoUrl(),
      slotPhotoUrls: this.buildSlotPhotoUrls(),
      magicianCount: this.magicianSockets.size,
      spectatorCount: this.spectatorSockets.size,
      lastSaveEvent: this.lastSaveEvent ? { ...this.lastSaveEvent } : null,
      spectatorSavedAt: this.spectatorSavedAt,
    };
  }

  registerMagician(ws: WebSocket): void {
    this.spectatorSockets.delete(ws);
    this.magicianSockets.add(ws);
    this.send(ws, { type: 'inkpaper:state', state: this.getPublicState() });
    this.broadcastCounts();
  }

  registerSpectator(ws: WebSocket): void {
    this.magicianSockets.delete(ws);
    this.spectatorSockets.add(ws);
    this.send(ws, { type: 'inkpaper:state', state: this.getPublicState() });
    this.broadcastCounts();
  }

  unregister(ws: WebSocket): void {
    const mRemoved = this.magicianSockets.delete(ws);
    const sRemoved = this.spectatorSockets.delete(ws);
    if (mRemoved || sRemoved) {
      this.broadcastCounts();
    }
  }

  private mergeConfig(patch: Partial<InkPaperConfig>): InkPaperConfig {
    const prev = this.config;
    const prevSlots =
      Array.isArray(prev.photoSlots) && prev.photoSlots.length === 5
        ? prev.photoSlots
        : createDefaultPhotoSlots();

    const incomingSlots = Array.isArray(patch.photoSlots) ? patch.photoSlots : null;
    const photoSlots: InkPaperPhotoSlot[] = prevSlots.map((existing) => {
      const inc = incomingSlots?.find((x) => Number(x?.slot) === existing.slot);
      if (!inc) return { ...existing };
      return {
        slot: existing.slot,
        label:
          typeof inc.label === 'string' && inc.label.trim()
            ? inc.label.trim().slice(0, 24)
            : existing.label,
        hasCustomPhoto:
          typeof inc.hasCustomPhoto === 'boolean' ? inc.hasCustomPhoto : existing.hasCustomPhoto,
        defaultUrl: DEFAULT_INKPAPER_SLOT_META[existing.slot]?.url ?? null,
        version:
          typeof inc.version === 'number' && Number.isFinite(inc.version)
            ? Math.max(1, Math.floor(inc.version))
            : existing.version,
        paperX: clamp(inc.paperX ?? existing.paperX, 0.05, 0.95, existing.paperX),
        paperY: clamp(inc.paperY ?? existing.paperY, 0.05, 0.95, existing.paperY),
        paperWidth: clamp(inc.paperWidth ?? existing.paperWidth, 0.12, 0.95, existing.paperWidth),
        paperHeight: clamp(inc.paperHeight ?? existing.paperHeight, 0.08, 0.85, existing.paperHeight),
        paperRotationDeg: clamp(
          inc.paperRotationDeg ?? existing.paperRotationDeg,
          -45,
          45,
          existing.paperRotationDeg
        ),
        paperSkewDeg: clamp(inc.paperSkewDeg ?? existing.paperSkewDeg, -25, 25, existing.paperSkewDeg),
      };
    });

    const switchingSlot = patch.activeSlot !== undefined && sanitizeSlot(patch.activeSlot, prev.activeSlot) !== prev.activeSlot;
    const activeSlot = sanitizeSlot(patch.activeSlot, prev.activeSlot);

    const alignmentTouched =
      !switchingSlot &&
      (patch.paperX !== undefined ||
        patch.paperY !== undefined ||
        patch.paperWidth !== undefined ||
        patch.paperHeight !== undefined ||
        patch.paperRotationDeg !== undefined ||
        patch.paperSkewDeg !== undefined);

    const activeIndex = photoSlots.findIndex((s) => s.slot === activeSlot);
    if (activeIndex >= 0 && alignmentTouched) {
      const cur = photoSlots[activeIndex];
      photoSlots[activeIndex] = {
        ...cur,
        paperX: clamp(patch.paperX ?? cur.paperX, 0.05, 0.95, cur.paperX),
        paperY: clamp(patch.paperY ?? cur.paperY, 0.05, 0.95, cur.paperY),
        paperWidth: clamp(patch.paperWidth ?? cur.paperWidth, 0.12, 0.95, cur.paperWidth),
        paperHeight: clamp(patch.paperHeight ?? cur.paperHeight, 0.08, 0.85, cur.paperHeight),
        paperRotationDeg: clamp(
          patch.paperRotationDeg ?? cur.paperRotationDeg,
          -45,
          45,
          cur.paperRotationDeg
        ),
        paperSkewDeg: clamp(patch.paperSkewDeg ?? cur.paperSkewDeg, -25, 25, cur.paperSkewDeg),
      };
    }

    const activeEntry = photoSlots[activeIndex >= 0 ? activeIndex : 0];

    const fontStyle: InkPaperFontStyle =
      patch.fontStyle === 'handwriting' ||
      patch.fontStyle === 'marker' ||
      patch.fontStyle === 'chalk' ||
      patch.fontStyle === 'serif' ||
      patch.fontStyle === 'mono'
        ? patch.fontStyle
        : prev.fontStyle;
    const blendMode: InkPaperBlendMode =
      patch.blendMode === 'normal' || patch.blendMode === 'multiply'
        ? patch.blendMode
        : prev.blendMode;
    const saveMode: InkPaperSaveMode =
      patch.saveMode === 'on_done' ||
      patch.saveMode === 'auto_idle' ||
      patch.saveMode === 'face_down' ||
      patch.saveMode === 'magician_only'
        ? patch.saveMode
        : prev.saveMode;
    const calcTheme: InkPaperCalcTheme =
      patch.calcTheme === 'auto' ||
      patch.calcTheme === 'ios' ||
      patch.calcTheme === 'android' ||
      patch.calcTheme === 'samsung' ||
      patch.calcTheme === 'xiaomi' ||
      patch.calcTheme === 'oneplus'
        ? patch.calcTheme
        : prev.calcTheme;

    return {
      defaultTab: sanitizeTab(patch.defaultTab, prev.defaultTab),
      allowTabSwitching:
        typeof patch.allowTabSwitching === 'boolean'
          ? patch.allowTabSwitching
          : prev.allowTabSwitching,
      activeSlot,
      photoSlots,
      paperX: activeEntry.paperX,
      paperY: activeEntry.paperY,
      paperWidth: activeEntry.paperWidth,
      paperHeight: activeEntry.paperHeight,
      paperRotationDeg: activeEntry.paperRotationDeg,
      paperSkewDeg: activeEntry.paperSkewDeg,
      fontStyle,
      inkColor: sanitizeColor(patch.inkColor, prev.inkColor),
      headerLabel:
        typeof patch.headerLabel === 'string'
          ? patch.headerLabel.slice(0, 48)
          : prev.headerLabel,
      footerLabel:
        typeof patch.footerLabel === 'string'
          ? patch.footerLabel.slice(0, 60)
          : prev.footerLabel,
      fontSizeScale: clamp(patch.fontSizeScale ?? prev.fontSizeScale, 0.45, 2.2, prev.fontSizeScale),
      opacity: clamp(patch.opacity ?? prev.opacity, 0.2, 1, prev.opacity),
      blurPx: clamp(patch.blurPx ?? prev.blurPx, 0, 3, prev.blurPx),
      blendMode,
      saveMode,
      idleSaveDelaySec: clamp(
        patch.idleSaveDelaySec ?? prev.idleSaveDelaySec,
        1.5,
        30,
        prev.idleSaveDelaySec
      ),
      showSavedPreview:
        typeof patch.showSavedPreview === 'boolean'
          ? patch.showSavedPreview
          : prev.showSavedPreview,
      useCustomPhoto: activeEntry.hasCustomPhoto,
      photoVersion: activeEntry.version,
      calcTheme,
      spectatorTitle:
        typeof patch.spectatorTitle === 'string' && patch.spectatorTitle.trim()
          ? patch.spectatorTitle.trim().slice(0, 28)
          : prev.spectatorTitle,
    };
  }

  updateConfig(patch: Partial<InkPaperConfig>): InkPaperPublicState {
    this.config = this.mergeConfig(patch);
    this.onConfigChange?.(this.config);
    this.broadcastAll({ type: 'inkpaper:state', state: this.getPublicState() });
    return this.getPublicState();
  }

  selectSlot(rawSlot: unknown): InkPaperPublicState {
    const slot = sanitizeSlot(rawSlot, this.config.activeSlot);
    return this.updateConfig({ activeSlot: slot });
  }

  markSlotPhotoUploaded(rawSlot: unknown): InkPaperPublicState {
    const slot = sanitizeSlot(rawSlot, this.config.activeSlot);
    const nextSlots = this.config.photoSlots.map((s) =>
      s.slot === slot
        ? { ...s, hasCustomPhoto: true, version: s.version + 1 }
        : { ...s }
    );
    const target = nextSlots.find((s) => s.slot === slot) ?? nextSlots[0];
    this.config = {
      ...this.config,
      activeSlot: slot,
      photoSlots: nextSlots,
      paperX: target.paperX,
      paperY: target.paperY,
      paperWidth: target.paperWidth,
      paperHeight: target.paperHeight,
      paperRotationDeg: target.paperRotationDeg,
      paperSkewDeg: target.paperSkewDeg,
      useCustomPhoto: target.hasCustomPhoto,
      photoVersion: target.version,
    };
    this.onConfigChange?.(this.config);
    this.broadcastAll({ type: 'inkpaper:state', state: this.getPublicState() });
    return this.getPublicState();
  }

  clearSlotPhoto(rawSlot: unknown): InkPaperPublicState {
    const slot = sanitizeSlot(rawSlot, this.config.activeSlot);
    const nextSlots = this.config.photoSlots.map((s) => {
      if (s.slot !== slot) return { ...s };
      const meta = DEFAULT_INKPAPER_SLOT_META[slot];
      if (meta.url) {
        return {
          ...s,
          label: meta.label,
          hasCustomPhoto: false,
          defaultUrl: meta.url,
          version: s.version + 1,
          ...meta.alignment,
        };
      }
      return {
        ...s,
        hasCustomPhoto: false,
        defaultUrl: null,
        version: s.version + 1,
      };
    });

    // If clearing an empty non-1 active slot, fall back to Slot 1
    let nextActiveSlot = this.config.activeSlot;
    const clearedEntry = nextSlots.find((s) => s.slot === slot);
    if (nextActiveSlot === slot && clearedEntry && !clearedEntry.hasCustomPhoto && !clearedEntry.defaultUrl) {
      nextActiveSlot = 1;
    }
    const activeEntry = nextSlots.find((s) => s.slot === nextActiveSlot) ?? nextSlots[0];

    this.config = {
      ...this.config,
      activeSlot: nextActiveSlot,
      photoSlots: nextSlots,
      paperX: activeEntry.paperX,
      paperY: activeEntry.paperY,
      paperWidth: activeEntry.paperWidth,
      paperHeight: activeEntry.paperHeight,
      paperRotationDeg: activeEntry.paperRotationDeg,
      paperSkewDeg: activeEntry.paperSkewDeg,
      useCustomPhoto: activeEntry.hasCustomPhoto,
      photoVersion: activeEntry.version,
    };
    this.onConfigChange?.(this.config);
    this.broadcastAll({ type: 'inkpaper:state', state: this.getPublicState() });
    return this.getPublicState();
  }

  updateContent(
    patch: {
      activeTab?: unknown;
      strokes?: unknown;
      noteText?: unknown;
      calcExpression?: unknown;
      calcValue?: unknown;
    },
    sender?: WebSocket
  ): InkPaperPublicState {
    const nextTab =
      patch.activeTab !== undefined
        ? sanitizeTab(patch.activeTab, this.content.activeTab)
        : this.content.activeTab;

    this.content = {
      activeTab: nextTab,
      strokes: patch.strokes !== undefined ? sanitizeStrokes(patch.strokes) : this.content.strokes,
      noteText:
        typeof patch.noteText === 'string'
          ? patch.noteText.slice(0, 600)
          : this.content.noteText,
      calcExpression:
        typeof patch.calcExpression === 'string'
          ? patch.calcExpression.slice(0, 80)
          : this.content.calcExpression,
      calcValue:
        typeof patch.calcValue === 'string'
          ? patch.calcValue.slice(0, 48)
          : this.content.calcValue,
      updatedAt: Date.now(),
      revision: this.content.revision + 1,
    };

    const payload = { type: 'inkpaper:content', content: this.content };
    this.broadcastAllExcept(payload, sender);
    return this.getPublicState();
  }

  triggerSave(source: InkPaperSaveEvent['source'], tab?: unknown): InkPaperPublicState {
    const resolvedTab = sanitizeTab(tab, this.content.activeTab);
    this.lastSaveEvent = {
      id: this.saveEventSeq++,
      source,
      tab: resolvedTab,
      timestamp: Date.now(),
    };
    this.broadcastAll({
      type: 'inkpaper:save_now',
      event: this.lastSaveEvent,
      content: this.content,
    });
    return this.getPublicState();
  }

  markSpectatorSaved(): InkPaperPublicState {
    this.spectatorSavedAt = Date.now();
    this.broadcastMagicians({
      type: 'inkpaper:saved_ack',
      spectatorSavedAt: this.spectatorSavedAt,
    });
    return this.getPublicState();
  }

  resetSession(): InkPaperPublicState {
    this.content = {
      activeTab: this.config.defaultTab,
      strokes: [],
      noteText: '',
      calcExpression: '',
      calcValue: '0',
      updatedAt: Date.now(),
      revision: this.content.revision + 1,
    };
    this.lastSaveEvent = null;
    this.spectatorSavedAt = null;
    this.broadcastAll({ type: 'inkpaper:state', state: this.getPublicState() });
    return this.getPublicState();
  }

  private broadcastCounts(): void {
    const payload = {
      type: 'inkpaper:counts',
      magicianCount: this.magicianSockets.size,
      spectatorCount: this.spectatorSockets.size,
    };
    this.broadcastAll(payload);
  }

  private broadcastMagicians(payload: unknown): void {
    for (const ws of this.magicianSockets) this.send(ws, payload);
  }

  private broadcastAll(payload: unknown): void {
    for (const ws of this.magicianSockets) this.send(ws, payload);
    for (const ws of this.spectatorSockets) this.send(ws, payload);
  }

  private broadcastAllExcept(payload: unknown, exclude?: WebSocket): void {
    for (const ws of this.magicianSockets) {
      if (ws !== exclude) this.send(ws, payload);
    }
    for (const ws of this.spectatorSockets) {
      if (ws !== exclude) this.send(ws, payload);
    }
  }

  private send(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === 1) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // ignore broken socket
      }
    }
  }
}
