import crypto from 'crypto';
import type { WebSocket } from 'ws';

export type CardSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type CardRank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K';

export type DeckThrowDirection = 'left' | 'right' | 'up' | 'down';
export type DeckVibrationMode = 'strong' | 'subtle' | 'off';
export type DeckAfterVanish = 'black_locked' | 'google_replace';
export type DeckForceMode = 'acaan' | 'fixed_position';
export type DeckPhase = 'idle' | 'teleported' | 'revealed' | 'shattering' | 'vanished';

export const ALL_CARD_SUITS: CardSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
export const ALL_CARD_RANKS: CardRank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

export function cardSuitSymbol(suit: CardSuit): string {
  switch (suit) {
    case 'spades':
      return '♠';
    case 'hearts':
      return '♥';
    case 'diamonds':
      return '♦';
    case 'clubs':
      return '♣';
  }
}

export function cardDisplayLabel(rank: CardRank, suit: CardSuit): string {
  return `${rank}${cardSuitSymbol(suit)}`;
}

export interface CardSlot {
  rank: CardRank;
  suit: CardSuit;
}

export const DEFAULT_FOUR_CARDS: CardSlot[] = [
  { rank: 'A', suit: 'spades' },
  { rank: 'Q', suit: 'hearts' },
  { rank: '7', suit: 'diamonds' },
  { rank: 'K', suit: 'clubs' },
];

export interface DeckConfig {
  forceRank: CardRank;
  forceSuit: CardSuit;
  fourCards: CardSlot[];
  /** Kept for backward compatibility; single-card mode uses 4-card selector -> 1 large card */
  forceMode: DeckForceMode;
  forcePosition: number;
  showClockPracticeGuide: boolean;
  shatterDelaySec: number;
  brightLightFlash: boolean;
  spectatorVibration: DeckVibrationMode;
  afterVanishAction: DeckAfterVanish;
}

export interface DeckTeleportPayload {
  eventId: string;
  rank: CardRank;
  suit: CardSuit;
  throwDirection: DeckThrowDirection;
  shatterDelaySec: number;
  brightLightFlash: boolean;
  spectatorVibration: DeckVibrationMode;
  afterVanishAction: DeckAfterVanish;
  triggeredAt: number;
}

export interface DeckHubPublicState {
  config: DeckConfig;
  spectatorCount: number;
  routineLocked: boolean;
  phase: DeckPhase;
  lastTeleport: DeckTeleportPayload | null;
  shatterRequestedAt: number | null;
}

interface DeckSpectatorEntry {
  id: string;
  ws: WebSocket;
  joinedAt: number;
}

function isCardRank(v: unknown): v is CardRank {
  return typeof v === 'string' && (ALL_CARD_RANKS as string[]).includes(v);
}

function isCardSuit(v: unknown): v is CardSuit {
  return typeof v === 'string' && (ALL_CARD_SUITS as string[]).includes(v);
}

export class DeckTeleportHub {
  private config: DeckConfig = {
    forceRank: 'A',
    forceSuit: 'spades',
    fourCards: DEFAULT_FOUR_CARDS.map((c) => ({ ...c })),
    forceMode: 'acaan',
    forcePosition: 3,
    showClockPracticeGuide: false,
    shatterDelaySec: 5,
    brightLightFlash: true,
    spectatorVibration: 'strong',
    afterVanishAction: 'black_locked',
  };

  private routineLocked = true;
  private phase: DeckPhase = 'idle';
  private lastTeleport: DeckTeleportPayload | null = null;
  private shatterRequestedAt: number | null = null;
  private magicianSockets = new Set<WebSocket>();
  private spectators = new Map<WebSocket, DeckSpectatorEntry>();

  getPublicState(): DeckHubPublicState {
    return {
      config: {
        ...this.config,
        fourCards: this.config.fourCards.map((c) => ({ ...c })),
      },
      spectatorCount: this.spectators.size,
      routineLocked: this.routineLocked,
      phase: this.phase,
      lastTeleport: this.lastTeleport ? { ...this.lastTeleport } : null,
      shatterRequestedAt: this.shatterRequestedAt,
    };
  }

  registerMagician(ws: WebSocket) {
    this.magicianSockets.add(ws);
    this.send(ws, { type: 'deck:state', state: this.getPublicState() });
  }

  registerSpectator(ws: WebSocket): DeckSpectatorEntry {
    const entry: DeckSpectatorEntry = {
      id: `dsp_${crypto.randomBytes(4).toString('hex')}`,
      ws,
      joinedAt: Date.now(),
    };
    this.spectators.set(ws, entry);

    this.send(ws, {
      type: 'deck:ready',
      spectatorId: entry.id,
      joinedAt: entry.joinedAt,
      routineLocked: this.routineLocked,
      shatterDelaySec: this.config.shatterDelaySec,
      brightLightFlash: this.config.brightLightFlash,
      spectatorVibration: this.config.spectatorVibration,
      afterVanishAction: this.config.afterVanishAction,
    });

    this.broadcastMagicians();
    return entry;
  }

  unregister(ws: WebSocket) {
    const removedMag = this.magicianSockets.delete(ws);
    const removedSpec = this.spectators.delete(ws);
    if (removedMag || removedSpec) {
      this.broadcastMagicians();
    }
  }

  updateConfig(patch: Partial<DeckConfig>): DeckHubPublicState {
    if (isCardRank(patch.forceRank)) {
      this.config.forceRank = patch.forceRank;
    }
    if (isCardSuit(patch.forceSuit)) {
      this.config.forceSuit = patch.forceSuit;
    }
    if (Array.isArray(patch.fourCards) && patch.fourCards.length === 4) {
      const sanitized: CardSlot[] = [];
      let valid = true;
      for (const item of patch.fourCards) {
        if (item && isCardRank(item.rank) && isCardSuit(item.suit)) {
          sanitized.push({ rank: item.rank, suit: item.suit });
        } else {
          valid = false;
          break;
        }
      }
      if (valid) {
        this.config.fourCards = sanitized;
      }
    }
    if (patch.forceMode === 'acaan' || patch.forceMode === 'fixed_position') {
      this.config.forceMode = patch.forceMode;
    }
    if (typeof patch.forcePosition === 'number' && Number.isFinite(patch.forcePosition)) {
      this.config.forcePosition = Math.max(1, Math.min(10, Math.round(patch.forcePosition)));
    }
    if (typeof patch.showClockPracticeGuide === 'boolean') {
      this.config.showClockPracticeGuide = patch.showClockPracticeGuide;
    }
    if (typeof patch.shatterDelaySec === 'number' && Number.isFinite(patch.shatterDelaySec)) {
      this.config.shatterDelaySec = Math.max(2, Math.min(12, Math.round(patch.shatterDelaySec)));
    }
    if (typeof patch.brightLightFlash === 'boolean') {
      this.config.brightLightFlash = patch.brightLightFlash;
    }
    if (
      patch.spectatorVibration === 'strong' ||
      patch.spectatorVibration === 'subtle' ||
      patch.spectatorVibration === 'off'
    ) {
      this.config.spectatorVibration = patch.spectatorVibration;
    }
    if (patch.afterVanishAction === 'black_locked' || patch.afterVanishAction === 'google_replace') {
      this.config.afterVanishAction = patch.afterVanishAction;
    }

    for (const [ws] of this.spectators.entries()) {
      this.send(ws, {
        type: 'deck:config_sync',
        shatterDelaySec: this.config.shatterDelaySec,
        brightLightFlash: this.config.brightLightFlash,
        spectatorVibration: this.config.spectatorVibration,
        afterVanishAction: this.config.afterVanishAction,
      });
    }

    this.broadcastMagicians();
    return this.getPublicState();
  }

  triggerTeleport(params: {
    eventId?: string;
    rank?: CardRank;
    suit?: CardSuit;
    throwDirection?: DeckThrowDirection;
  }): { teleport: DeckTeleportPayload; deliveredCount: number; state: DeckHubPublicState } {
    const cleanEventId =
      typeof params.eventId === 'string' && params.eventId.trim()
        ? params.eventId.trim().slice(0, 64)
        : `dt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    if (this.lastTeleport && this.lastTeleport.eventId === cleanEventId) {
      return {
        teleport: this.lastTeleport,
        deliveredCount: this.spectators.size,
        state: this.getPublicState(),
      };
    }

    const rank: CardRank = isCardRank(params.rank) ? params.rank : this.config.forceRank;
    const suit: CardSuit = isCardSuit(params.suit) ? params.suit : this.config.forceSuit;
    const dir: DeckThrowDirection =
      params.throwDirection === 'left' ||
      params.throwDirection === 'right' ||
      params.throwDirection === 'up' ||
      params.throwDirection === 'down'
        ? params.throwDirection
        : 'right';

    const payload: DeckTeleportPayload = {
      eventId: cleanEventId,
      rank,
      suit,
      throwDirection: dir,
      shatterDelaySec: this.config.shatterDelaySec,
      brightLightFlash: this.config.brightLightFlash,
      spectatorVibration: this.config.spectatorVibration,
      afterVanishAction: this.config.afterVanishAction,
      triggeredAt: Date.now(),
    };

    this.routineLocked = true;
    this.phase = 'teleported';
    this.lastTeleport = payload;
    this.shatterRequestedAt = null;

    let delivered = 0;
    for (const [ws] of this.spectators.entries()) {
      if (ws.readyState === 1) {
        this.send(ws, { type: 'deck:teleported', teleport: payload });
        delivered += 1;
      }
    }

    this.broadcastMagicians();
    return { teleport: payload, deliveredCount: delivered, state: this.getPublicState() };
  }

  markSpectatorRevealed(): DeckHubPublicState {
    if (this.phase === 'teleported') {
      this.phase = 'revealed';
      this.broadcastMagicians();
    }
    return this.getPublicState();
  }

  triggerShatter(): DeckHubPublicState {
    if (this.phase === 'teleported' || this.phase === 'revealed' || this.lastTeleport) {
      this.phase = 'shattering';
      this.shatterRequestedAt = Date.now();
      for (const [ws] of this.spectators.entries()) {
        this.send(ws, {
          type: 'deck:shatter_now',
          eventId: this.lastTeleport?.eventId ?? null,
          shatterRequestedAt: this.shatterRequestedAt,
        });
      }
      this.broadcastMagicians();
    }
    return this.getPublicState();
  }

  markSpectatorVanished(): DeckHubPublicState {
    this.phase = 'vanished';
    this.broadcastMagicians();
    return this.getPublicState();
  }

  setRoutineLocked(locked: boolean): DeckHubPublicState {
    this.routineLocked = Boolean(locked);
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, { type: 'deck:lock_state', routineLocked: this.routineLocked });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  resetRoutine(): DeckHubPublicState {
    this.routineLocked = true;
    this.phase = 'idle';
    this.lastTeleport = null;
    this.shatterRequestedAt = null;
    for (const [ws] of this.spectators.entries()) {
      this.send(ws, { type: 'deck:reset', routineLocked: true });
    }
    this.broadcastMagicians();
    return this.getPublicState();
  }

  pollForSpectator(sinceTs: number): {
    serverNow: number;
    routineLocked: boolean;
    shatterDelaySec: number;
    brightLightFlash: boolean;
    spectatorVibration: DeckVibrationMode;
    afterVanishAction: DeckAfterVanish;
    teleport?: DeckTeleportPayload;
    shatterRequestedAt?: number | null;
  } {
    const now = Date.now();
    const base = {
      serverNow: now,
      routineLocked: this.routineLocked,
      shatterDelaySec: this.config.shatterDelaySec,
      brightLightFlash: this.config.brightLightFlash,
      spectatorVibration: this.config.spectatorVibration,
      afterVanishAction: this.config.afterVanishAction,
    };

    if (
      sinceTs > 0 &&
      this.lastTeleport &&
      this.lastTeleport.triggeredAt >= sinceTs &&
      now - this.lastTeleport.triggeredAt <= 180_000
    ) {
      return {
        ...base,
        teleport: this.lastTeleport,
        shatterRequestedAt: this.shatterRequestedAt,
      };
    }

    return base;
  }

  private broadcastMagicians() {
    const state = this.getPublicState();
    for (const ws of this.magicianSockets) {
      this.send(ws, { type: 'deck:state', state });
    }
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }
}
