import type { WebSocket } from 'ws';

export type StrangerMode = 'recorded_call' | 'live_stranger' | 'auto_advance';
export type StrangerRevealKind = 'card' | 'birthday' | 'number' | 'word';
export type StrangerDialerTheme = 'auto' | 'ios' | 'samsung' | 'google' | 'oneplus' | 'xiaomi';
export type StrangerRingRegion = 'IN' | 'US' | 'UK';
export type StrangerScriptLanguage = 'hi-IN' | 'pa-IN' | 'en-IN' | 'en-US';
export type StrangerAmbienceLevel = 'off' | 'subtle' | 'street';
export type StrangerBuiltInPack = 'hindi_nishi' | 'punjabi_parveen' | 'custom_only';
export type StrangerPauseMode = 'auto_timed' | 'manual_tap';
export type StrangerCallStatus = 'idle' | 'ringing' | 'connected' | 'ended';
export type StrangerRevealSource = 'manual' | 'deck' | 'calc' | 'notes' | 'doodle';

export interface StrangerDoodleData {
  imageDataUrl: string;
  strokesCount: number;
  detectedLabel: string;
  customLabel: string;
  updatedAt: number;
}

export interface StrangerContact {
  id: string;
  name: string;
  phone: string;
  note?: string;
}

export interface StrangerConfig {
  mode: StrangerMode;
  dialerTheme: StrangerDialerTheme;
  ringRegion: StrangerRingRegion;
  ringDurationSec: number;
  scriptLanguage: StrangerScriptLanguage;
  builtInCallPack: StrangerBuiltInPack;
  selectedSlot: number;
  slotLabels: Record<string, string>;
  pauseMode: StrangerPauseMode;
  pauseScale: number;
  useCustomRecording: boolean;
  useDoodleInCall: boolean;
  phoneAudioFilter: boolean;
  callAmbience: StrangerAmbienceLevel;
  customIntroText: string;
  customRevealText: string;
  customOutroText: string;
  strangers: StrangerContact[];
  activeStrangerIndex: number;
  whatsappGroupUrl: string;
}

export interface StrangerRevealTarget {
  kind: StrangerRevealKind;
  label: string;
  source: StrangerRevealSource;
  updatedAt: number;
}

export interface StrangerCallSnapshot {
  eventId: string;
  dialedNumber: string;
  modeUsed: StrangerMode;
  strangerName: string;
  strangerPhone: string;
  revealLabel: string;
  revealKind: StrangerRevealKind;
  status: StrangerCallStatus;
  startedAt: number;
  endedAt: number | null;
}

export interface StrangerPublicState {
  config: StrangerConfig;
  activeReveal: StrangerRevealTarget;
  doodle: StrangerDoodleData | null;
  call: StrangerCallSnapshot | null;
  spectatorCount: number;
  cueCount: number;
  routineLocked: boolean;
}

export const STRANGER_LANGUAGE_PRESETS: Record<
  'hi-IN' | 'pa-IN',
  {
    label: string;
    intro: string;
    reveal: string;
    outro: string;
  }
> = {
  'hi-IN': {
    label: 'Hindi',
    intro:
      'Haan... hello? Kaun bol raha hai? Sorry, shayad galat number lag gaya... ek second, aap koi game ya magic show mein ho kya?',
    reveal:
      'Achha ruko... ajeeb baat hai, mere dimaag mein abhi bilkul ek hi cheez aa rahi hai... {VALUE}. Kya yahi tha?',
    outro:
      'Are bhai serious?! Mujhe to laga prank call hai! Chalo enjoy karo, bye!',
  },
  'pa-IN': {
    label: 'Punjabi',
    intro:
      'Hanji... hello? Kaun bol reha ae? Yara shayad wrong number lag gaya... ek minute, tusi koi magic show ya game vich ho ki?',
    reveal:
      'Achha ruko... pata nahi kyon, mere dimag vich hun bilkul ek hi cheez aa rahi ae... {VALUE}. Eh hi si na?',
    outro:
      'Oye serious?! Mainu ta lagga prank call ae! Chalo vadiya, enjoy karo, sat sri akal!',
  },
};

export const DEFAULT_STRANGER_CONFIG: StrangerConfig = {
  mode: 'recorded_call',
  dialerTheme: 'auto',
  ringRegion: 'IN',
  ringDurationSec: 7,
  scriptLanguage: 'hi-IN',
  builtInCallPack: 'hindi_nishi',
  selectedSlot: 1,
  slotLabels: {
    '1': 'Hindi · Ace of Spades (Nishi)',
    '2': 'Punjabi · Queen of Hearts (Parveen)',
    '3': '',
    '4': '',
    '5': '',
    '6': '',
    '7': '',
    '8': '',
    '9': '',
  },
  pauseMode: 'auto_timed',
  pauseScale: 1.0,
  useCustomRecording: true,
  useDoodleInCall: true,
  phoneAudioFilter: true,
  callAmbience: 'subtle',
  customIntroText: STRANGER_LANGUAGE_PRESETS['hi-IN'].intro,
  customRevealText: STRANGER_LANGUAGE_PRESETS['hi-IN'].reveal,
  customOutroText: STRANGER_LANGUAGE_PRESETS['hi-IN'].outro,
  strangers: [
    {
      id: 'st_1',
      name: 'Stranger 1 (Primary)',
      phone: '',
      note: 'Pehle inko call jayegi',
    },
    {
      id: 'st_2',
      name: 'Stranger 2 (Backup)',
      phone: '',
      note: 'No answer par auto-advance',
    },
  ],
  activeStrangerIndex: 0,
  whatsappGroupUrl: '',
};

export const DEFAULT_STRANGER_REVEAL: StrangerRevealTarget = {
  kind: 'card',
  label: 'Ace of Spades',
  source: 'manual',
  updatedAt: Date.now(),
};

const VALID_MODES: StrangerMode[] = ['recorded_call', 'live_stranger', 'auto_advance'];
const VALID_KINDS: StrangerRevealKind[] = ['card', 'birthday', 'number', 'word'];
const VALID_THEMES: StrangerDialerTheme[] = ['auto', 'ios', 'samsung', 'google', 'oneplus', 'xiaomi'];
const VALID_REGIONS: StrangerRingRegion[] = ['IN', 'US', 'UK'];
const VALID_LANGS: StrangerScriptLanguage[] = ['hi-IN', 'pa-IN', 'en-IN', 'en-US'];
const VALID_AMBIENCE: StrangerAmbienceLevel[] = ['off', 'subtle', 'street'];
const VALID_PACKS: StrangerBuiltInPack[] = ['hindi_nishi', 'punjabi_parveen', 'custom_only'];
const VALID_PAUSE_MODES: StrangerPauseMode[] = ['auto_timed', 'manual_tap'];
const VALID_SOURCES: StrangerRevealSource[] = ['manual', 'deck', 'calc', 'notes', 'doodle'];
const VALID_CALL_STATUSES: StrangerCallStatus[] = ['idle', 'ringing', 'connected', 'ended'];

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizePhone(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[^0-9+*#,;\-\s()]/g, '')
    .trim()
    .slice(0, 24);
}

function sanitizeUrl(raw: unknown): string {
  const s = sanitizeText(raw, 280);
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function sanitizeStrangers(raw: unknown): StrangerContact[] {
  if (!Array.isArray(raw)) return DEFAULT_STRANGER_CONFIG.strangers.map((s) => ({ ...s }));
  const cleaned = raw
    .slice(0, 5)
    .map((entry, idx): StrangerContact => {
      const e = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      return {
        id: sanitizeText(e.id || `st_${idx + 1}`, 24) || `st_${idx + 1}`,
        name: sanitizeText(e.name || `Stranger ${idx + 1}`, 48) || `Stranger ${idx + 1}`,
        phone: sanitizePhone(e.phone),
        note: sanitizeText(e.note, 80),
      };
    });
  return cleaned.length > 0 ? cleaned : DEFAULT_STRANGER_CONFIG.strangers.map((s) => ({ ...s }));
}

export class StrangerHub {
  private config: StrangerConfig = {
    ...DEFAULT_STRANGER_CONFIG,
    strangers: DEFAULT_STRANGER_CONFIG.strangers.map((s) => ({ ...s })),
  };
  private activeReveal: StrangerRevealTarget = { ...DEFAULT_STRANGER_REVEAL };
  private doodle: StrangerDoodleData | null = null;
  private call: StrangerCallSnapshot | null = null;
  private routineLocked = true;

  private magicians = new Set<WebSocket>();
  private spectators = new Set<WebSocket>();
  private cues = new Set<WebSocket>();

  register(ws: WebSocket, role: 'magician' | 'spectator' | 'cue'): void {
    if (role === 'magician') {
      this.magicians.add(ws);
      this.send(ws, { type: 'stranger:state', state: this.getPublicState() });
      return;
    }
    if (role === 'cue') {
      this.cues.add(ws);
      this.send(ws, { type: 'stranger:cue_sync', ...this.pollForCue() });
      this.broadcastMagicians();
      return;
    }
    this.spectators.add(ws);
    this.send(ws, { type: 'stranger:ready', ...this.pollForSpectator() });
    this.broadcastMagicians();
  }

  unregister(ws: WebSocket): void {
    const changed = this.spectators.delete(ws) || this.cues.delete(ws);
    this.magicians.delete(ws);
    if (changed) this.broadcastMagicians();
  }

  getPublicState(): StrangerPublicState {
    return {
      config: {
        ...this.config,
        slotLabels: { ...this.config.slotLabels },
        strangers: this.config.strangers.map((s) => ({ ...s })),
      },
      activeReveal: { ...this.activeReveal },
      doodle: this.doodle ? { ...this.doodle } : null,
      call: this.call ? { ...this.call } : null,
      spectatorCount: this.spectators.size,
      cueCount: this.cues.size,
      routineLocked: this.routineLocked,
    };
  }

  updateConfig(patch: Partial<StrangerConfig>): StrangerPublicState {
    if (patch.mode && VALID_MODES.includes(patch.mode)) {
      this.config.mode = patch.mode;
    }
    if (patch.dialerTheme && VALID_THEMES.includes(patch.dialerTheme)) {
      this.config.dialerTheme = patch.dialerTheme;
    }
    if (patch.ringRegion && VALID_REGIONS.includes(patch.ringRegion)) {
      this.config.ringRegion = patch.ringRegion;
    }
    if (typeof patch.ringDurationSec === 'number' && Number.isFinite(patch.ringDurationSec)) {
      this.config.ringDurationSec = Math.max(3, Math.min(16, Math.round(patch.ringDurationSec)));
    }
    if (patch.scriptLanguage && VALID_LANGS.includes(patch.scriptLanguage)) {
      this.config.scriptLanguage = patch.scriptLanguage;
    }
    if (patch.builtInCallPack && VALID_PACKS.includes(patch.builtInCallPack)) {
      this.config.builtInCallPack = patch.builtInCallPack;
    }
    if (typeof patch.selectedSlot === 'number' && Number.isInteger(patch.selectedSlot)) {
      const clamped = Math.max(1, Math.min(9, patch.selectedSlot));
      this.config.selectedSlot = clamped;
      if (clamped === 1) {
        this.config.builtInCallPack = 'hindi_nishi';
        this.config.scriptLanguage = 'hi-IN';
      } else if (clamped === 2) {
        this.config.builtInCallPack = 'punjabi_parveen';
        this.config.scriptLanguage = 'pa-IN';
      }
    }
    if (patch.slotLabels && typeof patch.slotLabels === 'object') {
      const next = { ...this.config.slotLabels };
      for (let i = 1; i <= 9; i++) {
        const key = String(i);
        if (typeof patch.slotLabels[key] === 'string') {
          next[key] = sanitizeText(patch.slotLabels[key], 64);
        }
      }
      this.config.slotLabels = next;
    }
    if (patch.pauseMode && VALID_PAUSE_MODES.includes(patch.pauseMode)) {
      this.config.pauseMode = patch.pauseMode;
    }
    if (typeof patch.pauseScale === 'number' && Number.isFinite(patch.pauseScale)) {
      this.config.pauseScale = Math.max(0.5, Math.min(2.2, Number(patch.pauseScale.toFixed(2))));
    }
    if (typeof patch.useCustomRecording === 'boolean') {
      this.config.useCustomRecording = patch.useCustomRecording;
    }
    if (typeof patch.useDoodleInCall === 'boolean') {
      this.config.useDoodleInCall = patch.useDoodleInCall;
    }
    if (typeof patch.phoneAudioFilter === 'boolean') {
      this.config.phoneAudioFilter = patch.phoneAudioFilter;
    }
    if (patch.callAmbience && VALID_AMBIENCE.includes(patch.callAmbience)) {
      this.config.callAmbience = patch.callAmbience;
    }
    if (typeof patch.customIntroText === 'string') {
      this.config.customIntroText = sanitizeText(patch.customIntroText, 360);
    }
    if (typeof patch.customRevealText === 'string') {
      this.config.customRevealText = sanitizeText(patch.customRevealText, 360);
    }
    if (typeof patch.customOutroText === 'string') {
      this.config.customOutroText = sanitizeText(patch.customOutroText, 240);
    }
    if (patch.strangers !== undefined) {
      this.config.strangers = sanitizeStrangers(patch.strangers);
      if (this.config.activeStrangerIndex >= this.config.strangers.length) {
        this.config.activeStrangerIndex = 0;
      }
    }
    if (
      typeof patch.activeStrangerIndex === 'number' &&
      Number.isInteger(patch.activeStrangerIndex)
    ) {
      this.config.activeStrangerIndex = Math.max(
        0,
        Math.min(this.config.strangers.length - 1, patch.activeStrangerIndex)
      );
    }
    if (typeof patch.whatsappGroupUrl === 'string') {
      this.config.whatsappGroupUrl = sanitizeUrl(patch.whatsappGroupUrl);
    }

    this.broadcastAll();
    return this.getPublicState();
  }

  setReveal(input: {
    kind?: unknown;
    label?: unknown;
    source?: unknown;
  }): StrangerPublicState {
    const kind =
      typeof input.kind === 'string' && VALID_KINDS.includes(input.kind as StrangerRevealKind)
        ? (input.kind as StrangerRevealKind)
        : this.activeReveal.kind;
    const label = sanitizeText(input.label, 120);
    const source =
      typeof input.source === 'string' && VALID_SOURCES.includes(input.source as StrangerRevealSource)
        ? (input.source as StrangerRevealSource)
        : 'manual';

    if (label) {
      this.activeReveal = {
        kind,
        label,
        source,
        updatedAt: Date.now(),
      };
      if (source === 'doodle') {
        this.config.useDoodleInCall = true;
      } else {
        this.config.useDoodleInCall = false;
      }
      this.broadcastAll();
    }
    return this.getPublicState();
  }

  setDoodle(input: {
    imageDataUrl?: unknown;
    strokesCount?: unknown;
    detectedLabel?: unknown;
    customLabel?: unknown;
  }): StrangerPublicState {
    const rawImg = String(input.imageDataUrl ?? '').trim();
    const validImg = /^data:image\/(png|jpeg|webp);base64,/i.test(rawImg)
      ? rawImg.slice(0, 260_000)
      : '';
    const detectedLabel = sanitizeText(input.detectedLabel, 80);
    const customLabel = sanitizeText(input.customLabel, 120);
    const strokesCount =
      typeof input.strokesCount === 'number' && Number.isFinite(input.strokesCount)
        ? Math.max(0, Math.min(500, Math.round(input.strokesCount)))
        : 0;

    if (!validImg && !customLabel && !detectedLabel) {
      return this.getPublicState();
    }

    this.doodle = {
      imageDataUrl: validImg || this.doodle?.imageDataUrl || '',
      strokesCount: strokesCount || this.doodle?.strokesCount || 1,
      detectedLabel: detectedLabel || this.doodle?.detectedLabel || 'Drawing',
      customLabel,
      updatedAt: Date.now(),
    };

    const effectiveLabel = customLabel || detectedLabel || 'Drawing';
    this.config.useDoodleInCall = true;
    this.activeReveal = {
      kind: 'word',
      label: effectiveLabel,
      source: 'doodle',
      updatedAt: Date.now(),
    };

    this.broadcastAll();
    return this.getPublicState();
  }

  clearDoodle(): StrangerPublicState {
    this.doodle = null;
    this.config.useDoodleInCall = false;
    if (this.activeReveal.source === 'doodle') {
      this.activeReveal = { ...DEFAULT_STRANGER_REVEAL, updatedAt: Date.now() };
    }
    this.broadcastAll();
    return this.getPublicState();
  }

  advanceStranger(): StrangerPublicState {
    const count = this.config.strangers.length;
    if (count > 0) {
      this.config.activeStrangerIndex = (this.config.activeStrangerIndex + 1) % count;
    }
    this.broadcastAll();
    return this.getPublicState();
  }

  startCall(payload: {
    dialedNumber?: unknown;
    modeUsed?: unknown;
    strangerName?: unknown;
    strangerPhone?: unknown;
  }): StrangerPublicState {
    const dialed = sanitizePhone(payload.dialedNumber) || '0000000000';
    const modeUsed =
      typeof payload.modeUsed === 'string' && VALID_MODES.includes(payload.modeUsed as StrangerMode)
        ? (payload.modeUsed as StrangerMode)
        : this.config.mode;
    const current = this.config.strangers[this.config.activeStrangerIndex];
    this.call = {
      eventId: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      dialedNumber: dialed,
      modeUsed,
      strangerName: sanitizeText(payload.strangerName ?? current?.name ?? 'Stranger', 48),
      strangerPhone: sanitizePhone(payload.strangerPhone ?? current?.phone ?? ''),
      revealLabel: this.activeReveal.label,
      revealKind: this.activeReveal.kind,
      status: 'ringing',
      startedAt: Date.now(),
      endedAt: null,
    };
    this.broadcastAll();
    return this.getPublicState();
  }

  updateCallStatus(status: unknown): StrangerPublicState {
    if (!this.call) return this.getPublicState();
    const s =
      typeof status === 'string' && VALID_CALL_STATUSES.includes(status as StrangerCallStatus)
        ? (status as StrangerCallStatus)
        : null;
    if (!s) return this.getPublicState();
    this.call = {
      ...this.call,
      status: s,
      endedAt: s === 'ended' ? Date.now() : this.call.endedAt,
    };
    this.broadcastAll();
    return this.getPublicState();
  }

  setRoutineLocked(locked: boolean): StrangerPublicState {
    this.routineLocked = Boolean(locked);
    this.broadcastSpectators();
    this.broadcastMagicians();
    return this.getPublicState();
  }

  resetRoutine(): StrangerPublicState {
    this.call = null;
    this.routineLocked = true;
    this.config.activeStrangerIndex = 0;
    for (const ws of this.spectators) {
      this.send(ws, { type: 'stranger:reset', ...this.pollForSpectator() });
    }
    this.broadcastCues();
    this.broadcastMagicians();
    return this.getPublicState();
  }

  pollForSpectator() {
    return {
      config: {
        ...this.config,
        strangers: this.config.strangers.map((s) => ({ ...s })),
      },
      activeReveal: { ...this.activeReveal },
      doodle: this.doodle ? { ...this.doodle } : null,
      call: this.call ? { ...this.call } : null,
      routineLocked: this.routineLocked,
    };
  }

  pollForCue() {
    return {
      activeReveal: { ...this.activeReveal },
      doodle: this.doodle ? { ...this.doodle } : null,
      call: this.call ? { ...this.call } : null,
      strangerCount: this.config.strangers.length,
      activeStrangerIndex: this.config.activeStrangerIndex,
      activeStrangerName:
        this.config.strangers[this.config.activeStrangerIndex]?.name || 'Stranger 1',
    };
  }

  private broadcastAll(): void {
    this.broadcastMagicians();
    this.broadcastSpectators();
    this.broadcastCues();
  }

  private broadcastMagicians(): void {
    const state = this.getPublicState();
    for (const ws of this.magicians) {
      this.send(ws, { type: 'stranger:state', state });
    }
  }

  private broadcastSpectators(): void {
    const payload = { type: 'stranger:sync', ...this.pollForSpectator() };
    for (const ws of this.spectators) {
      this.send(ws, payload);
    }
  }

  private broadcastCues(): void {
    const payload = { type: 'stranger:cue_sync', ...this.pollForCue() };
    for (const ws of this.cues) {
      this.send(ws, payload);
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
