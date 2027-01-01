import crypto from 'crypto';
import type { WebSocket } from 'ws';
import { isValidCalcTheme, type CalcTheme } from './calcTeleportHub.ts';

export type VoiceNotesLang = 'en-IN' | 'hi-IN' | 'en-US';
export type VoiceNotesCaptureMode = 'all_words' | 'numbers_only' | 'short_lines';
export type VoiceNotesRevealMode = 'live_typewriter' | 'reveal_on_stop' | 'long_press_spectator';
export type VoiceNotesAfterAction = 'stay' | 'smoke_google';
export type VoiceNotesSpectatorMode = 'doodle' | 'notepad';
export type VoiceNotesEarpieceTrigger =
  | 'manual_reveal'
  | 'on_pause_and_erase'
  | 'erase_only'
  | 'live_every_stroke';
export type VoiceNotesSpeakMode = 'word_by_word' | 'spell_letters' | 'digits' | 'natural';
export type VoiceNotesWordsMode = 'letter_by_letter' | 'word_by_word' | 'full_word';
export type VoiceNotesNumbersMode = 'digits' | 'natural';
export type VoiceNotesVoiceEngine = 'human_hd' | 'device';
export type VoiceNotesHumanVoice = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
export type VoiceNotesVoiceStyle = 'calm_whisper' | 'natural_friend' | 'clear_studio';

export interface VoiceNotesConfig {
  theme: CalcTheme;
  /** Default spectator interface on /n: Color Pencil Doodle Pad or classic Notepad */
  spectatorMode: VoiceNotesSpectatorMode;
  language: VoiceNotesLang;
  captureMode: VoiceNotesCaptureMode;
  revealMode: VoiceNotesRevealMode;
  /** Earpiece whisper trigger mode for doodle drawing/writing/erasing */
  earpieceTriggerMode: VoiceNotesEarpieceTrigger;
  /** Earpiece spoken delivery mode (legacy fallback) */
  speakMode: VoiceNotesSpeakMode;
  /** Human HD studio voice or offline device speechSynthesis */
  voiceEngine: VoiceNotesVoiceEngine;
  /** Real human Gemini TTS persona */
  humanVoice: VoiceNotesHumanVoice;
  /** Real human delivery style */
  voiceStyle: VoiceNotesVoiceStyle;
  /** Separate word delivery matching Magic in the Air */
  wordsSpeakMode: VoiceNotesWordsMode;
  /** Separate number delivery matching Magic in the Air */
  numbersSpeakMode: VoiceNotesNumbersMode;
  /** Speak value once or twice on final reveal */
  repeatCount: 1 | 2;
  /** Pause in ms between letters/digits/words */
  chunkPauseMs: number;
  /** Include ink color prefix in spoken audio (off = speak exact word/number/object cleanly) */
  includeColorInVoice: boolean;
  /** Preferred browser/OS natural human voice URI (blank = auto best neural/Google voice) */
  selectedVoiceURI: string;
  /** Speech speed (0.65 - 1.35) */
  speechRate: number;
  /** Speech volume (0.15 - 1.0) */
  speechVolume: number;
  /** Soft lead-in chime so Bluetooth/earbuds never clip first word */
  leadChime: boolean;
  /** Note title shown inside the authentic Notepad (blank hides title) */
  noteTitle: string;
  /** How many minutes earlier the prediction note pretends to be saved (0 = current time) */
  backdateMinutes: number;
  /** Optional prefix line above captured words (e.g. "My Prediction:") */
  predictionHeader: string;
  /** Strong pocket vibration cues on magician's phone */
  vibrationEnabled: boolean;
  /** Optional vanish finale after reveal */
  afterRevealAction: VoiceNotesAfterAction;
  /** Seconds before smoke vanish triggers when afterRevealAction === 'smoke_google' */
  vanishDelaySec: number;
}

export interface VoiceNotesDoodleState {
  imageDataUrl: string;
  spokenSummary: string;
  primaryLabel: string;
  colorsUsed: string[];
  writtenText: string;
  writtenColor: string;
  strokesCount: number;
  trigger: 'draw' | 'text' | 'erase';
  updatedAt: number;
  aiRecognized?: boolean;
  aiKind?: 'number' | 'text' | 'drawing' | 'mixed';
  aiStatus?: 'pending' | 'ready' | 'unavailable' | 'error';
  aiProvider?: string;
  aiError?: string;
}

export interface VoiceNotesWhisperEvent {
  id: string;
  text: string;
  rawDetail?: string;
  trigger: 'draw' | 'text' | 'erase';
  colorsUsed: string[];
  timestamp: number;
}

export type VoiceNotesPhase = 'idle' | 'listening' | 'revealed' | 'vanished';

export interface VoiceNotesSession {
  eventId: string;
  lines: string[];
  rawTranscript: string;
  spectatorTyped: string;
  magicianPeakTitle: string;
  magicianPeakNote: string;
  startedAt: number;
  revealedAt: number | null;
  config: VoiceNotesConfig;
}

export interface VoiceNotesPublicState {
  config: VoiceNotesConfig;
  spectatorCount: number;
  routineLocked: boolean;
  phase: VoiceNotesPhase;
  session: VoiceNotesSession | null;
  doodle: VoiceNotesDoodleState | null;
  whisperLog: VoiceNotesWhisperEvent[];
}

interface NotesSpectatorEntry {
  id: string;
  ws: WebSocket;
  joinedAt: number;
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

function sanitizeLines(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const clean = sanitizeText(item, 180);
    if (clean) out.push(clean);
    if (out.length >= 40) break;
  }
  return out;
}

function isGenericHeuristicLabel(raw: string): boolean {
  const clean = raw
    .toLowerCase()
    .replace(/\b(black|red|blue|green|yellow|orange|purple|pink|brown|cyan|white|and)\b/g, ' ')
    .replace(/[/,.\s-]+/g, ' ')
    .trim();
  if (!clean) return true;
  return (
    clean === 'writing number' ||
    clean === 'writing' ||
    clean === 'number' ||
    clean === 'drawing' ||
    clean === 'dot mark' ||
    clean === 'dot' ||
    clean === 'mark' ||
    clean === 'line'
  );
}

export const DEFAULT_VOICE_NOTES_CONFIG: VoiceNotesConfig = {
  theme: 'auto',
  spectatorMode: 'doodle',
  language: 'en-IN',
  captureMode: 'all_words',
  revealMode: 'live_typewriter',
  earpieceTriggerMode: 'manual_reveal',
  speakMode: 'word_by_word',
  voiceEngine: 'human_hd',
  humanVoice: 'Kore',
  voiceStyle: 'natural_friend',
  wordsSpeakMode: 'full_word',
  numbersSpeakMode: 'digits',
  repeatCount: 1,
  chunkPauseMs: 380,
  includeColorInVoice: false,
  selectedVoiceURI: '',
  speechRate: 1.0,
  speechVolume: 0.95,
  leadChime: true,
  noteTitle: 'Prediction',
  backdateMinutes: 20,
  predictionHeader: '',
  vibrationEnabled: true,
  afterRevealAction: 'stay',
  vanishDelaySec: 8,
};

export class VoiceNotesHub {
  private config: VoiceNotesConfig = { ...DEFAULT_VOICE_NOTES_CONFIG };
  private persistHandler: ((cfg: VoiceNotesConfig) => void) | null = null;
  private routineLocked = true;
  private phase: VoiceNotesPhase = 'idle';
  private session: VoiceNotesSession | null = null;
  private doodle: VoiceNotesDoodleState | null = null;
  private whisperLog: VoiceNotesWhisperEvent[] = [];
  private magicians = new Set<WebSocket>();
  private spectators = new Map<WebSocket, NotesSpectatorEntry>();

  setPersistHandler(fn: (cfg: VoiceNotesConfig) => void) {
    this.persistHandler = fn;
  }

  hydrateConfig(saved: Partial<VoiceNotesConfig>) {
    if (!saved || typeof saved !== 'object') return;
    this.applyConfigPatch(saved);
  }

  getPublicState(): VoiceNotesPublicState {
    return {
      config: { ...this.config },
      spectatorCount: this.spectators.size,
      routineLocked: this.routineLocked,
      phase: this.phase,
      session: this.session
        ? {
            ...this.session,
            lines: [...this.session.lines],
            config: { ...this.session.config },
          }
        : null,
      doodle: this.doodle ? { ...this.doodle, colorsUsed: [...this.doodle.colorsUsed] } : null,
      whisperLog: this.whisperLog.slice(0, 30),
    };
  }

  registerMagician(ws: WebSocket) {
    this.magicians.add(ws);
    this.send(ws, { type: 'notes:state', state: this.getPublicState() });
  }

  registerSpectator(ws: WebSocket): NotesSpectatorEntry {
    const entry: NotesSpectatorEntry = {
      id: `nsp_${crypto.randomBytes(4).toString('hex')}`,
      ws,
      joinedAt: Date.now(),
    };
    this.spectators.set(ws, entry);

    this.send(ws, {
      type: 'notes:ready',
      spectatorId: entry.id,
      joinedAt: entry.joinedAt,
      routineLocked: this.routineLocked,
      phase: this.phase,
      config: { ...this.config },
      session: this.session,
    });

    this.broadcastMagicians();
    return entry;
  }

  unregister(ws: WebSocket) {
    const rmMag = this.magicians.delete(ws);
    const rmSpec = this.spectators.delete(ws);
    if (rmMag || rmSpec) {
      this.broadcastMagicians();
    }
  }

  private applyConfigPatch(patch: Partial<VoiceNotesConfig>) {
    if (isValidCalcTheme(patch.theme)) {
      this.config.theme = patch.theme;
    }
    if (patch.spectatorMode === 'doodle' || patch.spectatorMode === 'notepad') {
      this.config.spectatorMode = patch.spectatorMode;
    }
    if (patch.language === 'en-IN' || patch.language === 'hi-IN' || patch.language === 'en-US') {
      this.config.language = patch.language;
    }
    if (
      patch.earpieceTriggerMode === 'manual_reveal' ||
      patch.earpieceTriggerMode === 'on_pause_and_erase' ||
      patch.earpieceTriggerMode === 'erase_only' ||
      patch.earpieceTriggerMode === 'live_every_stroke'
    ) {
      this.config.earpieceTriggerMode = patch.earpieceTriggerMode;
    }
    if (
      patch.speakMode === 'word_by_word' ||
      patch.speakMode === 'spell_letters' ||
      patch.speakMode === 'digits' ||
      patch.speakMode === 'natural'
    ) {
      this.config.speakMode = patch.speakMode;
    }
    if (patch.voiceEngine === 'human_hd' || patch.voiceEngine === 'device') {
      this.config.voiceEngine = patch.voiceEngine;
    }
    if (
      patch.humanVoice === 'Kore' ||
      patch.humanVoice === 'Zephyr' ||
      patch.humanVoice === 'Puck' ||
      patch.humanVoice === 'Charon' ||
      patch.humanVoice === 'Fenrir'
    ) {
      this.config.humanVoice = patch.humanVoice;
    }
    if (
      patch.voiceStyle === 'calm_whisper' ||
      patch.voiceStyle === 'natural_friend' ||
      patch.voiceStyle === 'clear_studio'
    ) {
      this.config.voiceStyle = patch.voiceStyle;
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
    if (typeof patch.includeColorInVoice === 'boolean') {
      this.config.includeColorInVoice = patch.includeColorInVoice;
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
    if (typeof patch.leadChime === 'boolean') {
      this.config.leadChime = patch.leadChime;
    }
    if (
      patch.captureMode === 'all_words' ||
      patch.captureMode === 'numbers_only' ||
      patch.captureMode === 'short_lines'
    ) {
      this.config.captureMode = patch.captureMode;
    }
    if (
      patch.revealMode === 'live_typewriter' ||
      patch.revealMode === 'reveal_on_stop' ||
      patch.revealMode === 'long_press_spectator'
    ) {
      this.config.revealMode = patch.revealMode;
    }
    if (typeof patch.noteTitle === 'string') {
      this.config.noteTitle = sanitizeText(patch.noteTitle, 60);
    }
    if (typeof patch.predictionHeader === 'string') {
      this.config.predictionHeader = sanitizeText(patch.predictionHeader, 80);
    }
    if (typeof patch.backdateMinutes === 'number') {
      this.config.backdateMinutes = Math.round(clamp(patch.backdateMinutes, 0, 240));
    }
    if (typeof patch.vibrationEnabled === 'boolean') {
      this.config.vibrationEnabled = patch.vibrationEnabled;
    }
    if (patch.afterRevealAction === 'stay' || patch.afterRevealAction === 'smoke_google') {
      this.config.afterRevealAction = patch.afterRevealAction;
    }
    if (typeof patch.vanishDelaySec === 'number') {
      this.config.vanishDelaySec = Number(clamp(patch.vanishDelaySec, 3, 30).toFixed(1));
    }
  }

  updateConfig(patch: Partial<VoiceNotesConfig>): VoiceNotesPublicState {
    this.applyConfigPatch(patch);
    this.persistHandler?.({ ...this.config });

    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'notes:config_sync',
        config: { ...this.config },
      });
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  startListening(spectatorTyped?: string): VoiceNotesPublicState {
    const nextSession: VoiceNotesSession = {
      eventId: `vn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      lines: [],
      rawTranscript: '',
      spectatorTyped:
        typeof spectatorTyped === 'string'
          ? sanitizeText(spectatorTyped, 500)
          : this.session?.spectatorTyped || '',
      magicianPeakTitle: this.session?.magicianPeakTitle || '',
      magicianPeakNote: this.session?.magicianPeakNote || '',
      startedAt: Date.now(),
      revealedAt: this.config.revealMode === 'live_typewriter' ? Date.now() : null,
      config: { ...this.config },
    };

    this.routineLocked = true;
    this.phase = 'listening';
    this.session = nextSession;

    if (this.config.revealMode !== 'long_press_spectator') {
      for (const [ws] of this.spectators.entries()) {
        this.send(ws, {
          type: 'notes:sync',
          phase: this.phase,
          session: nextSession,
        });
      }
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  updateSpokenContent(payload: {
    lines?: unknown;
    rawTranscript?: unknown;
  }): VoiceNotesPublicState {
    if (!this.session) {
      this.session = {
        eventId: `vn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        lines: [],
        rawTranscript: '',
        spectatorTyped: '',
        magicianPeakTitle: '',
        magicianPeakNote: '',
        startedAt: Date.now(),
        revealedAt: this.config.revealMode === 'live_typewriter' ? Date.now() : null,
        config: { ...this.config },
      };
    }

    if (payload.lines !== undefined) {
      this.session.lines = sanitizeLines(payload.lines);
    }
    if (payload.rawTranscript !== undefined) {
      this.session.rawTranscript = sanitizeText(payload.rawTranscript, 1200);
    }

    // Keep phase live for typewriter mode; keep completely hidden on spectator /n in reveal_on_stop & long_press_spectator modes!
    const visibleToSpectator =
      this.phase === 'revealed' || this.session.config.revealMode === 'live_typewriter';

    if (visibleToSpectator) {
      for (const [ws] of this.spectators.entries()) {
        this.send(ws, {
          type: 'notes:sync',
          phase: this.phase,
          session: this.session,
        });
      }
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  /**
   * Silently saves what the spectator types on Magician's phone (/notes).
   * Even if the spectator deletes/erases everything to blank afterwards, the saved peak text stays preserved!
   */
  updateMagicianTyped(payload: { title?: unknown; body?: unknown }): VoiceNotesPublicState {
    if (!this.session) {
      this.session = {
        eventId: `vn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        lines: [],
        rawTranscript: '',
        spectatorTyped: '',
        magicianPeakTitle: '',
        magicianPeakNote: '',
        startedAt: Date.now(),
        revealedAt: null,
        config: { ...this.config },
      };
    }

    if (payload.title !== undefined) {
      const cleanTitle = sanitizeText(payload.title, 80);
      if (cleanTitle.length > 0 && cleanTitle.length >= this.session.magicianPeakTitle.length) {
        this.session.magicianPeakTitle = cleanTitle;
      }
    }

    if (payload.body !== undefined) {
      const cleanBody = sanitizeText(payload.body, 1200);
      // Preserve erased text: never shrink/overwrite when spectator backspaces or clears!
      if (cleanBody.length > 0) {
        const prev = this.session.magicianPeakNote;
        if (!prev || cleanBody.length >= prev.length || !prev.startsWith(cleanBody)) {
          // Wait: if someone backspaces inside a sentence (e.g. "Mumbai" -> "Mumba"), prev.startsWith(cleanBody) is TRUE -> keep "Mumbai"!
          // If someone edits a character at the end ("Delhi 4" -> "Delhi 8") or adds more text -> update!
          if (!prev || cleanBody.length >= prev.length - 1 || !prev.includes(cleanBody)) {
            this.session.magicianPeakNote = cleanBody;
          }
        }
      }
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  updateSpectatorTyped(text: unknown): VoiceNotesPublicState {
    const clean = sanitizeText(text, 500);
    if (!this.session) {
      this.session = {
        eventId: `vn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        lines: [],
        rawTranscript: '',
        spectatorTyped: clean,
        magicianPeakTitle: '',
        magicianPeakNote: '',
        startedAt: Date.now(),
        revealedAt: null,
        config: { ...this.config },
      };
    } else {
      this.session.spectatorTyped = clean;
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  revealNow(override?: { lines?: unknown; rawTranscript?: unknown }): VoiceNotesPublicState {
    if (!this.session) {
      this.session = {
        eventId: `vn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        lines: [],
        rawTranscript: '',
        spectatorTyped: '',
        magicianPeakTitle: '',
        magicianPeakNote: '',
        startedAt: Date.now(),
        revealedAt: Date.now(),
        config: { ...this.config },
      };
    }
    if (override?.lines !== undefined) {
      this.session.lines = sanitizeLines(override.lines);
    }
    if (override?.rawTranscript !== undefined) {
      this.session.rawTranscript = sanitizeText(override.rawTranscript, 1200);
    }

    // Combine spectator's erased typed note with any captured voice lines (deduplicated)
    const typedLines = this.session.magicianPeakNote
      ? this.session.magicianPeakNote
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    if (typedLines.length > 0) {
      const seen = new Set(typedLines.map((l) => l.toLowerCase()));
      const extraVoiceLines = this.session.lines.filter(
        (l) => !seen.has(l.trim().toLowerCase())
      );
      this.session.lines = [...typedLines, ...extraVoiceLines].slice(0, 40);
    }

    this.session.config = { ...this.config };
    this.session.revealedAt = Date.now();
    this.phase = 'revealed';

    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'notes:sync',
        phase: this.phase,
        session: this.session,
      });
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  revealFromSpectatorLongPress(): { ok: boolean; hasContent: boolean; state: VoiceNotesPublicState } {
    const hasTyped = Boolean(this.session?.magicianPeakNote);
    const hasVoice = Boolean(this.session?.lines && this.session.lines.length > 0);
    if (!hasTyped && !hasVoice) {
      return { ok: true, hasContent: false, state: this.getPublicState() };
    }
    const state = this.revealNow();
    return { ok: true, hasContent: true, state };
  }

  hideFromSpectatorLongPress(): { ok: boolean; state: VoiceNotesPublicState } {
    if (this.phase === 'vanished') {
      return { ok: true, state: this.getPublicState() };
    }
    this.phase = 'idle';
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'notes:sync',
        phase: this.phase,
        session: null,
      });
    }
    this.broadcastMagicians();
    return { ok: true, state: this.getPublicState() };
  }

  markVanished(): VoiceNotesPublicState {
    this.phase = 'vanished';
    this.broadcastMagicians();
    return this.getPublicState();
  }

  setRoutineLocked(locked: boolean): VoiceNotesPublicState {
    this.routineLocked = Boolean(locked);
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, { type: 'notes:lock_state', routineLocked: this.routineLocked });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  pushDoodle(input: {
    imageDataUrl?: unknown;
    spokenSummary?: unknown;
    primaryLabel?: unknown;
    colorsUsed?: unknown;
    writtenText?: unknown;
    writtenColor?: unknown;
    strokesCount?: unknown;
    trigger?: unknown;
  }): { event: VoiceNotesWhisperEvent | null; state: VoiceNotesPublicState } {
    const rawImg = typeof input.imageDataUrl === 'string' ? input.imageDataUrl : '';
    const safeImg =
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawImg) &&
      rawImg.length <= 550_000
        ? rawImg
        : this.doodle?.imageDataUrl || '';

    const spokenSummary = sanitizeText(input.spokenSummary, 160);
    const primaryLabel = sanitizeText(input.primaryLabel, 80);
    const writtenText = sanitizeText(input.writtenText, 120);
    const writtenColor = sanitizeText(input.writtenColor, 20) || 'Black';
    const colorsUsed = Array.isArray(input.colorsUsed)
      ? input.colorsUsed
          .map((c) => sanitizeText(c, 24))
          .filter(Boolean)
          .slice(0, 8)
      : [];
    const strokesCount =
      typeof input.strokesCount === 'number' && Number.isFinite(input.strokesCount)
        ? Math.max(0, Math.min(500, Math.round(input.strokesCount)))
        : 0;
    const trigger: 'draw' | 'text' | 'erase' =
      input.trigger === 'erase' || input.trigger === 'text' ? input.trigger : 'draw';

    const now = Date.now();
    // Never let generic offline guesses like "Red Writing / Number" overwrite or speak before AI reads the real word/drawing!
    const safeHeuristic = !isGenericHeuristicLabel(spokenSummary) ? spokenSummary : '';
    const safeHeuristicLabel = !isGenericHeuristicLabel(primaryLabel) ? primaryLabel : '';
    const spokenWithPreference = writtenText
      ? this.config.includeColorInVoice
        ? `${writtenColor} ${writtenText}`
        : writtenText
      : safeImg
        ? ''
        : safeHeuristic;

    this.doodle = {
      imageDataUrl: safeImg,
      spokenSummary: spokenWithPreference,
      primaryLabel: writtenText || (safeImg ? '' : safeHeuristicLabel),
      colorsUsed,
      writtenText,
      writtenColor,
      strokesCount,
      trigger,
      updatedAt: now,
      aiRecognized: false,
      aiStatus: safeImg ? 'pending' : 'unavailable',
    };

    let whisperEvent: VoiceNotesWhisperEvent | null = null;
    if (spokenWithPreference && (trigger === 'text' || !safeImg)) {
      whisperEvent = {
        id: `vnd_${now.toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
        text: spokenWithPreference,
        rawDetail: colorsUsed.length ? colorsUsed.join(', ') : undefined,
        trigger,
        colorsUsed,
        timestamp: now,
      };
      this.whisperLog.unshift(whisperEvent);
      if (this.whisperLog.length > 30) this.whisperLog.length = 30;
    }

    const state = this.getPublicState();
    for (const ws of this.magicians) {
      this.send(ws, { type: 'notes:doodle_event', event: whisperEvent, state });
    }
    return { event: whisperEvent, state };
  }

  /**
   * Updates the latest doodle with the exact AI Vision recognition result
   * (exact handwritten digits, word, name, or drawing name).
   * Guarded by updatedAt token so stale async responses never overwrite newer drawings.
   */
  updateDoodleRecognition(input: {
    updatedAt: number;
    ok: boolean;
    exactValue: string;
    kind: 'number' | 'text' | 'drawing' | 'mixed';
    color: string;
    provider: string;
    error?: string;
    trigger?: 'draw' | 'text' | 'erase';
  }): { event: VoiceNotesWhisperEvent | null; state: VoiceNotesPublicState } {
    if (!this.doodle || this.doodle.updatedAt !== input.updatedAt) {
      return { event: null, state: this.getPublicState() };
    }

    const now = Date.now();
    const color = sanitizeText(input.color, 24) || this.doodle.writtenColor || 'Black';
    const colorsUsed = this.doodle.colorsUsed.length > 0 ? this.doodle.colorsUsed : [color];

    if (!input.ok || !input.exactValue.trim()) {
      this.doodle = {
        ...this.doodle,
        aiRecognized: false,
        aiStatus: input.provider === 'none' ? 'unavailable' : 'error',
        aiProvider: input.provider,
        aiError: sanitizeText(input.error, 140),
      };
      // Never speak vague placeholders like "Red Writing / Number" — only fall back to real typed text or non-generic label
      const fallbackRaw = this.doodle.writtenText || this.doodle.spokenSummary || '';
      const fallbackText =
        this.doodle.writtenText || (!isGenericHeuristicLabel(fallbackRaw) ? fallbackRaw : '');
      let fallbackEvent: VoiceNotesWhisperEvent | null = null;
      if (fallbackText) {
        fallbackEvent = {
          id: `vnd_${now.toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
          text: fallbackText,
          rawDetail: colorsUsed.join(', '),
          trigger: input.trigger || this.doodle.trigger,
          colorsUsed,
          timestamp: now,
        };
        this.whisperLog.unshift(fallbackEvent);
        if (this.whisperLog.length > 30) this.whisperLog.length = 30;
      }
      const state = this.getPublicState();
      for (const ws of this.magicians) {
        this.send(ws, { type: 'notes:doodle_event', event: fallbackEvent, state });
      }
      return { event: fallbackEvent, state };
    }

    const exact = sanitizeText(input.exactValue, 80);
    const spokenText = this.config.includeColorInVoice ? `${color} ${exact}` : exact;

    this.doodle = {
      ...this.doodle,
      primaryLabel: exact,
      spokenSummary: spokenText,
      colorsUsed: colorsUsed.includes(color) ? colorsUsed : [color, ...colorsUsed],
      aiRecognized: true,
      aiKind: input.kind,
      aiStatus: 'ready',
      aiProvider: input.provider,
      aiError: undefined,
    };

    const whisperEvent: VoiceNotesWhisperEvent = {
      id: `vnd_ai_${now.toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
      text: spokenText,
      rawDetail: `${input.kind} · ${colorsUsed.join(', ')}`,
      trigger: input.trigger || this.doodle.trigger,
      colorsUsed: this.doodle.colorsUsed,
      timestamp: now,
    };

    this.whisperLog.unshift(whisperEvent);
    if (this.whisperLog.length > 30) this.whisperLog.length = 30;

    const state = this.getPublicState();
    for (const ws of this.magicians) {
      this.send(ws, { type: 'notes:doodle_event', event: whisperEvent, state });
    }
    return { event: whisperEvent, state };
  }

  clearDoodle(): VoiceNotesPublicState {
    this.doodle = null;
    this.whisperLog = [];
    this.broadcastMagicians();
    return this.getPublicState();
  }

  resetRoutine(): VoiceNotesPublicState {
    this.routineLocked = true;
    this.phase = 'idle';
    this.session = null;
    this.doodle = null;
    this.whisperLog = [];
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'notes:reset',
        routineLocked: true,
        config: { ...this.config },
      });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  pollForSpectator(): {
    routineLocked: boolean;
    phase: VoiceNotesPhase;
    config: VoiceNotesConfig;
    session: VoiceNotesSession | null;
  } {
    const canShowContent =
      this.session !== null &&
      (this.phase === 'revealed' ||
        this.phase === 'vanished' ||
        this.session.config.revealMode === 'live_typewriter');

    return {
      routineLocked: this.routineLocked,
      phase: this.phase,
      config: { ...this.config },
      session: canShowContent ? this.session : null,
    };
  }

  private broadcastMagicians() {
    const state = this.getPublicState();
    for (const ws of this.magicians) {
      this.send(ws, { type: 'notes:state', state });
    }
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }
}
