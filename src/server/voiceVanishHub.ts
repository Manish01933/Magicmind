import crypto from 'crypto';
import type { WebSocket } from 'ws';
import { isValidCalcTheme, type CalcTheme } from './calcTeleportHub.ts';

export type VoiceVanishAfterAction = 'google_replace' | 'blank';
export type VoiceVanishPhase = 'idle' | 'active' | 'vanished';

export interface VoiceVanishConfig {
  theme: CalcTheme;
  /** Seconds after erase/trigger before 1st digit appears (after the vibration cue) */
  firstRevealDelaySec: number;
  /** Seconds between each subsequent digit/number appearing on spectator's phone */
  perNumberIntervalSec: number;
  /** Seconds after erase/trigger when Phone 1 gives a LONG strong vibration */
  longVibDelaySec: number;
  /** Seconds to wait after ALL digits/numbers are visible before screen breaks into smoke */
  holdBeforeBreakSec: number;
  /** Seconds between each number breaking & vanishing */
  breakIntervalSec: number;
  /** Duration of the final full-calculator smoke dissolve animation */
  smokeDurationSec: number;
  /** Pocket vibration cues on Phone 1 */
  vibrationEnabled: boolean;
  /** Automatically trigger the sequence when the spectator erases their entire number */
  eraseAutoTrigger: boolean;
  /** Clean exit after smoke vanishes completely ('blank' stays pure black until triple-tap) */
  afterVanishAction: VoiceVanishAfterAction;
}

export interface VoiceVanishSession {
  eventId: string;
  numbers: string[];
  startedAt: number;
  config: VoiceVanishConfig;
}

export interface VoiceVanishPublicState {
  config: VoiceVanishConfig;
  spectatorCount: number;
  routineLocked: boolean;
  phase: VoiceVanishPhase;
  draftCount: number;
  draftNumbers: string[];
  lastRemoteTriggerAt: number | null;
  session: VoiceVanishSession | null;
}

interface VoiceSpectatorEntry {
  id: string;
  ws: WebSocket;
  joinedAt: number;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function sanitizeNumberList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? '')
      .replace(/[^0-9.\-]/g, '')
      .trim()
      .slice(0, 14);
    if (clean) out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

export interface VoiceVanishTimeline {
  /** Time after long-press when magician's pocket phone gives the LONG strong vibration */
  longVibAtMs: number;
  /** Exact timestamps (ms after long-press) when each number appears on spectator's phone */
  revealTimesMs: number[];
  /** Exact timestamps (ms after long-press) for magician's short strong vibration before each subsequent number */
  cueBeforeNextMs: number[];
  /** Time after long-press when numbers start breaking one by one */
  breakStartMs: number;
  /** Exact timestamps (ms after long-press) when each number begins cracking/shattering */
  breakTimesMs: number[];
  /** Time after long-press when full calculator starts dissolving into smoke */
  smokeStartMs: number;
}

/**
 * Single source of truth for both Magician pocket vibrations and Spectator visual stages:
 *   0s -> activation confirmation buzz
 *   longVibDelaySec (5s) -> strong pocket vibration
 *   + firstRevealDelaySec (2s) -> #1 appears smoothly on spectator calculator (matching magician's big font)
 *   after #1..#(n-1) -> strong pocket vibration -> + perNumberIntervalSec (2s) -> next value appears
 *   after ALL values visible -> holdBeforeBreakSec (3s) -> WHOLE calculator shatters into tiny pieces with sound + rising smoke -> Google exit
 */
export function computeVoiceVanishTimeline(
  count: number,
  cfg: VoiceVanishConfig
): VoiceVanishTimeline {
  const safeCount = Math.max(1, count);
  const longVibAtMs = Math.max(1000, cfg.longVibDelaySec * 1000);
  const firstGapMs = Math.max(500, cfg.firstRevealDelaySec * 1000);
  const stepMs = Math.max(800, cfg.perNumberIntervalSec * 1000);
  const holdBreakMs = Math.max(1000, cfg.holdBeforeBreakSec * 1000);

  const revealTimesMs: number[] = [];
  const cueBeforeNextMs: number[] = [];

  const firstRevealMs = longVibAtMs + firstGapMs;
  for (let i = 0; i < safeCount; i++) {
    const revAt = firstRevealMs + i * stepMs;
    revealTimesMs.push(revAt);
    if (i > 0) {
      // Strong pocket buzz immediately after previous value appears -> 2s later next value appears!
      const buzzAt = revealTimesMs[i - 1] + 50;
      cueBeforeNextMs.push(buzzAt);
    }
  }

  const lastRevealMs = revealTimesMs[revealTimesMs.length - 1];
  const breakStartMs = lastRevealMs + holdBreakMs;
  const breakTimesMs = [breakStartMs];
  const smokeStartMs = breakStartMs;

  return {
    longVibAtMs,
    revealTimesMs,
    cueBeforeNextMs,
    breakStartMs,
    breakTimesMs,
    smokeStartMs,
  };
}

export class VoiceVanishHub {
  private config: VoiceVanishConfig = {
    theme: 'auto',
    firstRevealDelaySec: 1,
    perNumberIntervalSec: 2,
    longVibDelaySec: 10,
    holdBeforeBreakSec: 5,
    breakIntervalSec: 1.0,
    smokeDurationSec: 2.8,
    vibrationEnabled: true,
    eraseAutoTrigger: true,
    afterVanishAction: 'blank',
  };

  private routineLocked = true;
  private phase: VoiceVanishPhase = 'idle';
  private session: VoiceVanishSession | null = null;
  private draftNumbers: string[] = [];
  private lastRemoteTriggerAt: number | null = null;
  private triggerKey: string = (() => {
    const envKey = String(process.env.VOICE_TRIGGER_KEY || '').trim();
    if (envKey.length >= 8) return envKey;
    return crypto.randomBytes(18).toString('base64url');
  })();
  private magicians = new Set<WebSocket>();
  private spectators = new Map<WebSocket, VoiceSpectatorEntry>();

  getPublicState(): VoiceVanishPublicState {
    return {
      config: { ...this.config },
      spectatorCount: this.spectators.size,
      routineLocked: this.routineLocked,
      phase: this.phase,
      draftCount: this.draftNumbers.length,
      draftNumbers: [...this.draftNumbers],
      lastRemoteTriggerAt: this.lastRemoteTriggerAt,
      session: this.session
        ? {
            ...this.session,
            numbers: [...this.session.numbers],
            config: { ...this.session.config },
          }
        : null,
    };
  }

  getTriggerKey(): string {
    return this.triggerKey;
  }

  isTriggerKeyFixedByEnv(): boolean {
    return String(process.env.VOICE_TRIGGER_KEY || '').trim().length >= 8;
  }

  rotateTriggerKey(): string {
    if (this.isTriggerKeyFixedByEnv()) return this.triggerKey;
    this.triggerKey = crypto.randomBytes(18).toString('base64url');
    return this.triggerKey;
  }

  verifyTriggerKey(candidate: unknown): boolean {
    const provided = String(candidate ?? '').trim();
    if (!provided || !this.triggerKey) return false;
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(this.triggerKey, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  updateDraftNumbers(rawNumbers: unknown): VoiceVanishPublicState {
    this.draftNumbers = sanitizeNumberList(rawNumbers);
    this.broadcastMagicians();
    return this.getPublicState();
  }

  clearDraftNumbers(): VoiceVanishPublicState {
    this.draftNumbers = [];
    this.broadcastMagicians();
    return this.getPublicState();
  }

  registerMagician(ws: WebSocket) {
    this.magicians.add(ws);
    this.send(ws, { type: 'voice:state', state: this.getPublicState() });
  }

  registerSpectator(ws: WebSocket): VoiceSpectatorEntry {
    const entry: VoiceSpectatorEntry = {
      id: `vsp_${crypto.randomBytes(4).toString('hex')}`,
      ws,
      joinedAt: Date.now(),
    };
    this.spectators.set(ws, entry);

    this.send(ws, {
      type: 'voice:ready',
      spectatorId: entry.id,
      joinedAt: entry.joinedAt,
      elapsedMs: this.session ? Math.max(0, Date.now() - this.session.startedAt) : 0,
      routineLocked: this.routineLocked,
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

  updateConfig(patch: Partial<VoiceVanishConfig>): VoiceVanishPublicState {
    if (isValidCalcTheme(patch.theme)) {
      this.config.theme = patch.theme;
    }
    if (typeof patch.firstRevealDelaySec === 'number') {
      this.config.firstRevealDelaySec = Number(clamp(patch.firstRevealDelaySec, 0.5, 20).toFixed(1));
    }
    if (typeof patch.perNumberIntervalSec === 'number') {
      this.config.perNumberIntervalSec = Number(clamp(patch.perNumberIntervalSec, 0.8, 12).toFixed(1));
    }
    if (typeof patch.longVibDelaySec === 'number') {
      this.config.longVibDelaySec = Number(clamp(patch.longVibDelaySec, 1, 30).toFixed(1));
    }
    if (typeof patch.holdBeforeBreakSec === 'number') {
      this.config.holdBeforeBreakSec = Number(clamp(patch.holdBeforeBreakSec, 1, 20).toFixed(1));
    }
    if (typeof patch.breakIntervalSec === 'number') {
      this.config.breakIntervalSec = Number(clamp(patch.breakIntervalSec, 0.4, 5).toFixed(1));
    }
    if (typeof patch.smokeDurationSec === 'number') {
      this.config.smokeDurationSec = Number(clamp(patch.smokeDurationSec, 1, 6).toFixed(1));
    }
    if (typeof patch.vibrationEnabled === 'boolean') {
      this.config.vibrationEnabled = patch.vibrationEnabled;
    }
    if (typeof patch.eraseAutoTrigger === 'boolean') {
      this.config.eraseAutoTrigger = patch.eraseAutoTrigger;
    }
    if (patch.afterVanishAction === 'google_replace' || patch.afterVanishAction === 'blank') {
      this.config.afterVanishAction = patch.afterVanishAction;
    }

    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'voice:config_sync',
        config: { ...this.config },
      });
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  activateSequence(rawNumbers: unknown): {
    session: VoiceVanishSession;
    deliveredCount: number;
    state: VoiceVanishPublicState;
  } {
    let cleaned = sanitizeNumberList(rawNumbers);
    if (cleaned.length === 1) {
      const digits = cleaned[0].split('').filter((ch) => /[0-9.\-]/.test(ch));
      if (digits.length > 1) {
        cleaned = digits.slice(0, 12);
      }
    }
    const numbers = cleaned.length > 0 ? cleaned : ['12', '27', '45', '63', '89'];
    const nextSession: VoiceVanishSession = {
      eventId: `vv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      numbers,
      startedAt: Date.now(),
      config: { ...this.config },
    };

    this.routineLocked = true;
    this.phase = 'active';
    this.session = nextSession;

    let delivered = 0;
    const now = Date.now();
    for (const [ws] of this.spectators.entries()) {
      if (ws.readyState === 1) {
        this.send(ws, {
          type: 'voice:start',
          session: nextSession,
          elapsedMs: Math.max(0, now - nextSession.startedAt),
        });
        delivered += 1;
      }
    }

    this.broadcastMagicians();
    return { session: nextSession, deliveredCount: delivered, state: this.getPublicState() };
  }

  triggerFromRemote(overrideNumbers?: unknown): {
    session: VoiceVanishSession;
    deliveredCount: number;
    usedDraft: boolean;
  } {
    const override = sanitizeNumberList(overrideNumbers);
    const useDraft = override.length === 0 && this.draftNumbers.length > 0;
    const source = override.length > 0 ? override : this.draftNumbers;
    this.lastRemoteTriggerAt = Date.now();
    const result = this.activateSequence(source);
    return {
      session: result.session,
      deliveredCount: result.deliveredCount,
      usedDraft: useDraft,
    };
  }

  markVanished(): VoiceVanishPublicState {
    this.phase = 'vanished';
    this.broadcastMagicians();
    return this.getPublicState();
  }

  setRoutineLocked(locked: boolean): VoiceVanishPublicState {
    this.routineLocked = Boolean(locked);
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, { type: 'voice:lock_state', routineLocked: this.routineLocked });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  resetRoutine(): VoiceVanishPublicState {
    this.routineLocked = true;
    this.phase = 'idle';
    this.session = null;
    this.draftNumbers = [];
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'voice:reset',
        routineLocked: true,
        config: { ...this.config },
      });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  pollForSpectator(sinceTs: number): {
    routineLocked: boolean;
    config: VoiceVanishConfig;
    elapsedMs?: number;
    session?: VoiceVanishSession;
  } {
    const now = Date.now();
    const base = {
      routineLocked: this.routineLocked,
      config: { ...this.config },
    };
    if (
      this.session &&
      (sinceTs <= 0 || this.session.startedAt >= sinceTs - 2000) &&
      now - this.session.startedAt <= 240_000
    ) {
      return {
        ...base,
        elapsedMs: Math.max(0, now - this.session.startedAt),
        session: this.session,
      };
    }
    return base;
  }

  private broadcastMagicians() {
    const state = this.getPublicState();
    for (const ws of this.magicians) {
      this.send(ws, { type: 'voice:state', state });
    }
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }
}
