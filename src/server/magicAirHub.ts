import type { WebSocket } from 'ws';

export type MagicAirSpectatorMode = 'calc' | 'browser';
export type MagicAirEventKind =
  | 'calc_equals'
  | 'calc_expr'
  | 'calc_typing'
  | 'search_submit'
  | 'search_typing'
  | 'erase_reveal'
  | 'doodle_reveal';
export type MagicAirSpeakMode = 'word_by_word' | 'spell_letters' | 'digits' | 'natural';
export type MagicAirWordsMode = 'letter_by_letter' | 'word_by_word' | 'full_word';
export type MagicAirNumbersMode = 'digits' | 'natural';
export type MagicAirVoiceEngine = 'human_hd' | 'device';
export type MagicAirTriggerMode =
  | 'manual_reveal'
  | 'erase_only'
  | 'submit_and_erase'
  | 'live_typing';
export type MagicAirLanguage = 'en-IN' | 'hi-IN' | 'en-US';
export type MagicAirHumanVoice = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
export type MagicAirVoiceStyle = 'calm_whisper' | 'natural_friend' | 'clear_studio';

export const MAGIC_AIR_VOICE_OPTIONS: ReadonlyArray<{
  value: MagicAirHumanVoice;
  label: string;
}> = [
  { value: 'Kore', label: 'Kore · Warm Female (Natural)' },
  { value: 'Zephyr', label: 'Zephyr · Soft Female (Gentle)' },
  { value: 'Puck', label: 'Puck · Clear Male (Natural)' },
  { value: 'Charon', label: 'Charon · Deep Calm Male (Whisper)' },
  { value: 'Fenrir', label: 'Fenrir · Rich Warm Male (Steady)' },
];

export const MAGIC_AIR_STYLE_OPTIONS: ReadonlyArray<{
  value: MagicAirVoiceStyle;
  label: string;
}> = [
  { value: 'calm_whisper', label: 'Soft Real-Person Whisper' },
  { value: 'natural_friend', label: 'Natural Friend Tone' },
  { value: 'clear_studio', label: 'Clear Warm Studio' },
];

export interface MagicAirConfig {
  spectatorMode: MagicAirSpectatorMode;
  triggerMode: MagicAirTriggerMode;
  speakMode: MagicAirSpeakMode;
  wordsSpeakMode: MagicAirWordsMode;
  numbersSpeakMode: MagicAirNumbersMode;
  voiceEngine: MagicAirVoiceEngine;
  chunkPauseMs: number;
  speakTyping: boolean;
  language: MagicAirLanguage;
  humanVoice: MagicAirHumanVoice;
  voiceStyle: MagicAirVoiceStyle;
  selectedVoiceURI: string;
  speechRate: number; // 0.65 - 1.35
  speechVolume: number; // 0.15 - 1.0
  repeatCount: 1 | 2;
  leadChime: boolean;
  showRealisticResults: boolean;
}

export interface MagicAirEvent {
  id: string;
  kind: MagicAirEventKind;
  value: string; // e.g. "4582", "12 + 34 = 46", "Lion"
  rawDetail?: string; // e.g. "12 + 34"
  timestamp: number;
}

export interface MagicAirPublicState {
  config: MagicAirConfig;
  latestEvent: MagicAirEvent | null;
  events: MagicAirEvent[];
  spectatorCount: number;
  listenerCount: number;
  finishSeq: number;
}

export const DEFAULT_MAGIC_AIR_CONFIG: MagicAirConfig = {
  spectatorMode: 'browser',
  triggerMode: 'manual_reveal',
  speakMode: 'word_by_word',
  wordsSpeakMode: 'letter_by_letter',
  numbersSpeakMode: 'digits',
  voiceEngine: 'human_hd',
  chunkPauseMs: 380,
  speakTyping: false,
  language: 'en-IN',
  humanVoice: 'Kore',
  voiceStyle: 'calm_whisper',
  selectedVoiceURI: '',
  speechRate: 0.94,
  speechVolume: 0.95,
  repeatCount: 1,
  leadChime: true,
  showRealisticResults: true,
};

function sanitizeConfigPatch(base: MagicAirConfig, patch: Partial<MagicAirConfig>): MagicAirConfig {
  const next = { ...base };
  if (patch.spectatorMode === 'calc' || patch.spectatorMode === 'browser') {
    next.spectatorMode = patch.spectatorMode;
  }
  if (
    patch.triggerMode === 'manual_reveal' ||
    patch.triggerMode === 'erase_only' ||
    patch.triggerMode === 'submit_and_erase' ||
    patch.triggerMode === 'live_typing'
  ) {
    next.triggerMode = patch.triggerMode;
  }
  if (
    patch.speakMode === 'word_by_word' ||
    patch.speakMode === 'spell_letters' ||
    patch.speakMode === 'digits' ||
    patch.speakMode === 'natural'
  ) {
    next.speakMode = patch.speakMode;
  }
  if (
    patch.wordsSpeakMode === 'letter_by_letter' ||
    patch.wordsSpeakMode === 'word_by_word' ||
    patch.wordsSpeakMode === 'full_word'
  ) {
    next.wordsSpeakMode = patch.wordsSpeakMode;
  }
  if (patch.numbersSpeakMode === 'digits' || patch.numbersSpeakMode === 'natural') {
    next.numbersSpeakMode = patch.numbersSpeakMode;
  }
  if (patch.voiceEngine === 'human_hd' || patch.voiceEngine === 'device') {
    next.voiceEngine = patch.voiceEngine;
  }
  if (typeof patch.chunkPauseMs === 'number' && Number.isFinite(patch.chunkPauseMs)) {
    next.chunkPauseMs = Math.round(Math.max(150, Math.min(1200, patch.chunkPauseMs)));
  }
  if (typeof patch.selectedVoiceURI === 'string') {
    next.selectedVoiceURI = patch.selectedVoiceURI.slice(0, 160);
  }
  if (typeof patch.speakTyping === 'boolean') {
    next.speakTyping = patch.speakTyping;
  }
  if (patch.language === 'en-IN' || patch.language === 'hi-IN' || patch.language === 'en-US') {
    next.language = patch.language;
  }
  if (
    patch.humanVoice === 'Kore' ||
    patch.humanVoice === 'Zephyr' ||
    patch.humanVoice === 'Puck' ||
    patch.humanVoice === 'Charon' ||
    patch.humanVoice === 'Fenrir'
  ) {
    next.humanVoice = patch.humanVoice;
  }
  if (
    patch.voiceStyle === 'calm_whisper' ||
    patch.voiceStyle === 'natural_friend' ||
    patch.voiceStyle === 'clear_studio'
  ) {
    next.voiceStyle = patch.voiceStyle;
  }
  if (typeof patch.speechRate === 'number' && Number.isFinite(patch.speechRate)) {
    next.speechRate = Math.max(0.65, Math.min(1.4, patch.speechRate));
  }
  if (typeof patch.speechVolume === 'number' && Number.isFinite(patch.speechVolume)) {
    next.speechVolume = Math.max(0.15, Math.min(1.0, patch.speechVolume));
  }
  if (patch.repeatCount === 1 || patch.repeatCount === 2) {
    next.repeatCount = patch.repeatCount;
  }
  if (typeof patch.leadChime === 'boolean') {
    next.leadChime = patch.leadChime;
  }
  if (typeof patch.showRealisticResults === 'boolean') {
    next.showRealisticResults = patch.showRealisticResults;
  }
  return next;
}

export class MagicAirHub {
  private config: MagicAirConfig = { ...DEFAULT_MAGIC_AIR_CONFIG };
  private events: MagicAirEvent[] = [];
  private listeners = new Set<WebSocket>();
  private spectators = new Set<WebSocket>();
  private finishSeq = 0;
  private recentClientIds = new Set<string>();
  private persistHandler: ((cfg: MagicAirConfig) => void) | null = null;

  setPersistHandler(fn: (cfg: MagicAirConfig) => void): void {
    this.persistHandler = fn;
  }

  hydrateConfig(patch: Partial<MagicAirConfig>): void {
    this.config = sanitizeConfigPatch(this.config, patch);
  }

  getPublicState(): MagicAirPublicState {
    return {
      config: { ...this.config },
      latestEvent: this.events[0] ?? null,
      events: this.events.slice(0, 40),
      spectatorCount: this.spectators.size,
      listenerCount: this.listeners.size,
      finishSeq: this.finishSeq,
    };
  }

  register(ws: WebSocket, role: 'magician' | 'spectator'): void {
    if (role === 'magician') {
      this.listeners.add(ws);
    } else {
      this.spectators.add(ws);
    }
    this.send(ws, { type: 'air:state', state: this.getPublicState() });
    this.broadcastCounts();
  }

  unregister(ws: WebSocket): void {
    const changed = this.listeners.delete(ws) || this.spectators.delete(ws);
    if (changed) this.broadcastCounts();
  }

  updateConfig(patch: Partial<MagicAirConfig>): MagicAirPublicState {
    this.config = sanitizeConfigPatch(this.config, patch);
    try {
      this.persistHandler?.({ ...this.config });
    } catch {
      // ignore persistence errors
    }
    const state = this.getPublicState();
    this.broadcastAll({ type: 'air:state', state });
    return state;
  }

  pushEvent(input: {
    kind: MagicAirEventKind;
    value: string;
    rawDetail?: string;
    clientId?: string;
  }): MagicAirEvent | null {
    const cleanVal = String(input.value ?? '').trim().slice(0, 140);
    if (!cleanVal) return null;

    if (input.clientId) {
      const cid = String(input.clientId).slice(0, 64);
      if (this.recentClientIds.has(cid)) return null;
      this.recentClientIds.add(cid);
      if (this.recentClientIds.size > 100) {
        const first = this.recentClientIds.values().next().value;
        if (first) this.recentClientIds.delete(first);
      }
    }

    const validKind: MagicAirEventKind =
      input.kind === 'calc_equals' ||
      input.kind === 'calc_expr' ||
      input.kind === 'calc_typing' ||
      input.kind === 'search_submit' ||
      input.kind === 'search_typing' ||
      input.kind === 'erase_reveal' ||
      input.kind === 'doodle_reveal'
        ? input.kind
        : 'search_submit';

    const ev: MagicAirEvent = {
      id: `air-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: validKind,
      value: cleanVal,
      rawDetail: input.rawDetail ? String(input.rawDetail).trim().slice(0, 140) : undefined,
      timestamp: Date.now(),
    };

    // Replace consecutive typing events so the feed stays super clean & readable
    const isTyping = validKind === 'calc_typing' || validKind === 'search_typing';
    if (
      isTyping &&
      this.events.length > 0 &&
      this.events[0].kind === validKind
    ) {
      this.events[0] = ev;
    } else {
      this.events.unshift(ev);
    }
    if (this.events.length > 40) this.events.length = 40;

    this.broadcastListeners({
      type: 'air:event',
      event: ev,
      state: this.getPublicState(),
    });
    return ev;
  }

  clearEvents(): MagicAirPublicState {
    this.events = [];
    const state = this.getPublicState();
    this.broadcastListeners({ type: 'air:state', state });
    return state;
  }

  triggerFinish(): MagicAirPublicState {
    this.finishSeq += 1;
    const state = this.getPublicState();
    this.broadcastAll({
      type: 'air:finish',
      finishSeq: this.finishSeq,
      timestamp: Date.now(),
      state,
    });
    return state;
  }

  private broadcastCounts(): void {
    this.broadcastAll({
      type: 'air:counts',
      spectatorCount: this.spectators.size,
      listenerCount: this.listeners.size,
    });
  }

  private broadcastListeners(payload: unknown): void {
    for (const ws of this.listeners) this.send(ws, payload);
  }

  private broadcastAll(payload: unknown): void {
    for (const ws of this.listeners) this.send(ws, payload);
    for (const ws of this.spectators) this.send(ws, payload);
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
