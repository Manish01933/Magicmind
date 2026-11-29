import crypto from 'crypto';
import type { WebSocket } from 'ws';
import { EFFECT_LIBRARY, getEffectById } from '../data/effects.ts';
import type {
  ActiveSessionState,
  BackExitMode,
  DrawingStroke,
  PerformanceMode,
  PublicCustomEffectPayload,
  RevealAnimationStyle,
  SessionEvent,
  SpectatorSeat,
  SpectatorSessionView,
  SyncRevealPayload,
} from '../types/magic.ts';

interface InternalSession {
  state: ActiveSessionState;
  controlSecret: string;
  accompliceKey: string;
  magicianSockets: Set<WebSocket>;
  accompliceSockets: Set<WebSocket>;
  spectatorSockets: Map<string, Set<WebSocket>>;
}

const DEFAULT_ONE_AHEAD_PROMPTS = [
  '1. Think of a dream city you want to visit',
  '2. Picture a wild animal vividly',
  '3. Name one object you would put in a time capsule',
];

function randomToken(bytes = 18): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function generateSessionCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    part += chars[bytes[i] % chars.length];
  }
  return `MM-${part}`;
}

function sanitizeSlug(raw?: string): string {
  const cleaned = (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'search';
}

const MENTALISM_WORD_1 = ['magic', 'royal', 'velvet', 'golden', 'mystic', 'silver', 'lunar', 'shadow', 'amber', 'crystal'];
const MENTALISM_WORD_2 = ['blue', 'crimson', 'ivory', 'cobalt', 'indigo', 'emerald', 'scarlet', 'violet', 'jade', 'amber'];
const MENTALISM_WORD_3 = ['star', 'moon', 'crown', 'card', 'prism', 'spark', 'flame', 'mirror', 'key', 'rose'];
const MENTALISM_WORD_4 = ['room', 'stage', 'hall', 'vault', 'gate', 'deck', 'path', 'view', 'club', 'spot'];
const RESERVED_FIRST_WORDS = new Set(['api', 'ws', 'r', 'a', 'go', 's', 'm', 'src', 'assets', 'public']);

function sanitizeWord(raw: string, fallback: string): string {
  const cleaned = (raw || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18);
  return cleaned.length >= 2 ? cleaned : fallback;
}

function generateRandomFourWords(): [string, string, string, string] {
  return [
    MENTALISM_WORD_1[crypto.randomInt(0, MENTALISM_WORD_1.length)],
    MENTALISM_WORD_2[crypto.randomInt(0, MENTALISM_WORD_2.length)],
    MENTALISM_WORD_3[crypto.randomInt(0, MENTALISM_WORD_3.length)],
    MENTALISM_WORD_4[crypto.randomInt(0, MENTALISM_WORD_4.length)],
  ];
}

function normalizeFourWords(words?: string[]): [string, string, string, string] {
  if (Array.isArray(words) && words.length === 4) {
    const w1Raw = sanitizeWord(words[0], 'magic');
    const w1 = RESERVED_FIRST_WORDS.has(w1Raw) ? 'magic' : w1Raw;
    return [
      w1,
      sanitizeWord(words[1], 'blue'),
      sanitizeWord(words[2], 'star'),
      sanitizeWord(words[3], 'room'),
    ];
  }
  return generateRandomFourWords();
}

function formatFourWordPath(words: [string, string, string, string]): string {
  return `/${words[0]}/${words[1]}/${words[2]}/${words[3]}`;
}

export class RealtimeMagicEngine {
  private sessions = new Map<string, InternalSession>();
  private slugToSessionCode = new Map<string, string>();
  private fourWordPathToSessionCode = new Map<string, string>();
  private masterSessionCode: string | null = null;
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor() {
    this.cleanupInterval = setInterval(() => this.checkExpirations(), 15_000);
  }

  dispose() {
    clearInterval(this.cleanupInterval);
  }

  createSession(params: {
    magicianId: string;
    magicianName: string;
    mode: PerformanceMode;
    effectId?: string;
    expiryMinutes?: number;
    forceEnabled?: boolean;
    forceValue?: string;
    revealStyle?: RevealAnimationStyle;
    shortSlug?: string;
    fourWords?: string[];
    backExitMode?: BackExitMode;
    burnAfterExit?: boolean;
    customEffectData?: PublicCustomEffectPayload | null;
    externalPathExists?: (pathStr: string) => boolean;
  }) {
    let sessionCode = generateSessionCode();
    while (this.sessions.has(sessionCode)) {
      sessionCode = generateSessionCode();
    }

    const effect = getEffectById(params.effectId || 'web-search');
    const expiryMinutes = Math.max(5, Math.min(240, Number(params.expiryMinutes) || 45));
    const now = Date.now();
    const controlSecret = randomToken(20);
    const accompliceKey = randomToken(14);
    const shortSlug = sanitizeSlug(params.shortSlug || 'search');

    // Generate collision-free 4 readable path words (e.g. /magic/blue/star/room)
    let fourWords = normalizeFourWords(params.fourWords);
    let fourWordPath = formatFourWordPath(fourWords);
    let collisionAttempts = 0;
    const isPathTaken = (p: string): boolean => {
      const existingCode = this.fourWordPathToSessionCode.get(p);
      if (existingCode) {
        const existing = this.getSession(existingCode);
        if (existing && existing.state.status === 'active') return true;
      }
      return Boolean(params.externalPathExists?.(p));
    };
    while (isPathTaken(fourWordPath) && collisionAttempts < 40) {
      fourWords = generateRandomFourWords();
      fourWordPath = formatFourWordPath(fourWords);
      collisionAttempts += 1;
    }

    const validExitModes: BackExitMode[] = ['google_replace', 'history_back', 'stay'];
    const backExitMode: BackExitMode = validExitModes.includes(params.backExitMode as BackExitMode)
      ? (params.backExitMode as BackExitMode)
      : 'google_replace';
    const burnAfterExit = params.burnAfterExit !== undefined ? Boolean(params.burnAfterExit) : true;

    const state: ActiveSessionState = {
      sessionCode,
      shortSlug,
      fourWords,
      fourWordPath,
      backExitMode,
      burnAfterExit,
      slugBurned: false,
      magicianName: (params.magicianName || 'Magician').slice(0, 80),
      magicianId: (params.magicianId || 'magician').slice(0, 128),
      mode: params.mode || 'borrowed_phone',
      activeEffectId: effect.id,
      customEffectData: params.customEffectData || null,
      forceEnabled: Boolean(params.forceEnabled),
      forceValue: (params.forceValue ?? effect.defaultForceValue).slice(0, 300),
      forceChoices: effect.defaultChoices ? [...effect.defaultChoices] : [],
      revealStyle: params.revealStyle || 'golden-burst',
      revealOnSpectator: true,
      revealActive: false,
      revealPayload: '',
      revealImageUrl: undefined,
      syncReveal: null,
      confirmed: false,
      accompliceCue: '',
      oneAheadStep: 0,
      oneAheadPrompts: [...DEFAULT_ONE_AHEAD_PROMPTS],
      oneAheadAnswers: [],
      status: 'active',
      createdAt: now,
      expiresAt: now + expiryMinutes * 60_000,
      spectators: [],
      accompliceConnected: false,
      magicianConnected: false,
      events: [],
    };

    const internal: InternalSession = {
      state,
      controlSecret,
      accompliceKey,
      magicianSockets: new Set(),
      accompliceSockets: new Set(),
      spectatorSockets: new Map(),
    };

    this.pushEvent(internal, {
      source: 'system',
      type: 'session_created',
      summary: `Session ${sessionCode} active at /r/${sessionCode} and ${fourWordPath}`,
      payload: { effectId: state.activeEffectId, expiryMinutes, fourWordPath },
    });

    this.sessions.set(sessionCode, internal);
    this.slugToSessionCode.set(shortSlug, sessionCode);
    this.fourWordPathToSessionCode.set(fourWordPath, sessionCode);
    this.masterSessionCode = sessionCode;

    return {
      sessionCode,
      shortSlug,
      fourWords,
      fourWordPath,
      controlSecret,
      accompliceKey,
      state: this.cloneState(state),
    };
  }

  validateReceiverToken(token: string): {
    valid: boolean;
    status: 'active' | 'expired' | 'ended' | 'not_found';
    sessionCode?: string;
    fourWordPath?: string;
    mode?: PerformanceMode;
    activeEffectId?: string;
    expiresAt?: number;
  } {
    const clean = (token || '').toUpperCase().trim();
    if (!clean) return { valid: false, status: 'not_found' };
    const session = this.getSession(clean);
    if (!session) return { valid: false, status: 'not_found' };
    if (session.state.status !== 'active') {
      return {
        valid: false,
        status: session.state.status,
        sessionCode: session.state.sessionCode,
        expiresAt: session.state.expiresAt,
      };
    }
    return {
      valid: true,
      status: 'active',
      sessionCode: session.state.sessionCode,
      fourWordPath: session.state.fourWordPath,
      mode: session.state.mode,
      activeEffectId: session.state.activeEffectId,
      expiresAt: session.state.expiresAt,
    };
  }

  resolveFourWordPath(w1: string, w2: string, w3: string, w4: string) {
    const key = `/${w1.toLowerCase()}/${w2.toLowerCase()}/${w3.toLowerCase()}/${w4.toLowerCase()}`;
    const code = this.fourWordPathToSessionCode.get(key);
    if (!code) {
      return { valid: false as const, status: 'not_found' as const };
    }
    return this.validateReceiverToken(code);
  }

  updateFourWords(
    code: string,
    rawWords?: string[],
    externalPathExists?: (pathStr: string) => boolean
  ): { ok: boolean; error?: string; state?: ActiveSessionState } {
    const session = this.getSession(code);
    if (!session || session.state.status !== 'active') {
      return { ok: false, error: 'Session is not active.' };
    }
    const nextWords = normalizeFourWords(rawWords);
    const nextPath = formatFourWordPath(nextWords);
    if (nextPath !== session.state.fourWordPath) {
      const existingCode = this.fourWordPathToSessionCode.get(nextPath);
      if (existingCode && existingCode !== session.state.sessionCode) {
        const existing = this.getSession(existingCode);
        if (existing && existing.state.status === 'active') {
          return { ok: false, error: `Path ${nextPath} is already in use by another active session.` };
        }
      }
      if (externalPathExists?.(nextPath)) {
        return { ok: false, error: `Path ${nextPath} is already in use by another active session.` };
      }
      this.fourWordPathToSessionCode.delete(session.state.fourWordPath);
      session.state.fourWords = nextWords;
      session.state.fourWordPath = nextPath;
      this.fourWordPathToSessionCode.set(nextPath, session.state.sessionCode);
      this.pushEvent(session, {
        source: 'magician',
        type: 'cue_sent',
        summary: `4-word remote link updated to ${nextPath}`,
      });
      this.broadcastAll(session);
    }
    return { ok: true, state: this.cloneState(session.state) };
  }

  hasActiveFourWordPath(pathStr: string): boolean {
    const code = this.fourWordPathToSessionCode.get(pathStr.toLowerCase());
    if (!code) return false;
    const session = this.getSession(code);
    return Boolean(session && session.state.status === 'active');
  }

  resolveMasterChannel(): { sessionCode?: string; burned?: boolean; redirect?: string } {
    if (!this.masterSessionCode) {
      return { redirect: 'https://www.google.com' };
    }
    const session = this.getSession(this.masterSessionCode);
    if (!session || session.state.status !== 'active' || session.state.slugBurned) {
      return { burned: true, redirect: 'https://www.google.com' };
    }
    return { sessionCode: session.state.sessionCode };
  }

  resolveShortSlug(rawSlug: string): { sessionCode?: string; burned?: boolean; redirect?: string } {
    const slug = sanitizeSlug(rawSlug);
    const code = this.slugToSessionCode.get(slug);
    if (!code) {
      return { redirect: 'https://www.google.com' };
    }
    const session = this.getSession(code);
    if (!session || session.state.status !== 'active' || session.state.slugBurned) {
      return { burned: true, redirect: 'https://www.google.com' };
    }
    return { sessionCode: session.state.sessionCode };
  }

  getSession(code: string): InternalSession | undefined {
    const session = this.sessions.get(code.toUpperCase());
    if (!session) return undefined;
    if (session.state.status === 'active' && Date.now() > session.state.expiresAt) {
      session.state.status = 'expired';
      this.broadcastAll(session);
    }
    return session;
  }

  verifyControlSecret(code: string, secret: string): boolean {
    const session = this.getSession(code);
    if (!session || !secret) return false;
    const a = Buffer.from(session.controlSecret);
    const b = Buffer.from(secret);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  verifyAccompliceKey(code: string, key: string): boolean {
    const session = this.getSession(code);
    if (!session || !key) return false;
    const a = Buffer.from(session.accompliceKey);
    const b = Buffer.from(key);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  getPublicSessionMeta(code: string) {
    const session = this.getSession(code);
    if (!session) return null;
    const { state } = session;
    return {
      sessionCode: state.sessionCode,
      mode: state.mode,
      activeEffectId: state.activeEffectId,
      status: state.status,
      expiresAt: state.expiresAt,
      spectatorCount: state.spectators.filter((s) => s.connected).length,
    };
  }

  registerMagicianSocket(code: string, secret: string, ws: WebSocket): boolean {
    if (!this.verifyControlSecret(code, secret)) return false;
    const session = this.getSession(code)!;
    session.magicianSockets.add(ws);
    session.state.magicianConnected = session.magicianSockets.size > 0;
    this.sendJson(ws, { type: 'session:sync', state: this.cloneState(session.state) });
    this.broadcastToControllers(session);
    return true;
  }

  registerAccompliceSocket(code: string, key: string, ws: WebSocket): boolean {
    if (!this.verifyAccompliceKey(code, key)) return false;
    const session = this.getSession(code)!;
    session.accompliceSockets.add(ws);
    session.state.accompliceConnected = session.accompliceSockets.size > 0;
    this.pushEvent(session, {
      source: 'accomplice',
      type: 'accomplice_joined',
      summary: 'Authorized accomplice connected to transmitter channel',
    });
    this.sendJson(ws, { type: 'session:sync', state: this.cloneState(session.state) });
    this.broadcastToControllers(session);
    return true;
  }

  registerSpectatorSocket(
    code: string,
    ws: WebSocket,
    requestedId?: string,
    requestedLabel?: string
  ): { spectatorId: string; label: string } | null {
    const session = this.getSession(code);
    if (!session || session.state.status !== 'active') return null;

    let seat: SpectatorSeat | undefined;
    if (requestedId) {
      seat = session.state.spectators.find((s) => s.spectatorId === requestedId);
    }

    if (!seat) {
      const spectatorId = requestedId && /^[a-zA-Z0-9_\-]{4,40}$/.test(requestedId)
        ? requestedId
        : `spec_${randomToken(6)}`;
      const index = session.state.spectators.length + 1;
      const cleanLabel = (requestedLabel || `Spectator ${index}`).trim().slice(0, 40) || `Spectator ${index}`;
      seat = {
        spectatorId,
        label: cleanLabel,
        connected: true,
        joinedAt: Date.now(),
        lastActiveAt: Date.now(),
        revealTriggered: false,
        drawingStrokes: [],
      };
      session.state.spectators.push(seat);
      this.pushEvent(session, {
        source: 'spectator',
        spectatorId: seat.spectatorId,
        spectatorLabel: seat.label,
        type: 'spectator_joined',
        summary: `${seat.label} opened the Receiver interface`,
      });
    } else {
      seat.connected = true;
      seat.lastActiveAt = Date.now();
      if (requestedLabel && requestedLabel.trim()) {
        seat.label = requestedLabel.trim().slice(0, 40);
      }
    }

    if (!session.spectatorSockets.has(seat.spectatorId)) {
      session.spectatorSockets.set(seat.spectatorId, new Set());
    }
    session.spectatorSockets.get(seat.spectatorId)!.add(ws);

    this.sendJson(ws, {
      type: 'spectator:sync',
      view: this.buildSpectatorView(session.state, seat),
    });
    this.broadcastToControllers(session);
    return { spectatorId: seat.spectatorId, label: seat.label };
  }

  unregisterSocket(code: string, role: 'magician' | 'accomplice' | 'spectator', ws: WebSocket, spectatorId?: string) {
    const session = this.sessions.get(code.toUpperCase());
    if (!session) return;

    if (role === 'magician') {
      session.magicianSockets.delete(ws);
      session.state.magicianConnected = session.magicianSockets.size > 0;
    } else if (role === 'accomplice') {
      session.accompliceSockets.delete(ws);
      session.state.accompliceConnected = session.accompliceSockets.size > 0;
    } else if (role === 'spectator' && spectatorId) {
      const set = session.spectatorSockets.get(spectatorId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          session.spectatorSockets.delete(spectatorId);
          const seat = session.state.spectators.find((s) => s.spectatorId === spectatorId);
          if (seat) {
            seat.connected = false;
            this.pushEvent(session, {
              source: 'spectator',
              spectatorId: seat.spectatorId,
              spectatorLabel: seat.label,
              type: 'spectator_left',
              summary: `${seat.label} disconnected`,
            });
          }
        }
      }
    }
    this.broadcastToControllers(session);
  }

  handleSpectatorInteraction(
    code: string,
    spectatorId: string,
    action: string,
    payload: Record<string, unknown> = {}
  ): boolean {
    const session = this.getSession(code);
    if (!session || session.state.status !== 'active') return false;

    const seat = session.state.spectators.find((s) => s.spectatorId === spectatorId);
    if (!seat) return false;
    seat.lastActiveAt = Date.now();

    if (action === 'search_query') {
      const query = String(payload.query || '').trim().slice(0, 200);
      const searchType = String(payload.searchType || 'web').slice(0, 30);
      if (!query) return false;
      seat.latestInput = query;
      seat.latestMeta = { searchType, kind: 'search', query };
      this.pushEvent(session, {
        source: 'spectator',
        spectatorId: seat.spectatorId,
        spectatorLabel: seat.label,
        type: 'search_query',
        summary: `${seat.label} searched (${searchType}): "${query}"`,
        payload: { query, searchType },
      });
      this.maybeAutoTriggerCustom(session, 'on_search', query);
      this.broadcastAll(session);
      return true;
    }

    if (action === 'item_selected') {
      const value = String(payload.value || '').trim().slice(0, 300);
      const label = String(payload.label || value).trim().slice(0, 300);
      if (!value) return false;
      seat.latestInput = label;
      seat.latestMeta = {
        ...payload,
        value,
        label,
      };
      this.pushEvent(session, {
        source: 'spectator',
        spectatorId: seat.spectatorId,
        spectatorLabel: seat.label,
        type: 'item_selected',
        summary: `${seat.label} locked: ${label}`,
        payload: { value, label, extra: payload.extra, imageUrl: payload.imageUrl, hex: payload.hex, coords: payload.coords },
      });
      this.maybeAutoTriggerCustom(session, 'on_select', label);
      this.broadcastAll(session);
      return true;
    }

    if (action === 'drawing_stroke') {
      const stroke = payload.stroke as DrawingStroke | undefined;
      if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return false;
      const sanitizedStroke: DrawingStroke = {
        id: String(stroke.id || randomToken(4)).slice(0, 32),
        color: String(stroke.color || '#111827').slice(0, 24),
        width: Math.max(1, Math.min(20, Number(stroke.width) || 3)),
        points: stroke.points.slice(0, 600).map((p) => ({
          x: Math.max(0, Math.min(1, Number(p.x) || 0)),
          y: Math.max(0, Math.min(1, Number(p.y) || 0)),
        })),
      };
      if (!seat.drawingStrokes.some((s) => s.id === sanitizedStroke.id)) {
        seat.drawingStrokes.push(sanitizedStroke);
        if (seat.drawingStrokes.length > 120) {
          seat.drawingStrokes = seat.drawingStrokes.slice(-120);
        }
      }
      seat.latestInput = `Live Sketch (${seat.drawingStrokes.length} strokes)`;
      this.broadcastToControllers(session);
      return true;
    }

    if (action === 'drawing_seal') {
      seat.latestInput = `Sealed Drawing (${seat.drawingStrokes.length} strokes)`;
      this.pushEvent(session, {
        source: 'spectator',
        spectatorId: seat.spectatorId,
        spectatorLabel: seat.label,
        type: 'drawing_updated',
        summary: `${seat.label} sealed their drawing (${seat.drawingStrokes.length} strokes)`,
      });
      this.broadcastAll(session);
      return true;
    }

    if (action === 'drawing_clear') {
      seat.drawingStrokes = [];
      seat.latestInput = 'Canvas cleared';
      this.broadcastToControllers(session);
      return true;
    }

    if (action === 'one_ahead_submit') {
      const answer = String(payload.answer || '').trim().slice(0, 200);
      const step = Math.max(0, Math.min(session.state.oneAheadPrompts.length - 1, Number(payload.step) || 0));
      if (!answer) return false;
      const prompt = session.state.oneAheadPrompts[step] || `Stage ${step + 1}`;
      const existingIdx = session.state.oneAheadAnswers.findIndex((a) => a.step === step);
      const entry = { step, prompt, answer, spectatorLabel: seat.label };
      if (existingIdx >= 0) {
        session.state.oneAheadAnswers[existingIdx] = entry;
      } else {
        session.state.oneAheadAnswers.push(entry);
      }
      session.state.oneAheadStep = Math.min(session.state.oneAheadPrompts.length, step + 1);
      seat.latestInput = `Stage ${step + 1}: ${answer}`;
      this.pushEvent(session, {
        source: 'spectator',
        spectatorId: seat.spectatorId,
        spectatorLabel: seat.label,
        type: 'one_ahead_submitted',
        summary: `${seat.label} locked One-Ahead #${step + 1}: "${answer}"`,
        payload: entry,
      });
      this.broadcastAll(session);
      return true;
    }

    if (action === 'clean_exit') {
      seat.connected = false;
      if (session.state.burnAfterExit && session.state.mode !== 'multi_spectator') {
        session.state.slugBurned = true;
      }
      this.pushEvent(session, {
        source: 'spectator',
        spectatorId: seat.spectatorId,
        spectatorLabel: seat.label,
        type: 'spectator_clean_exit',
        summary: `${seat.label} pressed Back — link cleared and returned to real Chrome${
          session.state.slugBurned ? ' (link auto-burned)' : ''
        }`,
      });
      this.broadcastToControllers(session);
      return true;
    }

    return false;
  }

  handleControllerCommand(
    code: string,
    actor: 'magician' | 'accomplice',
    command: string,
    payload: Record<string, unknown> = {}
  ): ActiveSessionState | null {
    const session = this.getSession(code);
    if (!session) return null;
    const { state } = session;

    if (command === 'end_session') {
      state.status = 'ended';
      this.pushEvent(session, {
        source: actor,
        type: 'session_ended',
        summary: `Session ${state.sessionCode} ended by ${actor}`,
      });
      this.broadcastAll(session);
      return this.cloneState(state);
    }

    if (state.status !== 'active') return this.cloneState(state);

    switch (command) {
      case 'set_effect': {
        const effectId = String(payload.effectId || 'web-search');
        const effect = getEffectById(effectId);
        state.activeEffectId = effect.id;
        state.revealActive = false;
        state.confirmed = false;
        state.revealPayload = '';
        if (payload.customEffectData !== undefined) {
          state.customEffectData = (payload.customEffectData as PublicCustomEffectPayload | null) || null;
          if (state.customEffectData) {
            state.forceValue = state.customEffectData.predictionText || state.forceValue;
            state.forceChoices = state.customEffectData.choices || [];
            state.revealStyle = state.customEffectData.revealAnimation || state.revealStyle;
            state.revealImageUrl = state.customEffectData.imageUrl || undefined;
          }
        } else {
          state.customEffectData = null;
          state.forceValue = effect.defaultForceValue;
          state.forceChoices = effect.defaultChoices ? [...effect.defaultChoices] : [];
          state.revealImageUrl = undefined;
        }
        const targetSpectatorId = payload.targetSpectatorId ? String(payload.targetSpectatorId) : undefined;
        if (targetSpectatorId) {
          const seat = state.spectators.find((s) => s.spectatorId === targetSpectatorId);
          if (seat) seat.assignedEffectId = effect.id;
        }
        this.pushEvent(session, {
          source: actor,
          type: 'effect_changed',
          summary: `Switched active effect to ${state.customEffectData?.title || effect.title}`,
          payload: { effectId: effect.id, targetSpectatorId },
        });
        break;
      }

      case 'next_effect':
      case 'prev_effect': {
        const idx = EFFECT_LIBRARY.findIndex((e) => e.id === state.activeEffectId);
        const delta = command === 'next_effect' ? 1 : -1;
        const nextIdx = (idx + delta + EFFECT_LIBRARY.length) % EFFECT_LIBRARY.length;
        const nextEffect = EFFECT_LIBRARY[nextIdx];
        state.activeEffectId = nextEffect.id;
        state.customEffectData = null;
        state.revealActive = false;
        state.confirmed = false;
        state.forceValue = nextEffect.defaultForceValue;
        state.forceChoices = nextEffect.defaultChoices ? [...nextEffect.defaultChoices] : [];
        this.pushEvent(session, {
          source: actor,
          type: 'effect_changed',
          summary: `Transmitter stepped to #${nextEffect.number} ${nextEffect.title}`,
        });
        break;
      }

      case 'update_settings': {
        if (typeof payload.forceEnabled === 'boolean') state.forceEnabled = payload.forceEnabled;
        if (typeof payload.forceValue === 'string') state.forceValue = payload.forceValue.slice(0, 300);
        if (Array.isArray(payload.forceChoices)) {
          state.forceChoices = payload.forceChoices
            .map((c) => String(c).trim().slice(0, 120))
            .filter(Boolean)
            .slice(0, 12);
        }
        if (typeof payload.revealOnSpectator === 'boolean') state.revealOnSpectator = payload.revealOnSpectator;
        if (typeof payload.revealStyle === 'string') {
          state.revealStyle = payload.revealStyle as RevealAnimationStyle;
        }
        if (typeof payload.mode === 'string') {
          state.mode = payload.mode as PerformanceMode;
        }
        if (typeof payload.revealImageUrl === 'string') {
          state.revealImageUrl = payload.revealImageUrl.slice(0, 150000);
        }
        if (typeof payload.shortSlug === 'string' && payload.shortSlug.trim()) {
          const nextSlug = sanitizeSlug(payload.shortSlug);
          if (this.slugToSessionCode.get(state.shortSlug) === state.sessionCode) {
            this.slugToSessionCode.delete(state.shortSlug);
          }
          state.shortSlug = nextSlug;
          state.slugBurned = false;
          this.slugToSessionCode.set(nextSlug, state.sessionCode);
        }
        if (
          payload.backExitMode === 'google_replace' ||
          payload.backExitMode === 'history_back' ||
          payload.backExitMode === 'stay'
        ) {
          state.backExitMode = payload.backExitMode;
        }
        if (typeof payload.burnAfterExit === 'boolean') {
          state.burnAfterExit = payload.burnAfterExit;
        }
        if (payload.rearmSlug === true) {
          state.slugBurned = false;
          this.slugToSessionCode.set(state.shortSlug, state.sessionCode);
        }
        break;
      }

      case 'toggle_force': {
        state.forceEnabled = !state.forceEnabled;
        this.pushEvent(session, {
          source: actor,
          type: 'cue_sent',
          summary: `Force Mode ${state.forceEnabled ? 'ENABLED' : 'DISABLED'} (${state.forceValue})`,
        });
        break;
      }

      case 'trigger_reveal': {
        const targetSpectatorId = payload.targetSpectatorId ? String(payload.targetSpectatorId) : undefined;
        const seat = targetSpectatorId
          ? state.spectators.find((s) => s.spectatorId === targetSpectatorId)
          : state.spectators
              .filter((s) => Boolean(s.latestInput))
              .sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0] ||
            state.spectators[state.spectators.length - 1];

        const customText = typeof payload.revealText === 'string' && payload.revealText.trim()
          ? payload.revealText.trim().slice(0, 500)
          : '';

        const computedReveal =
          customText ||
          (state.forceEnabled && state.forceValue) ||
          seat?.latestInput ||
          state.forceValue ||
          'Prediction Matched';

        state.revealPayload = computedReveal;
        state.revealActive = true;
        if (typeof payload.revealImageUrl === 'string') {
          state.revealImageUrl = payload.revealImageUrl.slice(0, 150000);
        }
        if (seat) {
          seat.revealTriggered = true;
        } else {
          state.spectators.forEach((s) => {
            s.revealTriggered = true;
          });
        }
        this.pushEvent(session, {
          source: actor,
          spectatorId: seat?.spectatorId,
          spectatorLabel: seat?.label,
          type: 'reveal_triggered',
          summary: `Reveal triggered: "${computedReveal}"`,
          payload: { revealPayload: computedReveal },
        });
        break;
      }

      case 'confirm_interaction': {
        state.confirmed = true;
        this.pushEvent(session, {
          source: actor,
          type: 'interaction_confirmed',
          summary: `Interaction confirmed & locked by ${actor}`,
        });
        break;
      }

      case 'push_cue': {
        const cue = String(payload.cue || '').trim().slice(0, 300);
        if (cue) {
          state.accompliceCue = cue;
          if (payload.applyAsForce) {
            state.forceEnabled = true;
            state.forceValue = cue;
          }
          this.pushEvent(session, {
            source: actor,
            type: 'cue_sent',
            summary: `${actor === 'accomplice' ? 'Accomplice' : 'Magician'} cue: "${cue}"`,
            payload: { cue },
          });
        }
        break;
      }

      case 'extend_expiry': {
        const extraMinutes = Math.max(5, Math.min(120, Number(payload.minutes) || 30));
        state.expiresAt = Math.max(Date.now(), state.expiresAt) + extraMinutes * 60_000;
        break;
      }

      case 'sync_push': {
        const sr = payload.syncReveal as SyncRevealPayload | undefined;
        if (sr && typeof sr.mode === 'string') {
          state.syncReveal = sr;
          state.activeEffectId = 'sync-reveal';
          state.revealActive = false;
          this.pushEvent(session, {
            source: actor,
            type: 'cue_sent',
            summary: `SyncReveal pushed (${sr.mode}): "${sr.query}"`,
            payload: { mode: sr.mode, query: sr.query },
          });
        }
        break;
      }

      case 'sync_standby': {
        state.activeEffectId = 'sync-reveal';
        state.revealActive = false;
        state.syncReveal = {
          mode: 'standby',
          query: '',
          updatedAt: Date.now(),
        };
        this.pushEvent(session, {
          source: actor,
          type: 'effect_changed',
          summary: 'SyncReveal standby active on spectator phone (Google Search ready)',
        });
        break;
      }

      case 'reset_session': {
        state.revealActive = false;
        state.confirmed = false;
        state.revealPayload = '';
        state.accompliceCue = '';
        state.syncReveal = state.activeEffectId === 'sync-reveal' ? { mode: 'standby', query: '', updatedAt: Date.now() } : null;
        state.slugBurned = false;
        state.oneAheadStep = 0;
        state.oneAheadAnswers = [];
        for (const s of state.spectators) {
          s.latestInput = undefined;
          s.latestMeta = undefined;
          s.revealTriggered = false;
          s.drawingStrokes = [];
        }
        this.pushEvent(session, {
          source: actor,
          type: 'session_reset',
          summary: `Session reset cleanly & /go/${state.shortSlug} re-armed`,
        });
        break;
      }

      default:
        break;
    }

    this.broadcastAll(session);
    return this.cloneState(state);
  }

  private maybeAutoTriggerCustom(session: InternalSession, trigger: 'on_search' | 'on_select', value: string) {
    const custom = session.state.customEffectData;
    if (!custom) return;
    if (custom.triggerCondition === trigger) {
      session.state.revealPayload = session.state.forceEnabled && custom.predictionText ? custom.predictionText : value;
      session.state.revealActive = true;
      session.state.revealImageUrl = custom.imageUrl || undefined;
    } else if (custom.triggerCondition === 'delayed_3s') {
      const code = session.state.sessionCode;
      setTimeout(() => {
        const current = this.getSession(code);
        if (!current || current.state.status !== 'active') return;
        current.state.revealPayload =
          current.state.forceEnabled && custom.predictionText ? custom.predictionText : value;
        current.state.revealActive = true;
        current.state.revealImageUrl = custom.imageUrl || undefined;
        this.broadcastAll(current);
      }, 3000);
    }
  }

  private pushEvent(
    session: InternalSession,
    event: Omit<SessionEvent, 'id' | 'timestamp'>
  ) {
    const now = Date.now();
    const entry: SessionEvent = {
      id: `evt_${now}_${randomToken(3)}`,
      timestamp: now,
      delivered: event.source === 'spectator' ? true : event.delivered,
      ...event,
    };
    if (event.source === 'spectator') {
      session.state.lastDeliveryAt = now;
    }
    session.state.events.unshift(entry);
    if (session.state.events.length > 200) {
      session.state.events = session.state.events.slice(0, 200);
    }
  }

  private buildSpectatorView(state: ActiveSessionState, seat: SpectatorSeat): SpectatorSessionView {
    const effectiveId = seat.assignedEffectId || state.activeEffectId;
    const showReveal = state.revealActive && state.revealOnSpectator;
    return {
      sessionCode: state.sessionCode,
      mode: state.mode,
      activeEffectId: effectiveId,
      customEffectData: state.customEffectData
        ? {
            id: state.customEffectData.id,
            title: state.customEffectData.title,
            category: state.customEffectData.category,
            choices: state.customEffectData.choices,
            revealAnimation: state.customEffectData.revealAnimation,
          }
        : null,
      forceChoices: state.forceChoices,
      revealStyle: state.revealStyle,
      revealActive: showReveal,
      revealPayload: showReveal ? state.revealPayload : '',
      revealImageUrl: showReveal ? state.revealImageUrl : undefined,
      syncReveal: state.syncReveal || null,
      confirmed: state.confirmed,
      oneAheadStep: state.oneAheadStep,
      oneAheadPrompts: state.oneAheadPrompts,
      status: state.status,
      expiresAt: state.expiresAt,
      seatLabel: seat.label,
      spectatorId: seat.spectatorId,
      backExitMode: state.backExitMode,
      burnAfterExit: state.burnAfterExit,
      subtleLeadItem: state.forceEnabled ? state.forceValue : undefined,
    };
  }

  private broadcastToControllers(session: InternalSession) {
    const payload = { type: 'session:sync', state: this.cloneState(session.state) };
    for (const ws of session.magicianSockets) {
      this.sendJson(ws, payload);
    }
    for (const ws of session.accompliceSockets) {
      this.sendJson(ws, payload);
    }
  }

  private broadcastAll(session: InternalSession) {
    this.broadcastToControllers(session);
    for (const seat of session.state.spectators) {
      const sockets = session.spectatorSockets.get(seat.spectatorId);
      if (!sockets || sockets.size === 0) continue;
      const view = this.buildSpectatorView(session.state, seat);
      for (const ws of sockets) {
        this.sendJson(ws, { type: 'spectator:sync', view });
      }
    }
  }

  private checkExpirations() {
    const now = Date.now();
    for (const [code, session] of this.sessions.entries()) {
      if (session.state.status === 'active' && now > session.state.expiresAt) {
        session.state.status = 'expired';
        this.pushEvent(session, {
          source: 'system',
          type: 'session_ended',
          summary: `Session ${code} expired automatically`,
        });
        this.broadcastAll(session);
      }
      // Garbage collect dead sessions 4 hours past expiry
      if (now > session.state.expiresAt + 4 * 60 * 60_000) {
        this.sessions.delete(code);
      }
    }
  }

  private sendJson(ws: WebSocket, data: unknown) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(data));
    }
  }

  private cloneState(state: ActiveSessionState): ActiveSessionState {
    return JSON.parse(JSON.stringify(state)) as ActiveSessionState;
  }
}
