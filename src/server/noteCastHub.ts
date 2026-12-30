import crypto from 'crypto';
import type { WebSocket } from 'ws';
import { isValidCalcTheme, type CalcTheme } from './calcTeleportHub.ts';

export type NoteCastLang = 'en-IN' | 'hi-IN' | 'en-US';
export type NoteCastVoiceEngine = 'human_hd' | 'device';
export type NoteCastWordsMode = 'letter_by_letter' | 'word_by_word' | 'full_word';
export type NoteCastNumbersMode = 'digits' | 'natural';

export interface NoteCastConfig {
  theme: CalcTheme;
  noteTitle: string;
  language: NoteCastLang;
  voiceEngine: NoteCastVoiceEngine;
  wordsSpeakMode: NoteCastWordsMode;
  numbersSpeakMode: NoteCastNumbersMode;
  repeatCount: 1 | 2;
  chunkPauseMs: number;
  selectedVoiceURI: string;
  speechRate: number;
  speechVolume: number;
  leadChime: boolean;
  autoRevealOnErase: boolean;
  spareButtonMode: boolean;
  espPrefix: string;
  espSlots: string[];
}

export interface NoteCastEntry {
  id: string;
  text: string;
  title: string;
  erased: boolean;
  timestamp: number;
}

export interface NoteCastPublicState {
  config: NoteCastConfig;
  spectatorCount: number;
  activeNote: NoteCastEntry | null;
  liveTyping: string;
  liveTitle: string;
  history: NoteCastEntry[];
  updatedAt: number;
}

export interface NoteCastEsp32Payload {
  ok: true;
  value: string;
  erased: boolean;
  updatedAt: number;
  ssid0: string;
  count: number;
  values: string[];
  ssids: string[];
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function toWifiSafeSsid(raw: string, maxLen = 31): string {
  const cleaned = String(raw || '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '');
  return (cleaned || 'VALUE').slice(0, maxLen);
}

export function buildDefaultEspSlots(): string[] {
  const out: string[] = [];
  for (let i = 1; i <= 50; i++) {
    out.push(String(i).padStart(2, '0'));
  }
  return out;
}

export const DEFAULT_NOTECAST_CONFIG: NoteCastConfig = {
  theme: 'auto',
  noteTitle: '',
  language: 'en-IN',
  voiceEngine: 'human_hd',
  wordsSpeakMode: 'full_word',
  numbersSpeakMode: 'digits',
  repeatCount: 1,
  chunkPauseMs: 380,
  selectedVoiceURI: '',
  speechRate: 0.92,
  speechVolume: 0.95,
  leadChime: true,
  autoRevealOnErase: false,
  spareButtonMode: true,
  espPrefix: '',
  espSlots: buildDefaultEspSlots(),
};

function normalizeSlots(raw: unknown): string[] {
  if (!Array.isArray(raw)) return buildDefaultEspSlots();
  const out: string[] = [];
  for (let i = 0; i < 50; i++) {
    const val = sanitizeText(raw[i], 28);
    out.push(val || String(i + 1).padStart(2, '0'));
  }
  return out;
}

export class NoteCastHub {
  private config: NoteCastConfig = {
    ...DEFAULT_NOTECAST_CONFIG,
    espSlots: [...DEFAULT_NOTECAST_CONFIG.espSlots],
  };
  private persistHandler: ((cfg: NoteCastConfig) => void) | null = null;
  private activeNote: NoteCastEntry | null = null;
  private liveTyping = '';
  private liveTitle = '';
  private history: NoteCastEntry[] = [];
  private updatedAt = Date.now();
  private magicians = new Set<WebSocket>();
  private spectators = new Set<WebSocket>();

  setPersistHandler(fn: (cfg: NoteCastConfig) => void) {
    this.persistHandler = fn;
  }

  hydrateConfig(saved: Partial<NoteCastConfig>) {
    if (!saved || typeof saved !== 'object') return;
    this.applyConfigPatch(saved);
  }

  getPublicState(): NoteCastPublicState {
    return {
      config: {
        ...this.config,
        espSlots: [...this.config.espSlots],
      },
      spectatorCount: this.spectators.size,
      activeNote: this.activeNote ? { ...this.activeNote } : null,
      liveTyping: this.liveTyping,
      liveTitle: this.liveTitle,
      history: this.history.slice(0, 30).map((h) => ({ ...h })),
      updatedAt: this.updatedAt,
    };
  }

  getEsp32Payload(): NoteCastEsp32Payload {
    const prefix = toWifiSafeSsid(this.config.espPrefix, 8);
    const joinPrefix = (label: string) =>
      toWifiSafeSsid(prefix ? `${prefix}_${label}` : label, 31);

    const liveVal = this.activeNote?.text || this.liveTyping || '';
    const ssid0 = liveVal
      ? joinPrefix(`00_${liveVal}`)
      : joinPrefix('00_WAITING');

    const values = this.config.espSlots.slice(0, 50);
    while (values.length < 50) {
      values.push(String(values.length + 1).padStart(2, '0'));
    }

    const ssids = values.map((val, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      return joinPrefix(`${num}_${val}`);
    });

    return {
      ok: true,
      value: liveVal,
      erased: Boolean(this.activeNote?.erased),
      updatedAt: this.updatedAt,
      ssid0,
      count: 50,
      values,
      ssids,
    };
  }

  registerMagician(ws: WebSocket) {
    this.magicians.add(ws);
    this.send(ws, { type: 'notecast:state', state: this.getPublicState() });
  }

  registerSpectator(ws: WebSocket) {
    this.spectators.add(ws);
    this.send(ws, {
      type: 'notecast:ready',
      config: {
        theme: this.config.theme,
        noteTitle: this.config.noteTitle,
      },
    });
    this.broadcastMagicians();
  }

  unregister(ws: WebSocket) {
    const rmMag = this.magicians.delete(ws);
    const rmSpec = this.spectators.delete(ws);
    if (rmMag || rmSpec) {
      this.broadcastMagicians();
    }
  }

  private applyConfigPatch(patch: Partial<NoteCastConfig>) {
    if (isValidCalcTheme(patch.theme)) this.config.theme = patch.theme;
    if (typeof patch.noteTitle === 'string') {
      this.config.noteTitle = sanitizeText(patch.noteTitle, 60);
    }
    if (patch.language === 'en-IN' || patch.language === 'hi-IN' || patch.language === 'en-US') {
      this.config.language = patch.language;
    }
    if (patch.voiceEngine === 'human_hd' || patch.voiceEngine === 'device') {
      this.config.voiceEngine = patch.voiceEngine;
    }
    if (
      patch.wordsSpeakMode === 'letter_by_letter' ||
      patch.wordsSpeakMode === 'word_by_word' ||
      patch.wordsSpeakMode === 'full_word'
    ) {
      this.config.wordsSpeakMode = patch.wordsSpeakMode;
    }
    if (patch.numbersSpeakMode === 'digits' || patch.numbersSpeakMode === 'natural') {
      this.config.numbersSpeakMode = patch.numbersSpeakMode;
    }
    if (patch.repeatCount === 1 || patch.repeatCount === 2) {
      this.config.repeatCount = patch.repeatCount;
    }
    if (typeof patch.chunkPauseMs === 'number') {
      this.config.chunkPauseMs = Math.round(clamp(patch.chunkPauseMs, 150, 1000));
    }
    if (typeof patch.selectedVoiceURI === 'string') {
      this.config.selectedVoiceURI = patch.selectedVoiceURI.slice(0, 160);
    }
    if (typeof patch.speechRate === 'number') {
      this.config.speechRate = clamp(patch.speechRate, 0.65, 1.35);
    }
    if (typeof patch.speechVolume === 'number') {
      this.config.speechVolume = clamp(patch.speechVolume, 0.15, 1.0);
    }
    if (typeof patch.leadChime === 'boolean') this.config.leadChime = patch.leadChime;
    if (typeof patch.autoRevealOnErase === 'boolean') {
      this.config.autoRevealOnErase = patch.autoRevealOnErase;
    }
    if (typeof patch.spareButtonMode === 'boolean') {
      this.config.spareButtonMode = patch.spareButtonMode;
    }
    if (typeof patch.espPrefix === 'string') {
      this.config.espPrefix = sanitizeText(patch.espPrefix, 12);
    }
    if (Array.isArray(patch.espSlots)) {
      this.config.espSlots = normalizeSlots(patch.espSlots);
    }
  }

  updateConfig(patch: Partial<NoteCastConfig>): NoteCastPublicState {
    this.applyConfigPatch(patch);
    this.updatedAt = Date.now();
    this.persistHandler?.({
      ...this.config,
      espSlots: [...this.config.espSlots],
    });
    for (const ws of this.spectators) {
      this.send(ws, {
        type: 'notecast:config_sync',
        config: {
          theme: this.config.theme,
          noteTitle: this.config.noteTitle,
        },
      });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  /**
   * Silently tracks spectator typing on /nc.
   * Preserves the full text even when the spectator hits Backspace or clears everything to blank!
   */
  recordSpectatorInput(payload: {
    title?: unknown;
    body?: unknown;
    forceErase?: boolean;
  }): { event: NoteCastEntry | null; state: NoteCastPublicState } {
    const now = Date.now();
    const incomingTitle =
      payload.title !== undefined ? sanitizeText(payload.title, 80) : this.liveTitle;
    const incomingBody =
      payload.body !== undefined ? sanitizeText(payload.body, 400) : this.liveTyping;

    const prevBody = this.liveTyping;
    const prevPeak = this.activeNote?.text || '';

    this.liveTitle = incomingTitle;
    this.liveTyping = incomingBody;
    this.updatedAt = now;

    let emitted: NoteCastEntry | null = null;

    const clearedToBlank =
      payload.forceErase === true || (prevBody.length > 0 && incomingBody.length === 0);

    if (clearedToBlank && (prevPeak || prevBody)) {
      const savedText = prevPeak || prevBody;
      const entry: NoteCastEntry = {
        id: `nc_${now.toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
        text: savedText,
        title: this.activeNote?.title || incomingTitle,
        erased: true,
        timestamp: now,
      };
      this.activeNote = entry;
      this.pushHistory(entry);
      emitted = entry;
    } else if (incomingBody.length > 0) {
      // If spectator is simply backspacing the previous peak ("Manish" -> "Manis"), KEEP "Manish"!
      const isBackspacingPeak =
        prevPeak.length > incomingBody.length &&
        prevPeak.toLowerCase().startsWith(incomingBody.toLowerCase());

      if (!isBackspacingPeak) {
        const entry: NoteCastEntry = {
          id: `nc_${now.toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
          text: incomingBody,
          title: incomingTitle,
          erased: false,
          timestamp: now,
        };
        this.activeNote = entry;
        emitted = entry;
      }
    }

    const state = this.getPublicState();
    for (const ws of this.magicians) {
      this.send(ws, { type: 'notecast:event', event: emitted, state });
    }
    return { event: emitted, state };
  }

  private pushHistory(entry: NoteCastEntry) {
    if (
      this.history.length > 0 &&
      this.history[0].text.toLowerCase() === entry.text.toLowerCase() &&
      this.history[0].erased === entry.erased
    ) {
      this.history[0] = entry;
      return;
    }
    this.history.unshift(entry);
    if (this.history.length > 30) this.history.length = 30;
  }

  setManualValue(text: unknown, erased = true): NoteCastPublicState {
    const clean = sanitizeText(text, 200);
    if (!clean) return this.getPublicState();
    const now = Date.now();
    const entry: NoteCastEntry = {
      id: `nc_m_${now.toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
      text: clean,
      title: 'Manual',
      erased,
      timestamp: now,
    };
    this.activeNote = entry;
    this.pushHistory(entry);
    this.updatedAt = now;
    const state = this.getPublicState();
    for (const ws of this.magicians) {
      this.send(ws, { type: 'notecast:event', event: entry, state });
    }
    return state;
  }

  resetAll(): NoteCastPublicState {
    this.activeNote = null;
    this.liveTyping = '';
    this.liveTitle = '';
    this.history = [];
    this.updatedAt = Date.now();
    for (const ws of this.spectators) {
      this.send(ws, { type: 'notecast:reset' });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  private broadcastMagicians() {
    const state = this.getPublicState();
    for (const ws of this.magicians) {
      this.send(ws, { type: 'notecast:state', state });
    }
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }
}
