import crypto from 'crypto';
import type { WebSocket } from 'ws';
import { isValidCalcTheme, type CalcTheme } from './calcTeleportHub.ts';

export type VoiceVanishAfterAction = 'google_replace' | 'blank';
export type VoiceVanishPhase = 'idle' | 'active' | 'vanished';

export interface VoiceVanishConfig {
  theme: CalcTheme;
  /** Seconds after magician long-press before 1st number appears on spectator's phone */
  firstRevealDelaySec: number;
  /** Seconds between each subsequent number appearing on spectator's phone */
  perNumberIntervalSec: number;
  /** Seconds after magician long-press when magician's pocket phone gives a LONG strong vibration */
  longVibDelaySec: number;
  /** Seconds to wait after ALL numbers are visible before breaking them one by one */
  holdBeforeBreakSec: number;
  /** Seconds between each number breaking & vanishing */
  breakIntervalSec: number;
  /** Duration of the final full-calculator smoke dissolve animation */
  smokeDurationSec: number;
  /** Pocket vibration cues on magician's phone */
  vibrationEnabled: boolean;
  /** Clean exit after smoke vanishes completely */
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

export class VoiceVanishHub {
  private config: VoiceVanishConfig = {
    theme: 'auto',
    firstRevealDelaySec: 4,
    perNumberIntervalSec: 3,
    longVibDelaySec: 10,
    holdBeforeBreakSec: 5,
    breakIntervalSec: 1.2,
    smokeDurationSec: 2.6,
    vibrationEnabled: true,
    afterVanishAction: 'google_replace',
  };

  private routineLocked = true;
  private phase: VoiceVanishPhase = 'idle';
  private session: VoiceVanishSession | null = null;
  private magicians = new Set<WebSocket>();
  private spectators = new Map<WebSocket, VoiceSpectatorEntry>();

  getPublicState(): VoiceVanishPublicState {
    return {
      config: { ...this.config },
      spectatorCount: this.spectators.size,
      routineLocked: this.routineLocked,
      phase: this.phase,
      session: this.session
        ? {
            ...this.session,
            numbers: [...this.session.numbers],
            config: { ...this.session.config },
          }
        : null,
    };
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
      this.config.firstRevealDelaySec = Number(clamp(patch.firstRevealDelaySec, 1, 20).toFixed(1));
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
    const cleaned = sanitizeNumberList(rawNumbers);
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
    for (const [ws] of this.spectators.entries()) {
      if (ws.readyState === 1) {
        this.send(ws, { type: 'voice:start', session: nextSession });
        delivered += 1;
      }
    }

    this.broadcastMagicians();
    return { session: nextSession, deliveredCount: delivered, state: this.getPublicState() };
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
    session?: VoiceVanishSession;
  } {
    const now = Date.now();
    const base = {
      routineLocked: this.routineLocked,
      config: { ...this.config },
    };
    if (
      this.session &&
      this.session.startedAt >= sinceTs - 2000 &&
      now - this.session.startedAt <= 240_000
    ) {
      return {
        ...base,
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
